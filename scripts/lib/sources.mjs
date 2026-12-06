import { get, parseCSV, unzip, num } from './util.mjs';

// Each source returns { asOf, warnings, benchmarks: [{id, name, category, transform, unit, url, rows: [{model, score}]}], ... }.
// transform: how raw scores are put on an even scale before comparing models:
//   logit  = 0-1 scores, so 0.95 -> 0.98 counts as a real improvement
//   log    = open-ended positive scores (minutes)
//   linear = Elo-like ratings, indices, dollars

export const CATEGORIES = {
  coding: 'Coding', agents: 'Agents & work',
  reasoning: 'Reasoning', math: 'Maths', preference: 'Preference',
};

// ---------- Epoch AI ----------

const BEST = 'Best score (across scorers)';
// [file, name, category, score column, transform, multiplier to 0-1]
const EPOCH = [
  ['gpqa_diamond', 'GPQA Diamond', 'reasoning', BEST, 'logit'],
  ['hle_external', "Humanity's Last Exam", 'reasoning', 'Accuracy', 'logit'],
  ['arc_agi_2_external', 'ARC-AGI-2', 'reasoning', 'Score', 'logit'],
  ['simplebench_external', 'SimpleBench', 'reasoning', 'Score (AVG@5)', 'logit'],
  ['simpleqa_verified', 'SimpleQA Verified', 'reasoning', BEST, 'logit'],
  ['critpt_external', 'CritPt (physics)', 'reasoning', 'Accuracy', 'logit'],
  ['mystery_game_puzzles', 'Mystery Game Puzzles', 'reasoning', BEST, 'logit'],
  ['chess_puzzles', 'Chess Puzzles', 'reasoning', BEST, 'logit'],
  ['dtbench_external', 'DTBench', 'reasoning', 'Accuracy', 'logit'],
  ['lmca_external', 'LMCA', 'reasoning', 'Score', 'logit', 0.01],
  ['frontiermath_tiers_1_3_v2', 'FrontierMath Tiers 1-3', 'math', BEST, 'logit'],
  ['frontiermath_tier_4_v2', 'FrontierMath Tier 4', 'math', BEST, 'logit'],
  ['proofbench_external', 'ProofBench', 'math', 'Accuracy', 'logit'],
  ['deepswe_external', 'DeepSWE', 'coding', 'Pass@1', 'logit'],
  ['frontiercode_external', 'FrontierCode', 'coding', 'Main score', 'logit'],
  ['frontierswe_external', 'FrontierSWE', 'coding', 'Score', 'logit'],
  ['cursorbench_external', 'CursorBench', 'coding', 'Score', 'logit'],
  ['terminalbench_external', 'Terminal-Bench', 'coding', 'Accuracy mean', 'logit'],
  ['weirdml_v3_external', 'WeirdML v3', 'coding', 'Max performance', 'logit'],
  ['mirrorcode', 'MirrorCode', 'coding', BEST, 'logit'],
  ['scicode_external', 'SciCode', 'coding', 'Score', 'logit'],
  ['gbaeval_external', 'GBAEval', 'coding', 'Overall score', 'logit'],
  ['ale_bench_external', 'ALE-Bench', 'coding', 'Performance', 'linear'],
  ['swe_bench_verified', 'SWE-bench Verified', 'coding', BEST, 'logit'],
  ['apex_agents_external', 'APEX-Agents', 'agents', 'Pass@1 score', 'logit'],
  ['osworld_2_external', 'OSWorld 2.0', 'agents', 'Binary accuracy', 'logit'],
  ['rli_external', 'Remote Labor Index', 'agents', 'Score', 'logit'],
  ['posttrainbench_external', 'PostTrainBench', 'agents', 'Average (%)', 'logit'],
  ['gdp_pdf_external', 'GDP.pdf', 'agents', 'GDP.pdf score', 'logit'],
  ['vending_bench_2_external', 'Vending-Bench 2', 'agents', 'Score', 'linear'],
  ['metr_time_horizons_external', 'METR Time Horizon', 'agents', 'Time horizon', 'log'],
];

