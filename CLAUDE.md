# llmleaders.win

The idea: gather all the LLM benchmark scores and rankings, merge them into one list, and show it on a basic website
that uses free APIs or scraping to stay up to date.

Commands, common changes and troubleshooting are in [README.md](README.md). **Keep both files up to date** when
features, sources, scoring or setup change.

## Hosting

Public GitHub repo. Every morning a GitHub Action commits new scores to `main`, and Cloudflare Workers Builds deploys
every push. GitHub is the only thing that starts the update. Its schedule runs late by anything from minutes to many
hours, so the Action is scheduled every hour and `scripts/due.sh` lets the first run after 05:00 UTC do the work;
the rest stop in seconds. (A Cloudflare timer used to start it; it needed a token and was removed in December 2026.)
The live site is llmleaders.win (and www); the domain is attached in Cloudflare, not in
`wrangler.jsonc`, so deploys don't need access to its zone.

## Working rules

- **Licence: AGPL-3.0 (`LICENSE`) with additional terms in `NOTICE`**: copies must show "Based on LLM Leaders" with a
  link and use another name; the merged scores are CC BY 4.0. The footer's "Source code" link and the licence note under
  Download must stay, so the method stays open to checking. Don't edit `LICENSE`; terms go in `NOTICE`.
- **This repo is public: no personal information in it.** No real names, email addresses, local paths or other sites
  (llmleaders.win is fine).
  Commit with a GitHub no-reply address.
- Don't commit or push until asked. A push to `main` goes live. `git pull` first (the Action commits daily).
- No npm packages. Plain JavaScript (ES modules in `scripts/`, one plain script in `public/js/`).
- No cookies, and nothing saved in the browser at all (no localStorage), so no consent banner is needed. Keep it that
  way. The site is dark only; the theme button and its saved choice are gone. Visitor statistics are anonymous: the
  script is served first-party at `/_p/script.js` by another Worker, and `/_p/` must stay free on this site.
- **Block the tracker when testing the live site in a browser**, or the test counts as a visitor. Block `*/_p/*` before
  opening the first page (CDP `Network.setBlockedURLs`, Playwright `route.abort()`), and never disguise a headless
  browser's user agent. Localhost and curl are not counted.
- The privacy policy, the statistics script and the footer credit are added at deploy time from Cloudflare build
  variables (README, Hosting), so nothing personal is in the repo. Don't edit the policy here. If the site starts
  collecting anything new, the shared policy has to cover it first.
- British English on the page, in plain words.
- Keyless, free sources only. Nothing that needs an account.
- Source data is untrusted: the page sets it as text, never HTML, and only links `https://` URLs.
- The security policy blocks inline scripts and styles. It is in `public/_headers`
  (the local server reads it too). Bar widths are SVG attributes for this reason.
- Don't hand-edit anything in `data/`; `npm run update` writes it.
- The How it works page (`scripts/lib/explain.mjs`) is written for curious readers who aren't technical. When the
  method changes, change that page too, in the same plain words, and take its numbers from the data.

## How it fits together

Daily: `update.mjs` saves to `data/`. On every deploy: `build.mjs` turns `data/` into static HTML in `dist/` (not
committed). Pages are complete HTML, so search engines need no JavaScript; scripts only add sorting, sliders and compare.

- **Page addresses are permanent** (`data/slugs.json`, `data/pairs.json`). Never rename one: links and search
  rankings would break.
- Every page needs its own title, description, one h1, canonical link and an internal link to it. `npm run check`
  enforces this and runs before the daily publish.
- `lastmod` in the sitemap is when a model's results really changed, not the build date. Keep it honest.
- No page per benchmark: that would republish the sources' own leaderboards. Downloads hold only our merged scores.
  `/benchmarks` gives each one a line in our own words, its leader and a link to the source.
- Ranks are only compared between snapshots with the same `METHOD`.
- "Best value" means nothing cheaper (or equal) scores higher, at three input tokens per output token.

### Data flow

`update.mjs` loads every source in parallel -> `merge.mjs` joins them, using `names.mjs` to give
each model one key -> `rank.mjs` scores ->
`guard.mjs` checks it is plausible -> `data/leaderboard.json`. The site itself makes no outside requests.

### What is scored (`sources.mjs`, `merge.mjs`)

Benchmarks are chosen by rules, never one by one, so nobody can tilt the ranking by picking. A benchmark is scored when:

- someone other than the model's maker ran it, the same way for every model (no self-reported scores);
- it is one test, not a combined index;
- a model released in the last 12 months has been tested (Epoch), or the source updated it in that time (Vals);
- its source hasn't replaced it (Epoch's `superseded_by`, Vals's `archived`);
- at least 8 models have a result.

