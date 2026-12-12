import { createHash } from 'node:crypto';

// Page addresses. Once a model has one it keeps it, so links and search results don't break.
export const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Keys that changed when a wrong merge was fixed (Command R+ had been joined with Command R). The page keeps its address.
const RENAMED = { commandr: 'commandrplus' };

// known: { key: { slug, hash, changed } }. "changed" is when the model's results last changed.
export function assignSlugs(known, models, today) {
  const out = { ...known }, used = new Set(Object.values(known).map(x => x.slug));
  for (const [old, now] of Object.entries(RENAMED)) if (out[old] && !out[now]) { out[now] = out[old]; delete out[old]; }
  for (const m of models) {
    const hash = createHash('sha1').update(JSON.stringify([m.results, m.input, m.output, m.name])).digest('hex').slice(0, 10);
    const old = out[m.key];
    if (old) { if (old.hash !== hash) out[m.key] = { slug: old.slug, hash, changed: today }; continue; }
    const base = slugify(m.name) || slugify(m.key) || 'model';
    let slug = base;
    for (let i = 2; used.has(slug); i++) slug = `${base}-${i}`;
    used.add(slug);
    out[m.key] = { slug, hash, changed: today };
  }
  return out;
}