async function epoch() {
  const zip = unzip(Buffer.from(await (await get('https://epoch.ai/data/benchmark_data.zip')).arrayBuffer()));
  const csv = f => { const b = zip.get(f); return b && parseCSV(b.toString('utf8')); };
  const warnings = [], benchmarks = [];
  for (const [file, name, category, column, transform, mult = 1] of EPOCH) {
    const data = csv(`${file}.csv`);
    if (!data?.length || !(column in data[0])) { warnings.push(`${name}: file or column "${column}" missing`); continue; }
    const rows = data.map(r => ({ model: r['Model version'], score: num(r[column]) }))
      .filter(r => r.model && r.score != null).map(r => ({ ...r, score: r.score * mult }));
    if (transform === 'logit' && rows.some(r => r.score > 1.001 || r.score < -0.001)) { warnings.push(`${name}: scores are not on a 0-1 scale`); continue; }
    benchmarks.push({
      id: `epoch:${file}`, name, category, transform, rows,
      unit: transform === 'logit' ? '%' : file.startsWith('metr') ? 'min' : file.startsWith('vending') ? '$' : '',
      url: 'https://epoch.ai/benchmarks',
    });
  }
  const groups = new Map();
  for (const r of csv('model_metadata.csv') || []) {
    if (!r.model_group) continue;
    const g = groups.get(r.model_group) || { name: r.model_group, versions: [] };
    g.versions.push(r.model_version);
    g.date ||= r.date; g.org ||= r.organization; g.access ||= r.accessibility;
    groups.set(r.model_group, g);
  }
  if (!groups.size) throw new Error('model_metadata.csv is missing or empty');
  const reference = (csv('epoch_capabilities_index/eci_scores.csv') || [])
    .map(r => ({ model: r.Model, score: num(r.eci) })).filter(r => r.model && r.score != null);
  // There's no publication date, so the newest model listed shows whether Epoch is still adding to it.
  const today = new Date().toISOString().slice(0, 10);
  const newest = [...groups.values()].map(g => g.date).filter(d => d && d <= today).sort().at(-1) || null;
  return { asOf: null, newest, benchmarks, models: [...groups.values()], reference, warnings };
}

// ---------- Arena (LMArena) ----------

const ARENA = [
  ['text_style_control', 'Arena: Text', 'preference', 'rating', 'Elo'],
  ['vision_style_control', 'Arena: Vision', 'preference', 'rating', 'Elo'],
  ['document_style_control', 'Arena: Documents', 'preference', 'rating', 'Elo'],
  ['webdev', 'Arena: WebDev', 'coding', 'rating', 'Elo'],
  ['agent', 'Arena: Agent', 'agents', 'score', ''],
];

async function arena() {
  const benchmarks = [], warnings = [];
  let asOf = '';
  for (const [config, name, category, column, unit] of ARENA) {
    try {
      const rows = [];
      // "overall" rows come first in the split, so stop at the first other category.
      paging: for (let offset = 0; offset < 2000; offset += 100) {
        const page = await (await get(`https://datasets-server.huggingface.co/rows?dataset=lmarena-ai%2Fleaderboard-dataset&config=${config}&split=latest&offset=${offset}&length=100`)).json();
        for (const { row } of page.rows) {
          if (row.category !== 'overall') break paging;
          rows.push(row);
          if (row.leaderboard_publish_date > asOf) asOf = row.leaderboard_publish_date;
        }
        if (page.rows.length < 100) break;
      }
      if (!rows.length) throw new Error('no "overall" rows');
      benchmarks.push({
        id: `arena:${config}`, name, category, unit, transform: 'linear', url: 'https://arena.ai/leaderboard', family: 'arena',
        rows: rows.filter(r => Number.isFinite(r[column])).map(r => ({ model: r.model_name, score: r[column], license: r.license })),
      });
    } catch (e) { warnings.push(`${name}: ${e.message}`); }
  }
  if (!benchmarks.length) throw new Error(warnings.join('; '));
  return { asOf, benchmarks, warnings };
}

// ---------- LiveBench ----------

const LIVEBENCH = {
  long_agentic: ['Long Agentic', 'agents'], browser: ['Browser', 'agents'], research: ['Research', 'agents'],
  reasoning: ['Reasoning', 'reasoning'], data_analysis: ['Data Analysis', 'reasoning'],
  coding: ['Coding', 'coding'], design: ['Design', 'coding'],
};

async function livebench() {
  const base = 'https://livebench.ai';
  // The site has no index file; the release list is only in its script bundle.
  const bundle = (await (await get(`${base}/`)).text()).match(/static\/js\/main[^"']*\.js/)?.[0];
  if (!bundle) throw new Error('script bundle not found (site layout changed?)');
  const js = await (await get(`${base}/${bundle}`)).text();
  const release = [...js.matchAll(/\[((?:"20\d{6}",?)+)\]/g)].flatMap(m => m[1].match(/20\d{6}/g)).sort().at(-1);
  if (!release) throw new Error('release list not found (site layout changed?)');
  const { benchmarks, warnings } = parseLiveBench(await (await get(`${base}/data/${release}/table.csv`)).text());
  return { asOf: release.replace(/(....)(..)(..)/, '$1-$2-$3'), benchmarks, warnings };
}

// A suite that is missing or empty is warned about by name, so update.mjs keeps the cached copy of it.
export function parseLiveBench(csv) {
  const data = parseCSV(csv), base = 'https://livebench.ai';
  if (!data[0]?.model) throw new Error('unexpected table format');
  const benchmarks = [], warnings = [];
  for (const [c, [name, category]] of Object.entries(LIVEBENCH)) {
    const full = `LiveBench: ${name}`;
    if (!(c in data[0])) { warnings.push(`${full}: column missing`); continue; }
    const rows = data.map(r => ({ model: r.model, score: num(r[c]) })).filter(r => r.score != null).map(r => ({ ...r, score: r.score / 100 }));
    if (!rows.length) { warnings.push(`${full}: no scores`); continue; }
    benchmarks.push({ id: `livebench:${c}`, name: full, category, unit: '%', transform: 'logit', url: base, family: 'livebench', rows });
  }
  if (!benchmarks.length) throw new Error('no known LiveBench columns');
  const unknown = Object.keys(data[0]).filter(c => c !== 'model' && !LIVEBENCH[c]);
  if (unknown.length) warnings.push(`unused columns: ${unknown}`);
  return { benchmarks, warnings };
}

// ---------- MathArena (ETH Zurich and INSAIT) ----------
// New competitions and recent arXiv papers, so models are unlikely to have seen the problems. Each summary
// table is HTML inside JSON. Only measured results are used: cells marked data-predicted="yes" are
// MathArena's own estimates for models that didn't take the test.

const MATHARENA = [
  ['overall--final_answer_comps', 'MathArena: Competitions'],
  ['overall--arxivmath', 'MathArena: ArXivMath'],
];

const entities = s => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]);

