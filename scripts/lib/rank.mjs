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
// 4: benchmarks are chosen by rule, so many more are scored (Vals AI added); a "Professional work" category;
//    a model counts only on the newest version of a test it has taken; weaker pull to the average.
// 5: human preference is shown beside the score but no longer counts in it.
export const METHOD = 5;

// Categories that are shown but have no say in the overall score, and don't count towards being ranked.
// Human preference is votes on which answer people like, which is not the same as which answer is right, so
// the score measures tested ability first. Its benchmarks still get a difficulty and a slope like any other,
// so the category score is on the same scale as the rest, and the sliders on the home page can add it back.
export const SHOWN_ONLY = new Set(['preference']);

// LAMBDA: every model starts with this many average-weight results at the average, so a model with few results
// can't top the list on a lucky handful. Chosen with `npm run validate`.
const LAMBDA = 0.5, ROUNDS = 60;
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

export function transform(x, kind) {
  if (kind === 'logit') { const p = Math.min(0.99, Math.max(0.01, x)); return Math.log(p / (1 - p)); }
  if (kind === 'log') return Math.log(Math.max(x, 1e-6));
  return x;
}

// benchmarks: [{id, category, transform, scores: Map(modelKey -> raw)}]
// weights (for `npm run validate` only; the site uses 'category'):
//   category  every category gets the same total weight, so one with many benchmarks can't outweigh one with few
//   equal     every benchmark counts the same
// Either way the average benchmark that counts has weight 1, and one in a shownOnly category has weight 0.
export function prepare(benchmarks, { weights = 'category', shownOnly = SHOWN_ONLY } = {}) {
  const perCat = {};
  let counted = 0;
  for (const b of benchmarks) if (!shownOnly.has(b.category)) { perCat[b.category] = (perCat[b.category] || 0) + 1; counted++; }
  const share = counted / (Object.keys(perCat).length || 1);
  return benchmarks.map(b => {
    const keys = [...b.scores.keys()], y = keys.map(k => transform(b.scores.get(k), b.transform));
    const m = mean(y), sd = Math.sqrt(mean(y.map(v => (v - m) ** 2))) || 1;
    return {
      id: b.id, category: b.category, keys, mean: m, sd, transform: b.transform,
      y: y.map(v => Math.max(-3, Math.min(3, (v - m) / sd))),
      w: shownOnly.has(b.category) ? 0 : weights === 'equal' ? 1 : share / perCat[b.category],
    };
  });
}

