import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, fit } from '../scripts/lib/rank.mjs';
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
