// Checks the built site: links, titles, descriptions, headings, structured data and the sitemap.
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SITE } from './lib/html.mjs';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const files = (await readdir(DIST, { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => path.relative(DIST, path.join(f.parentPath, f.name)).replaceAll('\\', '/'));
const have = new Set(files.flatMap(f => ['/' + f, '/' + f.replace(/\.html$/, '')]).concat('/'));
have.add('/_p/script.js'); // visitor statistics, served by another Worker
const bad = [], titles = new Map(), descriptions = new Map(), linked = new Set(['/']);
const unescape = s => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

// The privacy policy is a shared document with its own layout.
for (const f of files.filter(x => x.endsWith('.html') && x !== 'privacy.html')) {
  const html = await readFile(path.join(DIST, f), 'utf8');
  const one = (re, what) => { const m = [...html.matchAll(re)]; if (m.length !== 1) bad.push(`${f}: ${m.length} ${what}`); return unescape(m[0]?.[1] || ''); };
  const title = one(/<title>([^<]*)<\/title>\n<meta name="description"/g, 'titles'), desc = one(/<meta name="description" content="([^"]*)"/g, 'descriptions');
  one(/<h1>([^<]*)<\/h1>/g, 'h1 headings');
  if (desc.length > 220) bad.push(`${f}: description is ${desc.length} characters`);
  if (/undefined|NaN|\[object/.test(html)) bad.push(`${f}: contains ${html.match(/.{20}(undefined|NaN|\[object).{20}/s)?.[0]}`);
  if (/\sstyle="|\son[a-z]+="/.test(html)) bad.push(`${f}: inline style or handler (blocked by the security policy)`);
  if (f !== '404.html') {
    for (const [map, v, what] of [[titles, title, 'title'], [descriptions, desc, 'description']]) { if (map.has(v)) bad.push(`${f}: same ${what} as ${map.get(v)}`); map.set(v, f); }
    const want = SITE + (f === 'index.html' ? '/' : '/' + f.replace(/\.html$/, ''));
    if (one(/<link rel="canonical" href="([^"]*)"/g, 'canonical links') !== want) bad.push(`${f}: wrong canonical`);
  }
  for (const [, j] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) { try { JSON.parse(j); } catch { bad.push(`${f}: invalid structured data`); } }
  for (const [, h] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    const p = unescape(h).split(/[?#]/)[0];
    if (!have.has(p)) bad.push(`${f}: broken link ${p}`);
    if (p !== '/' + f.replace(/\.html$/, '')) linked.add(p);
  }
}
const map = [...(await readFile(path.join(DIST, 'sitemap.xml'), 'utf8')).matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1].slice(SITE.length));
for (const p of map) { if (!have.has(p)) bad.push(`sitemap: ${p} does not exist`); if (!linked.has(p)) bad.push(`sitemap: nothing links to ${p}`); }

if (bad.length) { console.error(bad.slice(0, 40).join('\n') + `\n${bad.length} problems.`); process.exit(1); }
console.log(`Checked ${titles.size + 1} pages: no problems.`);
