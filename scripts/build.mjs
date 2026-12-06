// Builds the whole site into dist/ from data/ and public/. Runs on every deploy. Only the privacy policy
// needs the network, and only when PRIVACY_URL is set (see README, Hosting).
import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SITE, NAME, esc, link, day, price, ordinal, list, num, bar, medal, result, layout } from './lib/html.mjs';
import { CATS, BUDGET, buildView, rankChart, valueChart } from './lib/view.mjs';
import { slugify } from './lib/slugs.mjs';
import { get } from './lib/util.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const json = async f => JSON.parse(await readFile(path.join(ROOT, 'data', f), 'utf8'));
const data = await json('leaderboard.json'), slugs = await json('slugs.json'), pairKeys = await json('pairs.json');
const history = await Promise.all((await readdir(path.join(ROOT, 'data', 'history'))).filter(f => f.endsWith('.json')).map(f => json(`history/${f}`)));
const v = buildView(data, history);
const { models } = v, total = models.length, B = new Map(data.benchmarks.map(b => [b.id, b]));

await rm(DIST, { recursive: true, force: true });
await cp(path.join(ROOT, 'public'), DIST, { recursive: true });

// Styles and scripts get a content hash, so they can be cached for a year.
const hashes = {};
for (const f of ['/css/style.css', '/js/theme.js', '/js/home.js', '/js/compare.js', '/og.png']) hashes[f] = createHash('sha1').update(await readFile(path.join(DIST, f))).digest('hex').slice(0, 8);

// Set on Cloudflare, not in this public repo. Visitor statistics are only added together with the
// privacy policy that explains them, and a live deploy without it fails.
const { PRIVACY_URL, CREDIT_NAME, CREDIT_URL, WORKERS_CI } = process.env;
if (WORKERS_CI && !(PRIVACY_URL && CREDIT_NAME && CREDIT_URL)) throw new Error('PRIVACY_URL, CREDIT_NAME and CREDIT_URL must be set for a live deploy.');
let policy = null;
if (PRIVACY_URL) {
  policy = await (await get(PRIVACY_URL)).text();
  if (!/<h1>\s*Privacy policy/.test(policy) || !policy.includes('</html>')) throw new Error('PRIVACY_URL did not return the privacy policy.');
  await writeFile(path.join(DIST, 'privacy.html'), policy);
}
const ctx = { data, asset: f => `${f}?v=${hashes[f]}`, stats: !!policy, credit: CREDIT_NAME && CREDIT_URL ? { name: CREDIT_NAME, url: CREDIT_URL } : null };

const written = [];
async function page(p) {
  const file = path.join(DIST, p.path === '/' ? 'index.html' : `${p.path}.html`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, layout(p, ctx));
  if (!p.noindex) written.push([p.path, p.changed || v.today]);
}

// ---------- Shared pieces ----------

