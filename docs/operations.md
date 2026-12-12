# Operations: scheduled data refresh

`.github/workflows/refresh.yml` refreshes the data on a schedule, runs every check, and pushes the result to a branch. It never pushes to `main`.

## What runs when (UTC)

| Group | When | Runs |
| --- | --- | --- |
| federal | 12th and 20th of each month, 07:17 (about the 8th business day after the Treasury MTS release, then a second pass) | `npm run pipeline:federal` |
| prices | 17th of each month, 09:41 | `npm run pipeline:prices` (BLS CPI-U) |
| flows | 3rd of each month, 06:23 | `npm run pipeline:flows` (USAspending) |
| transparency | Mondays, 05:47 | `pipeline/transparency/fac.ts`, `score.ts`, and `pipeline/findings/run.ts` if it exists |
| quarterly | 5th of January, April, July and October, 04:13 | census, cities, geo; each detects new releases and leaves the data unchanged when there are none |

Run any group by hand from the Actions tab: "Refresh data", Run workflow, pick a group (or `all`).

One refresh runs at a time (`concurrency: data-refresh`). Each job has a 30 minute limit.

## What each run does

1. Checks out `main`, installs Node 22 and `npm ci`.
2. Starts from `data-refresh` if it exists, rebased on `main` (if the rebase conflicts, it starts again from `main`).
3. Runs the group's pipelines, then `npm run check`, `npm test` and `npm run build`. The new data isn't committed yet at this point, and CI builds refuse uncommitted inputs, so this step sets `ML_ALLOW_UNCOMMITTED=1`: the build then goes ahead, prints the uncommitted files, and records them in `dist/build-info.json` (`"clean": false`, `"allowedUncommitted": true`). No other job sets it.
4. If `data/` changed, commits as `github-actions[bot]` with the `git diff --stat` in the message.
5. Pushes to `data-refresh` when everything passed, or to `data-refresh-failed` when a pipeline or check failed. Nothing changed means nothing is pushed.
6. Writes a job summary: changes, reconciliation and test results, and (on failure) the log tails.

## Build checks

- **Uncommitted inputs.** A build records its commit and any uncommitted files under `data/`, `site/` and `schema/` in `dist/build-info.json`. With `CI` set, it refuses uncommitted inputs unless `ML_ALLOW_UNCOMMITTED=1` (the refresh job above). Outside a git checkout it can't tell, and records `"clean": null`.
- **Build time.** The target is a full build under 5 s (`docs/PROJECT.md`). It takes about 2.5 s on a 2-core machine. The build warns past 5 s and fails past 8 s (`site/build.ts`), so a slow or busy runner doesn't fail CI while a real regression still does: in December 2026 one number formatter built per call doubled the time (review M23). Drawing link-preview images that aren't cached yet takes about 3 s more on a fresh runner (168 images, then cached in `node_modules/.cache/` by content); the log line reports it separately, and it is left out of the budget, because it depends on the cache, not on the code.

## Network etiquette

Requests carry `MoneyLedgerBot/1.0 (+https://github.com/isaacmyos/money-ledger)` (set in `pipeline/lib/useragent.ts`, overridable with `MONEY_LEDGER_USER_AGENT`). The FAC API uses the public `DEMO_KEY`, or the repository secret `FAC_API_KEY` when set (optional; never commit a key). `NODE_USE_ENV_PROXY` is only for the sandbox and is not needed in CI.

## Merging a data-refresh branch

1. Open a pull request from `data-refresh` to `main`. CI (`ci.yml`) runs on it, including the end-to-end tests that the refresh does not run.
2. Read the job summary of the refresh run: the diff stat should match what you expect (a new month, a new year, not a rewrite of old years).
3. Skim the diff of `data/`. Revised past figures should carry notes.
4. Merge, then delete the `data-refresh` branch so the next run starts from `main`.

## When a refresh fails

- The job is red and the summary shows which step failed, with log tails.
- If the pipeline produced changes before a check failed, they are on `data-refresh-failed` (never `data-refresh`). Check it out to reproduce: `git fetch origin data-refresh-failed && git checkout data-refresh-failed && npm ci && npm run check && npm test`.
- Common causes: the source changed its format (fix the pipeline), a reconciliation total no longer matches the source's published total (do not loosen the test; find out why), a rate limit or outage (re-run later), or a prettier or lint failure on regenerated files.
- Fix on a normal branch through a pull request to `main`, then re-run the workflow. `data-refresh-failed` can be deleted once it is no longer needed.
- Retrieved raw files are not committed (`data/raw/` is ignored); their sha256 values live in `data/raw-manifests/`.

## Launching: letting search engines in

The site is closed to search engines until launch. Two things say so: the `X-Robots-Tag: noindex, nofollow` header in `vercel.json`, and `LAUNCHED = false` in `site/seo/config.ts`, which makes `robots.txt` disallow everything and adds a `noindex` meta tag to every page.

To launch:

1. Set the production address in `SITE_URL` (`site/seo/config.ts`, or the `SITE_URL` environment variable at build time). On Vercel it defaults to the project's production address (`VERCEL_PROJECT_PRODUCTION_URL`). Note that `money-ledger.vercel.app` belongs to someone else. Canonical links, link previews and `sitemap.xml` all use it.
2. Set `LAUNCHED = true` in `site/seo/config.ts`. `robots.txt` then allows everything and names `sitemap.xml`, and the `noindex` meta tag goes away.
3. Delete the `X-Robots-Tag` header entry from `vercel.json`.
4. Build, then check `dist/robots.txt`, one page's `<head>` and the response headers of the deployed site (`curl -I`).
5. Submit `/sitemap.xml` in the search engines' webmaster tools.

`tests/site/seo.test.ts` follows the constant, so it needs no change.

## Publishing transparency scores

Until Isaac approves the transparency criteria, the site publishes the evidence without scores. `PUBLISH_TRANSPARENCY_SCORES = false` in `site/pages/transparency-publish.ts` makes every transparency page, and the transparency card on each state page, show each state's criteria, values, notes, sources and check dates, the criteria list and the method, but no score, rank, band, points or score-colored map. The map shows how many criteria we could check, and states are listed by name. Each page says: "We're publishing the evidence first. Scores will follow once the criteria are final."

To publish scores, once the criteria are approved:

1. Record the approval, with its date, in the decisions log of `docs/PROJECT.md`, and mark `docs/transparency-criteria.md` as approved.
2. Set `PUBLISH_TRANSPARENCY_SCORES = true` in `site/pages/transparency-publish.ts`.
3. Change the first test in `tests/transparency/pages.test.ts` ("ships with scores unpublished") to expect `true`. It pins the setting so the switch is never flipped by accident; both settings are rendered and tested either way.
4. Run `npm test`, `npm run build` and `npm run e2e`, then read `/transparency/`, one state's evidence page and that state's main page: the score, rank, band and ranked table appear, and the draft notice is gone.
