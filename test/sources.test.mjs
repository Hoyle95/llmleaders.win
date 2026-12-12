import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMathArena, parseLiveBench, parseVals, parseEpoch, valsName } from '../scripts/lib/sources.mjs';

// Shaped like MathArena's summary table: a measured result, a model with no result, one of MathArena's
// own estimates (not measured, so left out), and a name with a warning and an entity in it.
const row = (name, cell) => `<tr class="model-row" data-config="x/y">
  <td class="rank">1</td>
  <td class="model-name"> <a class="model-link" href="/models/x"> ${name} </a> </td>
  <td class="left-row">Lab</td>
  ${cell}
  <td class="right-row metric-bar-cell metric-bar-cell--cost" style="--bar-width: 1%;"> <span class="metric-bar-value">$0.59</span> </td>
</tr>`;
const measured = v => `<td class="right-row metric-bar-cell metric-bar-cell--accuracy " style="--bar-width: ${v}%;" data-predicted="no"> <span class="metric-bar-value"> <span>${v}%</span> <span class="small-ci">± 2.55%</span> </span> </td>`;
const html = `<table><tbody>
${row('GPT-6.2 Sol (max)', measured('97.37'))}
${row('Old Model', '<td class="right-row metric-bar-cell metric-bar-cell--accuracy " style="--bar-width: 0.00%;" data-predicted="no"> N/A </td>')}
${row('Guessed Model', '<td class="right-row metric-bar-cell metric-bar-cell--accuracy predicted-accuracy-cell" style="--bar-width: 50%;" data-predicted="yes"> <span class="metric-bar-value"> <span>50.00%</span> </span> </td>')}
${row('Q&amp;A Model <span class="contamination-warning" title="x">⚠️</span>', measured('12.5'))}
</tbody></table>`;

test('MathArena: only measured results, with clean names', () => {
  assert.deepEqual(parseMathArena(html), [{ model: 'GPT-6.2 Sol (max)', score: 0.9737 }, { model: 'Q&A Model', score: 0.125 }]);
});

test('LiveBench: a missing or empty suite is warned about by name', () => {
  const all = 'model,long_agentic,browser,research,reasoning,data_analysis,coding,design\nm1,10,20,30,40,50,60,70\nm2,11,21,31,41,51,61,71\n';
  const ok = parseLiveBench(all);
  assert.equal(ok.benchmarks.length, 7);
  assert.deepEqual(ok.warnings, []);
  assert.deepEqual(ok.benchmarks.find(b => b.id === 'livebench:coding').rows, [{ model: 'm1', score: 0.6 }, { model: 'm2', score: 0.61 }]);

  const part = parseLiveBench('model,reasoning,coding,design,extra\nm1,40,60,\nm2,41,61,\n');
  assert.deepEqual(part.benchmarks.map(b => b.id), ['livebench:reasoning', 'livebench:coding']);
  // update.mjs keeps the cached copy of a benchmark when a warning starts with its name and a colon.
  for (const n of ['Long Agentic', 'Browser', 'Research', 'Data Analysis', 'Design'])
    assert.ok(part.warnings.some(w => w.startsWith(`LiveBench: ${n}:`)), n);
  assert.ok(part.warnings.includes('unused columns: extra'));
});

// Shaped like a Vals AI data file.
const valsFile = (meta, overall) => ({
  metadata: { benchmark: 'Tax Test', slug: 'tax_test', family: 'tax_test', version: '1.1', updated: '2099-01-01', industry: 'finance', description: 'A test.', ...meta },
  tasks: { overall: Object.fromEntries(Object.entries(overall).map(([k, accuracy]) => [k, { accuracy }])) },
});

