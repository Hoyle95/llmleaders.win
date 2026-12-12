import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SOURCES, CATEGORIES } from './lib/sources.mjs';
import { merge } from './lib/merge.mjs';
import { prepare, fit, categoryScores, rankRanges, whoIsRanked, agreement, spearman, heldOut, METHOD, SHOWN_ONLY } from './lib/rank.mjs';
import { problems } from './lib/guard.mjs';
import { assignSlugs } from './lib/slugs.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data'), CACHE = path.join(DATA, 'cache'), HISTORY = path.join(DATA, 'history');
const OUT = path.join(DATA, 'leaderboard.json'), SLUGS = path.join(DATA, 'slugs.json'), PAIRS = path.join(DATA, 'pairs.json');
const MIN_BENCHMARKS = 4, MIN_CATEGORIES = 2, MIN_MODELS = 8, MAX_PER_FAMILY = 2;
const FORCE = process.argv.includes('--force');
const readJSON = (f, fallback) => readFile(f, 'utf8').then(JSON.parse).catch(e => { if (e.code === 'ENOENT') return fallback; throw e; });

// ---------- Fetch (falls back to the last good copy of each source) ----------

async function loadSource(src) {
  const file = path.join(CACHE, `${src.id}.json`);
  const cached = await readFile(file, 'utf8').then(JSON.parse).catch(() => null);
  try {
    const data = await src.load();
    // A source that lost one benchmark keeps the cached copy of it.
    for (const b of cached?.data.benchmarks || []) {
      if (!data.benchmarks.some(x => x.id === b.id) && data.warnings.some(w => w.startsWith(`${b.key || b.name}:`))) data.benchmarks.push({ ...b, stale: true });
    }
    const fetched = new Date().toISOString();
    return { src, data, fetched, file, status: data.warnings.length ? 'partial' : 'ok', error: data.warnings.join('; ') };
  } catch (e) {
    return { src, data: cached?.data || null, fetched: cached?.fetched || null, status: cached ? 'stale' : 'failed', error: e.message };
  }
}

await mkdir(CACHE, { recursive: true });
await mkdir(HISTORY, { recursive: true });
const loaded = await Promise.all(SOURCES.map(loadSource));
for (const l of loaded) console.log(`${l.status.padEnd(8)} ${l.src.name.padEnd(16)} ${l.data?.benchmarks.length ?? 0} benchmarks${l.error ? `  (${l.error})` : ''}`);
if (loaded.every(l => l.status === 'stale' || l.status === 'failed')) {
  console.error('No source could be fetched. The leaderboard was not changed.');
  process.exit(1);
}

// ---------- Merge by model ----------

const { models, benchmarks, skipped, eci, aa, vals } = merge(Object.fromEntries(loaded.map(l => [l.src.id, l.data])), MIN_MODELS);
for (const s of skipped) console.log(`skipped  ${s}`);
// Benchmarks that were read but are not scored, with the rule that left each out. Shown on the site.
const leftOut = [
  ...loaded.flatMap(l => (l.data?.retired || []).map(r => ({ name: r.name, why: r.why, source: l.src.id }))),
  ...skipped.map(s => ({ name: s.slice(0, s.lastIndexOf(': ')), why: s.slice(s.lastIndexOf(': ') + 2) })),
];
// New benchmarks a source has added that nobody has set up yet: reported in the daily issue.
const todo = loaded.flatMap(l => l.data?.todo || []);
for (const t of todo) console.log(`to do    ${t}`);

// ---------- Rank ----------

const prepared = prepare(benchmarks);
const { theta, par } = fit(prepared);
const { count, eligible } = whoIsRanked(benchmarks, { minBenchmarks: MIN_BENCHMARKS, minCategories: MIN_CATEGORIES, maxPerFamily: MAX_PER_FAMILY });
if (!eligible.length) throw new Error('No model has enough results to rank.');
const ranges = rankRanges(prepared, eligible);
const agree = agreement(prepared);

// Shown so that the best model is 100 and the middle ranked model is 50.
const sorted = eligible.map(k => theta.get(k)).sort((a, b) => b - a);
const best = sorted[0], middle = sorted[Math.floor(sorted.length / 2)];
const scale = t => +(50 + 50 * (t - middle) / ((best - middle) || 1)).toFixed(1);

const cats = Object.fromEntries(Object.keys(CATEGORIES).map(c => [c, categoryScores(prepared, par, c)]));
const rankIn = new Map(benchmarks.map(b => [b.id, [...b.scores.values()].sort((x, y) => y - x)]));

