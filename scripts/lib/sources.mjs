import { get, parseCSV, unzip, num } from './util.mjs';

// Each source returns { asOf, warnings, benchmarks: [{id, name, category, transform, unit, url, about, rows: [{model, score}]}], ... }.
// transform: how raw scores are put on an even scale before comparing models:
//   logit  = 0-1 scores, so 0.95 -> 0.98 counts as a real improvement
//   log    = open-ended positive scores (minutes)
//   linear = Elo-like ratings, indices, dollars
// Optional on a benchmark:
//   family  tests one source runs together; they count at most twice towards being ranked (rank.mjs)
//   series  [name, order]: versions of one test, or one test run by two sources. A model counts only on the
//           newest one it has taken (merge.mjs), so nothing is counted twice.
//   newest  release date of the newest model tested, or when the source last updated it
//   key     used in warnings instead of the name, when the name isn't known until the data is read
//
// What gets scored is decided by rules, not taste (see CLAUDE.md, "What is scored"):
// measured by someone other than the model's maker, not a combined index, not replaced by a newer
// version, a result from the last 12 months, and at least 8 models.

export const CATEGORIES = {
  coding: 'Coding', agents: 'Agents', work: 'Professional work',
  reasoning: 'Reasoning', math: 'Maths', preference: 'Preference',
};

const YEAR = 365 * 864e5;
const lastYear = () => new Date(Date.now() - YEAR).toISOString().slice(0, 10);

// ---------- Epoch AI ----------

