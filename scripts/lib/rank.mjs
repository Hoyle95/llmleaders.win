// Merges benchmarks into one ability score per model.
//
// A plain average is unfair: a model tested only on easy benchmarks, or only
// against weak models, would look great. Instead each benchmark gets a
// difficulty (a) and a slope (s), each model an ability (theta), and we fit
//   score ~ a + s * theta
// by alternating least squares. Missing results are simply left out, and models
// with few results are pulled towards the average (LAMBDA).

// Raise this when the scoring changes, so old and new ranks are never compared.
// 2: the Artificial Analysis Index is no longer scored.
// 3: every category counts the same in total; MathArena added; no model ranked on one test suite alone.
export const METHOD = 3;

const LAMBDA = 0.5, ROUNDS = 60;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

export function transform(x, kind) {
  if (kind === 'logit') { const p = Math.min(0.99, Math.max(0.01, x)); return Math.log(p / (1 - p)); }
  if (kind === 'log') return Math.log(Math.max(x, 1e-6));
  return x;
}

// benchmarks: [{id, category, transform, scores: Map(modelKey -> raw)}]
export function prepare(benchmarks) {
  const perCat = {};
  for (const b of benchmarks) perCat[b.category] = (perCat[b.category] || 0) + 1;
  // Every category gets the same total weight, so one with many benchmarks can't outweigh one with few.
  // The total over all benchmarks is kept as it was under METHOD 2 (sum of sqrt(n)), so the pull
  // towards the average for models with few results (LAMBDA) stays as strong as before.
  const counts = Object.values(perCat), share = counts.reduce((s, n) => s + Math.sqrt(n), 0) / counts.length;
  return benchmarks.map(b => {
    const keys = [...b.scores.keys()], y = keys.map(k => transform(b.scores.get(k), b.transform));
    const m = mean(y), sd = Math.sqrt(mean(y.map(v => (v - m) ** 2))) || 1;
    return {
      id: b.id, category: b.category, keys,
      y: y.map(v => Math.max(-3, Math.min(3, (v - m) / sd))),
      w: share / perCat[b.category],
    };
  });
}

export function fit(prepared) {
  const theta = new Map();
  for (const b of prepared) b.keys.forEach(k => theta.set(k, 0));
  const par = prepared.map(() => ({ a: 0, s: 1 }));
  for (let round = 0; round < ROUNDS; round++) {
    const top = new Map(), bot = new Map();
    prepared.forEach((b, j) => b.keys.forEach((k, i) => {
      const { a, s } = par[j];
      top.set(k, (top.get(k) || 0) + b.w * s * (b.y[i] - a));
      bot.set(k, (bot.get(k) || 0) + b.w * s * s);
    }));
    for (const k of theta.keys()) theta.set(k, top.get(k) / (bot.get(k) + LAMBDA));
    const v = [...theta.values()], m = mean(v), sd = Math.sqrt(mean(v.map(x => (x - m) ** 2))) || 1;
    for (const [k, x] of theta) theta.set(k, (x - m) / sd);
    prepared.forEach((b, j) => {
      const t = b.keys.map(k => theta.get(k)), mt = mean(t), my = mean(b.y);
      let cov = 0, vr = 0;
      t.forEach((x, i) => { cov += (x - mt) * (b.y[i] - my); vr += (x - mt) ** 2; });
      // Lightly pulled to 1 so small benchmarks can't get extreme slopes.
      const s = Math.max(0.2, Math.min(3, (cov + 3) / (vr + 3)));
      par[j] = { s, a: my - s * mt };
    });
  }
  return { theta, par };
}

// Ability using only one category's benchmarks, on the same scale as overall.
export function categoryScores(prepared, par, category) {
  const top = new Map(), bot = new Map();
  prepared.forEach((b, j) => {
    if (b.category !== category) return;
    b.keys.forEach((k, i) => {
      top.set(k, (top.get(k) || 0) + par[j].s * (b.y[i] - par[j].a));
      bot.set(k, (bot.get(k) || 0) + par[j].s ** 2);
    });
  });
  return new Map([...top].map(([k, v]) => [k, v / (bot.get(k) + 0.25)]));
}

// Who has enough results to be ranked. Tests one source runs together (LiveBench's suites, Arena's boards)
// share a family, which counts at most maxPerFamily times, so no model is ranked on one suite alone. Epoch's benchmarks
// have no family: they are separate tests, so a model can be ranked on Epoch alone.
// count.get(key).n still counts every benchmark, for showing.
export function whoIsRanked(benchmarks, { minBenchmarks, minCategories, maxPerFamily }) {
  const count = new Map();
  for (const b of benchmarks) for (const k of b.scores.keys()) {
    const c = count.get(k) || { n: 0, cats: new Set(), families: new Map() };
    const f = b.family || b.id;
    c.n++; c.cats.add(b.category); c.families.set(f, (c.families.get(f) || 0) + 1); count.set(k, c);
  }
  const counted = c => [...c.families.values()].reduce((s, n) => s + Math.min(n, maxPerFamily), 0);
  const eligible = [...count].filter(([, c]) => counted(c) >= minBenchmarks && c.cats.size >= minCategories).map(([k]) => k);
  return { count, eligible };
}

// 90% rank range: refit on resampled benchmarks and see how far ranks move.
export function rankRanges(prepared, eligible, n = 150) {
  let seed = 12345;
  const rand = () => { seed = (seed * 1664525 + 1013904223) % 2 ** 32; return seed / 2 ** 32; };
  const seen = new Map(eligible.map(k => [k, []]));
  for (let r = 0; r < n; r++) {
    const { theta } = fit(prepared.map(() => prepared[Math.floor(rand() * prepared.length)]));
    const order = eligible.filter(k => theta.has(k)).sort((x, y) => theta.get(y) - theta.get(x));
    order.forEach((k, i) => seen.get(k).push(i + 1));
  }
  return new Map([...seen].map(([k, v]) => {
    v.sort((x, y) => x - y);
    return [k, v.length ? [v[Math.floor(v.length * 0.05)], v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]] : null];
  }));
}
