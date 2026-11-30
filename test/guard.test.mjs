import test from 'node:test';
import assert from 'node:assert/strict';
import { problems } from '../scripts/lib/guard.mjs';
import { assignSlugs, slugify } from '../scripts/lib/slugs.mjs';

const board = (n, f = i => i) => ({ method: 1, benchmarks: Array(40).fill({}), models: Array.from({ length: n }, (_, i) => ({ key: 'm' + f(i), name: 'M' + f(i), rank: i + 1, score: 100 - i })) });

test('a normal day passes', () => {
  assert.deepEqual(problems(board(100), board(102)), []);
});
test('lost models, lost benchmarks and a scrambled order are caught', () => {
  assert.ok(problems(board(100), board(60)).length);
  assert.ok(problems(board(100), { ...board(100), benchmarks: Array(20).fill({}) }).length);
  assert.ok(problems(board(100), board(100, i => 99 - i)).length);
  assert.ok(problems(board(100), board(100, i => i + 10)).length);
});
test('added junk is caught, overall and in one benchmark', () => {
  assert.ok(problems(board(217), board(517)).length);
  const one = n => ({ ...board(100), benchmarks: [{ id: 'x', name: 'X', models: n }] });
  assert.ok(problems(one(100), one(300)).length);
  assert.ok(problems(one(100), one(40)).length);
  assert.deepEqual(problems(one(9), one(20)), []);
  assert.deepEqual(problems(one(100), one(110)), []);
});
test('a scoring change is not judged on order', () => {
  assert.deepEqual(problems(board(100), { ...board(100, i => 99 - i), method: 2 }), []);
});
test('addresses are unique, kept, and dated', () => {
  const a = assignSlugs({}, [{ key: 'a', name: 'GPT-4o', results: {} }, { key: 'b', name: 'GPT 4o', results: {} }], '2026-01-01');
  assert.equal(a.a.slug, 'gpt-4o');
  assert.equal(a.b.slug, 'gpt-4o-2');
  const b = assignSlugs(a, [{ key: 'a', name: 'GPT-4o (renamed)', results: {} }, { key: 'b', name: 'GPT 4o', results: {} }], '2026-01-02');
  assert.equal(b.a.slug, 'gpt-4o');
  assert.equal(b.a.changed, '2026-01-02');
  assert.equal(b.b.changed, '2026-01-01');
  assert.equal(slugify('Command R+'), 'command-r-plus');
});
