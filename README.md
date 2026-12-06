# LLM Leaders

Merges LLM benchmark scores from several public sources into one ranking, shown on a static website with a page per model:
**[llmleaders.win](https://llmleaders.win)**, updated daily.

Plain Node and plain JavaScript. No npm packages, API keys or cookies. Visitor statistics on the live site are anonymous.

## Start

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install.

```
git clone <this repo>
cd llmleaders.win
npm start
```

Open http://localhost:8080. Press **Ctrl+C** in the terminal to stop.

If the scores are missing or over 12 hours old, starting refreshes them first (usually under 30 seconds).

## Update the scores

```
npm run update
```

Then restart the server (`npm start`), which rebuilds the site.

Each source is listed with a status:

| Status | Meaning |
|---|---|
| `ok` | Fetched, everything read |
| `partial` | Fetched, but some of it couldn't be read. The reason is in brackets |
| `stale` | Couldn't be fetched, so the last good copy in `data/cache/` is used |
| `failed` | Couldn't be fetched and there is no saved copy |

If no source can be fetched, or the new ranking looks wrong (many models or benchmarks lost or added, or the order
changed too much for one day), nothing is changed and the command exits with an error. If the change is right, run
`npm run update -- --force`.

## All commands

| Command | What it does |
|---|---|
| `npm start` | Refresh if over 12 hours old, build, then serve the site locally |
| `npm run update` | Refresh the scores now |
| `npm run update -- --force` | Refresh even if the result looks wrong |
| `npm run build` | Build the site into `dist/` |
| `npm run check` | Check the built site for broken links, titles, structured data and so on |
| `npm test` | Run the tests |
| `$env:PORT=8090; npm start` | Use another port (PowerShell; lasts until the window is closed) |
| `PORT=8090 npm start` | Use another port (Git Bash) |
| `npx wrangler deploy --dry-run` | Check the Cloudflare setup without publishing |
| `npx wrangler deploy` | **Publish** the site to Cloudflare by hand. Normally not needed, see Hosting |
| `gh workflow run update.yml` | Run the daily update now, on GitHub |

If PowerShell refuses to run `npm`, run the scripts directly: `node scripts/serve.mjs` or `node scripts/update.mjs`.

## Common changes

| To... | Edit |
|---|---|
| Add an Epoch benchmark | Add a line to `EPOCH` in `scripts/lib/sources.mjs` |
| Add an Arena board | Add a line to `ARENA` in `scripts/lib/sources.mjs` |
| Add a source | Write a loader in `scripts/lib/sources.mjs` and list it in `SOURCES` |
| Join one model listed under two names | Add a line to `ALIASES` in `scripts/lib/names.mjs` |
| Keep apart two models that were merged | Add its exact key to `SEPARATE` in `scripts/lib/names.mjs` |
| Change how many results a model needs | `MIN_BENCHMARKS`, `MIN_CATEGORIES` and `MAX_PER_FAMILY` in `scripts/update.mjs` |
| Change page text or add a page | `scripts/build.mjs` |
| Change the shared header, footer or meta tags | `scripts/lib/html.mjs` |
| Change styles or browser scripts | `public/` |
| Change the social preview image | `scripts/og.html`, then save a 1200×630 screenshot of it as `public/og.png` |

After a change, run `npm test`, `npm run build` and `npm run check`. If the scoring itself changes, raise `METHOD` in
`scripts/lib/rank.mjs`, so old and new ranks are never compared, and update with `--force`.

## Troubleshooting

- **The daily job failed or a source is stale**: an issue labelled `data-problem` is opened, and closed when fixed.
- **"The new ranking looks wrong"**: check the listed reasons, then `--force` if it is right.
- **`EADDRINUSE`**: the port is taken. Stop the other server or use another port.
- **LiveBench is `stale`**: its site has probably changed. It's the only source that is scraped.
- **An Epoch benchmark has a "column missing" warning**: Epoch renamed a column. Fix it in `EPOCH`.
- **A LiveBench suite has a "column missing" or "no scores" warning**: the last good copy is kept and marked stale. If
  LiveBench renamed or dropped the suite, update `LIVEBENCH`.
- **A model appears twice, or two models are merged**: see `scripts/lib/names.mjs`.

## Sources

| Source | What | How |
|---|---|---|
| [Epoch AI](https://epoch.ai/benchmarks) | 31 benchmarks, model names, release dates | Zip of CSVs, CC BY 4.0 (credit required) |
| [Arena](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) | Text, vision, documents, WebDev, agent | Hugging Face dataset API |
| [LiveBench](https://livebench.ai) | 7 suites | CSV the site loads; the release date is read from its script |
| [MathArena](https://matharena.ai) | New maths competitions and arXiv problems | Summary tables the site loads |
| [OpenRouter](https://openrouter.ai) | Design Arena, prices, Artificial Analysis Index (comparison only) | Models API |

## Files

```
scripts/update.mjs          fetch, merge, rank, check, save to data/
scripts/build.mjs           every page, the sitemap and the data files -> dist/
scripts/check.mjs           checks the built site
scripts/publish-check.mjs   after the daily push: is it live, tell search engines, report problems
scripts/serve.mjs           local server
worker.js                   starts the daily update at 05:30 UTC (the site itself is static files)
scripts/lib/sources.mjs     what is fetched and from where
scripts/lib/names.mjs       matches model names between sources
scripts/lib/merge.mjs       joins the sources into one row per model
scripts/lib/rank.mjs        the scoring
scripts/lib/guard.mjs       decides if a new ranking is plausible
scripts/lib/slugs.mjs       permanent page addresses
scripts/lib/view.mjs        category ranks, best value, movement, charts
scripts/lib/html.mjs        page layout and helpers
public/                     styles, browser scripts, images
data/leaderboard.json       the current ranking
data/history/               one small snapshot a day
data/slugs.json             the address of every model page (don't edit)
data/pairs.json             comparison pages that exist
data/cache/                 last good copy of each source
```

## Hosting

1. `.github/workflows/update.yml` runs every day at 05:23 UTC, with backups at 08:41 and 13:17 that stop
   at once if that day's update is already live (GitHub sometimes skips a scheduled run). It tests, refreshes, builds and checks, then commits
   `data/` to `main`. If anything fails, nothing is published and an issue is opened.
2. Cloudflare Workers Builds deploys every push to `main`: `npm run build`, then `npx wrangler deploy`.
   GitHub starts scheduled jobs hours late, so `worker.js` also starts the job at 05:30 UTC. It needs two secrets on the
   Worker (Settings, Variables and Secrets, type Secret): `GITHUB_REPO` (`owner/name`) and `GITHUB_TOKEN`, a fine-grained
   token for this repository only with "Actions: read and write". Without them it does nothing and the GitHub schedule
   carries on alone. Its runs show in the Worker's logs.
3. The job waits for the new version to go live, then tells search engines through IndexNow.

`wrangler.jsonc` serves `dist/` as static assets. The domain (llmleaders.win, with www redirecting to it) is attached
to the Worker in Cloudflare. Three build variables are set on the Cloudflare trigger rather than in this repo, and a live deploy fails without them:

| Variable | What |
|---|---|
| `PRIVACY_URL` | Where the privacy policy is copied from at build time. Setting it also adds the visitor statistics script |
| `CREDIT_NAME`, `CREDIT_URL` | The "Made by" link in the footer |

Without them (locally, or in a fork) the site builds with a placeholder policy, no credit and no statistics.

Because of the daily commit, run `git pull` before working on the project.

## Licence

The code is open source under the [GNU Affero General Public License v3](LICENSE), with two additional terms in
[NOTICE](NOTICE): a site that runs it, or a changed version, must show "Based on LLM Leaders" with a link to
llmleaders.win on every page, and must use its own name and logo. Running a changed version for others also means
offering them its source code (AGPL section 13).

The merged ranks and scores (`data/` and the downloads) are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
as far as they are ours: credit LLM Leaders (llmleaders.win) with a link. The benchmark results behind them belong to
their sources, under each source's own terms (below).

## Data

Epoch AI's data is used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): Epoch AI, "Capabilities &
benchmarking", [epoch.ai/benchmarks](https://epoch.ai/benchmarks), rescaled and merged here. Other data belongs to the
sources listed above. This project isn't affiliated with any of them.
