// Local server: refreshes the data if it's missing or over 12 hours old, builds the site, then serves dist/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..'), DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };
const run = f => spawnSync(process.execPath, [path.join(here, f)], { stdio: 'inherit' });

const age = await readFile(path.join(ROOT, 'data', 'leaderboard.json'), 'utf8')
  .then(t => Date.now() - Date.parse(JSON.parse(t).generated)).catch(() => Infinity);
if (age > 12 * 3600e3 && run('update.mjs').status) console.warn('The refresh failed, so this is the last saved ranking.');
if (run('build.mjs').status) process.exit(1);

// The same headers as the live site, so problems show up locally.
const blocks = (await readFile(path.join(DIST, '_headers'), 'utf8')).replaceAll('\r', '').split(/\n\s*\n/)
  .map(b => b.split('\n').filter(l => l && !l.startsWith('#'))).filter(b => b.length)
  .map(([pattern, ...lines]) => ({ pattern, lines: lines.map(l => l.trim()) }));
function headersFor(p) {
  const out = {};
  for (const { pattern, lines } of blocks) {
    if (pattern.endsWith('*') ? !p.startsWith(pattern.slice(0, -1)) : p !== pattern) continue;
    for (const l of lines) {
      if (l.startsWith('! ')) { delete out[l.slice(2).toLowerCase()]; continue; }
      const [k, v] = l.split(/:\s(.*)/);
      out[k.toLowerCase()] = v;
    }
  }
  delete out['strict-transport-security'];
  return out;
}

async function find(p) {
  if (p.endsWith('/')) p += 'index.html';
  for (const f of [p, `${p}.html`]) {
    const file = path.join(DIST, f);
    if (!file.startsWith(DIST + path.sep) || !TYPES[path.extname(file)]) continue;
    const body = await readFile(file).catch(() => null);
    if (body) return { body, type: TYPES[path.extname(file)] };
  }
  return null;
}

createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), hit = await find(p);
    const { body, type } = hit || await find('/404');
    res.writeHead(hit ? 200 : 404, { ...headersFor(p), 'content-type': type, 'cache-control': 'no-store' }).end(body);
  } catch {
    res.writeHead(400).end('Bad request');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
