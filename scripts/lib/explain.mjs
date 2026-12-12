// The "How it works" page: the whole method in plain words, for readers who are curious but not technical.
// Every number comes from the data, so the page can't drift from what the code does.
import { NAME, esc, link, day, list, num, ordinal } from './html.mjs';
import { CATS } from './view.mjs';

const REPO = 'https://github.com/Hoyle95/llmleaders.win';
const times = n => (n === 2 ? 'twice' : `${n} times`);
const pct = x => `${Math.round(x * 100)}%`;

// { data, models, openRows, modelLink } -> { description, lead, body }
export function howItWorks({ data, models, openRows, modelLink }) {
  const benchmarks = data.benchmarks, nB = benchmarks.length, nM = models.length, rules = data.rules, checks = data.checks || {};
  const cats = Object.entries(data.categories).map(([id, title]) => ({ id, title, n: benchmarks.filter(b => b.category === id).length, ...CATS[id] }));
  // Categories shown beside the score but not counted in it (human preference).
  const shown = new Set(rules.shownOnly || []), counted = cats.filter(c => !shown.has(c.id)), aside = cats.filter(c => shown.has(c.id));
  const nScored = counted.reduce((s, c) => s + c.n, 0);
  const most = [...counted].sort((a, b) => b.n - a.n)[0], fewest = [...counted].sort((a, b) => a.n - b.n)[0];
  const results = checks.results || benchmarks.reduce((s, b) => s + b.models, 0);
  const state = s => ({ ok: '', partial: ' Some of it could not be read today.', stale: ` Could not be reached today, so the copy from ${day(s.fetched)} is used.`, failed: ' Could not be reached.' })[s.status];
  const about = {
    epoch: 'A research group that runs many benchmarks itself and gathers results from other testers. The biggest source here.',
    arena: 'A site where people put a question to two unnamed models and vote for the better answer. Millions of votes become a rating for each model.',
    livebench: 'A set of tests whose questions are replaced regularly, so models cannot have seen them in training.',
    matharena: 'Maths problems from competitions and research papers that came out after the models were made, run by two universities.',
    vals: 'A company that tests models on the work of lawyers, accountants, doctors and programmers, mostly with questions it keeps private.',
    openrouter: 'A service that sells access to most models. It gives us prices, and it passes on Design Arena votes and the Artificial Analysis Index.',
  };
  const check = (id, name) => (checks[id] ? `<li>${name}: <b>${checks[id].correlation.toFixed(2)}</b>, over the ${checks[id].models} models both lists have.</li>` : '');

  const body = `<ol class="flow" aria-label="The steps, in short">
<li><b>${data.sources.length} sources</b><small>publish test results</small></li>
<li><b>One row per model</b><small>names are matched up</small></li>
<li><b>${nScored} benchmarks</b><small>chosen by fixed rules</small></li>
<li><b>One score</b><small>hard tests count as hard</small></li>
<li><b>${nM} models ranked</b><small>updated every day</small></li>
</ol>
<p class="pills"><a href="#basics">The basics</a><a href="#average">Why not an average?</a><a href="#steps">The score, step by step</a><a href="#rules">Which benchmarks count</a><a href="#ranked">Who is ranked</a><a href="#range">How sure is a rank?</a><a href="#checks">Checking it works</a><a href="#limits">What it can't tell you</a><a href="#fair">Is it fair?</a><a href="#sources">Sources</a><a href="#download">Download</a><a href="#questions">Questions</a><a href="#words">Words explained</a></p>

<h2 id="basics">The basics</h2>
<p><b>What is being ranked?</b> Large language models, or LLMs: the kind of AI behind chatbots such as ChatGPT, Claude and Gemini. You give one some text, and often pictures or files, and it writes back. New ones come out every few weeks, and each is announced as the best yet.</p>
<p><b>What is a benchmark?</b> A test for these models: a fixed set of questions or tasks, marked the same way for every model. Some are exam questions with one right answer. Some hand the model a computer and a job, such as fixing a real bug in a real program. Some ask people to choose between two answers without knowing which model wrote which. A result is usually the share the model got right.</p>
<p><b>What is the problem?</b> There are hundreds of benchmarks. Each has its own league table, and no two tables agree. One model is top at maths, another at writing software, a third is the one people like talking to. Working out which model is strongest overall means reading dozens of tables. ${NAME} reads them for you and joins them into one.</p>

<h2 id="average">Why not just average the results?</h2>
<p>It is the obvious thing to do, and it goes wrong for three reasons: models take different tests, some tests are far harder than others, and tests are scored in different units. A small made-up example shows the trouble.</p>
<div class="table small"><table><thead><tr><th scope="col" class="left">Model</th><th scope="col">Easy quiz</th><th scope="col">Hard exam</th><th scope="col">Plain average</th></tr></thead><tbody>
<tr><th scope="row" class="left">Model A</th><td>90%</td><td class="none">not tested</td><td>90</td></tr>
<tr><th scope="row" class="left">Model B</th><td>85%</td><td>40%</td><td>62.5</td></tr>
<tr><th scope="row" class="left">Model C</th><td class="none">not tested</td><td>45%</td><td>45</td></tr>
</tbody></table></div>
<p>By plain average, A is miles ahead and C is last. But look again. A and B both took the quiz, and A did slightly better. B and C both took the exam, and C did slightly better. So all three are close, and C may well be the best of them. The average punished B and C for sitting a hard exam and rewarded A for skipping it.</p>
<p>The score on this site reasons the way you just did. It works out that the exam is hard, so 45% on it is a good result, and it compares models through the tests they share.</p>

<h2 id="steps">How the score is made, step by step</h2>
<ol class="steps">
<li><h3>Collect the results</h3>
<p>Every morning a program downloads the newest results from each source. Nothing is typed in by hand, and we don't test any model ourselves: every number comes from someone who published it. Today that is ${num(results)} results on ${nB} benchmarks.</p></li>
<li><h3>Work out which results belong to the same model</h3>
<p>Each source spells names its own way: “Claude Opus 5.5 (High)”, “claude-opus-5-5_max” and “Anthropic: Claude Opus 5.5” are one model, and become one row. This is the easiest place to make a mistake, so it has the most checks.</p>
<p>Many models can be told to think for longer before answering. We keep one row per model and use its best result on each test, whatever the setting. Models that really are different stay apart, even when their names are close.</p></li>
<li><h3>Put every result on a scale that can be compared</h3>
<p>Going from 50% to 55% is a small step. Going from 94% to 99% is a big one: the mistakes fall from six in a hundred to one in a hundred. So percentages are stretched near the top and the bottom to show this. Scores with no upper limit, such as “how many minutes of work can it do alone”, are squeezed, so that doubling counts the same wherever it happens. Ratings like the points used in chess are left as they are.</p>
<p>Then each benchmark is rescaled so its results are spread out by the same amount, and a result far out on its own is capped, so one freak number can't swing a model's score.</p></li>
<li><h3>Find how hard each test is and how able each model is, together</h3>
<p>This is the heart of it. Every model gets one number: its <b>ability</b>. Every benchmark gets two: how <b>hard</b> it is, and how sharply it <b>separates</b> weak models from strong ones. The computer looks for the set of numbers that best explains all ${num(results)} results at once, so that “this model, on this test, should score about this much” is as close to the truth as it can be made.</p>
<p>It starts from a guess. It improves the models' abilities using the tests, then improves the tests' numbers using the models, and goes round 60 times, by which point nothing changes any more. A missing result is left out. It never counts as a zero.</p>
<p>A useful side effect: a test that puts models in a jumbled order compared with all the others ends up with a low “separates” number, so it has little pull on the score. A test that agrees with the rest has more.</p></li>
<li><h3>Give each kind of skill the same say</h3>
<p>Benchmarks are sorted into ${cats.length} categories: ${list(cats.map(c => `${esc(c.title.toLowerCase())} (${c.n})`))}. There are ${most.n} ${esc(most.name)} benchmarks and only ${fewest.n} for ${esc(fewest.name)}. If every benchmark counted the same, this would mostly be a ${esc(most.name)} ranking. So each ${aside.length ? 'category that tests what a model can do' : 'category'} gets the same total weight, shared equally among its benchmarks.</p>${aside.length ? `
<p id="preference"><b>${esc(list(aside.map(c => c.title)))} is shown, but not counted.</b> Its ${aside.reduce((s, c) => s + c.n, 0)} benchmarks are votes: people see two answers without knowing which model wrote which, and pick the one they like. That measures something real, but what people like is not always what is right, so the overall score is about tested ability first and leaves the votes out. Every model's preference score is still shown beside it, and “Make your own ranking” on the <a href="/">home page</a> lets you count it as much as you like.</p>` : ''}</li>
<li><h3>Be careful with models that have few results</h3>
<p>A model with four results might just have been lucky in which four. So every model is treated as if it also had half of one extra result, exactly at the average. For a model with fifty results this changes nothing you could see. For a model with four it pulls the score a little towards the middle, until more results arrive.</p></li>
<li><h3>Turn ability into a score</h3>
<p>Last, the abilities are put on a friendlier scale: <b>the best model is 100, and the model in the middle of the ranking is 50</b>. A score of 75 is halfway between a typical ranked model and the best one. Old, weak models can score below zero.</p>
<p>The scores are not percentages, and they are measured against the other models. So a model's score can move when a new model arrives, even if its own results haven't changed.</p></li>
</ol>

<h2 id="rules">Which benchmarks count</h2>
<p>If someone picked the benchmarks by hand, they could tilt the ranking without meaning to. So a benchmark is in or out by rules that anyone can check:</p>
<ul>
<li><b>Tested independently.</b> The results come from someone who runs the test the same way for every model. Scores that a company reports for its own model are not used.</li>
<li><b>One test, not a mix.</b> Other people's combined scores are left out (<a href="#indices">see below</a>).</li>
<li><b>Still in use.</b> A model released in the last 12 months has been tested on it, or the source has updated it in that time. Old tests that every new model passes tell us nothing.</li>
<li><b>Counted once.</b> When a test has a newer version, a model counts only on the newest version it has taken. The same goes for one test run by two sources.</li>
<li><b>Enough models.</b> At least 8 models have a result.</li>
</ul>
<p>Today ${nB} benchmarks pass${aside.length ? `, and ${nScored} of them count in the score (<a href="#preference">all but ${esc(list(aside.map(c => c.name)))}</a>)` : ''}. The <a href="/benchmarks">benchmarks page</a> says what each one measures and who leads it, and lists <a href="/benchmarks#left-out">those left out and why</a>.</p>

<h2 id="ranked">Who gets ranked</h2>
<p>A model needs results on at least ${rules.minBenchmarks} benchmarks, in at least ${rules.minCategories} categories.${aside.length ? ` Only benchmarks that count in the score count here, so ${esc(list(aside.map(c => c.name)))} votes alone can't get a model ranked.` : ''} Tests that one source runs as a set, such as LiveBench's, Arena's, MathArena's or Vals AI's, count at most ${times(rules.maxPerFamily)} towards those ${rules.minBenchmarks}, so no model is ranked on one set of tests alone. Epoch AI gathers many separate benchmarks from different testers, so its results can be enough by themselves.</p>
<p>${nM} models are ranked. Another ${rules.notRanked} have some results, but too few to rank fairly.</p>

<h2 id="range">How sure is a rank?</h2>
<p>Beside each rank is a range, such as 3–6. To get it, the whole calculation is run 150 more times, each time with a different random pick of benchmarks: some are left out, some are counted twice. The range is where the model landed in 90% of those runs.</p>
<p><b>If two models' ranges overlap, treat them as tied.</b> Which one is “ahead” depends on which tests you happen to look at. A wide range means the model has few results, or its results disagree with each other.</p>

<h2 id="categories">Category scores</h2>
<p>Each model also gets a score for each category, worked out from that category's benchmarks alone, on the same scale as the overall score. Three things to know:</p>
<ul>
<li>They use fewer results, so they are less certain than the overall score.</li>
<li>A category score can be above 100. That means the model is better at that one thing than the overall leader is across everything.</li>
<li>To appear in a category's list, a model needs at least two or three results in it.</li>
</ul>
<p>${cats.map(c => `<b>${esc(c.title)}</b>: ${esc(c.about || '')}`).join(' ')}</p>

<h2 id="checks">Checking that it works</h2>
<p>A method like this could be wrong in ways that are hard to see, so it is tested in four ways.</p>
<ul>
${checks.hidden ? `<li><b>Predicting hidden results.</b> We hide some of the results, work out the scores from the rest, and see whether the scores predict what was hidden. Take two models and a test where both results were hidden: the model with the higher score did better <b>${pct(checks.hidden)}</b> of the time. Choices such as how strongly to pull towards the middle were made by what predicts best, never by where any model ends up.</li>` : ''}
<li><b>Comparing with other people's rankings.</b> Three other groups publish their own combined index. We don't use them in the score, so they make an outside check. On a scale where 1 is the very same order and 0 is no relation:<ul>${check('eci', "Epoch's index (ECI)")}${check('aa', 'the Artificial Analysis Index')}${check('vals', 'the Vals Index')}</ul>They use some of the same test results as we do, so this shows the sums are sound, not that the ranking is beyond question.</li>
<li><b>A daily sanity check.</b> Before anything is published, the new ranking is compared with yesterday's. If many models have vanished, or the order has been scrambled, nothing is published until a person has looked.</li>
<li><b>Showing which tests agree.</b> The <a href="/benchmarks">benchmarks page</a> shows how closely each test's order matches the ranking made from all the others. It is shown for interest and never used to drop a test: one that disagrees may be measuring something real that the others miss.</li>
</ul>

<h2 id="limits">What the score can't tell you</h2>
<ul>
<li><b>Whether a model is right for you.</b> The score measures tests, not your work. The top model overall may not be the best at what you need, so look at the <a href="/best">lists for each kind of task</a>.</li>
<li><b>Small differences.</b> A gap of a point or two is noise. Use the ranges.</li>
<li><b>Anything not tested.</b> Speed, safety, tone, honesty about what it doesn't know, and how pleasant a model is to use are not in the score. Price is shown beside it, and on the <a href="/value">value page</a>.</li>
<li><b>New models, at first.</b> A model released last week has few results. Its rank will be uncertain, and may move a lot in its first month.</li>
<li><b>How the model was set up.</b> The same model can score differently depending on how long it is allowed to think and which tools it is given. We take the best published result, which favours models that have been tested in many ways.</li>
<li><b>Leaked tests.</b> Models learn from text on the internet, and old test questions end up there. A model may have seen the answers. This is why old tests are dropped, and why several sources use new or private questions.</li>
<li><b>What people like is not always what is right.</b> The human preference category counts votes. A confident, friendly wrong answer can win a vote.${aside.length ? ' That is why it is <a href="#preference">shown beside the score and not counted in it</a>.' : ''}</li>
</ul>

<h2 id="fair">Is it fair? Who made this?</h2>
<p>Much of this site and its method was built with Claude, an AI model made by Anthropic, and Anthropic's models are in the ranking. You shouldn't have to take that on trust, so the method is made to be checked:</p>
<ul>
<li>Nothing in the scoring knows which company made a model. The sums only see results.</li>
<li>Benchmarks are chosen by the rules above, not one by one.</li>
<li>All of the code is <a href="${REPO}" rel="noopener">public</a>, including the tests that guard against mistakes, and the merged ranking can be <a href="#download">downloaded</a>.</li>
<li>The settings were chosen by how well they predict hidden results, as described above.</li>
</ul>
<p>If you find a mistake, please report it on the <a href="${REPO}/issues" rel="noopener">source code page</a>.</p>

<h2 id="indices">The other indices</h2>
<p>Epoch AI (ECI), Artificial Analysis (AA) and Vals AI each publish one number per model that already combines many benchmarks. We show them beside our score for comparison. They are not part of it, because they are built from benchmarks we already count: adding them would count the same results twice.</p>

<h2 id="prices">Prices</h2>
<p>Prices are OpenRouter's starting price in US dollars per million tokens (a token is about three quarters of a word). Models charge separately for what they read (“in”) and what they write (“out”). The combined price on the value page counts three tokens read for every one written, which is typical. Long prompts can cost more, and a model that thinks for longer uses more tokens for the same job.</p>

<h2 id="sources">Sources</h2>
<ul>${data.sources.map(s => `<li><b>${link(s.name, s.url)}</b>. ${esc(about[s.id] || s.note)} ${s.asOf ? `Data from ${day(s.asOf)}.` : s.fetched ? `Fetched ${day(s.fetched)}${s.newest ? `; newest model from ${day(s.newest)}` : ''}.` : ''}${state(s)}</li>`).join('')}</ul>
<p>Data from Epoch AI, “Capabilities &amp; benchmarking”, <a href="https://epoch.ai/benchmarks" rel="noopener">epoch.ai/benchmarks</a>, and the <a href="https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset" rel="noopener">Arena leaderboard dataset</a>, both used under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a> and rescaled and merged here. Other data belongs to the sources listed. We are not connected to any of them.</p>
<p>Only sources that anyone can read without an account or a payment are used, so that anyone can repeat the work.</p>

<h2 id="download">Download the ranking</h2><p>Our merged ranks and scores: <a href="/data/llm-leaders.csv">CSV</a> or <a href="/data/llm-leaders.json">JSON</a>, refreshed daily, under <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener">CC BY 4.0</a>: please credit ${NAME} (llmleaders.win) with a link, and Epoch AI and Arena for the data behind it. For single benchmark results, go to the sources.</p>
<p>The code is <a href="${REPO}" rel="noopener">open source</a> (AGPL-3.0), so anyone can check how the ranking is made. A copy has to say it's based on ${NAME}, with a link, and use a different name.</p>

<h2 id="questions">Questions</h2>
<h3>Which LLM is the best right now?</h3><p>${modelLink(models[0])} has the highest overall score as of ${day(data.generated)}${models[0].range && models[1]?.range && models[1].range[0] <= models[0].range[1] ? `, though its range overlaps with ${modelLink(models[1])}, so the two are close to tied` : ''}. The best choice depends on the job: see <a href="/best">the best LLM for every task</a>.</p>
${openRows.length ? `<h3>What is the best open-weight LLM?</h3><p>${modelLink(openRows[0])}, ranked ${ordinal(openRows[0].rank)} overall. See <a href="/best/open-source">all open-weight models</a>.</p>` : ''}
<h3>How often is it updated?</h3><p>Every morning. From 05:00 UTC (5 in the morning in London in winter, 6 in summer) a program fetches the newest results, works out the ranking again and publishes it, usually within an hour or two. The date at the top of every page shows the last update. Some sources publish less often than that, and if the new ranking fails its checks, yesterday's stays up until someone has looked.</p>
<h3>Why does the order differ from other leaderboards?</h3><p>Most leaderboards run one test or collect one kind of vote. This one combines ${nScored} of them, and allows for how hard each is.</p>
<h3>Why isn't a model I know in the list?</h3><p>It probably has too few independent results yet: a model needs ${rules.minBenchmarks} benchmarks in ${rules.minCategories} categories. New models usually appear within days of release, once testers have run them. Models that only their maker has tested are never ranked.</p>
<h3>Why did a model's rank change when it has no new results?</h3><p>Ranks are places in a queue. When a new model arrives above it, everything below moves down one. A new benchmark can also change how hard the old ones look. The up and down arrows on the home page ignore models that are new to the list.</p>
<h3>Do you test the models yourselves?</h3><p>No. Every result comes from one of the sources above. This site only does the joining up.</p>
<h3>Does the site track me?</h3><p>It sets no cookies and saves nothing on your device. Visits are counted without identifying anyone. The <a href="/privacy">privacy policy</a> has the details.</p>

<h2 id="words">Words explained</h2>
<dl class="gloss">
<dt>LLM (large language model)</dt><dd>A program trained on a vast amount of text to predict what comes next, which turns out to be enough to answer questions, write and reason. “Model” on this site always means one of these.</dd>
<dt>Benchmark</dt><dd>A fixed test for models, marked the same way for all of them.</dd>
<dt>Agent</dt><dd>A model left to do a job in many steps by itself: it reads files, runs programs, browses the web, checks its own work and carries on until it is done.</dd>
<dt>Token</dt><dd>The unit models read and write in, about three quarters of an English word. Prices are per million tokens.</dd>
<dt>Context</dt><dd>How much a model can take in at once, in tokens. A context of 200,000 tokens is roughly a long novel.</dd>
<dt>Open weights</dt><dd>The model itself can be downloaded and run on your own computers, instead of only being used through its maker's service. Often loosely called open source.</dd>
<dt>Reasoning effort</dt><dd>A setting on many models for how long they think before answering. More thinking usually means better answers that cost more and take longer.</dd>
<dt>Elo</dt><dd>The rating system used in chess. Win against a strong opponent and your rating rises a lot; win against a weak one and it barely moves. Arena uses it for votes between models.</dd>
<dt>Harness</dt><dd>The program wrapped around a model during a test, which gives it tools such as a file browser or a terminal. The same model can do better or worse in a different harness.</dd>
<dt>Combined index</dt><dd>One number made from many benchmarks. Ours is the score on this site; others are Epoch's ECI, the Artificial Analysis Index and the Vals Index.</dd>
</dl>`;

  return {
    description: `How ${NAME} merges ${nScored} AI benchmarks into one score, explained in plain words: what a benchmark is, why averages mislead, how hard tests are allowed for, and what the numbers can and can't tell you.`,
    lead: `The short version: we collect the results of ${nScored} tests of AI models from ${data.sources.length} places, work out how hard each test is, and give every model one score. The long version is below. It is written for the curious, and needs no maths.`,
    body,
  };
}
