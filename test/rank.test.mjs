import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, fit, whoIsRanked, agreement, spearman } from '../scripts/lib/rank.mjs';
import { parseCSV } from '../scripts/lib/util.mjs';

const bench = (id, category, o) => ({ id, category, transform: 'linear', scores: new Map(Object.entries(o)) });

test('a strong model on hard tests beats a weak model on easy tests', () => {
  // w1-w4 took only the easy tests, s1-s4 only the hard ones; m1-m4 took both.
  const easy = { w1: 90, w2: 85, w3: 80, w4: 75, m1: 99, m2: 98, m3: 97, m4: 96 };
  const hard = { m1: 20, m2: 18, m3: 16, m4: 14, s1: 60, s2: 55, s3: 50, s4: 45 };
  const { theta } = fit(prepare([bench('e1', 'a', easy), bench('e2', 'b', easy), bench('h1', 'a', hard), bench('h2', 'b', hard)]));
  for (const w of ['w1', 'w2', 'w3', 'w4']) for (const s of ['s1', 's2', 's3', 's4']) assert.ok(theta.get(s) > theta.get(w), `${s} > ${w}`);
});

test('CSV with quoted commas, quotes and newlines', () => {
  assert.deepEqual(parseCSV('a,b\r\n"x, ""y""","line\nbreak"\n'), [{ a: 'x, "y"', b: 'line\nbreak' }]);
});

test('every category gets the same total weight', () => {
  const s = { a: 1, b: 2, c: 3 };
  const p = prepare([bench('x1', 'x', s), bench('x2', 'x', s), bench('x3', 'x', s), bench('x4', 'x', s), bench('y1', 'y', s)]);
  const total = c => p.filter(b => b.category === c).reduce((t, b) => t + b.w, 0);
  assert.ok(Math.abs(total('x') - total('y')) < 1e-9);
  // The average benchmark has weight 1, so the pull towards the average is counted in results.
  assert.ok(Math.abs(total('x') + total('y') - 5) < 1e-9);
});

test('agreement: a benchmark in the same order as the others scores high, a reversed one low', () => {
  const up = Object.fromEntries([...'abcdefgh'].map((k, i) => [k, i])), down = Object.fromEntries([...'abcdefgh'].map((k, i) => [k, -i]));
  const a = agreement(prepare([bench('u1', 'x', up), bench('u2', 'x', up), bench('u3', 'y', up), bench('d', 'y', down)]));
  assert.equal(a.get('u1'), 1);
  assert.equal(a.get('d'), -1);
  assert.equal(spearman([[1, 1], [2, 2], [3, 2], [4, 9]]) > 0.9, true);
});

test('no model is ranked on one source alone', () => {
  const one = { solo: 1, both: 1 };
  const suite = (id, category) => ({ ...bench(id, category, one), family: 'suite' });
  const other = (id, category) => bench(id, category, { both: 1 });
  const { eligible, count } = whoIsRanked([suite('s1', 'a'), suite('s2', 'a'), suite('s3', 'b'), suite('s4', 'b'), suite('s5', 'b'), other('o1', 'a'), other('o2', 'b')], { minBenchmarks: 4, minCategories: 2, maxPerFamily: 2 });
  assert.deepEqual(eligible, ['both']);
  assert.equal(count.get('solo').n, 5);
});