export function parseMathArena(html) {
  const rows = [];
  for (const tr of html.replace(/\s+/g, ' ').split('<tr class="model-row"').slice(1).map(s => s.split('</tr>')[0])) {
    const name = tr.match(/class="model-link"[^>]*>([^<]*)/)?.[1].trim();
    const cell = tr.match(/metric-bar-cell--accuracy[^>]*data-predicted="no"[^>]*>(.*?)<\/td>/)?.[1];
    const acc = cell?.match(/<span>([\d.]+)%<\/span>/)?.[1];
    if (name && acc != null) rows.push({ model: entities(name), score: num(acc) / 100 });
  }
  return rows;
}

async function matharena() {
  const benchmarks = [], warnings = [];
  for (const [id, name] of MATHARENA) {
    try {
      const { table } = await (await get(`https://matharena.ai/competition_tables/${id}`)).json();
      const rows = parseMathArena(table || '');
      if (!rows.length) throw new Error('no results in the table (site layout changed?)');
      benchmarks.push({ id: `matharena:${id.split('--')[1]}`, name, category: 'math', unit: '%', transform: 'logit', url: 'https://matharena.ai', family: 'matharena', rows });
    } catch (e) { warnings.push(`${name}: ${e.message}`); }
  }
  if (!benchmarks.length) throw new Error(warnings.join('; '));
  return { asOf: null, benchmarks, warnings };
}

// ---------- OpenRouter (Artificial Analysis, Design Arena, prices) ----------

async function openrouter() {
  const all = (await (await get('https://openrouter.ai/api/v1/models')).json()).data
    .filter(m => !m.id.includes(':') && !m.id.startsWith('openrouter/'));
  const model = m => m.name.replace(/^[^:]+:\s*/, '');
  const aa = [], design = [];
  for (const m of all) {
    const index = m.benchmarks?.artificial_analysis?.intelligence_index;
    if (Number.isFinite(index)) aa.push({ model: model(m), score: index });
    const elos = (m.benchmarks?.design_arena || []).filter(x => x.arena === 'models' && Number.isFinite(x.elo));
    if (elos.length >= 6) design.push({ model: model(m), score: elos.reduce((s, x) => s + x.elo, 0) / elos.length });
  }
  if (!aa.length && !design.length) throw new Error('no benchmark fields in the response');
  const perM = v => { const n = num(v); return n == null || n < 0 ? null : +(n * 1e6).toFixed(4); };
  return {
    asOf: null, warnings: [],
    newest: all.map(m => m.created).filter(Number.isFinite).map(s => new Date(s * 1000).toISOString().slice(0, 10)).sort().at(-1) || null,
    // A combined index built partly from benchmarks scored here, so it's shown but not scored.
    reference: aa,
    benchmarks: [
      { id: 'designarena:models', name: 'Design Arena (mean)', category: 'preference', unit: 'Elo', transform: 'linear', url: 'https://www.designarena.ai', rows: design },
    ],
    info: all.map(m => ({
      model: model(m), org: m.name.match(/^([^:]+):/)?.[1] || null, url: `https://openrouter.ai/${m.id}`, context: m.context_length || null,
      input: perM(m.pricing?.prompt), output: perM(m.pricing?.completion),
    })),
  };
}

export const SOURCES = [
  { id: 'epoch', name: 'Epoch AI', url: 'https://epoch.ai/benchmarks', note: 'CC BY 4.0', load: epoch },
  { id: 'arena', name: 'Arena (LMArena)', url: 'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset', note: 'official dataset', load: arena },
  { id: 'livebench', name: 'LiveBench', url: 'https://livebench.ai', note: 'read from the site', load: livebench },
  { id: 'matharena', name: 'MathArena', url: 'https://matharena.ai', note: 'ETH Zurich and INSAIT', load: matharena },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai', note: 'Artificial Analysis, Design Arena, prices', load: openrouter },
];
