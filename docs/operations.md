# Operations: scheduled data refresh

`.github/workflows/refresh.yml` refreshes the data on a schedule, runs every check, and pushes the result to a branch. It never pushes to `main`.

## What runs when (UTC)

Each dataset's group in `pipeline/layers.ts` decides when it runs, and the workflow's `schedule:` list is written from it (`npm run refresh -- docs`; a test fails when they differ). The crons, with the datasets each one runs, are at the top of `refresh.yml`; `docs/REFRESH.md` lists every dataset and who runs it. In short: FAC audits weekly; Treasury, USAspending and the place datasets whose periods move with their data (budget execution, grants, contracts, capital) monthly, with a second Treasury pass on the 20th; Census finances quarterly; the unattended yearly and release datasets (boundaries, workforce, pensions, tax breaks) quarterly, to catch upstream corrections. The derived datasets (agencies, the anomaly scan, transparency scores) run after the datasets they read. Prices are paused and not scheduled (see below).

Run any group or one dataset by hand from the Actions tab: "Refresh data", Run workflow, pick a group (or `all`), or type a dataset's id. "Only print what would run" lists the commands without running them.

One refresh runs at a time (`concurrency: data-refresh`). Each job has a two-hour limit.

## What each run does

1. The plan job asks the command which targets the cron (or the choice) means: `npx tsx pipeline/refresh/cli.ts plan --schedule "<cron>"`.
2. For each target, one after another: checks out `main`, installs Node 22, poppler-utils and unzip, and `npm ci`.
3. Starts from `data-refresh` if it exists, rebased on `main` (if the rebase conflicts, it starts again from `main`).
4. Runs `npx tsx pipeline/refresh/cli.ts <target> --summary summary.md`: each dataset's pipeline, then its schemas, receipts and manifests, its gaps checks and its tests, and the change summary.
5. Runs `npm run check`, `npm run test:all` (the unit and site tests) and `npm run build`. The new data isn't committed yet at this point, and CI builds refuse uncommitted inputs, so this step sets `ML_ALLOW_UNCOMMITTED=1`: the build then goes ahead, prints the uncommitted files, and records them in `dist/build-info.json` (`"clean": false`, `"allowedUncommitted": true`). No other job sets it.
6. If `data/`, `docs/` or `tests/anomalies/` changed, commits as `github-actions[bot]` with the change summary as the message.
7. Pushes to `data-refresh` when everything passed, or to `data-refresh-failed` when a pipeline or check failed. Nothing changed means nothing is pushed.
8. Writes the change summary ("Needs a look" first) as the job summary, with log tails on failure.

## Build checks

- **Uncommitted inputs.** A build records its commit and any uncommitted files under `data/`, `site/` and `schema/` in `dist/build-info.json`. With `CI` set, it refuses uncommitted inputs unless `ML_ALLOW_UNCOMMITTED=1` (the refresh job above). Outside a git checkout it can't tell, and records `"clean": null`.
- **Build time.** The budget is per page, because the page count grows with every place: under 2.5 ms a page (`BUILD_TARGET_MS_PER_PAGE` in `site/build-time.ts`). On December 16, 2026 CI's 2-core runner built 9,668 pages in 15.8 s (1.6 ms a page); the shared 8 GB workstation takes about twice that. Past the target the build prints a warning, and in GitHub Actions it is also a `::warning` annotation on the run, so CI reports a slower build without turning red; the main build step also writes its page rate to the run's summary. Time never blocks a deploy: only a run with `ML_STRICT_BUILD_TIME=1` fails, and only past 4 ms a page. In December 2026 one number formatter built per call doubled the time (review M23); that is the kind of regression the warning is for. Drawing link-preview images that aren't cached yet takes about 3 s more on a fresh runner (then cached in `node_modules/.cache/` by content); the log line reports it separately, and it is left out of the budget, because it depends on the cache, not on the code.

## Network etiquette