const BEST = 'Best score (across scorers)';
// [file, page on epoch.ai, name, category, score column, what it tests, { transform, mult, unit, series }]
const EPOCH = [
  ['gpqa_diamond', 'gpqa-diamond', 'GPQA Diamond', 'reasoning', BEST, 'Multiple-choice questions in biology, chemistry and physics, written by experts with PhDs.', { series: ['gpqa', 2] }],
  ['hle_external', 'hle', "Humanity's Last Exam", 'reasoning', 'Accuracy', '2,500 questions written by experts in over 100 subjects, made to sit at the edge of human knowledge.'],
  ['arc_agi_2_external', 'arc-agi-2', 'ARC-AGI-2', 'reasoning', 'Score', 'Grid puzzles where the rule has to be worked out from a few examples. Easy for people, hard for AI.', { series: ['arc-agi', 2] }],
  ['arc_agi_external', 'arc-agi', 'ARC-AGI-1', 'reasoning', 'Score', 'The first set of ARC grid puzzles: spot the pattern from a few examples.', { series: ['arc-agi', 1] }],
  ['simplebench_external', 'simplebench', 'SimpleBench', 'reasoning', 'Score (AVG@5)', 'Trick questions that need common sense about space, time and people.'],
  ['simpleqa_verified', 'simple-qa-verified', 'SimpleQA Verified', 'reasoning', BEST, '1,000 factual questions with one right answer: does the model know, or make something up?'],
  ['critpt_v2_external', 'critpt-v2', 'CritPt v2 (physics)', 'reasoning', 'Accuracy', 'Open-ended physics problems at the level of a first research project.', { series: ['critpt', 2] }],
  ['critpt_external', 'critpt', 'CritPt (physics)', 'reasoning', 'Accuracy', 'The first version of the CritPt research-level physics problems.', { series: ['critpt', 1] }],
  ['mystery_game_puzzles', 'mystery-game-puzzles', 'Mystery Game Puzzles', 'reasoning', BEST, '100 positions from a puzzle version of a well-known game, kept secret so it cannot have been memorised.'],
  ['chess_puzzles', 'chess-puzzles', 'Chess Puzzles', 'reasoning', BEST, '100 new chess puzzles, each with one best move.'],
  ['dtbench_external', 'dtbench', 'DTBench', 'reasoning', 'Accuracy', "Multiple-choice questions on decision-theory puzzles such as Newcomb's problem."],
  ['lmca_external', 'lmca', 'LMCA', 'reasoning', 'Score', 'How well a model judges the quality of arguments, compared with ratings by experts.', { mult: 0.01 }],
  ['blueprint_bench_2_external', 'blueprint-bench-2', 'Blueprint-Bench 2', 'reasoning', 'Score', 'Turning photos of a flat into a floor plan: a test of spatial sense.'],
  ['cl_bench_external', 'cl-bench', 'CL-bench', 'reasoning', 'Overall', 'Learning something new from the material given, then using it on tasks set by experts.'],
  ['cl_bench_life_external', 'cl-bench-life', 'CL-bench Life', 'reasoning', 'Overall', 'Making sense of messy everyday material such as chats and scattered notes.'],
  ['enigma_eval_external', null, 'EnigmaEval', 'reasoning', 'Accuracy', 'Hard puzzles from puzzle hunts that need many steps of lateral thinking.'],
  ['fictionlivebench_external', 'fictionlivebench', 'Fiction.LiveBench', 'reasoning', '16k token score', 'Understanding long stories: who did what, and why, across many pages.'],
  ['forecastbench_external', 'forecastbench', 'ForecastBench', 'reasoning', 'Overall score', 'Forecasting real future events, scored against human forecasters.', { mult: 0.01 }],
  ['furniture_assembly', 'furniture-assembly', 'Furniture Assembly', 'reasoning', BEST, 'Spotting the mistake in photos of flat-pack furniture being put together.'],
  ['geobench_external', 'geobench', 'GeoBench', 'reasoning', 'ACW Country %', 'Working out where in the world a photo was taken, as in the game GeoGuessr.'],
  ['vpct_external', 'vpct', 'VPCT', 'reasoning', 'Correct', 'Predicting which bucket a ball lands in from a drawing of ramps: simple visual physics.'],
  ['frontiermath_tiers_1_3_v2', 'frontiermath', 'FrontierMath Tiers 1-3', 'math', BEST, 'Very hard original maths problems, from undergraduate to early research level.'],
  ['frontiermath_tier_4_v2', 'frontiermath-tier-4', 'FrontierMath Tier 4', 'math', BEST, 'The hardest FrontierMath problems: research level, taking experts days.'],
  ['frontiermath_erdos', 'frontiermath-erdos', 'FrontierMath: Erdős', 'math', BEST, 'Problems posed by Paul Erdős that were still unsolved in August 2026.'],
  ['proofbench_external', 'proofbench', 'ProofBench', 'math', 'Accuracy', 'Graduate-level maths where the proof must pass a formal checker (Lean 4).', { series: ['proofbench', 1] }],
  ['otis_mock_aime_2024_2025', 'otis-mock-aime-2024-2025', 'OTIS Mock AIME', 'math', BEST, '45 competition problems, harder than school maths and easier than research. The best models now solve nearly all of them.'],
  ['deepswe_external', 'deepswe', 'DeepSWE', 'coding', 'Pass@1', 'Long, original software tasks written from scratch for active open-source projects.'],
  ['frontiercode_external', 'frontiercode', 'FrontierCode', 'coding', 'Main score', 'Can a coding agent write a fix good enough to merge for a hard open-source issue?'],
  ['frontierswe_external', 'frontierswe', 'FrontierSWE', 'coding', 'Score', 'Very long software tasks, with up to 20 hours allowed for each.'],
  ['cursorbench_external', 'cursorbench', 'CursorBench', 'coding', 'Score', 'Unclear tasks across several files, taken from real sessions in the Cursor editor.'],
  ['terminalbench_external', 'terminal-bench', 'Terminal-Bench', 'coding', 'Accuracy mean', 'Tasks done in a computer terminal, using whatever programs are there (an earlier version).', { series: ['terminal-bench', 2] }],
  ['weirdml_v3_external', 'weirdml-v3', 'WeirdML v3', 'coding', 'Max performance', '11 unusual machine-learning tasks with unfamiliar data and little feedback.', { series: ['weirdml', 3] }],
  ['weirdml_external', 'weirdml', 'WeirdML v2', 'coding', 'Accuracy', 'Unusual machine-learning tasks (the earlier version).', { series: ['weirdml', 2] }],
  ['mirrorcode', 'mirrorcode', 'MirrorCode', 'coding', BEST, 'Rebuilding whole programs from scratch without seeing the original code.'],
  ['scicode_external', 'scicode', 'SciCode', 'coding', 'Score', 'Research coding problems from the natural sciences, chosen by scientists.'],
  ['gbaeval_external', 'gbaeval', 'GBAEval', 'coding', 'Overall score', 'Writing a Game Boy Advance emulator from scratch.'],
  ['ale_bench_external', 'ale-bench', 'ALE-Bench', 'coding', 'Performance', 'Hard optimisation problems from programming contests, worked on over a long session.', { transform: 'linear', unit: '' }],
  ['swe_bench_verified', 'swe-bench-verified', 'SWE-bench Verified', 'coding', BEST, 'Real bug reports from Python projects on GitHub: can the model write a fix that passes the tests?', { series: ['swe-bench', 1] }],
  ['algotune_external', 'algotune', 'AlgoTune', 'coding', 'Score', "Writing code that runs faster than an expert's version and is still correct.", { transform: 'log', unit: '× faster' }],
  ['cybench_external', 'cybench', 'Cybench', 'coding', 'Unguided % Solved', 'Security challenges: finding and using weaknesses in sandboxed systems.'],
  ['exploitbench_external', 'exploitbench', 'ExploitBench', 'coding', 'Mean capability', 'How far an agent gets in exploiting real, hardened security flaws.'],
  ['gso_external', 'gso', 'GSO-Bench', 'coding', 'Score OPT@1', 'Making real programs run much faster by changing their code.'],
  ['surface_evolver_bench_external', 'surface-evolver-bench', 'Surface Evolver Bench', 'coding', 'Mean score', 'Writing physics simulations of liquid surfaces with a specialist tool.'],
  ['osworld_2_external', 'osworld-2', 'OSWorld 2.0', 'agents', 'Binary accuracy', '108 long tasks on a real desktop and the web, done with mouse and keyboard.', { series: ['osworld', 2] }],
  ['os_world_external', 'os-world', 'OSWorld', 'agents', 'Score', 'Tasks on a real desktop, done with mouse and keyboard (the earlier version).', { mult: 0.01, series: ['osworld', 1] }],
  ['posttrainbench_external', 'post-train-bench', 'PostTrainBench', 'agents', 'Average (%)', 'Can an agent improve a small AI model by training it further, on a fixed budget?'],
  ['vending_bench_2_external', 'vending-bench-2', 'Vending-Bench 2', 'agents', 'Score', 'Running a simulated vending-machine business for a year. The score is the money made.', { transform: 'linear', unit: '$' }],
  ['metr_time_horizons_external', 'metr-time-horizons', 'METR Time Horizon', 'agents', 'Time horizon', 'How long a task, in human working time, a model can finish half the time.', { transform: 'log', unit: 'min' }],
  ['balrog_external', 'balrog', 'Balrog', 'agents', 'Average progress', 'Playing a set of games that range from easy to very hard.'],
  ['deepresearchbench_external', 'deepresearchbench', 'DeepResearch Bench', 'agents', 'Average score', 'Finding and combining information from the web to answer research questions.'],
  ['ebr_bench', 'ebr-bench', 'EBR-bench', 'agents', BEST, 'Does a model get better at an obscure card game (Earthborne Rangers) the more it plays?'],
  ['spireclimb', 'spireclimb', 'SpireClimb', 'agents', BEST, 'Playing the card game Slay the Spire at its hardest setting, using the screen as a person would.'],
  ['apex_agents_external', 'apex-agents', 'APEX-Agents', 'work', 'Pass@1 score', 'Long professional tasks in investment banking, consulting and corporate law.'],
  ['rli_external', 'rli', 'Remote Labor Index', 'work', 'Score', 'Real paid freelance projects, done from start to finish.'],
  ['gdp_pdf_external', 'gdp-pdf', 'GDP.pdf', 'work', 'GDP.pdf score', 'Answering questions about real professional documents.'],
];
// Files in Epoch's download that are left out, and why. Old benchmarks need no entry: anything with no model
// from the last 12 months, or that Epoch marks as replaced, is left out by rule.
const EPOCH_SKIP = {
  live_bench_external: 'LiveBench is read from its own site',
  webdev_arena_external: 'Arena is read from its own dataset',
  spireclimb_sts1_a20_heart: 'one half of SpireClimb', spireclimb_sts2_a10: 'one half of SpireClimb',
  btf3_external: 'scored as an error, where lower is better',
  benchmark_metadata: 'not a benchmark', model_metadata: 'not a benchmark',
};