const rows = eligible.sort((a, b) => theta.get(b) - theta.get(a)).map((k, i) => {
  const m = models.get(k);
  return {
    key: k, rank: i + 1, range: ranges.get(k), name: m.name, org: m.org || null, date: m.date || null, listed: m.dateListed || undefined, open: m.open ?? null,
    score: scale(theta.get(k)), n: count.get(k).n,
    catN: Object.fromEntries(Object.keys(CATEGORIES).map(c => [c, benchmarks.filter(b => b.category === c && b.scores.has(k)).length])),
    cats: Object.fromEntries(Object.entries(cats).filter(([, s]) => s.has(k)).map(([c, s]) => [c, scale(s.get(k))])),
    eci: eci.get(k) ?? null, aa: aa.get(k) ?? null, vals: vals.get(k) ?? null,
    input: m.input ?? null, output: m.output ?? null, context: m.context ?? null, link: m.link ?? null,
    maxOutput: m.maxOutput ?? null, cutoff: m.cutoff ?? null, retires: m.retires ?? null, reads: m.reads || [],
    results: Object.fromEntries(benchmarks.filter(b => b.scores.has(k)).map(b => {
      const s = b.scores.get(k);
      return [b.id, [s, rankIn.get(b.id).indexOf(s) + 1]];
    })),
  };
});

const out = {
  generated: new Date().toISOString(), method: METHOD, categories: CATEGORIES,
  rules: { minBenchmarks: MIN_BENCHMARKS, minCategories: MIN_CATEGORIES, maxPerFamily: MAX_PER_FAMILY, notRanked: count.size - eligible.length, shownOnly: [...SHOWN_ONLY] },
  sources: loaded.map(l => ({ id: l.src.id, name: l.src.name, url: l.src.url, note: l.src.note, status: l.status, asOf: l.data?.asOf || null, newest: l.data?.newest || null, fetched: l.fetched })),
  benchmarks: benchmarks.map(b => ({
    id: b.id, name: b.name, category: b.category, unit: b.unit, url: b.url, source: b.source, family: b.family || null, models: b.scores.size, stale: b.stale,
    about: b.about || null, newest: b.newest || null, agreement: agree.get(b.id) ?? null, moved: b.moved || undefined,
  })),
  leftOut, todo,
  // Other people's combined indices are never scored, so they make a fair outside check.
  checks: {
    ...Object.fromEntries([['eci', eci], ['aa', aa], ['vals', vals]].map(([id, ref]) => {
      const p = eligible.filter(k => ref.has(k)).map(k => [theta.get(k), ref.get(k)]);
      return [id, p.length > 5 ? { correlation: +spearman(p).toFixed(3), models: p.length } : null];
    })),
    // How often the scores pick the better of two models on results they were not shown.
    hidden: +heldOut(benchmarks, eligible).pairs.toFixed(3),
    results: benchmarks.reduce((s, b) => s + b.scores.size, 0),
  },
  models: rows,
};

// ---------- Check it looks right, then save ----------

const previous = await readJSON(OUT, null);
const wrong = previous ? problems(previous, out) : [];
if (wrong.length) {
  console.error('The new ranking looks wrong:\n' + wrong.map(w => `  - ${w}`).join('\n'));
  if (!FORCE) {
    console.error('Nothing was changed. If it is right, run: npm run update -- --force');
    process.exit(1);
  }
}

const today = out.generated.slice(0, 10);
const slugs = assignSlugs(await readJSON(SLUGS, {}), rows, today);
for (const m of rows) m.slug = slugs[m.key].slug;

// Comparison pages keep their address once made, even if a model leaves the top 10.
const pairs = new Set(await readJSON(PAIRS, []));
const top = rows.slice(0, 10).map(m => m.key);
for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) pairs.add([top[i], top[j]].sort().join('|'));

for (const l of loaded) if (l.file) await writeFile(l.file, JSON.stringify({ fetched: l.fetched, data: l.data }));
await writeFile(OUT, JSON.stringify(out));
await writeFile(SLUGS, JSON.stringify(slugs, null, 1));
await writeFile(PAIRS, JSON.stringify([...pairs].sort(), null, 1));
await writeFile(path.join(HISTORY, `${today}.json`), JSON.stringify({ date: today, method: METHOD, ranks: Object.fromEntries(rows.map(m => [m.key, [m.rank, m.score]])) }));
console.log(`Ranked ${rows.length} models on ${benchmarks.filter(b => !SHOWN_ONLY.has(b.category)).length} benchmarks, with ${benchmarks.filter(b => SHOWN_ONLY.has(b.category)).length} more shown but not counted (${out.rules.notRanked} had too few results).`);