test('Vals: scores become 0-1, and rows for products, search tools and decision models are left out', () => {
  const { benchmark } = parseVals(valsFile({}, {
    'openai/gpt-6.2-sol': 81.5, 'anthropic/claude-opus-5-5-claude-code': 90, 'openai/gpt-5.6-sol-exa': 70, 'decision/gpt-6-luna': 99,
    'together/meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo': 40, 'fireworks/deepseek-v3p2-thinking': 60,
  }));
  assert.deepEqual(benchmark.rows, [{ model: 'gpt-6.2-sol', score: 0.815 }, { model: 'Llama-3.1-70B-Instruct', score: 0.4 }, { model: 'deepseek-v3.2-thinking', score: 0.6 }]);
  assert.equal(benchmark.category, 'work');
  assert.equal(benchmark.family, 'vals');
  assert.deepEqual(benchmark.series, ['vals:tax_test', 1.01]);
  assert.equal(valsName('anthropic/claude-fable-5-2'), 'claude-fable-5-2');
});

test('Vals: the rules for what is scored come from the feed', () => {
  const one = { 'openai/gpt-6.2-sol': 50 };
  assert.equal(parseVals(valsFile({ archived: true }, one)).skip, 'archived by Vals');
  assert.match(parseVals(valsFile({ industry: 'beta' }, one)).skip, /not scored/);
  assert.match(parseVals(valsFile({ industry: 'voice' }, one)).skip, /not scored/);
  assert.match(parseVals(valsFile({ updated: '2020-01-01' }, one)).skip, /not updated since 2020-01-01/);
  assert.match(parseVals(valsFile({}, { 'anthropic/claude-opus-5-5-medium-pi': 50 })).skip, /other products/);
  assert.equal(parseVals({}).skip, 'unexpected format');
  // A combined index is never a benchmark; the main one is kept for comparison only.
  const index = parseVals(valsFile({ industry: 'index', slug: 'vals_index' }, one));
  assert.equal(index.benchmark, undefined);
  assert.deepEqual(index.reference, [{ model: 'gpt-6.2-sol', score: 50 }]);
  // The same test from two sources shares a series with the other source.
  assert.deepEqual(parseVals(valsFile({ family: 'gpqa', industry: 'academic' }, one)).benchmark.series, ['gpqa', 1]);
});

test('Epoch: old and replaced benchmarks are left out by rule, and new ones are reported', () => {
  const csv = rows => Buffer.from(rows.join('\n') + '\n');
  const scores = (col, date) => csv([`Model version,${col},Release date`, ...Array.from({ length: 9 }, (_, i) => `model-${i},0.${i + 1},${date}`)]);
  const files = new Map([
    ['model_metadata.csv', csv(['model_group,model_version,date,organization,accessibility', 'Model 0,model-0b,2026-03-01,Lab,API access', 'Model 0,model-0,2026-01-01,Lab,API access'])],
    ['benchmark_metadata.csv', csv(['source_file,superseded_by', 'chess_puzzles.csv,chess_puzzles_2'])],
    ['hle_external.csv', scores('Accuracy', '2026-06-01')],
    ['dtbench_external.csv', scores('Accuracy', '2020-06-01')],
    ['chess_puzzles.csv', scores('Best score (across scorers)', '2026-06-01')],
    ['brand_new_bench.csv', scores('Score', '2026-06-01')],
    ['stale_new_bench.csv', scores('Score', '2020-06-01')],
    ['live_bench_external.csv', scores('Score', '2026-06-01')],
  ]);
  const e = parseEpoch(files, '2025-12-01');
  assert.deepEqual(e.benchmarks.map(b => b.id), ['epoch:hle_external']);
  assert.equal(e.benchmarks[0].newest, '2026-06-01');
  assert.deepEqual(e.retired.map(r => r.name), ['Chess Puzzles', 'DTBench']);
  assert.match(e.retired[0].why, /replaced by chess_puzzles_2/);
  assert.match(e.retired[1].why, /no new model tested since 2020-06-01/);
  assert.deepEqual(e.todo, ['new benchmark "brand_new_bench" is not set up yet']);
  // The release date is the earliest version's, whatever order the rows come in.
  assert.equal(e.models[0].date, '2026-01-01');
});
