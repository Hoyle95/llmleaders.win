// Compares a new ranking with the published one and lists anything implausible for one day.
// A broken source can lose, add or scramble data without causing an error.

export function problems(prev, next) {
  const out = [], drop = (a, b) => (a - b) / a, grew = (a, b) => (b - a) / a;
  if (drop(prev.models.length, next.models.length) > 0.2) out.push(`ranked models fell from ${prev.models.length} to ${next.models.length}`);
  if (drop(prev.benchmarks.length, next.benchmarks.length) > 0.2) out.push(`benchmarks fell from ${prev.benchmarks.length} to ${next.benchmarks.length}`);
  if (grew(prev.models.length, next.models.length) > 0.2) out.push(`ranked models jumped from ${prev.models.length} to ${next.models.length}`);
  if (grew(prev.benchmarks.length, next.benchmarks.length) > 0.2) out.push(`benchmarks jumped from ${prev.benchmarks.length} to ${next.benchmarks.length}`);
  const before = new Map(prev.benchmarks.map(b => [b.id, b.models]));
  for (const b of next.benchmarks) {
    const n = before.get(b.id);
    if (!n) continue;
    if (b.models < n * 0.6) out.push(`${b.name}: models fell from ${n} to ${b.models}`);
    if (b.models > n * 2 && b.models > n + 30) out.push(`${b.name}: models jumped from ${n} to ${b.models}`);
  }
  if (prev.method !== undefined && prev.method !== next.method) return out;

  const rank = new Map(next.models.map(m => [m.key, m.rank]));
  if (!prev.models[0]?.key) return out;
  const gone = prev.models.slice(0, 20).filter(m => !rank.has(m.key));
  if (gone.length > 3) out.push(`${gone.length} of the top 20 vanished: ${gone.map(m => m.name).join(', ')}`);

  // Rank correlation over models in both lists.
  const both = prev.models.filter(m => rank.has(m.key));
  if (both.length > 20) {
    const order = new Map([...both].sort((a, b) => rank.get(a.key) - rank.get(b.key)).map((m, i) => [m.key, i]));
    const n = both.length, d = both.reduce((s, m, i) => s + (i - order.get(m.key)) ** 2, 0);
    const rho = 1 - 6 * d / (n * (n * n - 1));
    if (rho < 0.95) out.push(`the order changed too much (correlation ${rho.toFixed(3)}, expected at least 0.95)`);
  }
  if (next.models.some(m => !m.name || !Number.isFinite(m.score))) out.push('a model has no name or score');
  return out;
}