Requests carry `EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)` (set in `pipeline/lib/useragent.ts`, overridable with `MONEY_LEDGER_USER_AGENT`). The FAC API uses the public `DEMO_KEY`, or the repository secret `FAC_API_KEY` when set (optional; never commit a key). `NODE_USE_ENV_PROXY` is only for the sandbox and is not needed in CI.

Every download goes through the robots.txt guard (`pipeline/lib/fetch/robots.ts`). `NODE_USE_ENV_PROXY=1 npx tsx pipeline/lib/robots-check.ts` runs it over every URL in `data/raw-manifests/` without downloading anything else.

### Documented public APIs: the robots.txt allowlist

Ruling (site owner, in chat, 2026-12-12): the pipelines may keep using documented, public government open-data APIs whose robots.txt disallows `/api/`. robots.txt governs crawling of web pages, forms and file downloads, and we keep obeying it there. A documented public API that the publisher offers for programmatic use is governed by its own terms (keys, rate limits). Many open-data portals' default robots.txt blocks `/api/` only to keep search engines out.

`API_EXEMPTIONS` in `pipeline/lib/fetch/robots.ts` is the reviewed list. For the exact host and path prefix of an entry, and nothing else, the guard skips the robots.txt rules for `User-agent: *`. It still obeys a group that names `EveryTaxDollarBot`, and it still refuses a host whose robots.txt can't be read. Every request to an allowlisted host is paced at least 1 second apart (no entry's documentation sets another limit), and the honest User-Agent, API keys and terms still apply.

