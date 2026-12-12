import test from 'node:test';
import assert from 'node:assert/strict';
import { merge } from '../scripts/lib/merge.mjs';

const bench = (id, rows) => ({ id, name: id, category: 'coding', transform: 'linear', rows: Object.entries(rows).map(([model, score]) => ({ model, score })) });
const run = () => merge({
  epoch: {
    models: [
      { name: 'Claude Opus 5.5', org: 'Anthropic', date: '2026-09-22', access: 'API access', versions: ['claude-opus-5-5_high', 'claude-opus-5-5_max'] },
      { name: 'o1', org: 'OpenAI', date: '2024-12-17', access: 'API access', versions: ['o1-2024-12-17'] },
      { name: 'o1-preview', org: 'OpenAI', date: '2024-09-12', access: 'API access', versions: ['o1-preview-2024-09-12'] },
      { name: 'DeepSeek-V4-Pro', org: 'DeepSeek', date: '2026-04-23', access: 'Open weights (unrestricted)', versions: ['deepseek-v4-pro'] },
      { name: 'DeepSeek V4 Pro 0813', org: 'DeepSeek', date: '2026-08-13', access: 'Open weights (unrestricted)', versions: ['deepseek-v4-pro-0813'] },
      { name: 'Qwen3.8-Max', org: 'Alibaba,Other Lab', date: '2026-08-02', access: 'API access', versions: ['qwen3.8-max'] },
    ],
    reference: [{ model: 'Claude Opus 5.5', score: 168 }],
    benchmarks: [bench('e1', { 'claude-opus-5-5_high': 0.7, 'claude-opus-5-5_max': 0.8, 'o1-2024-12-17_high': 0.3, 'o1-preview-2024-09-12': 0.2, 'deepseek-v4-pro_max': 0.5, 'deepseek-v4-pro-0813_max': 0.6, 'qwen3.8-max': 0.55 })],
  },
  arena: { benchmarks: [bench('a1', { 'Claude Opus 5.5 (Max)': 1500, 'Claude Opus 5.5 (High)': 1510, 'DeepSeek-V4-Pro (High, 20260813)': 1400, 'DeepSeek-V4-Pro Preview (High)': 1300, 'Qwen3.8-Max': 1450, 'New Lab Model 1': 1200 })] },
  livebench: { benchmarks: [bench('l1', { 'claude-opus-5.5': 0.9, 'qwen3.8-max': 0.8, 'new-lab-model-1': 0.1 })] },
  openrouter: {
    info: [{ model: 'Claude Opus 5.5', org: 'Anthropic', url: 'https://openrouter.ai/x', context: 1000000, input: 4, output: 20 }, { model: 'New Lab Model 1', org: 'New Lab', url: 'https://openrouter.ai/y', context: 1000, input: 1, output: 2 }],
    reference: [{ model: 'Claude Opus 5.5', score: 59.1 }],
    benchmarks: [],
  },
}, 1);

test('all spellings of a model land on one row, with its best result', () => {
  const { models, benchmarks } = run(), [e1, a1, l1] = benchmarks;
  const key = [...models.values()].find(m => m.name === 'Claude Opus 5.5').key;
  assert.equal(e1.scores.get(key), 0.8);
  assert.equal(a1.scores.get(key), 1510);
  assert.equal(l1.scores.get(key), 0.9);
  assert.equal(models.get(key).input, 4);
  assert.equal(models.get(key).open, false);
});

test('separate releases stay separate', () => {
  const { models, benchmarks } = run(), [e1, a1] = benchmarks;
  const key = n => [...models.values()].find(m => m.name === n).key;
  assert.equal(new Set(['o1', 'o1-preview', 'DeepSeek-V4-Pro', 'DeepSeek V4 Pro 0813'].map(key)).size, 4);
  assert.equal(e1.scores.get(key('o1')), 0.3);
  assert.equal(e1.scores.get(key('o1-preview')), 0.2);
  assert.equal(a1.scores.get(key('DeepSeek V4 Pro 0813')), 1400);
  assert.equal(a1.scores.get(key('DeepSeek-V4-Pro')), 1300);
});

