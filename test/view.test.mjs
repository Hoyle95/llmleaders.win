import test from 'node:test';
import assert from 'node:assert/strict';
import { buildView } from '../scripts/lib/view.mjs';
import { prepare, rankRanges } from '../scripts/lib/rank.mjs';

const model = (key, rank, score, input, output, extra) => ({ key, slug: key, name: key, rank, score, input, output, cats: {}, catN: {}, date: null, ...extra });
const data = models => ({ generated: '2026-12-10T05:00:00.000Z', method: 2, models });

test('best value: nothing cheaper or equal scores higher', () => {
  const v = buildView(data([model('top', 1, 100, 10, 10), model('mid', 2, 80, 2, 2), model('tie', 3, 70, 2, 2), model('bad', 4, 60, 5, 5), model('low', 5, 40, 1, 1), model('none', 6, 30, null, null)]), []);
  assert.deepEqual(v.frontier.map(m => m.key), ['low', 'mid', 'top']);
  assert.equal(v.priced.length, 5);
});

test('movement uses the snapshot nearest a week ago, and only the same method', () => {
  const snap = (date, method, ranks) => ({ date, method, ranks });
  const models = [model('a', 1, 100), model('b', 2, 90), model('c', 3, 80)];
  const v = buildView(data(models), [
    snap('2026-12-03', 2, { a: [2, 0], b: [1, 0] }),
    snap('2026-12-09', 2, { a: [1, 0], b: [2, 0], c: [3, 0] }),
    snap('2026-12-02', 1, { a: [9, 0], b: [9, 0], c: [9, 0] }),
  ]);
  assert.equal(v.base.date, '2026-12-03');
  assert.deepEqual(models.map(m => m.move), [1, -1, null]);
  assert.equal(models[2].added, true);
  assert.deepEqual(models[0].history.map(h => h[0]), ['2026-12-03', '2026-12-09']);
});

test('a new model at the top does not make the others look like they fell', () => {
  const models = [model('new', 1, 100), model('a', 2, 90), model('c', 3, 80), model('b', 4, 70)];
  buildView(data(models), [{ date: '2026-12-03', method: 2, ranks: { a: [1, 0], b: [2, 0], c: [3, 0], gone: [4, 0] } }]);
  assert.deepEqual(models.map(m => m.move), [null, 0, 1, -1]);
});

test('category lists leave out models with too few results', () => {
  const v = buildView(data([model('a', 1, 100, 1, 1, { cats: { coding: 99 }, catN: { coding: 1 } }), model('b', 2, 90, 1, 1, { cats: { coding: 80 }, catN: { coding: 5 } })]), []);
  assert.deepEqual(v.category.coding.map(m => m.key), ['b']);
});

test('rank ranges: narrow when benchmarks agree, wide when they do not', () => {
  const keys = Array.from({ length: 10 }, (_, i) => 'm' + i);
  const bench = (id, f) => ({ id, category: 'c' + (id % 2), transform: 'linear', scores: new Map(keys.map((k, i) => [k, f(i)])) });
  const agree = rankRanges(prepare([1, 2, 3, 4, 5, 6].map(id => bench(id, i => 100 - i * 5))), keys, 60);
  assert.deepEqual(agree.get('m0'), [1, 1]);
  assert.deepEqual(agree.get('m9'), [10, 10]);
  const clash = rankRanges(prepare([1, 2, 3, 4, 5, 6].map(id => bench(id, i => ((i * 7 + id * 13) % 10) * 5))), keys, 60);
  assert.ok(keys.some(k => clash.get(k)[1] - clash.get(k)[0] >= 4));
});
