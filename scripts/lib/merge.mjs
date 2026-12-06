// Joins every source into one row per model. The likeliest place for silent errors: see test/merge.test.mjs.
import { buildResolver } from './names.mjs';

const ORGS = { Google: 'Google DeepMind', Nvidia: 'NVIDIA', 'Meta AI': 'Meta', 'Z.ai (Zhipu AI)': 'Z.ai', 'Xiaomi Corp': 'Xiaomi', Moonshot: 'Moonshot AI', MoonshotAI: 'Moonshot AI', Reflection: 'Reflection AI', Qwen: 'Alibaba', SpaceXSI: 'xAI' };
export const cleanOrg = o => { const first = o?.split(',')[0].trim(); return first ? ORGS[first] || first : null; };
// Five digits: removes floating-point noise, so equal scores share a rank.
export const round = x => +x.toPrecision(5);

// sources: { id: data } as returned by sources.mjs (null if a source has nothing).
// Returns { models: Map(key -> facts), benchmarks: [{..., source, scores: Map(key -> score)}], skipped, eci, aa }.
export function merge(sources, minModels = 8) {
  const epoch = sources.epoch, openrouter = sources.openrouter;
  const resolve = buildResolver(epoch?.models || []);
  const models = new Map();
  const entry = name => {
    const key = resolve(name);
    if (!models.has(key)) models.set(key, { key, name: null });
    return models.get(key);
  };
  for (const m of epoch?.models || []) {
    const e = entry(m.name);
    if (!e.name) Object.assign(e, { name: m.name, org: m.org, date: m.date || null, open: m.access ? /open weights/i.test(m.access) : null });
  }
  for (const m of openrouter?.info || []) {
    const e = entry(m.model);
    if (!e.link) Object.assign(e, { input: m.input, output: m.output, context: m.context, link: m.url });
    e.name ||= m.model;
    e.org ||= m.org;
  }

  const benchmarks = [], skipped = [];
  for (const [source, data] of Object.entries(sources)) for (const b of data?.benchmarks || []) {
    const scores = new Map();
    for (const r of b.rows) {
      const e = entry(r.model);
      // Prefer a readable name ("Grok 4.5") over an id ("grok-4.5").
      const pretty = r.model.replace(/\s*\([^)]*\)\s*$/, ''), isId = !/[A-Z ]/.test(pretty);
      if (!e.name || (e.fromId && !isId)) Object.assign(e, { name: pretty, fromId: isId });
      if (e.open == null && r.license) e.open = !/proprietary/i.test(r.license);
      // One row per model: keep its best reasoning-effort setting.
      const s = round(r.score);
      if (!scores.has(e.key) || s > scores.get(e.key)) scores.set(e.key, s);
    }
    if (scores.size < minModels) { skipped.push(`${b.name}: only ${scores.size} models`); continue; }
    benchmarks.push({ ...b, source, scores });
  }
  for (const m of models.values()) m.org = cleanOrg(m.org);

  // Other people's combined indices: shown for comparison, never scored.
  const reference = data => {
    const out = new Map();
    for (const r of data?.reference || []) { const k = resolve(r.model); if (!out.has(k) || r.score > out.get(k)) out.set(k, r.score); }
    return out;
  };
  return { models, benchmarks, skipped, eci: reference(epoch), aa: reference(openrouter) };
}
