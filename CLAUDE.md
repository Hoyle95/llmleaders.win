# llmleaders.win

The idea: gather all the LLM benchmark scores and rankings, merge them into one list, and show it on a basic website
that uses free APIs or scraping to stay up to date.

Commands, common changes and troubleshooting are in [README.md](README.md). **Keep both files up to date** when
features, sources, scoring or setup change.

## Hosting

Public GitHub repo. A daily GitHub Action commits new scores to `main`, and Cloudflare Workers Builds deploys every
push. GitHub starts its schedule 8 to 9 hours late, so `worker.js` starts the job at 05:30 UTC through the GitHub API
(secrets `GITHUB_REPO` and `GITHUB_TOKEN`, set in Cloudflare only); the GitHub schedule stays as a backup. The live site is llmleaders.win (and www); the domain is attached in Cloudflare, not in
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
- No cookies, and nothing in localStorage except the theme choice, so no consent banner is needed. Keep it that way. The theme button
  (`public/js/theme.js`) saves only "light" or "dark", only when pressed; the privacy policy describes exactly that. The note beside it must be visible before
  pressing: EU guidance (WP194, 3.6) needs that to keep a preference longer than a session without a banner. Visitor statistics are anonymous: the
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

## How it fits together

Daily: `update.mjs` saves to `data/`. On every deploy: `build.mjs` turns `data/` into static HTML in `dist/` (not
committed). Pages are complete HTML, so search engines need no JavaScript; scripts only add sorting, sliders and compare.

- **Page addresses are permanent** (`data/slugs.json`, `data/pairs.json`). Never rename one: links and search
  rankings would break.
- Every page needs its own title, description, one h1, canonical link and an internal link to it. `npm run check`
  enforces this and runs before the daily publish.
- `lastmod` in the sitemap is when a model's results really changed, not the build date. Keep it honest.
- No page per benchmark: that would republish the sources' own leaderboards. Downloads hold only our merged scores.
- Ranks are only compared between snapshots with the same `METHOD`.
- "Best value" means nothing cheaper (or equal) scores higher, at three input tokens per output token.

### Data flow

`update.mjs` loads every source in parallel -> `merge.mjs` joins them, using `names.mjs` to give
each model one key -> `rank.mjs` scores ->
`guard.mjs` checks it is plausible -> `data/leaderboard.json`. The site itself makes no outside requests.

### Scoring (`rank.mjs`)

- Models take different tests, so plain averages are unfair. Fits `score ~ a + s * ability` per benchmark by
  alternating least squares; missing results are left out.
- Percentages go through a logit, METR time through a log, Elo-like scores and dollars stay linear. Then each
  benchmark is standardised and capped at +/-3 SD.
- Every category gets the same total weight, split evenly over its benchmarks (METHOD 3; before, 1 / sqrt(n) each,
  which let coding count twice as much as maths). The overall total is kept, so the pull to the average is unchanged.
- Models with few results are pulled towards the average. To be ranked: 4+ benchmarks in 2+ categories, where tests
  one source runs together (a `family`: LiveBench, Arena, MathArena) count at most twice. So no model is ranked on one
  test suite alone; LiveBench's 7 suites used to be enough by themselves. Epoch's benchmarks have no family (they are
  separate tests), so 17 models are ranked on Epoch alone (December 2026).
- Rank range: 150 refits on resampled benchmarks, middle 90%, fixed seed.
- Displayed so the best model is 100 and the middle ranked model is 50.
- **Combined indices are never scored** (Epoch's ECI, the Artificial Analysis Index): they're built from benchmarks
  already counted. AA was scored until METHOD 2 and, alone in its category, outweighed every single benchmark.
- Nothing in the scoring may depend on who made a model. (Claude built this and Claude models rank near the top,
  so keep the method open to checking.)
- Sanity check when built: 0.98 Spearman correlation with Epoch's ECI over 173 models. They share data, so it isn't
  independent proof.

### Name matching (`names.mjs`): the likeliest place for silent errors

- One row per model, keeping its best result across reasoning-effort settings.
- Exact match first (effort settings dropped, dates kept), then loose (dates and endings such as `preview` dropped),
  using Epoch's version table.
- Exact must come first: loose-only matching merged o1 with o1-preview, dated GPT-4o snapshots together, and
  DeepSeek V4 Pro 0813 with the earlier V4 Pro.
- `max` is not stripped as an ending because of models like Qwen3.8-Max.
- Epoch's version table has mistakes (it lists Qwen2.5-VL-72B as a version of Qwen2.5-72B). `SEPARATE` keeps such
  models on their own row; it is checked before the version table and loose matching.
- Pro mode (GPT-5.6 Sol Pro and so on) is its own model, as OpenRouter and most of Epoch treat it. Epoch writes some
  Pro runs as a setting of the normal model (`gpt-5.6-sol_promax`); `PRO` in `names.mjs` splits them off.
- After changing this, extend `test/merge.test.mjs` and check for wrong merges and duplicates in the output as well as running the tests.

## Source notes

- **Epoch**: columns differ per file, so each benchmark names its own. The loader warns about missing columns and
  scores outside 0-1. Old or saturated benchmarks (MMLU, GSM8K, AIME and so on) and Epoch's copies of LiveBench and
  WebDev Arena are left out on purpose. ECI is shown but not scored, as it is built from the same data.
- **Arena**: uses the Hugging Face `/rows` API because `/filter` often answers "index is loading". "Overall" rows
  come first. Uses the style-controlled boards where they exist. Search is left out (it tests search setups).
- **LiveBench**: a missing or empty suite is warned about by name, so the cached copy is kept. v2 data is at `livebench.ai/data/<release>/table.csv`; the release list is only in the site's
  script bundle. The CSVs in its GitHub repo stop at June 2026.
- **MathArena** (ETH Zurich and INSAIT, code MIT): new competitions and recent arXiv papers. Two summary tables, read
  from `/competition_tables/<id>` (HTML inside JSON). Only measured cells (`data-predicted="no"`) are used, never
  MathArena's own estimates. Credit them (footer).
- **OpenRouter**: carries the Artificial Analysis Index and Design Arena Elos without a key. `:batch` and `:free`
  variants are skipped. Design Arena is the mean over its "models" categories, for models with at least 6.
  Prices are the base tier.

Considered and left out: BenchLM (already an aggregate, CC BY-NC), llm-stats/zeroeval (API by request), Artificial
Analysis's own API (needs a key), Aider (last run October 2025) and the SWE-bench site (last entries February 2026). Checked December 2026: LiveCodeBench
(data not updated since August 2025), the Berkeley function-calling board (last update December 2025, and Epoch rates it
flawed), Scale SEAL (many boards deprecated, terms unclear). Worth a look later: Vals.ai (check terms and a data
feed), Kaggle Game Arena (no current data found).

## Open points

- Terms: Epoch and Arena are CC BY 4.0. Nothing clear on reuse was found for LiveBench, OpenRouter or Design Arena.
  Artificial Analysis needs credit and says to contact them about redistribution.
