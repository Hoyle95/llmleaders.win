// npm run validate: does the scoring predict results it has not seen?
//
// Hides 15% of the ranked models' results, fits the rest and predicts the hidden ones, five times over.
// "error" is how far the predictions are off, in standard deviations of a benchmark (lower is better).
// "pairs" is how often the model given the higher ability really did better on a hidden test.
// Run it before changing LAMBDA, the weights or the transforms in lib/rank.mjs, and keep what predicts best.
// Uses the sources as last fetched (data/cache), so nothing is downloaded.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SOURCES } from './lib/sources.mjs';
import { merge } from './lib/merge.mjs';
import { prepare, fit, whoIsRanked, agreement, spearman, heldOut as hidden } from './lib/rank.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = process.argv[2];
const sources = snapshot ? JSON.parse(await readFile(snapshot, 'utf8')) : Object.fromEntries(await Promise.all(SOURCES.map(async s =>
  [s.id, await readFile(path.join(ROOT, 'data', 'cache', `${s.id}.json`), 'utf8').then(t => JSON.parse(t).data).catch(() => null)])));
const { benchmarks, eci, aa, vals } = merge(sources, 8), all = benchmarks;
const { eligible } = whoIsRanked(benchmarks, { minBenchmarks: 4, minCategories: 2, maxPerFamily: 2 });
console.log(`${benchmarks.length} benchmarks, ${eligible.length} ranked models, ${benchmarks.reduce((s, b) => s + b.scores.size, 0)} results\n`);

const full = prepare(benchmarks), agree = agreement(full);

const heldOut = ({ gate, ...opts }, only) => hidden(gate == null ? all : all.filter(b => !(agree.get(b.id) < gate)), eligible, opts, only);
// Models with few results are where the pull to the average matters.
const few = (k, train) => train.filter(b => b.scores.has(k)).length <= 8;

const variants = [
  ['as the site scores', {}],
  ...[0.1, 0.25, 0.5, 1, 1.5, 2, 3, 5].map(lambda => [`pull to average ${lambda}`, { lambda }]),
  ['human preference counted too', { shownOnly: new Set() }],
  ['every benchmark equal', { weights: 'equal' }],
  ...[0.5, 1, 2].map(lambda => [`every benchmark equal, pull ${lambda}`, { weights: 'equal', lambda }]),
  // Leaving out benchmarks that disagree with all the others. Their hidden results are left out of the test
  // too, so compare the right-hand columns with care.
  ...[0.2, 0.4, 0.6].map(gate => [`without benchmarks agreeing under ${gate}`, { gate }]),
];
console.log(`${'variant'.padEnd(36)} error  pairs   | models with 8 or fewer results`);
for (const [name, opts] of variants) {
  const all = heldOut(opts), f = heldOut(opts, few);
  console.log(`${name.padEnd(36)} ${all.error.toFixed(4)} ${(100 * all.pairs).toFixed(2)}%  | ${f.error.toFixed(4)} ${(100 * f.pairs).toFixed(2)}%  (${f.n} results)`);
}

const prepared = full, { theta } = fit(prepared);
const versus = (name, ref) => {
  const p = eligible.filter(k => ref.has(k)).map(k => [theta.get(k), ref.get(k)]);
  if (p.length > 5) console.log(`rank correlation with ${name}: ${spearman(p).toFixed(3)} over ${p.length} models`);
};
console.log();
versus("Epoch's ECI", eci); versus('the Artificial Analysis Index', aa); versus('the Vals Index', vals);

console.log('\nAgreement of each benchmark with the ranking made from all the others (lowest first):');
for (const b of [...benchmarks].sort((x, y) => agree.get(x.id) - agree.get(y.id))) console.log(`${String(agree.get(b.id)).padStart(6)}  ${String(b.scores.size).padStart(4)} models  ${b.category.padEnd(10)} ${b.name}`);
