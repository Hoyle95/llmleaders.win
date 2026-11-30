// Local server: refreshes the data if it's missing or over 12 hours old, then serves public/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, '..', 'public');
const PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };

const age = await readFile(path.join(PUBLIC, 'data', 'leaderboard.json'), 'utf8')
  .then(t => Date.now() - Date.parse(JSON.parse(t).generated)).catch(() => Infinity);
if (age > 12 * 3600e3) spawnSync(process.execPath, [path.join(here, 'update.mjs')], { stdio: 'inherit' });

createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(PUBLIC, p);
    if (!file.startsWith(PUBLIC + path.sep) || !TYPES[path.extname(file)]) throw new Error('not served');
    const body = await readFile(file);
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)], 'cache-control': 'no-store',
      // Same policy as public/_headers, so problems show up locally.
      'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