// files: Map(name -> Buffer) from Epoch's zip. today: for tests.
export function parseEpoch(files, cutoff = lastYear()) {
  const csv = f => { const b = files.get(f); return b && parseCSV(b.toString('utf8')); };
  const replaced = new Map((csv('benchmark_metadata.csv') || []).filter(r => r.superseded_by).map(r => [r.source_file, r.superseded_by]));
  const newestIn = data => data.map(r => r['Release date']).filter(Boolean).sort().at(-1) || null;
  const warnings = [], benchmarks = [], retired = [], todo = [];
  for (const [file, page, name, category, column, about, o = {}] of EPOCH) {
    const data = csv(`${file}.csv`), transform = o.transform || 'logit';
    if (!data?.length || !(column in data[0])) { warnings.push(`${name}: file or column "${column}" missing`); continue; }
    const newest = newestIn(data);
    if (replaced.has(`${file}.csv`)) { retired.push({ name, why: `replaced by ${replaced.get(`${file}.csv`)}` }); continue; }
    if (newest && newest < cutoff) { retired.push({ name, why: `no new model tested since ${newest}` }); continue; }
    const rows = data.map(r => ({ model: r['Model version'], score: num(r[column]) }))
      .filter(r => r.model && r.score != null).map(r => ({ ...r, score: r.score * (o.mult || 1) }));
    if (transform === 'logit' && rows.some(r => r.score > 1.001 || r.score < -0.001)) { warnings.push(`${name}: scores are not on a 0-1 scale`); continue; }
    benchmarks.push({
      id: `epoch:${file}`, name, category, transform, rows, about, newest, series: o.series,
      unit: o.unit ?? (transform === 'logit' ? '%' : ''),
      url: page ? `https://epoch.ai/benchmarks/${page}` : 'https://epoch.ai/benchmarks',
    });
  }
  // Anything current in the download that isn't set up above is reported, so new benchmarks aren't missed.
  const known = new Set(EPOCH.map(e => `${e[0]}.csv`));
  for (const f of files.keys()) {
    if (!/^[^/]+\.csv$/.test(f) || known.has(f) || EPOCH_SKIP[f.slice(0, -4)] || replaced.has(f)) continue;
    const data = csv(f), newest = data?.length ? newestIn(data) : null;
    if (data?.length >= 8 && 'Model version' in data[0] && newest && newest >= cutoff) todo.push(`new benchmark "${f.slice(0, -4)}" is not set up yet`);
  }
  const groups = new Map();
  for (const r of csv('model_metadata.csv') || []) {
    if (!r.model_group) continue;
    const g = groups.get(r.model_group) || { name: r.model_group, versions: [] };
    g.versions.push(r.model_version);
    // The release date is the earliest version's.
    if (r.date && (!g.date || r.date < g.date)) g.date = r.date;
    g.org ||= r.organization; g.access ||= r.accessibility;
    groups.set(r.model_group, g);
  }
  if (!groups.size) throw new Error('model_metadata.csv is missing or empty');
  const reference = (csv('epoch_capabilities_index/eci_scores.csv') || [])
    .map(r => ({ model: r.Model, score: num(r.eci) })).filter(r => r.model && r.score != null);
  // There's no publication date, so the newest model listed shows whether Epoch is still adding to it.
  const today = new Date().toISOString().slice(0, 10);
  const newest = [...groups.values()].map(g => g.date).filter(d => d && d <= today).sort().at(-1) || null;
  return { asOf: null, newest, benchmarks, models: [...groups.values()], reference, warnings, retired, todo };
}

