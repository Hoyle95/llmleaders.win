# llmrankings

The idea: gather all the LLM benchmark scores and rankings, merge them into one list, and show it on a basic website
that uses free APIs or scraping to stay up to date.

Commands, common changes and troubleshooting are in [README.md](README.md). **Keep both files up to date** when
features, sources, scoring or setup change.

## Hosting

Public GitHub repo. A daily GitHub Action commits new scores to `main`, and Cloudflare Workers Builds deploys every
push. The live site is llmleaders.win (and www); the domain is attached in Cloudflare, not in
`wrangler.jsonc`, so deploys don't need access to its zone.

## Working rules

- **This repo is public: no personal information in it.** No real names, email addresses, local paths or other sites
  (llmleaders.win is fine).
  Commit with a GitHub no-reply address.
- Commits and pushes are fine without asking. A push to `main` goes live. `git pull` first (the Action commits daily).
- No npm packages. Plain JavaScript (ES modules in `scripts/`, one plain script in `public/js/`).
- No cookies, localStorage or tracking. The theme follows the system setting.
- British English on the page, in plain words.
- Keyless, free sources only. Nothing that needs an account.
- Source data is untrusted: the page sets it as text, never HTML, and only links `https://` URLs.
- The security policy blocks inline scripts and styles. It is in both `public/_headers` and `scripts/serve.mjs`;
  change them together.
- Don't hand-edit `public/data/leaderboard.json` or `data/cache/`; `npm run update` rewrites them.

## How it fits together

`update.mjs` loads every source in parallel -> `names.mjs` gives each model one key -> `rank.mjs` scores ->
`public/data/leaderboard.json` -> `public/js/app.js` draws the table. The site itself makes no outside requests.

### Scoring (`rank.mjs`)

- Models take different tests, so plain averages are unfair. Fits `score ~ a + s * ability` per benchmark by
  alternating least squares; missing results are left out.
- Percentages go through a logit, METR time through a log, Elo-like scores and dollars stay linear. Then each
  benchmark is standardised and capped at +/-3 SD.
- A benchmark's weight is 1 / sqrt(number in its category), so crowded categories don't take over.
- Models with few results are pulled towards the average. To be ranked: 4+ benchmarks in 2+ categories.
- Rank range: 150 refits on resampled benchmarks, middle 90%, fixed seed.
- Displayed so the best model is 100 and the middle ranked model is 50.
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
- After changing this, check for wrong merges and duplicates in the output as well as running the tests.

## Source notes

- **Epoch**: columns differ per file, so each benchmark names its own. The loader warns about missing columns and
  scores outside 0-1. Old or saturated benchmarks (MMLU, GSM8K, AIME and so on) and Epoch's copies of LiveBench and
  WebDev Arena are left out on purpose. ECI is shown but not scored, as it is built from the same data.
- **Arena**: uses the Hugging Face `/rows` API because `/filter` often answers "index is loading". "Overall" rows
  come first. Uses the style-controlled boards where they exist. Search is left out (it tests search setups).
- **LiveBench**: v2 data is at `livebench.ai/data/<release>/table.csv`; the release list is only in the site's
  script bundle. The CSVs in its GitHub repo stop at June 2026.
- **OpenRouter**: carries the Artificial Analysis Index and Design Arena Elos without a key. `:batch` and `:free`
  variants are skipped. Design Arena is the mean over its "models" categories, for models with at least 6.
  Prices are the base tier.

Considered and left out: BenchLM (already an aggregate, CC BY-NC), llm-stats/zeroeval (API by request), Artificial
Analysis's own API (needs a key), Aider (last run October 2025) and the SWE-bench site (last entries February 2026).

## Open points

- Redistribution terms for Arena, LiveBench, OpenRouter, Artificial Analysis and Design Arena haven't been checked.
  Artificial Analysis says to contact them.
- Ideas not started: rank history over time, value for money (score against price), comparing models side by side.