A `series` joins versions of one test (CritPt v1 and v2, WeirdML, OSWorld, ARC-AGI, Vals's versions) and one test run
by two sources (GPQA, SWE-bench, ProofBench, Terminal-Bench). A model counts only on the newest it has taken, so
nothing is counted twice; what is left of an old version is dropped if under 8 models. Everything left out is saved
with its reason (`leftOut`) and shown on `/benchmarks`. A new file in Epoch's download that nobody has set up goes in
`todo`, which the daily issue reports. To add a benchmark by hand that breaks a rule, change the rule instead.

Categories: coding, agents, professional work (law, finance, tax, medicine, office work), reasoning, maths, preference.
Preference is shown but not counted in the score (see Scoring).

### Scoring (`rank.mjs`)

- Models take different tests, so plain averages are unfair. Fits `score ~ a + s * ability` per benchmark by
  alternating least squares; missing results are left out.
- Percentages go through a logit, METR time through a log, Elo-like scores and dollars stay linear. Then each
  benchmark is standardised and capped at +/-3 SD.
- Every category gets the same total weight, split evenly over its benchmarks (since METHOD 3; before, 1 / sqrt(n)
  each, which let coding count twice as much as maths). The average benchmark has weight 1.
- **Human preference has weight 0** (`SHOWN_ONLY` in `rank.mjs`, METHOD 5, the owner's decision, December 2026): the
  score is about tested ability first, and votes on what people like are shown beside it. Its benchmarks are still
  fitted (difficulty and slope) to the abilities, so the category score is on the same scale, but they have no pull
  and don't count towards being ranked. The preference slider on the home page starts at 0 and adds it back. On
  hidden results of the tests that count, leaving it out predicts a little better (86.0% of pairs right against
  85.7%). Vote-based boards filed under coding and agents (Arena WebDev and Agent, Design Arena agents) still count.
- Models with few results are pulled towards the average: `LAMBDA` 0.5 means half of one average result at the
  average. It was chosen with `npm run validate` (hide 15% of results, predict them from the rest), as every such
  setting must be: by what predicts best, never by where a model lands.
- To be ranked: 4+ counted benchmarks in 2+ counted categories, where tests one source runs together (a `family`: LiveBench, Arena,
  MathArena, Vals, Design Arena) count at most twice. So no model is ranked on one test suite alone. Epoch's
  benchmarks have no family (they are separate tests), so 52 models are ranked on Epoch's counted benchmarks alone (December 2026).
- METHOD 4 (December 2026): benchmarks chosen by rule, Vals AI added, the professional work category, series, and the
  weaker pull to the average. 277 models on 116 benchmarks, from 218 on 45. METHOD 5, the same week: preference no
  longer counted, so 263 models on 112 benchmarks; 14 models that needed votes to qualify dropped out.
- A benchmark's `agreement` (rank correlation with the ranking made from all the others) is shown on `/benchmarks`
  and never used to drop one. Leaving out the low ones was tried and did not predict hidden results better; a low
  slope already gives such a test little pull.
- Rank range: 150 refits on resampled benchmarks, middle 90%, fixed seed.
- Displayed so the best model is 100 and the middle ranked model is 50.
- **Combined indices are never scored** (Epoch's ECI, the Artificial Analysis Index): they're built from benchmarks
  already counted. AA was scored until METHOD 2 and, alone in its category, outweighed every single benchmark.
- Nothing in the scoring may depend on who made a model. (Claude built this and Claude models rank near the top,
  so keep the method open to checking.)
- Checks saved with every update (`checks` in `leaderboard.json`, shown on How it works): rank correlation with
  Epoch's ECI (0.99 over 200 models), the Artificial Analysis Index (0.96 over 63) and the Vals Index (0.96 over 30),
  and how often the scores pick the better of two models on hidden results (86%). The indices share data with us,
  so they aren't independent proof.

### Name matching (`names.mjs`): the likeliest place for silent errors

- One row per model, keeping its best result across reasoning-effort settings.
- Exact match first (effort settings dropped, dates kept), then loose (dates and endings such as `preview` dropped),
  using Epoch's version table.
- Exact must come first: loose-only matching merged o1 with o1-preview, dated GPT-4o snapshots together, and
  DeepSeek V4 Pro 0813 with the earlier V4 Pro.
- `max` is not stripped as an ending because of models like Qwen3.8-Max.
- A plus sign is part of the name: Command R+ had been merged with Command R. When a fix like that changes the key
  of a ranked model, add it to `RENAMED` in `slugs.mjs` so the page keeps its address.
- Thinking on or off ("Think", "(off)", "-reasoning", "-non-reasoning") and how the weights are stored (BF16, FP8,
  NVFP4) are settings of one model. Vals writes them as endings on ids; rows for a model inside a product or with a
  search tool added (`-claude-code`, `-exa`, `-factory`...) are left out in `sources.mjs`, as are its `decision/` models.
- Snapshot dates written as year and month ("Mistral Medium 3 (2505)") are not stripped by rule, because the dated
  and undated names are sometimes different models. Each one is an alias.
- `npm run names` lists rows made of the same words, to look for missed matches.
- Epoch's version table has mistakes (it lists Qwen2.5-VL-72B as a version of Qwen2.5-72B). `SEPARATE` keeps such
  models on their own row; it is checked before the version table and loose matching.
- Pro mode (GPT-5.6 Sol Pro and so on) is its own model, as OpenRouter and most of Epoch treat it. Epoch writes some
  Pro runs as a setting of the normal model (`gpt-5.6-sol_promax`); `PRO` in `names.mjs` splits them off.
- After changing this, extend `test/merge.test.mjs` and check for wrong merges and duplicates in the output as well as running the tests.

## Source notes

- **Epoch**: columns differ per file, so each benchmark names its own. The loader warns about missing columns and
  scores outside 0-1. Old benchmarks (MMLU, GSM8K and so on) and replaced ones fall out by rule; `EPOCH_SKIP` lists
  the few files left out for another reason (its copies of LiveBench and WebDev Arena, the two halves of SpireClimb,
  and BTF-3, where lower is better). ECI is shown but not scored, as it is built from the same data. A model's
  release date is its earliest version's.
- **Vals AI**: tests every model itself, mostly on private questions. `/benchmarks` lists the pages; each page links
  its data (`/_astro/benchmark_view_<id>.<hash>.json`, the name changes with every build). `metadata` says what a
  benchmark is, so the rules read it: `archived`, `industry` (`index`, `beta` and `voice` are not scored; the rest
  map to our categories), `family` and `version` (a series), `updated`. Scores are 0-100. The Vals Index is kept for
  comparison only. Descriptions shown are ours (`VALS_ABOUT`), not copied. Three pages are fetched at a time.
- **Arena**: uses the Hugging Face `/rows` API because `/filter` often answers "index is loading". "Overall" rows
  come first. Uses the style-controlled boards where they exist. Search is left out (it tests search setups).
- **LiveBench**: a missing or empty suite is warned about by name, so the cached copy is kept. v2 data is at `livebench.ai/data/<release>/table.csv`; the release list is only in the site's
  script bundle. The CSVs in its GitHub repo stop at June 2026.
- **MathArena** (ETH Zurich and INSAIT, code MIT): new competitions and recent arXiv papers. Four summary tables, read
  from `/competition_tables/<id>` (HTML inside JSON). Only measured cells (`data-predicted="no"`) are used, never
  MathArena's own estimates. BrokenArXiv has 7 measured models and joins by itself at 8. Credit them (footer).
- **OpenRouter**: carries the Artificial Analysis Index and Design Arena Elos without a key. `:batch` and `:free`
  variants are skipped. Design Arena is two benchmarks: the mean over its "models" boards and over its "agents"
  boards, for models on at least 6. Prices are the base tier. It also fills gaps the other sources leave, and never
  overrides them: the day it listed a model (shown as "First listed"), open weights, longest answer, what a model
  reads, knowledge cut-off and retirement date.

Considered and left out: BenchLM (already an aggregate, CC BY-NC), llm-stats/zeroeval (API by request), Artificial
Analysis's own API (needs a key), Aider (last run October 2025) and the SWE-bench site (last entries February 2026). Checked December 2026: LiveCodeBench
(data not updated since August 2025), the Berkeley function-calling board (last update December 2025, and Epoch rates it
flawed), Scale SEAL (many boards deprecated, terms unclear), Hugging Face's official benchmark leaderboards (keyless,
but none of the entries on 70 boards were verified: they are scores from model cards, so self-reported), METR's own
file (the same data as Epoch's copy, newest model April 2026), SWE-rebench (window ends July 2026), HAL (models from
autumn 2025), Vectara's hallucination board (current, but small models top it: not a test of ability), EQ-Bench
(judged by an LLM), Kaggle (no keyless data), the Terminal-Bench site (its data is not offered to robots; Vals runs
Terminal-Bench 4).

## Open points

- Terms: Epoch and Arena are CC BY 4.0. Nothing clear on reuse was found for LiveBench, OpenRouter or Design Arena.
  Vals AI says "all rights reserved" and has no terms page; its robots.txt allows the pages read. The owner decided
  (December 2026) that credit is enough: Vals AI must stay credited and linked in the footer, on How it works and on
  every benchmark of theirs, and only merged scores are shown. If they object, removing its line from `SOURCES`
  switches it off (professional work then rests on three Epoch benchmarks).
  Artificial Analysis needs credit and says to contact them about redistribution.