const epoch = async () => parseEpoch(unzip(Buffer.from(await (await get('https://epoch.ai/data/benchmark_data.zip')).arrayBuffer())));

// ---------- Arena (LMArena) ----------

const ARENA = [
  ['text_style_control', 'Arena: Text', 'preference', 'rating', 'Elo', 'People compare two anonymous answers to their own question and vote for the better one.'],
  ['vision_style_control', 'Arena: Vision', 'preference', 'rating', 'Elo', 'The same blind votes, for questions that come with a picture.'],
  ['document_style_control', 'Arena: Documents', 'preference', 'rating', 'Elo', 'The same blind votes, for questions about an uploaded document.'],
  ['webdev', 'Arena: WebDev', 'coding', 'rating', 'Elo', 'Two models each build a small website or app from the same request, and people vote for the better one.'],
  ['agent', 'Arena: Agent', 'agents', 'score', '', 'How well models do as agents in real use, judged from what people did with the results.'],
];

async function arena() {
  const benchmarks = [], warnings = [];
  let asOf = '';
  for (const [config, name, category, column, unit, about] of ARENA) {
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
        id: `arena:${config}`, name, category, unit, about, transform: 'linear', url: 'https://arena.ai/leaderboard', family: 'arena',
        rows: rows.filter(r => Number.isFinite(r[column])).map(r => ({ model: r.model_name, score: r[column], license: r.license })),
      });
    } catch (e) { warnings.push(`${name}: ${e.message}`); }
  }
  if (!benchmarks.length) throw new Error(warnings.join('; '));
  return { asOf, benchmarks, warnings };
}

