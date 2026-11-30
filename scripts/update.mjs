import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SOURCES, CATEGORIES } from './lib/sources.mjs';
import { buildResolver } from './lib/names.mjs';
import { prepare, fit, categoryScores, rankRanges, METHOD } from './lib/rank.mjs';
import { problems } from './lib/guard.mjs';
import { assignSlugs } from './lib/slugs.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data'), CACHE = path.join(DATA, 'cache'), HISTORY = path.join(DATA, 'history');
const OUT = path.join(DATA, 'leaderboard.json'), SLUGS = path.join(DATA, 'slugs.json'), PAIRS = path.join(DATA, 'pairs.json');
const MIN_BENCHMARKS = 4, MIN_CATEGORIES = 2, MIN_MODELS = 8;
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
      if (!data.benchmarks.some(x => x.id === b.id) && data.warnings.some(w => w.startsWith(`${b.name}:`))) data.benchmarks.push({ ...b, stale: true });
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
const source = id => loaded.find(l => l.src.id === id).data;

// ---------- Merge by model ----------

const ORGS = { Google: 'Google DeepMind', Nvidia: 'NVIDIA', 'Meta AI': 'Meta', 'Z.ai (Zhipu AI)': 'Z.ai', 'Xiaomi Corp': 'Xiaomi', Moonshot: 'Moonshot AI', MoonshotAI: 'Moonshot AI', Reflection: 'Reflection AI' };
const cleanOrg = o => { const first = o?.split(',')[0].trim(); return first ? ORGS[first] || first : null; };

const resolve = buildResolver(source('epoch')?.models || []);
const models = new Map();
const entry = name => {
  const key = resolve(name);
  if (!models.has(key)) models.set(key, { key, name: null });
  return models.get(key);
};
for (const m of source('epoch')?.models || []) {
  const e = entry(m.name);
  if (!e.name) Object.assign(e, { name: m.name, org: m.org, date: m.date || null, open: m.access ? /open weights/i.test(m.access) : null });
}
for (const m of source('openrouter')?.info || []) {
  const e = entry(m.model);
  if (!e.link) Object.assign(e, { input: m.input, output: m.output, context: m.context, link: m.url });
  e.name ||= m.model;
  e.org ||= m.org;
}

const benchmarks = [];
for (const l of loaded) for (const b of l.data?.benchmarks || []) {
  const scores = new Map();
  for (const r of b.rows) {
    const e = entry(r.model);
    // Prefer a readable name ("Grok 4.5") over an id ("grok-4.5").
    const pretty = r.model.replace(/\s*\([^)]*\)\s*$/, ''), isId = !/[A-Z ]/.test(pretty);
    if (!e.name || (e.fromId && !isId)) Object.assign(e, { name: pretty, fromId: isId });
    if (e.open == null && r.license) e.open = !/proprietary/i.test(r.license);
    // One row per model: keep its best reasoning-effort setting.
    if (!scores.has(e.key) || r.score > scores.get(e.key)) scores.set(e.key, r.score);
  }
  if (scores.size < MIN_MODELS) { console.log(`skipped  ${b.name}: only ${scores.size} models`); continue; }
  benchmarks.push({ ...b, source: l.src.id, scores });
}

// ---------- Rank ----------

const prepared = prepare(benchmarks);
const { theta, par } = fit(prepared);
const count = new Map();
for (const b of benchmarks) for (const k of b.scores.keys()) {
  const c = count.get(k) || { n: 0, cats: new Set() };
  c.n++; c.cats.add(b.category); count.set(k, c);
}
const eligible = [...count].filter(([, c]) => c.n >= MIN_BENCHMARKS && c.cats.size >= MIN_CATEGORIES).map(([k]) => k);
if (!eligible.length) throw new Error('No model has enough results to rank.');
const ranges = rankRanges(prepared, eligible);

// Shown so that the best model is 100 and the middle ranked model is 50.
const sorted = eligible.map(k => theta.get(k)).sort((a, b) => b - a);
const best = sorted[0], middle = sorted[Math.floor(sorted.length / 2)];
const scale = t => +(50 + 50 * (t - middle) / ((best - middle) || 1)).toFixed(1);

const cats = Object.fromEntries(Object.keys(CATEGORIES).map(c => [c, categoryScores(prepared, par, c)]));
const refs = new Map((source('epoch')?.reference || []).map(r => [resolve(r.model), r.score]));
const rankIn = new Map(benchmarks.map(b => [b.id, [...b.scores.values()].sort((x, y) => y - x)]));

const rows = eligible.sort((a, b) => theta.get(b) - theta.get(a)).map((k, i) => {
  const m = models.get(k);
  return {
    key: k, rank: i + 1, range: ranges.get(k), name: m.name, org: cleanOrg(m.org), date: m.date || null, open: m.open ?? null,
    score: scale(theta.get(k)), n: count.get(k).n,
    catN: Object.fromEntries(Object.keys(CATEGORIES).map(c => [c, benchmarks.filter(b => b.category === c && b.scores.has(k)).length])),
    cats: Object.fromEntries(Object.entries(cats).filter(([, s]) => s.has(k)).map(([c, s]) => [c, scale(s.get(k))])),
    eci: refs.get(k) ?? null, input: m.input ?? null, output: m.output ?? null, context: m.context ?? null, link: m.link ?? null,
    results: Object.fromEntries(benchmarks.filter(b => b.scores.has(k)).map(b => {
      const s = b.scores.get(k);
      return [b.id, [+s.toPrecision(5), rankIn.get(b.id).indexOf(s) + 1]];
    })),
  };
});

const out = {
  generated: new Date().toISOString(), method: METHOD, categories: CATEGORIES,
  rules: { minBenchmarks: MIN_BENCHMARKS, minCategories: MIN_CATEGORIES, notRanked: count.size - eligible.length },
  sources: loaded.map(l => ({ id: l.src.id, name: l.src.name, url: l.src.url, note: l.src.note, status: l.status, asOf: l.data?.asOf || null, fetched: l.fetched })),
  benchmarks: benchmarks.map(b => ({ id: b.id, name: b.name, category: b.category, unit: b.unit, url: b.url, source: b.source, models: b.scores.size, stale: b.stale })),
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
console.log(`Ranked ${rows.length} models on ${benchmarks.length} benchmarks (${out.rules.notRanked} had too few results).`);