const modelLink = m => `<a href="/models/${m.slug}">${esc(m.name)}</a>`;
const orgSlug = o => slugify(o);
const orgPages = new Set([...v.companies].filter(([, ms]) => ms.length >= 3).map(([o]) => o));
const orgLink = o => (orgPages.has(o) ? `<a href="/companies/${orgSlug(o)}">${esc(o)}</a>` : esc(o));
const move = m => (m.added ? '<span class="move">new</span>' : m.move ? `<span class="move ${m.move > 0 ? 'up' : 'down'}" title="${m.move > 0 ? 'Up' : 'Down'} ${Math.abs(m.move)} since ${day(v.base.date)}">${m.move > 0 ? '▲' : '▼'}${Math.abs(m.move)}</span>` : '');
const monthOf = s => (s ? new Date(s).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
const sub = m => [m.org, monthOf(m.date)].filter(Boolean).map(esc).join(' · ');
const nameCell = m => `<th scope="row" class="left name">${modelLink(m)}${m.open ? '<span class="tag">open</span>' : ''}<small>${sub(m)}</small></th>`;
const scoreCell = (x, strong) => (x == null ? '<td class="none">–</td>' : `<td>${strong ? `<b>${x.toFixed(1)}</b>` : x.toFixed(1)}${bar(x)}</td>`);
const table = (head, rows) => `<div class="table"><table><thead><tr>${head.map(([t, left]) => `<th scope="col"${left ? ' class="left"' : ''}>${t}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const itemList = (name, ms) => ({ '@context': 'https://schema.org', '@type': 'ItemList', name, numberOfItems: ms.length, itemListElement: ms.slice(0, 25).map((m, i) => ({ '@type': 'ListItem', position: i + 1, name: m.name, url: `${SITE}/models/${m.slug}` })) });
const month = new Date(data.generated).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// ---------- "Best for" lists ----------

const openRows = models.filter(m => m.open === true);
const budgetRows = models.filter(m => m.blended != null && m.blended <= BUDGET);
const newRows = v.recent(90);
const BEST = [
  ['coding', 'Best LLM for coding', v.category.coding, 'coding', 'Scored on software engineering, agentic coding and competitive programming benchmarks, plus Arena WebDev votes.'],
  ['agents', 'Best LLM for agents and real work', v.category.agents, 'agents', 'Scored on long tasks, computer and browser use, research and paid-work benchmarks.'],
  ['reasoning', 'Best LLM for reasoning', v.category.reasoning, 'reasoning', 'Scored on hard science, logic, puzzle and factual-knowledge benchmarks.'],
  ['math', 'Best LLM for maths', v.category.math, 'math', 'Scored on research-level and proof-based mathematics benchmarks, and on new competition problems.'],
  ['preference', 'Best LLM by human preference', v.category.preference, 'preference', 'Based on blind votes by people choosing between two answers.'],
  ['open-source', 'Best open-weight LLM', openRows, null, 'Models whose weights you can download and run yourself, often called open source.'],
  ['budget', 'Best cheap LLM', budgetRows, null, `The strongest models costing ${price(BUDGET)} or less per million tokens, counting three input tokens for every output token.`],
].filter(b => b[2].length >= 5);
const pickTitle = { math: 'Best for maths', preference: 'Preferred by people', 'open-source': 'Best open model', budget: `Best under ${price(BUDGET)}` };

const hasNew = newRows.length > 0, hasOpen = BEST.some(b => b[0] === 'open-source');
ctx.hasNew = hasNew;

// Decoration only: hidden from screen readers, so the card titles read as before.
const EMOJI = { coding: '💻', agents: '🤖', reasoning: '🧠', math: '🧮', preference: '❤️', 'open-source': '🔓', budget: '💰', new: '✨', value: '⚖️' };
const emoji = id => `<span class="emoji" aria-hidden="true">${EMOJI[id]}</span>`;
const picks = BEST.map(([id, , rows, cat]) => [pickTitle[id] || `Best for ${id}`, rows[0], `/best/${id}`, cat, id]);
const catAttr = c => (c ? ` data-cat="${c}"` : '');
// The top three, shown second, first, third on wide screens.
const podium = `<ol class="podium" aria-label="Top three">${models.slice(0, 3).map(m => `<li><span${medal(m.rank)}>${m.rank}</span>${modelLink(m)}<small>${esc(m.org || '')}</small><b>${m.score.toFixed(1)}</b></li>`).join('')}</ol>`;

// ---------- Home ----------

const COLS = [
  ['score', 'Score', 'Overall score: best model = 100, middle of the list = 50'],
  ...Object.entries(data.categories).map(([id, t]) => [id, t, `${t} score`]),
  ['eci', 'ECI', 'Epoch Capabilities Index, for comparison only'], ['aa', 'AA', 'Artificial Analysis Index, for comparison only'],
  ['input', '$ in', 'US dollars per million input tokens'], ['output', '$ out', 'US dollars per million output tokens'],
  ['n', 'Results', 'Number of benchmarks with a result'],
];
const homeRow = m => `<tr data-s="${m.slug}"><td class="left rank c-rank"><b${medal(m.rank)}>${m.rank}</b>${move(m)}${m.range && m.range[0] !== m.range[1] ? `<small title="90% rank range">${m.range[0]}–${m.range[1]}</small>` : ''}</td>${nameCell(m).replace('class="left name"', 'class="left name c-name"')}${COLS.map(([id]) => {
  const x = id === 'score' ? m.score : id in data.categories ? m.cats[id] : m[id];
  const t = x == null ? '<span class="none">–</span>' : id === 'score' ? `<b>${x.toFixed(1)}</b>${bar(x)}` : id in data.categories ? x.toFixed(1) + bar(x) : id === 'eci' || id === 'aa' ? x.toFixed(0) : id === 'n' ? x : price(x);
  return `<td class="c-${id}">${t}</td>`;
}).join('')}<td class="c-pick"><input type="checkbox" aria-label="Compare ${esc(m.name)}"></td></tr>`;

const newest = v.recent(30).slice(0, 6);
const orgOptions = [...v.companies].sort((a, b) => a[0].localeCompare(b[0])).map(([o, ms]) => `<option value="${esc(o)}">${esc(o)} (${ms.length})</option>`).join('');
const weightIds = Object.keys(CATS);

await page({
  path: '/', title: `LLM Leaderboard ${month}: every AI model ranked | ${NAME}`,
  description: `${models[0].name} leads, ahead of ${models[1].name} and ${models[2].name}. ${total} AI models ranked on ${data.benchmarks.length} benchmarks merged into one score. Updated daily.`,
  h1: 'LLM leaderboard',
  lead: `${total} AI models ranked in one list, from ${data.benchmarks.length} benchmarks. <b>${modelLink(models[0])}</b> currently leads, ahead of ${modelLink(models[1])} and ${modelLink(models[2])}. Updated ${day(data.generated)}.`,
  scripts: ['/js/home.js'],
  jsonld: [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: NAME, alternateName: 'LLM Leaders leaderboard', url: `${SITE}/` },
    itemList('LLM leaderboard', models),
    { '@context': 'https://schema.org', '@type': 'Dataset', name: 'LLM Leaders merged AI model ranking', description: `Overall and category scores for ${total} large language models, merged from ${data.benchmarks.length} public benchmarks and refreshed daily.`, url: `${SITE}/`, keywords: ['LLM leaderboard', 'AI benchmarks', 'large language models'], license: 'https://creativecommons.org/licenses/by/4.0/', dateModified: data.generated, isAccessibleForFree: true, creator: { '@type': 'Organization', name: NAME, url: `${SITE}/` }, distribution: [{ '@type': 'DataDownload', encodingFormat: 'text/csv', contentUrl: `${SITE}/data/llm-leaders.csv` }, { '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: `${SITE}/data/llm-leaders.json` }] },
  ],
  body: `${podium}<ul class="picks">${picks.map(([t, m, href, cat, id]) => `<li${catAttr(cat)}>${emoji(id)}<a href="${href}">${esc(t)}</a><b>${modelLink(m)}</b><small>${esc(m.org || '')}</small></li>`).join('')}</ul>
<section class="news">${newest.length ? `<div><h2>New models</h2><ul>${newest.map(m => `<li>${modelLink(m)} <small>${day(m.date, true)} · ranked ${ordinal(m.rank)}</small></li>`).join('')}</ul><p><a href="/best/new">All new models</a></p></div>` : ''}
<div><h2>Biggest movers</h2>${v.movers.length ? `<ul>${v.movers.slice(0, 6).map(m => `<li>${move(m)} ${modelLink(m)} <small>now ${ordinal(m.rank)}</small></li>`).join('')}</ul><p class="muted">Since ${day(v.base.date)}.</p>` : `<p class="muted">${v.base ? `No rank changes since ${day(v.base.date)}.` : `Rank tracking started on ${day(v.tracked)}. Changes will show here.`}</p>`}</div></section>
<h2 id="ranking">Full ranking</h2>
<form id="filters" hidden>
<label class="grow">Search <input id="q" type="search" placeholder="Model or company" autocomplete="off"></label>
<label>Company <select id="org"><option value="">All</option>${orgOptions}</select></label>
<label>Weights <select id="open"><option value="">Any</option><option value="1">Open</option><option value="0">Closed</option></select></label>
<label>Released <select id="age"><option value="">Any time</option><option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option></select></label>
<label class="narrow">Show <select id="show">${COLS.map(([id, t]) => `<option value="${id}"${id === 'score' ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<details id="weights"><summary>Make your own ranking</summary>
<p>Choose what matters to you. The list re-ranks as you move the sliders. Where a model has no score in a category, its overall score is used, but a model needs results in at least one chosen category to be listed.</p>
<div class="sliders">${weightIds.map(id => `<label>${CATS[id].title} <output>1</output><input type="range" data-w="${id}" min="0" max="5" step="1" value="1"></label>`).join('')}<label>Low price <output>0</output><input type="range" data-w="price" min="0" max="5" step="1" value="0"></label></div>
<button type="button" id="reset">Back to the standard ranking</button></details>
</form>
<p id="count" class="muted" aria-live="polite"></p>
<div class="table" id="board" data-show="score"><table><thead><tr><th scope="col" class="left c-rank" data-k="rank" aria-sort="ascending">Rank</th><th scope="col" class="left c-name" data-k="name">Model</th>${COLS.map(([id, t, title]) => `<th scope="col" class="c-${id}" data-k="${id}" title="${esc(title)}">${t}</th>`).join('')}<th scope="col" class="c-pick"><span class="vh">Compare</span></th></tr></thead><tbody>${models.map(homeRow).join('')}</tbody></table></div>
<div id="tray" hidden><span></span> <a class="button" href="/compare">Compare</a> <button type="button">Clear</button></div>
<section><h2>What is this leaderboard?</h2>
<p>Every AI benchmark has its own list, and no two agree. ${NAME} merges them: ${data.benchmarks.length} benchmarks for coding, agents, reasoning, maths and human preference become one score per model, allowing for how hard each test is. <a href="/how-it-works">How it works</a>, or <a href="/benchmarks">see every benchmark</a>.</p></section>`,
});

// ---------- Best for ----------

const bestLinks = cur => `<p class="pills">${[...BEST.map(b => [b[0], b[1], b[3]]), ...(hasNew ? [['new', 'Newest LLMs']] : [])].filter(([id]) => id !== cur).map(([id, t, cat]) => `<a href="/best/${id}"${catAttr(cat)}>${esc(t)}</a>`).join('')}</p>`;

for (const [id, title, rows, cat, about] of BEST) {
  const top = rows.slice(0, 50), value = m => (cat ? m.cats[cat] : m.score);
  const benches = cat ? data.benchmarks.filter(b => b.category === cat) : null;
  await page({
    path: `/best/${id}`, title: `${title} (${month}) | ${NAME}`,
    description: `${top[0].name} is the ${title.toLowerCase().replace('llm', 'LLM')}, followed by ${top[1].name} and ${top[2].name}. ${top.length} models compared using ${benches ? benches.length : data.benchmarks.length} benchmarks, updated daily.`,
    h1: `${title}, ${month}`, crumbs: [['Best for…', '/best'], [title, `/best/${id}`]], jsonld: [itemList(title, rows)],
    lead: `<b>${modelLink(top[0])}</b>${top[0].org ? ` by ${orgLink(top[0].org)}` : ''} comes first, followed by ${modelLink(top[1])} and ${modelLink(top[2])}. ${esc(about)}`,
    body: `${cat ? `<div data-cat="${cat}">` : '<div>'}${table([['#', 1], ['Model', 1], [cat ? data.categories[cat] : 'Score'], ['Overall rank'], ['Price in'], ['Price out']], top.map((m, i) => `<tr><td class="left rank"><b${medal(i + 1)}>${i + 1}</b></td>${nameCell(m)}${scoreCell(value(m), true)}<td>${m.rank}</td><td>${price(m.input)}</td><td>${price(m.output)}</td></tr>`))}</div>
<p class="muted">Prices are OpenRouter's starting price in US dollars per million tokens.${cat ? ` A model needs at least ${CATS[cat].min} ${CATS[cat].name} results to be listed.` : ''}</p>
${benches ? `<h2>Benchmarks used</h2><p>${benches.map(b => link(b.name, b.url)).join(', ')}.</p>` : ''}<h2>More lists</h2>${bestLinks(id)}`,
  });
}

if (newRows.length) await page({
  path: '/best/new', title: `New LLMs: latest AI models released (${month}) | ${NAME}`,
  description: `The latest AI models and how they rank, newest first: ${list(newRows.slice(0, 4).map(m => m.name))}. ${newRows.length} models from the last 90 days, updated daily.`,
  h1: 'Newest LLMs', crumbs: [['Best for…', '/best'], ['Newest LLMs', '/best/new']], jsonld: [itemList('Newest LLMs', newRows)],
  lead: `${newRows.length} models released in the last 90 days that have enough benchmark results to rank, newest first.`,
  body: `${table([['Released', 1], ['Model', 1], ['Score'], ['Overall rank'], ['Price in'], ['Price out']], newRows.map(m => `<tr><td class="left">${day(m.date, true)}</td><th scope="row" class="left name">${modelLink(m)}${m.open ? '<span class="tag">open</span>' : ''}<small>${esc(m.org || '')}</small></th>${scoreCell(m.score, true)}<td>${m.rank}</td><td>${price(m.input)}</td><td>${price(m.output)}</td></tr>`))}<h2>More lists</h2>${bestLinks('new')}`,
});

// Best value at three budgets: the highest-scoring best-value model within each (cheapest first, so the last fits).
const valuePicks = [[1, `Under ${price(1)}`], [5, `Under ${price(5)}`], [Infinity, 'Any price']]
  .map(([max, label]) => [label, v.frontier.filter(m => m.score > 0 && m.blended <= max).at(-1)])
  .filter(([, m], i, all) => m && all.findIndex(x => x[1] === m) === i);

await page({
  path: '/best', title: `Best LLM for every task (${month}) | ${NAME}`,
  description: `The best AI model for coding, agents, reasoning, maths and more, the best open-weight model and the best cheap model. Ranked from ${data.benchmarks.length} benchmarks, updated daily.`,
  h1: 'Best LLM for every task', crumbs: [['Best for…', '/best']], lead: 'The top three models for each kind of work. Choose a list to see the rest.',
  body: `<div class="cards">${BEST.map(([id, title, rows, cat]) => `<section${catAttr(cat)}>${emoji(id)}<h2><a href="/best/${id}">${esc(title)}</a></h2><ol>${rows.slice(0, 3).map(m => `<li>${modelLink(m)} <small>${(cat ? m.cats[cat] : m.score).toFixed(1)}</small></li>`).join('')}</ol></section>`).join('')}${newRows.length ? `<section>${emoji('new')}<h2><a href="/best/new">Newest LLMs</a></h2><ol>${newRows.slice(0, 3).map(m => `<li>${modelLink(m)} <small>${day(m.date, true)}</small></li>`).join('')}</ol></section>` : ''}<section>${emoji('value')}<h2><a href="/value">Best value LLMs</a></h2><ul class="budgets">${valuePicks.map(([label, m]) => `<li><small>${label}</small>${modelLink(m)} <small>${price(m.blended)}</small></li>`).join('')}</ul><p class="muted">Nothing cheaper scores higher. Price per million tokens.</p></section></div>`,
});

// ---------- Value ----------

const front = v.frontier.filter(m => m.score > 0).reverse();
await page({
  path: '/value', title: `Best value LLMs: score vs price (${month}) | ${NAME}`,
  description: `AI model price against performance. ${front.length} models that nothing cheaper can beat, from ${front.at(-1).name} to ${front[0].name}. ${v.priced.length} models compared, updated daily.`,
  h1: 'Best value LLMs', crumbs: [['Value', '/value']], jsonld: [itemList('Best value LLMs', front)],
  lead: `These ${front.length} models are the best you can get for the money: for each, no cheaper model scores higher. Price counts three input tokens for every output token.`,
  body: `<figure>${valueChart(v, esc, price)}<figcaption>Blue: best-value models. Grey: models beaten by something that costs the same or less. Select a dot to open the model.</figcaption></figure>
${table([['Model', 1], ['Score'], ['Overall rank'], ['Combined price'], ['Price in'], ['Price out']], front.map(m => `<tr>${nameCell(m)}${scoreCell(m.score, true)}<td>${m.rank}</td><td><b>${price(m.blended)}</b></td><td>${price(m.input)}</td><td>${price(m.output)}</td></tr>`))}
<p class="muted">Prices are OpenRouter's starting price in US dollars per million tokens; long prompts can cost more, and models that think for longer use more tokens for the same task. ${total - v.priced.length} models without a listed price are left out.</p>${bestLinks()}`,
});

// ---------- Compare ----------

const pairs = pairKeys.map(p => p.split('|').map(k => v.byKey.get(k))).filter(p => p[0] && p[1]).map(p => p.sort((a, b) => a.rank - b.rank));
// The address must not depend on today's order.
const pairPath = (a, b) => { const [x, y] = [a.slug, b.slug].sort(); return `/compare/${x}-vs-${y}`; };
const pairsOf = m => pairs.filter(p => p.includes(m));

function versus(a, b) {
  const rows = [['Overall score', a.score, b.score], ...Object.entries(data.categories).map(([id, t]) => [t, a.cats[id], b.cats[id]])];
  const cell = (x, y) => (x == null ? '<td class="none">–</td>' : `<td>${y != null && x > y ? `<b>${x.toFixed(1)}</b>` : x.toFixed(1)}${bar(x)}</td>`);
  return table([['', 1], [esc(a.name)], [esc(b.name)]], [
    `<tr><th scope="row" class="left">Overall rank</th><td>${a.rank}</td><td>${b.rank}</td></tr>`,
    ...rows.map(([t, x, y], i) => `<tr${i ? catAttr(Object.keys(data.categories)[i - 1]) : ''}><th scope="row" class="left">${t}</th>${cell(x, y)}${cell(y, x)}</tr>`),
    ...[['Released', m => day(m.date, true) || '–'], ['Weights', m => (m.open == null ? '–' : m.open ? 'Open' : 'Closed')], ['Price in', m => price(m.input)], ['Price out', m => price(m.output)], ['Context', m => (m.context ? num(m.context) : '–')]].map(([t, f]) => `<tr><th scope="row" class="left">${t}</th><td>${f(a)}</td><td>${f(b)}</td></tr>`),
  ]);
}
const shared = (a, b) => data.benchmarks.filter(x => a.results[x.id] && b.results[x.id]);

for (const [a, b] of pairs) {
  const both = shared(a, b), wins = both.filter(x => a.results[x.id][0] > b.results[x.id][0]).length, losses = both.filter(x => a.results[x.id][0] < b.results[x.id][0]).length;
  const better = (x, y) => Object.entries(CATS).filter(([id]) => x.cats[id] != null && y.cats[id] != null && x.cats[id] > y.cats[id]).map(([, c]) => c.name);
  const ba = better(a, b), bb = better(b, a);
  const cheap = a.blended && b.blended && a.blended !== b.blended ? (a.blended < b.blended ? [a, b] : [b, a]) : null;
  await page({
    path: pairPath(a, b), title: `${a.name} vs ${b.name}: benchmarks compared | ${NAME}`,
    description: `${a.name} ranks ${ordinal(a.rank)} and ${b.name} ranks ${ordinal(b.rank)} of ${total} AI models. Scores, prices and all ${both.length} shared benchmarks side by side, updated daily.`,
    h1: `${a.name} vs ${b.name}`, crumbs: [['Compare', '/compare'], [`${a.name} vs ${b.name}`, pairPath(a, b)]],
    changed: [slugs[a.key].changed, slugs[b.key].changed].sort().at(-1),
    lead: `<b>${modelLink(a)}</b> ranks ${ordinal(a.rank)} overall (${a.score}) and <b>${modelLink(b)}</b> ranks ${ordinal(b.rank)} (${b.score}). Of the ${both.length} benchmarks both have taken, ${esc(a.name)} wins ${wins} and ${esc(b.name)} wins ${losses}.${ba.length ? ` ${esc(a.name)} is ahead in ${list(ba)}.` : ''}${bb.length ? ` ${esc(b.name)} is ahead in ${list(bb)}.` : ''}${cheap ? ` ${esc(cheap[0].name)} is cheaper, at ${price(cheap[0].blended)} per million tokens against ${price(cheap[1].blended)}.` : ''}`,
    body: `${versus(a, b)}<h2>Every shared benchmark</h2>${table([['Benchmark', 1], [esc(a.name)], [esc(b.name)]], both.map(x => { const [p] = a.results[x.id], [q] = b.results[x.id]; const c = (s, o) => `<td>${s > o ? `<b>${result(x, s)}</b>` : result(x, s)}</td>`; return `<tr><th scope="row" class="left">${link(x.name, x.url)}<small>${esc(data.categories[x.category])}</small></th>${c(p, q)}${c(q, p)}</tr>`; }))}
<p><a class="button" href="/compare?m=${a.slug},${b.slug}">Add another model</a></p>`,
  });
}

await page({
  path: '/compare', title: `Compare LLMs side by side | ${NAME}`,
  description: `Compare up to four AI models side by side: overall score, coding, reasoning, maths, price and every benchmark result. ${total} models, updated daily.`,
  h1: 'Compare LLMs', crumbs: [['Compare', '/compare']], lead: 'Choose up to four models. The address updates as you choose, so you can share it.', scripts: ['/js/compare.js'],
  body: `<form id="pick" hidden>${[1, 2, 3, 4].map(i => `<label>Model ${i} <select data-i="${i}"><option value="">None</option>${models.map(m => `<option value="${m.slug}">${esc(m.name)}</option>`).join('')}</select></label>`).join('')}</form><div id="result" aria-live="polite"></div>
<h2>Popular comparisons</h2><ul class="cols">${pairs.sort((p, q) => p[0].rank + p[1].rank - q[0].rank - q[1].rank).slice(0, 45).map(([a, b]) => `<li><a href="${pairPath(a, b)}">${esc(a.name)} vs ${esc(b.name)}</a></li>`).join('')}</ul>`,
});

// ---------- Models ----------

for (const m of models) {
  const ranked = Object.entries(CATS).filter(([id]) => m.catRank?.[id]).map(([id, c]) => ({ id, c, r: m.catRank[id], n: v.category[id].length, p: m.catRank[id] / v.category[id].length })).sort((a, b) => a.p - b.p);
  const strong = ranked[0], weak = ranked.at(-1);
  const near = models.slice(Math.max(0, m.rank - 4), m.rank + 3).filter(x => x !== m);
  const firsts = data.benchmarks.filter(b => m.results[b.id]?.[1] === 1);
  const facts = [['Overall rank', `${m.rank} of ${total}`], ['Likely range', m.range ? `${m.range[0]}–${m.range[1]}` : '–'], ['Score', m.score.toFixed(1)], ['Company', m.org ? orgLink(m.org) : '–'], ['Released', day(m.date) || '–'], ['Weights', m.open == null ? '–' : m.open ? 'Open' : 'Closed'], ['Price in', price(m.input)], ['Price out', price(m.output)], ['Context', m.context ? `${num(m.context)} tokens` : '–'], ['Epoch index (ECI)', m.eci?.toFixed(0) ?? '–'], ['Artificial Analysis Index', m.aa?.toFixed(0) ?? '–']];
  const chart = rankChart(m, esc, day);
  const groups = Object.entries(data.categories).map(([id, t]) => [t, data.benchmarks.filter(b => b.category === id && m.results[b.id]), id]).filter(g => g[1].length);
  await page({
    path: `/models/${m.slug}`, title: `${m.name} benchmarks, ranking and price | ${NAME}`,
    description: `${m.name}${m.org ? ` by ${m.org}` : ''} ranks ${ordinal(m.rank)} of ${total} AI models.${strong ? ` Best at ${strong.c.name} (${ordinal(strong.r)}).` : ''}${m.input != null ? ` From ${price(m.input)} in and ${price(m.output)} out per million tokens.` : ''} See all ${m.n} benchmark results.`,
    h1: `${m.name} benchmarks and ranking`, crumbs: [...(m.org && orgPages.has(m.org) ? [[m.org, `/companies/${orgSlug(m.org)}`]] : []), [m.name, `/models/${m.slug}`]],
    changed: slugs[m.key].changed,
    lead: `<b>${esc(m.name)}</b>${m.org ? ` by ${orgLink(m.org)}` : ''} ranks <b>${ordinal(m.rank)} of ${total}</b> AI models, with an overall score of ${m.score.toFixed(1)} from ${m.n} benchmarks.${strong ? ` It does best in ${strong.c.name} (${ordinal(strong.r)} of ${strong.n})` + (weak !== strong ? ` and worst in ${weak.c.name} (${ordinal(weak.r)} of ${weak.n}).` : '.') : ''}${m.frontier && m.score > 0 ? ' No cheaper model scores higher, so it\'s one of our <a href="/value">best-value picks</a>.' : ''}`,
    body: `<dl class="facts">${facts.map(([t, x]) => `<div><dt>${t}</dt><dd>${x}</dd></div>`).join('')}</dl>
${m.link ? `<p>${link('View on OpenRouter', m.link)}</p>` : ''}
<h2>Scores by category</h2>${table([['Category', 1], ['Score'], ['Rank']], Object.entries(data.categories).filter(([id]) => m.cats[id] != null).map(([id, t]) => `<tr data-cat="${id}"><th scope="row" class="left">${BEST.some(b => b[0] === id) ? `<a href="/best/${id}">${t}</a>` : t}</th>${scoreCell(m.cats[id])}<td>${m.catRank?.[id] ? `${m.catRank[id]} of ${v.category[id].length}` : '–'}</td></tr>`))}
<h2>Rank over time</h2>${chart ? `<figure>${chart}</figure>` : `<p class="muted">Rank tracking started on ${day(m.history[0]?.[0] || v.tracked)}. A chart appears here after a few days.</p>`}
<h2>All ${m.n} benchmark results</h2>${firsts.length ? `<p>First place on ${list(firsts.map(b => esc(b.name)))}.</p>` : ''}
<div class="groups">${groups.map(([t, bs, id]) => `<section data-cat="${id}"><h3>${t}</h3><table><tbody>${bs.map(b => `<tr><th scope="row" class="left">${link(b.name, b.url)}</th><td>${result(b, m.results[b.id][0])}</td><td class="muted">${ordinal(m.results[b.id][1])} of ${b.models}</td></tr>`).join('')}</tbody></table></section>`).join('')}</div>
<h2>Ranked nearby</h2><ul class="cols">${near.map(x => `<li>${x.rank}. ${modelLink(x)} <small>${x.score.toFixed(1)}</small></li>`).join('')}</ul>
<h2>Compare ${esc(m.name)}</h2><ul class="cols">${pairsOf(m).map(([a, b]) => { const o = a === m ? b : a; return `<li><a href="${pairPath(a, b)}">${esc(m.name)} vs ${esc(o.name)}</a></li>`; }).join('') || near.slice(0, 4).map(x => `<li><a href="/compare?m=${m.slug},${x.slug}" rel="nofollow">${esc(m.name)} vs ${esc(x.name)}</a></li>`).join('')}</ul>`,
  });
}

// ---------- Companies and benchmarks ----------

const orgs = [...v.companies].filter(([o]) => orgPages.has(o)).sort((a, b) => a[1][0].rank - b[1][0].rank);
for (const [o, ms] of orgs) await page({
  path: `/companies/${orgSlug(o)}`, title: `${o} AI models ranked (${month}) | ${NAME}`,
  description: `All ${ms.length} ranked ${o} models. The best is ${ms[0].name}, ${ordinal(ms[0].rank)} of ${total} AI models. Scores, prices and release dates, updated daily.`,
  h1: `${o} models ranked`, crumbs: [['Companies', '/companies'], [o, `/companies/${orgSlug(o)}`]], jsonld: [itemList(`${o} models`, ms)],
  lead: `${esc(o)} has ${ms.length} ranked models. The best is <b>${modelLink(ms[0])}</b>, ${ordinal(ms[0].rank)} of ${total} overall.`,
  body: table([['Rank', 1], ['Model', 1], ['Score'], ['Coding'], ['Reasoning'], ['Price in'], ['Price out']], ms.map(m => `<tr><td class="left rank"><b${medal(m.rank)}>${m.rank}</b></td><th scope="row" class="left name">${modelLink(m)}${m.open ? '<span class="tag">open</span>' : ''}<small>${day(m.date, true)}</small></th>${scoreCell(m.score, true)}${scoreCell(m.cats.coding)}${scoreCell(m.cats.reasoning)}<td>${price(m.input)}</td><td>${price(m.output)}</td></tr>`)),
});
await page({
  path: '/companies', title: `AI companies ranked by their best LLM (${month}) | ${NAME}`,
  description: `Which company has the best AI model? ${list(orgs.slice(0, 3).map(([o]) => o))} lead. Companies compared by their best-ranked LLM, updated daily.`,
  h1: 'AI companies ranked', crumbs: [['Companies', '/companies']], lead: `Companies in order of their best model. Those with at least three ranked models are listed.`,
  body: table([['Company', 1], ['Best model', 1], ['Score'], ['Overall rank'], ['Ranked models']], orgs.map(([o, ms]) => `<tr><th scope="row" class="left">${orgLink(o)}</th><td class="left">${modelLink(ms[0])}</td>${scoreCell(ms[0].score, true)}<td>${ms[0].rank}</td><td>${ms.length}</td></tr>`)),
});

await page({
  path: '/benchmarks', title: `LLM benchmarks: all ${data.benchmarks.length} explained and who leads | ${NAME}`,
  description: `The ${data.benchmarks.length} AI benchmarks behind the ranking, by category, with the leading model on each. Updated daily.`,
  h1: 'LLM benchmarks', crumbs: [['Benchmarks', '/benchmarks']], lead: `The ${data.benchmarks.length} benchmarks that make up the score, and which ranked model leads each one.`,
  body: Object.entries(data.categories).map(([id, t]) => `<h2 data-cat="${id}">${t}</h2>${table([['Benchmark', 1], ['Leader', 1], ['Result'], ['Models tested']], data.benchmarks.filter(b => b.category === id).map(b => { const m = models.filter(x => x.results[b.id]).sort((x, y) => x.results[b.id][1] - y.results[b.id][1] || x.rank - y.rank)[0]; return `<tr><th scope="row" class="left">${link(b.name, b.url)}</th><td class="left">${m ? modelLink(m) : '–'}</td><td>${m ? result(b, m.results[b.id][0]) : '–'}</td><td>${b.models}</td></tr>`; }))}`).join(''),
});

// ---------- How it works, privacy, not found ----------

const state = s => ({ ok: '', partial: ' Some of it could not be read.', stale: ` Could not be reached; using the copy from ${day(s.fetched)}.`, failed: ' Could not be reached.' })[s.status];
await page({
  path: '/how-it-works', title: `How the LLM ranking works | ${NAME}`, description: `How ${NAME} merges ${data.benchmarks.length} AI benchmarks into one score: where the data comes from, how tests of different difficulty are combined, and what the numbers mean.`,
  h1: 'How it works', crumbs: [['How it works', '/how-it-works']],
  body: `<h2>The score</h2>
<p>Averaging benchmarks is unfair, because models take different tests. So each benchmark is given a difficulty and each model an ability, fitted together so a hard test counts as hard and missing results don't count against anyone. Each of the ${Object.keys(data.categories).length} categories counts the same in total, so a category with many benchmarks doesn't outweigh one with few. The best model is set to 100 and the middle of the list to 50. The score takes no account of who made a model.</p>
<ul>
<li>Each model has one row, using its best result on each benchmark across reasoning-effort settings.</li>
<li>The range beside a rank is where the model lands in 90% of 150 re-runs with benchmarks picked at random. When ranges overlap, treat the models as roughly tied.</li>
<li>To be ranked, a model needs at least ${data.rules.minBenchmarks} benchmarks in ${data.rules.minCategories} categories.${data.rules.maxPerFamily ? ` Tests that one source runs together, such as LiveBench's or Arena's, count at most ${data.rules.maxPerFamily === 2 ? 'twice' : `${data.rules.maxPerFamily} times`}, so no model is ranked on one test suite alone. Epoch AI gathers many separate benchmarks, so its results can be enough by themselves.` : ''} ${data.rules.notRanked} models had too few results.</li>
<li>Category scores are on the same scale, but use fewer results, so they're noisier.</li>
<li>Two other combined indices, from Epoch (ECI) and Artificial Analysis (AA), are shown for comparison. They aren't part of the score, because they're built partly from benchmarks already counted here.</li>
<li>Prices are OpenRouter's starting price in US dollars per million tokens. Long prompts can cost more.</li>
</ul>
<h2>Sources</h2><ul>${data.sources.map(s => `<li>${link(s.name, s.url)} (${esc(s.note)}). ${s.asOf ? `Data from ${day(s.asOf)}.` : s.fetched ? `Fetched ${day(s.fetched)}${s.newest ? `; newest model from ${day(s.newest)}` : ''}.` : ''}${state(s)}</li>`).join('')}</ul>
<p>Data from Epoch AI, “Capabilities &amp; benchmarking”, <a href="https://epoch.ai/benchmarks" rel="noopener">epoch.ai/benchmarks</a>, and the <a href="https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset" rel="noopener">Arena leaderboard dataset</a>, both used under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a> and rescaled and merged here. Other data belongs to the sources listed.</p>
<h2 id="download">Download the ranking</h2><p>Our merged ranks and scores: <a href="/data/llm-leaders.csv">CSV</a> or <a href="/data/llm-leaders.json">JSON</a>, refreshed daily, under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>: please credit ${NAME} (llmleaders.win) with a link, and Epoch AI and Arena for the data behind it. For single benchmark results, go to the sources.</p>
<p>The code is <a href="https://github.com/Hoyle95/llmleaders.win" rel="noopener">open source</a> (AGPL-3.0), so anyone can check how the ranking is made. A copy has to say it's based on ${NAME}, with a link, and use a different name.</p>
<h2>Questions</h2>
<h3>Which LLM is the best right now?</h3><p>${modelLink(models[0])} has the highest overall score as of ${day(data.generated)}. The best choice depends on the job: see <a href="/best">the best LLM for every task</a>.</p>
${hasOpen ? `<h3>What is the best open-weight LLM?</h3><p>${modelLink(openRows[0])}, ranked ${ordinal(openRows[0].rank)} overall. See <a href="/best/open-source">all open-weight models</a>.</p>` : ''}
<h3>How often is it updated?</h3><p>Every day. Some sources publish less often than that.</p>
<h3>Why does the order differ from other leaderboards?</h3><p>Most leaderboards run one test or collect one kind of vote. This one combines ${data.benchmarks.length} of them.</p>`,
});
if (!policy) await page({ path: '/privacy', noindex: true, title: `Privacy policy | ${NAME}`, description: 'Added when the site is deployed.', h1: 'Privacy policy', body: '<p>The privacy policy is added when the site is deployed.</p>' });
await page({ path: '/404', noindex: true, title: `Page not found | ${NAME}`, description: 'This page does not exist.', h1: 'Page not found', body: '<p>That page doesn\'t exist, or the model is no longer ranked.</p><p><a class="button" href="/">See the leaderboard</a></p>' });

// ---------- Data files, sitemap, robots ----------

await mkdir(path.join(DIST, 'data'), { recursive: true });
const pub = (f, x) => writeFile(path.join(DIST, f), x);
const slim = m => ({ slug: m.slug, name: m.name, org: m.org, date: m.date, open: m.open, rank: m.rank, score: m.score, cats: m.cats, eci: m.eci, aa: m.aa, input: m.input, output: m.output, blended: m.blended, n: m.n });
await pub('data/models.json', JSON.stringify({ generated: data.generated, models: models.map(slim) }));
await pub('data/compare.json', JSON.stringify({ categories: data.categories, benchmarks: data.benchmarks.map(({ id, name, category, unit }) => ({ id, name, category, unit })), models: models.map(m => ({ ...slim(m), context: m.context, results: Object.fromEntries(Object.entries(m.results).map(([k, r]) => [k, r[0]])) })) }));
const open = m => ({ rank: m.rank, model: m.name, company: m.org, released: m.date, open_weights: m.open, score: m.score, ...Object.fromEntries(Object.keys(CATS).map(c => [c, m.cats[c] ?? null])), url: `${SITE}/models/${m.slug}` });
await pub('data/llm-leaders.json', JSON.stringify({ source: SITE, credit: 'LLM Leaders, from data by Epoch AI (CC BY 4.0), Arena (CC BY 4.0) and others', generated: data.generated, models: models.map(open) }, null, 1));
// A leading = + - @ would be run as a formula by spreadsheet apps.
const csv = x => { const s = String(x ?? '').replace(/^([=+\-@\t\r])/, typeof x === 'number' ? '$1' : "'$1"); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
await pub('data/llm-leaders.csv', [Object.keys(open(models[0])), ...models.map(m => Object.values(open(m)))].map(r => r.map(csv).join(',')).join('\n') + '\n');
await pub('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${written.map(([p, d]) => `<url><loc>${SITE}${p}</loc><lastmod>${d}</lastmod></url>`).join('\n')}\n</urlset>\n`);
await pub('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
await pub('version.txt', data.generated);
console.log(`Built ${written.length + 1} pages.`);