// ---------- LiveBench ----------

const LIVEBENCH = {
  long_agentic: ['Long Agentic', 'agents', 'Long tasks with many steps, done by the model working alone.'],
  browser: ['Browser', 'agents', 'Getting things done on websites.'],
  research: ['Research', 'agents', 'Finding and checking information to answer a question.'],
  reasoning: ['Reasoning', 'reasoning', 'Logic puzzles that are replaced often, so the answers cannot be memorised.'],
  data_analysis: ['Data Analysis', 'reasoning', 'Working with tables of data.'],
  coding: ['Coding', 'coding', 'Programming problems that are replaced often.'],
  design: ['Design', 'coding', 'Building interfaces and visual things with code.'],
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
  for (const [c, [name, category, about]] of Object.entries(LIVEBENCH)) {
    const full = `LiveBench: ${name}`;
    if (!(c in data[0])) { warnings.push(`${full}: column missing`); continue; }
    const rows = data.map(r => ({ model: r.model, score: num(r[c]) })).filter(r => r.score != null).map(r => ({ ...r, score: r.score / 100 }));
    if (!rows.length) { warnings.push(`${full}: no scores`); continue; }
    benchmarks.push({ id: `livebench:${c}`, name: full, category, about, unit: '%', transform: 'logit', url: base, family: 'livebench', rows });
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
  ['overall--final_answer_comps', 'MathArena: Competitions', 'Problems from maths competitions held after the models were trained.'],
  ['overall--arxivmath', 'MathArena: ArXivMath', 'Questions made from maths research papers published in the last few months.'],
  ['overall--brokenarxiv', 'MathArena: BrokenArXiv', 'Statements from new papers, changed to be false: does the model notice, or "prove" them anyway?'],
  ['overall--smallmath', 'MathArena: SmallMath', 'Easier problems in six levels, made to compare small models.'],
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
  for (const [id, name, about] of MATHARENA) {
    try {
      const { table } = await (await get(`https://matharena.ai/competition_tables/${id}`)).json();
      const rows = parseMathArena(table || '');
      if (!rows.length) throw new Error('no results in the table (site layout changed?)');
      benchmarks.push({ id: `matharena:${id.split('--')[1]}`, name, about, category: 'math', unit: '%', transform: 'logit', url: 'https://matharena.ai', family: 'matharena', rows });
    } catch (e) { warnings.push(`${name}: ${e.message}`); }
  }
  if (!benchmarks.length) throw new Error(warnings.join('; '));
  return { asOf: null, benchmarks, warnings };
}

// ---------- Vals AI ----------
// An independent tester: every model is run by Vals, most on questions it keeps private. Each benchmark page
// links a data file whose name changes with every build, so the page is read first to find it.
// The feed says what each benchmark is, so the rules are applied from it: archived, beta and voice benchmarks
// and Vals's own combined indices are left out, and versions of one benchmark form a series.

const VALS_CATEGORY = {
  coding: 'coding', cyber: 'coding', finance: 'work', legal: 'work', healthcare: 'work', education: 'work', 'social mobility': 'work',
  academic: 'reasoning', science: 'agents', math: 'math',
};
// Not chat models: small models sold for yes-or-no decisions, listed under names that can match a real model's.
const VALS_NOT_MODELS = /^decision\//;
// Tests another source also runs join that source's series, so a model counts once.
const VALS_SERIES = { gpqa: ['gpqa', 1], swebench: ['swe-bench', 2], proof_bench: ['proofbench'], terminal_bench: ['terminal-bench'] };
// What each test measures, in our words, by Vals's "family" (all versions of a test share one). A new test
// shows Vals's own description until it is added here.
const VALS_ABOUT = {
  a2j: 'Guiding someone without a lawyer through a real legal problem.',
  autoform_hard: 'Turning graduate and research-level maths into statements a proof checker (Lean 4) accepts.',
  biomysterybench: 'Solving real puzzles in biological data, as a bioinformatics researcher would.',
  claimbench: 'Does a passage from a company report support a claim, contradict it, or say nothing?',
  code_migration: 'Rewriting real programs in another programming language.',
  corp_fin: 'Questions about long credit agreements, as a corporate finance analyst would face.',
  cyberbench: 'Finding inputs that trigger real security flaws in open-source software, and writing the fix.',
  emb: 'Building financial models in spreadsheets.',
  finance_agent: 'The research tasks of a financial analyst, using company filings.',
  financial_health: 'Coaching a simulated client through a real money problem.',
  gpqa: "Vals AI's own run of GPQA Diamond: science questions written by experts with PhDs.",
  legal_agent_benchmark: 'Legal work done with documents, spreadsheets, slides and files, as in a law firm.',
  immigration: 'Questions on US immigration law written by specialists.',
  ioi: 'Problems from the International Olympiad in Informatics, the hardest programming contest for school pupils.',
  lcb: "Vals AI's run of LiveCodeBench: programming-contest problems published after the models were trained.",
  legal_bench: 'A wide set of short legal reasoning tasks.',
  legal_research: 'Researching questions across many areas of US law.',
  math500: "500 school and early university maths problems. Today's best models get nearly all of them right.",
  medcode: 'Choosing the right billing codes for medical treatment.',
  medqa: 'Medical exam questions, checked for whether the answer changes with who the patient is.',
  medscribe: "Writing up a doctor's notes from a consultation.",
  mgsm: "School maths word problems in many languages. Today's best models get nearly all of them right.",
  mmlu_pro: 'Hard multiple-choice questions across 14 subjects.',
  mmmu: 'University-level questions that need reading charts, diagrams and pictures.',
  mortgage_tax: 'Reading tax documents from scanned images.',
  mysterymechanism: 'Working out a hidden mathematical rule by running a limited number of experiments.',
  programbench: 'Rebuilding whole programs from scratch.',
  proof_bench: 'Graduate-level maths where the proof must pass a formal checker (Lean 4), run by Vals AI.',
  snap: 'Helping people with questions about food benefits in the US (SNAP).',
  sage: "Marking students' work and giving feedback on it.",
  skillsbench: 'Do agents get better at a task when given written instructions for the skill?',
  sre_bench: 'Reverse engineering: working out what compiled programs do.',
  swebench: "Vals AI's run of SWE-bench: real bug reports from open-source projects.",
  swebench_multimodal: 'Fixing website bugs where the report is a screenshot.',
  tax_agent_bench: 'Researching hard US tax questions.',
  tax_eval: 'Answering tax questions correctly.',
  terminal_bench: 'Very hard tasks done in a computer terminal: software, science, machine learning, operations and security.',
  terminal_bench_science: 'Research tasks from working scientists, done in a computer terminal.',
  vcb_1_100: 'Adding to a working web app over a long run of requests, each building on the last.',
  vibe_code_bench: 'Building a whole web application from a written description.',
};
// Rows for a model inside someone's product or with an added search tool, not the model on the shared setup.
const VALS_TOOL = /-(?:claude-code|factory|exa|keenable|parallel-fast|parallel-advanced|range|law|medium-(?:pi|opencode|codex|claude-code|antigravity))$/;
// "together/meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo" -> "Llama-3.1-70B-Instruct"; "deepseek-v3p2" -> "deepseek-v3.2".
export const valsName = id => id.split('/').at(-1).replace(/^Meta-(?=Llama)/, '').replace(/-Turbo$/, '').replace(/(\d)p(\d)/g, '$1.$2').replace(/-(?:hf|basic)$/, '');
const versionNumber = v => String(v ?? '').split('.').reduce((s, p, i) => s + (parseFloat(p) || 0) / 100 ** i, 0);

// One benchmark from its data file, or the reason it is not scored.
export function parseVals(d, cutoff = lastYear()) {
  const m = d?.metadata, overall = d?.tasks?.overall;
  if (!m?.benchmark || !m.slug || !overall) return { skip: 'unexpected format' };
  const name = `Vals: ${m.benchmark}`;
  if (m.archived) return { name, skip: 'archived by Vals' };
  if (m.visible === false) return { skip: 'hidden' };
  const rows = Object.entries(overall).filter(([id, r]) => Number.isFinite(r?.accuracy) && !VALS_TOOL.test(id) && !VALS_NOT_MODELS.test(id))
    .map(([id, r]) => ({ model: valsName(id), score: r.accuracy / 100 }));
  if (m.industry === 'index') return { skip: 'combined index', reference: m.slug === 'vals_index' ? rows.map(r => ({ ...r, score: r.score * 100 })) : null };
  const category = VALS_CATEGORY[m.industry];
  if (!category) return { skip: `"${m.industry}" benchmarks are not scored` };
  if (m.updated && m.updated < cutoff) return { name, skip: `not updated since ${m.updated}` };
  if (rows.some(r => r.score > 1.001 || r.score < -0.001)) return { name, skip: 'scores are not percentages' };
  if (!rows.length) return { name, skip: 'only tests models inside other products' };
  const [series, order] = VALS_SERIES[m.family] || [`vals:${m.family || m.slug}`];
  return {
    benchmark: {
      id: `vals:${m.slug}`, name, category, unit: '%', transform: 'logit', family: 'vals',
      url: `https://www.vals.ai/benchmarks/${m.slug}`, about: VALS_ABOUT[m.family] || String(m.description || '').slice(0, 300), newest: m.updated || null,
      series: [series, order ?? versionNumber(m.version)], rows,
    },
  };
}

async function vals() {
  const base = 'https://www.vals.ai';
  const index = await (await get(`${base}/benchmarks`)).text();
  const slugs = [...new Set([...index.matchAll(/href="\/benchmarks\/([a-z0-9_.-]+)"/g)].map(m => m[1]))];
  if (slugs.length < 5) throw new Error('benchmark list not found (site layout changed?)');
  const benchmarks = [], warnings = [], retired = [];
  let reference = [], asOf = '', next = 0;
  // A few at a time, to go easy on the site.
  const worker = async () => {
    while (next < slugs.length) {
      const slug = slugs[next++];
      try {
        const file = (await (await get(`${base}/benchmarks/${slug}`, { tries: 2 })).text()).match(/\/_astro\/benchmark_view_[A-Za-z0-9_.-]+\.json/)?.[0];
        if (!file) continue; // a page without results, such as a report
        const r = parseVals(await (await get(base + file, { tries: 2 })).json());
        if (r.reference) reference = r.reference;
        if (r.skip) { if (r.name) retired.push({ name: r.name, why: r.skip }); continue; }
        if (r.benchmark.newest > asOf) asOf = r.benchmark.newest;
        benchmarks.push({ ...r.benchmark, key: `vals:${slug}` });
      } catch (e) { warnings.push(`vals:${slug}: ${e.message}`); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (!benchmarks.length) throw new Error(warnings.slice(0, 3).join('; ') || 'no benchmarks read');
  benchmarks.sort((a, b) => a.id.localeCompare(b.id));
  retired.sort((a, b) => a.name.localeCompare(b.name));
  return { asOf: asOf || null, benchmarks, warnings, reference, retired };
}

// ---------- OpenRouter (Artificial Analysis, Design Arena, prices) ----------

async function openrouter() {
  const all = (await (await get('https://openrouter.ai/api/v1/models')).json()).data
    .filter(m => !m.id.includes(':') && !m.id.startsWith('openrouter/'));
  const model = m => m.name.replace(/^[^:]+:\s*/, '');
  const aa = [], design = [], agents = [];
  // Design Arena has many boards; a model's score is its mean over one group of them, if it is on at least 6.
  const mean = (m, arena) => {
    const elos = (m.benchmarks?.design_arena || []).filter(x => x.arena === arena && Number.isFinite(x.elo));
    return elos.length >= 6 ? elos.reduce((s, x) => s + x.elo, 0) / elos.length : null;
  };
  for (const m of all) {
    const index = m.benchmarks?.artificial_analysis?.intelligence_index;
    if (Number.isFinite(index)) aa.push({ model: model(m), score: index });
    const d = mean(m, 'models'), a = mean(m, 'agents');
    if (d != null) design.push({ model: model(m), score: d });
    if (a != null) agents.push({ model: model(m), score: a });
  }
  if (!aa.length && !design.length) throw new Error('no benchmark fields in the response');
  const perM = v => { const n = num(v); return n == null || n < 0 ? null : +(n * 1e6).toFixed(4); };
  const day = s => (Number.isFinite(s) ? new Date(s * 1000).toISOString().slice(0, 10) : null);
  const da = { category: 'preference', unit: 'Elo', transform: 'linear', url: 'https://www.designarena.ai', family: 'designarena' };
  return {
    asOf: null, warnings: [],
    newest: all.map(m => day(m.created)).filter(Boolean).sort().at(-1) || null,
    // A combined index built partly from benchmarks scored here, so it's shown but not scored.
    reference: aa,
    benchmarks: [
      { ...da, id: 'designarena:models', name: 'Design Arena (mean)', about: 'People vote between two designs made by models: websites, interface parts, games, charts and 3D scenes.', rows: design },
      { ...da, id: 'designarena:agents', name: 'Design Arena: agents (mean)', category: 'agents', about: 'The same votes for things built by agents: apps, documents, slides and spreadsheets.', rows: agents },
    ],
    info: all.map(m => ({
      model: model(m), org: m.name.match(/^([^:]+):/)?.[1] || null, url: `https://openrouter.ai/${m.id}`, context: m.context_length || null,
      input: perM(m.pricing?.prompt), output: perM(m.pricing?.completion),
      created: day(m.created), open: typeof m.is_open_weight === 'boolean' ? m.is_open_weight : null,
      maxOutput: m.top_provider?.max_completion_tokens || null, cutoff: /^\d{4}-\d\d/.test(m.knowledge_cutoff || '') ? m.knowledge_cutoff.slice(0, 10) : null,
      retires: /^\d{4}-\d\d-\d\d/.test(m.expiration_date || '') ? m.expiration_date.slice(0, 10) : null,
      reads: (m.architecture?.input_modalities || []).filter(x => ['image', 'audio', 'video', 'file'].includes(x)),
    })),
  };
}

export const SOURCES = [
  { id: 'epoch', name: 'Epoch AI', url: 'https://epoch.ai/benchmarks', note: 'CC BY 4.0', load: epoch },
  { id: 'arena', name: 'Arena (LMArena)', url: 'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset', note: 'official dataset', load: arena },
  { id: 'livebench', name: 'LiveBench', url: 'https://livebench.ai', note: 'read from the site', load: livebench },
  { id: 'matharena', name: 'MathArena', url: 'https://matharena.ai', note: 'ETH Zurich and INSAIT', load: matharena },
  { id: 'vals', name: 'Vals AI', url: 'https://www.vals.ai/benchmarks', note: 'independent testing, read from the site', load: vals },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai', note: 'Artificial Analysis, Design Arena, prices', load: openrouter },
];
