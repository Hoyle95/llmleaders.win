import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMathArena, parseLiveBench } from '../scripts/lib/sources.mjs';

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