export function fit(prepared, { lambda = LAMBDA } = {}) {
  const theta = new Map();
  // Only results that count give a model an ability. A benchmark with weight 0 is fitted to those abilities
  // and has no pull on them.
  for (const b of prepared) if (b.w) b.keys.forEach(k => theta.set(k, 0));
  const par = prepared.map(() => ({ a: 0, s: 1 }));
  for (let round = 0; round < ROUNDS; round++) {
    const top = new Map(), bot = new Map();
    prepared.forEach((b, j) => b.w && b.keys.forEach((k, i) => {
      const { a, s } = par[j];
      top.set(k, (top.get(k) || 0) + b.w * s * (b.y[i] - a));
      bot.set(k, (bot.get(k) || 0) + b.w * s * s);
    }));
    for (const k of theta.keys()) theta.set(k, top.get(k) / (bot.get(k) + lambda));
    const v = [...theta.values()], m = mean(v), sd = Math.sqrt(mean(v.map(x => (x - m) ** 2))) || 1;
    for (const [k, x] of theta) theta.set(k, (x - m) / sd);
    prepared.forEach((b, j) => {
      const at = b.keys.map((k, i) => i).filter(i => theta.has(b.keys[i]));
      if (!at.length) return;
      const t = at.map(i => theta.get(b.keys[i])), y = at.map(i => b.y[i]), mt = mean(t), my = mean(y);
      let cov = 0, vr = 0;
      t.forEach((x, i) => { cov += (x - mt) * (y[i] - my); vr += (x - mt) ** 2; });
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
// Benchmarks in a shownOnly category don't count: a model can't be ranked on results that have no say in its score.
// count.get(key).n still counts every benchmark, for showing.
export function whoIsRanked(benchmarks, { minBenchmarks, minCategories, maxPerFamily, shownOnly = SHOWN_ONLY }) {
  const count = new Map();
  for (const b of benchmarks) for (const k of b.scores.keys()) {
    const c = count.get(k) || { n: 0, cats: new Set(), families: new Map() };
    const f = b.family || b.id;
    c.n++; count.set(k, c);
    if (shownOnly.has(b.category)) continue;
    c.cats.add(b.category); c.families.set(f, (c.families.get(f) || 0) + 1);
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
  prepared = prepared.filter(b => b.w);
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

// Rank correlation of pairs [x, y], from -1 to 1. Ties share a rank.
export function spearman(pairs) {
  const ranks = v => {
    const order = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]), out = [];
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j < order.length && order[j][0] === order[i][0]) j++;
      for (let k = i; k < j; k++) out[order[k][1]] = (i + j - 1) / 2;
      i = j;
    }
    return out;
  };
  const a = ranks(pairs.map(p => p[0])), b = ranks(pairs.map(p => p[1])), ma = mean(a), mb = mean(b);
  let cov = 0, va = 0, vb = 0;
  a.forEach((x, i) => { cov += (x - ma) * (b[i] - mb); va += (x - ma) ** 2; vb += (b[i] - mb) ** 2; });
  return va && vb ? cov / Math.sqrt(va * vb) : 0;
}

// How closely each benchmark's order matches the ranking made from all the other benchmarks.
// Shown on the site, never used in the scoring: a test that disagrees may be measuring something real.
export function agreement(prepared) {
  return new Map(prepared.map((b, j) => {
    const { theta } = fit(prepared.filter((_, i) => i !== j));
    const pairs = b.keys.map((k, i) => [theta.get(k), b.y[i]]).filter(p => p[0] !== undefined);
    return [b.id, pairs.length >= 5 ? +spearman(pairs).toFixed(2) : null];
  }));
}

// Does the scoring predict results it has not seen? Hides 15% of the ranked models' results, fits the rest and
// predicts the hidden ones, five times over (fixed seed).
//   error  how far the predictions are off, in standard deviations of a benchmark (lower is better)
//   pairs  how often the model given the higher ability really did better on a hidden test
// only(key, training benchmarks) limits which models are scored. Used by `npm run validate` and shown on the site.
export function heldOut(benchmarks, eligible, opts = {}, only = () => true) {
  const ranked = new Set(eligible);
  let seed = 2026, se = 0, n = 0, right = 0, pairs = 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) % 2 ** 32; return seed / 2 ** 32; };
  for (let split = 0; split < 5; split++) {
    const hidden = benchmarks.map(() => []);
    const train = benchmarks.map((b, j) => ({ ...b, scores: new Map([...b.scores].filter(([k, s]) => !(ranked.has(k) && rand() < 0.15 && hidden[j].push([k, s])))) }));
    const prepared = prepare(train, opts), { theta, par } = fit(prepared, opts);
    prepared.forEach((b, j) => {
      // Tested on the benchmarks the site counts, whatever is being tried, so that variants can be compared.
      if (SHOWN_ONLY.has(b.category)) return;
      const seen = hidden[j].filter(([k]) => theta.has(k) && only(k, train));
      for (const [k, s] of seen) {
        const y = Math.max(-3, Math.min(3, (transform(s, b.transform) - b.mean) / b.sd));
        se += (y - par[j].a - par[j].s * theta.get(k)) ** 2; n++;
      }
      for (let x = 0; x < seen.length; x++) for (let z = x + 1; z < seen.length; z++) {
        if (seen[x][1] === seen[z][1]) continue;
        pairs++;
        if ((seen[x][1] > seen[z][1]) === (theta.get(seen[x][0]) > theta.get(seen[z][0]))) right++;
      }
    });
  }
  return { error: Math.sqrt(se / n), pairs: right / pairs, n };
}