| Host | Path prefix | Documentation | Reason |
| --- | --- | --- | --- |
| data.ok.gov | `/api/3/action/` | [CKAN API guide](https://docs.ckan.org/en/latest/api/index.html) | Oklahoma's CKAN portal (CKAN 2.9.11): the Action API, including the DataStore `datastore_*` actions; its robots.txt is the OpenGov platform default |
| data.boston.gov | `/api/3/action/` | [CKAN API guide](https://docs.ckan.org/en/latest/api/index.html) | Analyze Boston's CKAN Action API; same platform-default robots.txt |
| data.houstontx.gov | `/api/3/action/` | [CKAN API guide](https://docs.ckan.org/en/latest/api/index.html) | Houston's CKAN Action API; same platform-default robots.txt |
| azprod.ogopendata.com | `/api/3/action/` | [CKAN API guide](https://docs.ckan.org/en/latest/api/index.html) | Arizona's OpenGov-hosted CKAN Action API; same platform-default robots.txt |
| southdakota.spending.socrata.com | `/resource/` | [SODA API endpoints](https://dev.socrata.com/docs/endpoints.html) | Socrata documents a SODA endpoint for every dataset on its platform |

Reviewed and not on the list (checked 2026-12-12):

- **CKAN `/datastore/dump/`**: CKAN documents it under "Downloading Resources", as a file download, not as part of the Data API, and these portals disallow `/datastore/*` separately.
- **Socrata `/api/views/`**: not in the SODA documentation, which documents `/resource/` and, for SODA 3.0, `/api/v3/views/` (that one needs an app token; add it only if a pipeline uses it). The Open Checkbook app's own `/api/totals.json` is not a documented API and stays refused.
- **api.sf.gov**: no API documentation found, and our URLs there are PDF file downloads, which robots.txt governs.
- **api.bls.gov `/publicAPI/`**: the documentation (www.bls.gov/developers/) answers our User-Agent with an Akamai 403, and data.bls.gov disallows all, so we couldn't confirm it from the publisher's own pages. No other allowed source serves the same values (checked 2026-12-12, honest User-Agent, robots.txt first): download.bls.gov and www.bls.gov answer even `/robots.txt` with an Akamai 403; FRED's robots.txt allows `fredgraph.csv`, but its Terms of Use license browser or app access for personal use and forbid storing or caching FRED content without written consent, and its API needs a key; www.treasurydirect.gov disallows all; Fiscal Data's TIPS and CPI Data has only TIPS reference CPI, which fills October 2025 with Treasury's fallback index instead of BLS's missing value. So the prices refresh is paused (`REFRESH_PAUSED` in `pipeline/prices/config.ts`): an online run makes no request, keeps `data/prices/cpi-u.json` as committed, prints `prices: SKIPPED, ...` and exits 0; the registry marks it `paused`, so the schedule leaves it out. The site's prices notes say when the data was last updated. `--offline` still rebuilds from a local cache.
- **drive.google.com, capitol.texas.gov, app.fac.gov, kanview.ks.gov**: web pages and file downloads; robots.txt applies.
- **HTML pages, forms and every other path on the allowlisted hosts.** The CKAN portals other than data.ok.gov answer HTML pages with a Cloudflare Turnstile 403.
- **Anything behind a bot block.** A CloudFront, Akamai or Cloudflare 403 (or a challenge page), even on an allowlisted path, stops the run. We never route around one.

To add an entry: read the publisher's or platform's API documentation, confirm the path is offered for public programmatic use, add the entry (host, narrowest prefix, documentation link, one-line reason, `minIntervalMs` from the documented limit or 1000) to `API_EXEMPTIONS` and to the table above, and record the ruling it rests on.

## Merging a data-refresh branch

1. Open a pull request from `data-refresh` to `main`. CI (`ci.yml`) runs on it, including the end-to-end tests that the refresh does not run.
2. Read the change summary of the refresh run (the job summary and the commit message): its "Needs a look" list first, then the changes, which should be what you expect (a new month, a new year, not a rewrite of old years).
3. Skim the diff of `data/`. Revised past figures should carry notes.
4. Merge, then delete the `data-refresh` branch so the next run starts from `main`.

## When a refresh fails

- The job is red and the summary shows which step failed, with log tails.
- If the pipeline produced changes before a check failed, they are on `data-refresh-failed` (never `data-refresh`). Check it out to reproduce: `git fetch origin data-refresh-failed && git checkout data-refresh-failed && npm ci && npm run refresh -- <dataset> --check`, then `npm run check && npm test`. The full log of each dataset's run is in the job's log, and in `.refresh/logs/` on a machine that ran it.
- Common causes: the source changed its format (fix the pipeline), a reconciliation total no longer matches the source's published total (do not loosen the test; find out why), a rate limit or outage (re-run later), or a prettier or lint failure on regenerated files.
- Fix on a normal branch through a pull request to `main`, then re-run the workflow. `data-refresh-failed` can be deleted once it is no longer needed.
- Retrieved raw files are not committed (`data/raw/` is ignored); their sha256 values live in `data/raw-manifests/`.

## Launching: letting search engines in

The site is closed to search engines until launch. Two things say so: the `X-Robots-Tag: noindex, nofollow` header in `vercel.json`, and `LAUNCHED = false` in `site/seo/config.ts`, which makes `robots.txt` disallow everything and adds a `noindex` meta tag to every page.

To launch:

1. Set the production address in `SITE_URL` (`site/seo/config.ts`, or the `SITE_URL` environment variable at build time). It defaults to `https://everytaxdollar.vercel.app` (`money-ledger.vercel.app` belongs to someone else). Canonical links, link previews and `sitemap.xml` all use it.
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
4. Run `npm run test:all`, `npm run build` and `npm run e2e`, then read `/transparency/`, one state's evidence page and that state's main page: the score, rank, band and ranked table appear, and the draft notice is gone.

## Ask AI

Ask AI is the chat drawer on the home page and every place page (`site/ask/`). The model only turns a question into tool calls; the tools compute every figure from the build's per-place files (`dist/_ask/`), and the reply is shown only if every number in it is in the tool results. Otherwise the model rewrites once, and if that fails too the reader gets the tools' own sentences.

Settings are environment variables in Vercel (Project → Settings → Environment Variables). Never put a key in the repo.

| Name | Needed | What it is |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | yes | Read at build time (no key: no page shows the button) and by the function |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL`, `KV_REST_API_TOKEN`) | yes | Rate limits, spending caps and the answer cache; without them the function refuses questions |
| `ASK_MODEL` | optional | Defaults to `claude-haiku-5-5` |
| `ASK_ENABLED` | optional | `0` turns Ask AI off (the button too, at the next build) |
| `ASK_PER_IP_HOUR`, `ASK_PER_IP_DAY`, `ASK_GLOBAL_PER_DAY` | optional | Defaults 10, 30 and 400 |
| `ASK_DAILY_BUDGET_USD`, `ASK_MONTHLY_BUDGET_USD` | optional | Defaults 2 and 20 |
| `ASK_CACHE_HOURS` | optional | Default 24 |

Setting or removing the key needs a new deploy for the button to appear or go away. The accuracy set (`tests/ask/accuracy.test.ts`) runs the tools against the data with no model; `e2e/ask.spec.ts` builds with a placeholder key and mocks `/api/ask`.

## Feedback form and inbox

A "Send feedback" form sits in the footer of every page (`site/feedback/`), and the owner reads what readers send at `/inbox/`, a page that is noindex, left out of the sitemap and linked from nowhere. It's off until the owner turns it on, like Ask AI: without an inbox token at build time no page shows the form, and both functions (`api/feedback.js`, `api/feedback-admin.js`) answer 503.

**Turning it on** (in Vercel: Project → Settings → Environment Variables; never put the token in the repo):

1. Make a long random token, for example with `openssl rand -hex 24`. It must be at least 16 characters, or the form stays off.
2. Add it as `FEEDBACK_ADMIN_TOKEN` for Production (and Preview, if previews should take messages).
3. Check that the Upstash variables Ask AI uses are set (`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` and `KV_REST_API_TOKEN`). Without them the form's function answers 503 ("no storage").
4. Redeploy. The build reads the token, so the form appears on the next deploy; removing the token and redeploying takes it away.
5. Open `/inbox/` on the site, paste the token and press Open. The page keeps the token in memory only (not in localStorage, sessionStorage or a cookie), so reloading or closing the tab forgets it; Lock forgets it at once. Each message shows when it was sent, the page, the reader's email if they gave one, and buttons to mark it read or unread and to delete it (press Delete twice).

| Name | Needed | What it is |
| --- | --- | --- |
| `FEEDBACK_ADMIN_TOKEN` | yes | The inbox token, 16 characters or more. Read at build time (no token: no form) and by both functions; the inbox page sends it as a bearer token, compared in constant time |
| Upstash variables | yes | The ones Ask AI uses. Feedback keys all start with `feedback:` |
| `FEEDBACK_PER_IP_HOUR`, `FEEDBACK_PER_IP_DAY`, `FEEDBACK_PER_DAY` | optional | Defaults 3, 10 and 200 messages |
| `FEEDBACK_SALT` | optional | The salt for hashing readers' addresses for the limits; defaults to one derived from the token |

**What is kept.** Each message is a key (`feedback:msg:<id>`) with a 180-day lifetime, so Upstash deletes it on time whether or not anyone opens the inbox; a list of ids (`feedback:ids`) keeps the newest 500 and deletes older ones. A message holds the text (up to 2,000 characters), the page's path, the email if the reader gave one, the time, and whether it was read. The reader's IP address is never stored: a salted hash of it names the hourly and daily counters, which expire after an hour and a day. The form says this, asks readers not to include personal information, and links the public alternative, the repository's issue forms (`.github/ISSUE_TEMPLATE/`).

**What is refused.** Anything but JSON from the site's own pages; a message under 10 or over 2,000 characters; a malformed email; a page that isn't a path on the site; a message that is mostly links (more than 3, or fewer than 10 letters besides them). A filled honeypot field (hidden from people) gets a 200 and is not kept. Ten wrong inbox tokens from one address lock it out for an hour, even with the right token.

Tests: `tests/feedback/` (the functions against a mocked Upstash, the form and inbox markup) and `e2e/feedback.spec.ts` (a build with a placeholder token; both APIs mocked, as `e2e/ask.spec.ts` mocks Ask).
