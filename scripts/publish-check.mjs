// Run by the daily GitHub job after it pushes: waits for the new version to go live, tells search
// engines (IndexNow: Bing, DuckDuckGo, Yandex and others), and lists data problems in problems.md.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SITE } from './lib/html.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = 'b7d1f0a94c5e4e0c9a86d2f3517be840';
const read = async f => JSON.parse(await readFile(path.join(ROOT, 'data', f), 'utf8'));
const problems = [];

// ---------- Did the update and the deploy work? ----------

if (process.env.UPDATE !== 'success') problems.push('The daily update failed, so the scores were not refreshed. See the log of this run.');
else if (process.env.PUSH !== 'success') problems.push('The scores were refreshed, but could not be saved to the repo, so the site was not updated. See the log of this run.');
else {
  const data = await read('leaderboard.json');
  for (const s of data.sources) {
    if (s.status !== 'ok') problems.push(`${s.name} is "${s.status}"${s.fetched ? ` (last good copy: ${s.fetched.slice(0, 10)})` : ''}.`);
    if (s.newest && Date.now() - Date.parse(s.newest) > 45 * 864e5) problems.push(`${s.name} has not listed a new model since ${s.newest}, so its data may be frozen.`);
    if (s.asOf && Date.now() - Date.parse(s.asOf) > 75 * 864e5) problems.push(`${s.name} has not published new data since ${s.asOf}.`);
  }
  for (const t of data.todo || []) problems.push(`A source has something new: ${t}. Add it to scripts/lib/sources.mjs, or to the list of files left out.`);
  let live = '';
  for (let i = 0; i < 40 && live !== data.generated; i++) {
    live = await fetch(`${SITE}/version.txt`, { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).catch(() => '');
    if (live !== data.generated) await new Promise(r => setTimeout(r, 15000));
  }
  if (live !== data.generated) problems.push('The new scores were saved, but the live site did not pick them up within 10 minutes.');
  else {
    const slugs = await read('slugs.json'), today = data.generated.slice(0, 10);
    const changed = data.models.filter(m => slugs[m.key].changed === today).map(m => `/models/${m.slug}`);
    const urlList = ['/', '/best', ...Object.keys(data.categories).filter(c => c !== 'preference').map(c => `/best/${c}`), '/best/open-source', '/best/budget', '/best/new', '/value', '/benchmarks', ...changed].map(p => SITE + p);
    const res = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }) }).catch(e => ({ status: e.message }));
    console.log(`Live. Told search engines about ${urlList.length} pages (${res.status}).`);
  }
}
await writeFile(path.join(ROOT, 'problems.md'), problems.map(p => `- ${p}\n`).join(''));
console.log(problems.length ? problems.join('\n') : 'No problems.');
