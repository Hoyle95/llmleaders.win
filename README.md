# llmrankings

Merges LLM benchmark scores from several public sources into one ranking, shown on a static website:
**[llmleaders.win](https://llmleaders.win)**, updated daily.

Plain Node and plain JavaScript. No npm packages, API keys, cookies or tracking.

## Start

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install.

```
git clone <this repo>
cd llmrankings
npm start
```

Open http://localhost:8080. Press **Ctrl+C** in the terminal to stop.

If the scores are missing or over 12 hours old, starting refreshes them first (usually under 30 seconds).

## Update the scores

```
npm run update
```

Then reload the page. The server can stay running.

Each source is listed with a status:

| Status | Meaning |
|---|---|
| `ok` | Fetched, everything read |
| `partial` | Fetched, but some of it couldn't be read. The reason is in brackets |
| `stale` | Couldn't be fetched, so the last good copy in `data/cache/` is used |
| `failed` | Couldn't be fetched and there is no saved copy |

If no source can be fetched, the leaderboard is left unchanged and the command exits with an error.

## All commands

| Command | What it does |
|---|---|
| `npm start` | Refresh if over 12 hours old, then serve the site locally |
| `npm run update` | Refresh the scores now |
| `npm test` | Run the tests (name matching, scoring, CSV reading) |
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
| Change how many results a model needs | `MIN_BENCHMARKS` and `MIN_CATEGORIES` in `scripts/update.mjs` |
| Change the page | `public/` |

After changing anything in `scripts/`, run `npm test` and `npm run update`.

## Troubleshooting

- **"The scores could not be loaded"**: run `npm run update`, then reload.
- **`EADDRINUSE`**: the port is taken. Stop the other server or use another port.
- **LiveBench is `stale`**: its site has probably changed. It's the only source that is scraped.
- **An Epoch benchmark has a "column missing" warning**: Epoch renamed a column. Fix it in `EPOCH`.
- **A model appears twice, or two models are merged**: see `scripts/lib/names.mjs`.

## Sources

| Source | What | How |
|---|---|---|
| [Epoch AI](https://epoch.ai/benchmarks) | 31 benchmarks, model names, release dates | Zip of CSVs, CC BY 4.0 (credit required) |
| [Arena](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) | Text, vision, documents, WebDev, agent | Hugging Face dataset API |
| [LiveBench](https://livebench.ai) | 7 suites | CSV the site loads; the release date is read from its script |
| [OpenRouter](https://openrouter.ai) | Artificial Analysis Index, Design Arena, prices | Models API |

## Files

```
scripts/update.mjs        fetch, merge, rank, write public/data/leaderboard.json
scripts/serve.mjs         local server
scripts/lib/sources.mjs   what is fetched and from where
scripts/lib/names.mjs     matches model names between sources
scripts/lib/rank.mjs      the scoring
scripts/lib/util.mjs      fetching with retries, CSV and zip reading
public/                   the website
data/cache/               last good copy of each source
test/                     tests
```

## Hosting

1. `.github/workflows/update.yml` runs every day at 05:23 UTC. It runs the tests, refreshes the scores and commits
   them to `main`.
2. Cloudflare Workers Builds deploys every push to `main` (`npx wrangler deploy`, no build command).

`wrangler.jsonc` serves `public/` as static assets. The domain (llmleaders.win and www)
is attached to the Worker in Cloudflare.

Because of the daily commit, run `git pull` before working on the project.

## Data

Epoch AI's data is used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): Epoch AI, "Capabilities &
benchmarking", [epoch.ai/benchmarks](https://epoch.ai/benchmarks), rescaled and merged here. Other data belongs to the
sources listed above. This project isn't affiliated with any of them.