test('no duplicate rows, and nothing without a name', () => {
  const { models } = run(), names = [...models.values()].map(m => m.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(names.length, 7);
  assert.ok(names.every(Boolean));
});

test('a model Epoch does not know still joins up across sources', () => {
  const { models, benchmarks } = run(), m = [...models.values()].find(x => x.name === 'New Lab Model 1');
  assert.equal(benchmarks[1].scores.get(m.key), 1200);
  assert.equal(benchmarks[2].scores.get(m.key), 0.1);
  assert.equal(m.org, 'New Lab');
});

test('other combined indices are kept apart from the benchmarks', () => {
  const { models, benchmarks, eci, aa } = run(), key = [...models.values()].find(m => m.name === 'Claude Opus 5.5').key;
  assert.equal(eci.get(key), 168);
  assert.equal(aa.get(key), 59.1);
  assert.deepEqual(benchmarks.map(b => b.id), ['e1', 'a1', 'l1']);
});

test('floating-point noise does not split a tie', () => {
  const { benchmarks: [b] } = merge({ x: { benchmarks: [bench('b', { 'Model A': 0.1 + 0.2, 'Model B': 0.3 })] } }, 1);
  assert.equal(new Set(b.scores.values()).size, 1);
});

test('company names are made consistent', async () => {
  const { cleanOrg } = await import('../scripts/lib/merge.mjs');
  assert.equal(cleanOrg('Qwen'), 'Alibaba');
  assert.equal(cleanOrg('SpaceXSI'), 'xAI');
  assert.equal(cleanOrg('Alibaba,Other Lab'), 'Alibaba');
});

test('a vision model Epoch groups with the text model keeps its own price and link', () => {
  const { models } = merge({
    epoch: { models: [{ name: 'Qwen2.5-72B', org: 'Alibaba', versions: ['qwen2.5-72b-instruct', 'Qwen2.5-VL-72B-Instruct'] }], benchmarks: [] },
    openrouter: {
      // The vision model comes first, as in OpenRouter's list.
      info: [{ model: 'Qwen2.5 VL 72B Instruct', url: 'https://openrouter.ai/vl', context: 128000, input: 0.8, output: 0.8 },
        { model: 'Qwen2.5 72B Instruct', url: 'https://openrouter.ai/text', context: 32768, input: 0.36, output: 0.4 }],
      benchmarks: [],
    },
  }, 1);
  const text = [...models.values()].find(m => m.name === 'Qwen2.5-72B');
  assert.equal(text.link, 'https://openrouter.ai/text');
  assert.equal(text.input, 0.36);
  assert.equal(text.context, 32768);
});

test('a model counts only on the newest version of a test it has taken', () => {
  const v = (id, order, rows) => ({ ...bench(id, rows), series: ['test', order] });
  const { benchmarks, skipped } = merge({
    a: { benchmarks: [v('old', 1, { 'Model A': 0.9, 'Model B': 0.8, 'Model C': 0.7 }), bench('other', { 'Model A': 1 })] },
    b: { benchmarks: [v('new', 2, { 'Model A': 0.5, 'Model B': 0.4 }), v('oldest', 0.5, { 'Model A': 1, 'Model B': 1 })] },
  }, 1);
  const by = Object.fromEntries(benchmarks.map(b => [b.id, [...b.scores.keys()]]));
  assert.deepEqual(by.new, ['modela', 'modelb']);
  assert.deepEqual(by.old, ['modelc']);
  assert.deepEqual(by.other, ['modela']);
  // Nobody is left on the oldest version, so it is not scored.
  assert.equal(by.oldest, undefined);
  assert.match(skipped[0], /^oldest: only 0 models that are not counted on a newer version or another run of it \(2 are\)/);
});

test('OpenRouter fills in a missing date and whether the weights are open, but never overrides', () => {
  const { models } = merge({
    epoch: { models: [{ name: 'Known Model', org: 'Lab', date: '2026-01-01', access: 'API access', versions: [] }], benchmarks: [] },
    openrouter: {
      info: [{ model: 'Known Model', url: 'https://openrouter.ai/k', created: '2026-03-03', open: true, reads: ['image'], maxOutput: 64000 },
        { model: 'Other Model', url: 'https://openrouter.ai/o', created: '2026-05-05', open: true }],
      benchmarks: [],
    },
  }, 1);
  const known = [...models.values()].find(m => m.name === 'Known Model'), other = [...models.values()].find(m => m.name === 'Other Model');
  assert.equal(known.date, '2026-01-01');
  assert.equal(known.open, false);
  assert.deepEqual(known.reads, ['image']);
  assert.equal(known.maxOutput, 64000);
  assert.equal(other.date, '2026-05-05');
  assert.equal(other.dateListed, true);
  assert.equal(other.open, true);
});
