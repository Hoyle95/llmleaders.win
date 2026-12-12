// npm run names: rows that may be one model under two spellings, for a person to look at.
// Lists pairs of rows whose names are made of the same words once settings and endings are ignored. Most pairs
// are right to be apart (a preview and a release, a thinking and a plain version). A wrong one is fixed with a
// line in ALIASES in lib/names.mjs, and a test. Uses the sources as last fetched (data/cache).
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SOURCES } from './lib/sources.mjs';
import { merge } from './lib/merge.mjs';
import { buildResolver } from './lib/names.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sources = Object.fromEntries(await Promise.all(SOURCES.map(async s =>
  [s.id, await readFile(path.join(ROOT, 'data', 'cache', `${s.id}.json`), 'utf8').then(t => JSON.parse(t).data).catch(() => null)])));
const { benchmarks } = merge(sources, 8), resolve = buildResolver(sources.epoch?.models || []);

// Every spelling seen for a row, and where.
const rows = new Map();
const note = (name, where) => { const k = resolve(name), e = rows.get(k) || rows.set(k, { names: new Set(), where: new Set() }).get(k); e.names.add(name); e.where.add(where); };
for (const m of sources.epoch?.models || []) note(m.name, 'epoch');
for (const m of sources.openrouter?.info || []) note(m.model, 'openrouter');
for (const [id, d] of Object.entries(sources)) for (const b of d?.benchmarks || []) for (const r of b.rows) note(r.model, id);
const results = new Map();
for (const b of benchmarks) for (const k of b.scores.keys()) results.set(k, (results.get(k) || 0) + 1);

const IGNORE = new Set(['preview', 'instruct', 'it', 'chat', 'thinking', 'reasoning', 'think', 'nvidia', 'meta', 'exp', 'latest', 'beta']);
const words = name => new Set(String(name).toLowerCase().replace(/\+/g, ' plus ').replace(/^[a-z0-9._-]+\//, '').replace(/(\d)p(\d)/g, '$1.$2')
  .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(/[^a-z0-9.]+/).filter(t => t && !IGNORE.has(t)));
const sets = new Map([...rows].map(([k, e]) => [k, [...e.names].map(words)]));
const same = (a, b) => a.size && a.size === b.size && [...a].every(t => b.has(t));
const show = k => `${[...rows.get(k).names].slice(0, 3).join(' / ')} [${[...rows.get(k).where].join(', ')}; ${results.get(k) || 0} results]`;
const keys = [...rows.keys()], out = [];
for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
  if (!results.get(keys[i]) && !results.get(keys[j])) continue;
  if (sets.get(keys[i]).some(x => sets.get(keys[j]).some(y => same(x, y)))) out.push(`${show(keys[i])}\n  ~ ${show(keys[j])}`);
}
console.log(`${rows.size} rows. ${out.length} pairs made of the same words:\n\n${out.join('\n')}`);
