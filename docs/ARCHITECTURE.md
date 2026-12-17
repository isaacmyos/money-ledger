# Architecture and working agreement

Read `docs/PROJECT.md` first, for what we're building and why. This file is how the code is organized and how parallel work stays clean.

## Shape

```
official sources -> pipeline/<source>/ -> data/ (validated JSON) -> site/build.ts -> dist/ (static HTML, CSS, JS)
                                                                         \-> dist/_ask/ -> api/ask.js (Vercel function)
                                                                         \-> dist/_feedback/ -> api/feedback.js, api/feedback-admin.js
```

- **One language:** TypeScript (strict), run with Node 22. No framework. HTML is rendered by plain functions that return strings. A few budget readers call small Python helpers (`python3 -I`, pdfplumber) and `pdftotext` (poppler-utils) for a second, independent reading of PDF budget books.
- **The contract** is `schema/`: `types.ts` and `validate.ts` for place files, and one file per dataset (`budgets.ts`, `checkbook.ts`, `checkbook-payees.ts`, `payroll.ts`, `workforce.ts`, `pensions.ts`, `flows.ts`, `federal.ts`, `findings.ts`, `subrecipients.ts`, `auditor-reports.ts`, `gaps.ts`, `mappings.ts`, `agencies.ts`). The pipeline writes only data that validates; the site reads only data that validates (`site/load.ts`).
- **Shared tables** live once: the states and their fiscal years and FAC UEIs in `pipeline/census/states.ts`, the function-to-service table (`FUNCTION_SERVICE`) in `schema/types.ts`, month names in `pipeline/lib/months.ts`, the repository address in `site/repo.ts`.

## Start here: a map for newcomers

| You want to | Read | Then look at |
| --- | --- | --- |
| Understand what the site is and its rules | `docs/PROJECT.md`, `CONTRIBUTING.md` | this file's "Rules every change follows" |
| See how a number gets from a source to a page | "Pipelines" below | `pipeline/census/run.ts` (the simplest full pipeline), `site/load.ts`, `site/pages/place.ts` |
| Add a place's budget | `docs/budgets-adding-a-place.md`, `docs/budgets-method.md` | `pipeline/budgets/places/index.ts`, one finished place such as `pipeline/budgets/mn/27.ts` |
| Add a place's checkbook (payments ledger) | `docs/checkbooks-adding-a-state.md`, `docs/checkbooks-method.md` | `pipeline/checkbooks/lib/`, one finished place such as `pipeline/checkbooks/houston/` |
| Add a place's payroll | `docs/agents/payroll-place.md`, `docs/workforce-method.md` | `pipeline/payroll/lib/`, `pipeline/payroll/mn/` |
| Add or review a place's agency pages | `docs/agencies-method.md` | `pipeline/agencies/aliases/27.json`, `docs/agencies-report.md` |
| Refresh the data for a new year | `docs/REFRESH.md` | `docs/operations.md` (the scheduled refresh) |
| Change a page or the design system | `site/ui/styleguide.ts` (built to `/styleguide/`); `docs/redesign-2026-12.md` for the history of its decisions | `site/pages/`, `site/ui/components/` |
| Change Ask AI | `docs/operations.md`, "Ask AI" | `site/ask/` (handler, tools, number check) and `api/ask.js` |
| Change the feedback form or inbox | `docs/operations.md`, "Feedback form and inbox" | `site/feedback/` (form, functions, inbox page) and `api/feedback.js`, `api/feedback-admin.js` |
| Know why a figure looks odd | `docs/data-anomalies.md` (open cases; explained ones in `docs/archive/`), the `docs/*-method.md` for its dataset | the record's `notes` in `data/` |
| Know what is still open | the "Open items" index at the top of each `docs/*-requests.md` (answered entries are in `docs/archive/`), `docs/agents/queue.md` | `docs/code-review.md` (code-quality backlog) |

## Pipelines

Each pipeline downloads its raw files into `data/raw/<pipeline>/` (not committed), records each file's sha256 in `data/raw-manifests/<pipeline>.json`, reuses a cached file while its sha256 matches, and writes validated output plus `data/sources/<pipeline>.json`. Most take `--offline` to build from the cache only. Every download goes through the robots.txt guard (`pipeline/lib/robots.ts`) with an honest User-Agent (`pipeline/lib/useragent.ts`).

### National pipelines (one run covers every place)

| Command | Source | Writes |
| --- | --- | --- |
| `npm run pipeline:census` | Census state and local finances, population | `data/places/<state fips>.json`, `data/census/published-lines.json`, `data/mappings/` |
| `npm run pipeline:cities` | Census finance unit files, government units, city population | `data/places/<city id>.json` (64 cities), `data/cities.json` |
| `npm run pipeline:workforce` | Census Annual Survey of Public Employment & Payroll | `data/workforce/` (51 states, 64 cities) |
| `npm run pipeline:pensions` | Census Annual Survey of Public Pensions | `data/pensions/` |
| `npm run pipeline:federal` | Treasury Monthly Treasury Statement and public debt | `data/places/us.json`, `data/federal/` |
| `npm run pipeline:flows` | USAspending awards by place of performance | `data/flows/` (national, 51 states, 64 cities, and `trend.json`: every place by federal fiscal year from 2019) |
| `npm run pipeline:prices` | BLS CPI-U (paused; see `docs/operations.md`) | `data/prices/cpi-u.json` |
| `npm run pipeline:geo` | Census cartographic boundaries | `data/geo/` |
| `npm run pipeline:findings` | Federal Audit Clearinghouse findings | `data/findings/` |
| `npx tsx pipeline/findings/subrecipients/run.ts` | FAC single audits of the organizations each place passed federal money to | `data/subrecipients/`, `docs/findings-subrecipients-report.md` |
| `npx tsx pipeline/auditor-reports/run.ts` | State auditors' report lists, where a program may read them (4 states) | `data/auditor-reports/` |
| `npm run pipeline:transparency` | FAC single-audit dates (`fac.ts`), then the scores (`score.ts`) | `data/transparency/fac-single-audit.json`, `scores.json` |

### Per-place pipelines (one folder per state or city)

Each state's and city's own publications differ in format, so these pipelines have a shared library and a small folder per place. The place id is the state FIPS code (`27`) or the city's 7-digit Census place code (`4835000`); the folder is named by postal code or city name.

| Dataset | Shared code | Per place | Run | Writes |
| --- | --- | --- | --- | --- |
| Budgets (about 100 places) | `pipeline/budgets/lib/` (fetch, PDF and layout readers, checks, assembly) | `pipeline/budgets/<place>/`: a place file (`<id>.ts`) declaring documents, tables and cycles, its readers, often a `prefetch.ts`; registered in `pipeline/budgets/places/index.ts` | `npm run pipeline:budgets -- --place <id> [--offline]` | `data/budgets/<id>/<cycle>.json`, `census-crosscheck.json`, `data/sources/budgets-<id>.json` |
| Checkbooks (41 places) | `pipeline/checkbooks/lib/` (streaming download, CSV/XLSX, category map, privacy, reconcile, output) | `pipeline/checkbooks/<place>/`: `config.ts` (fields, years), `fetch.ts`, `categories.ts`, `run.ts` | `npx tsx pipeline/checkbooks/<place>/run.ts [--offline]` | `data/checkbooks/<id>.json`, `data/checkbooks/payees/<id>.json`, `data/sources/checkbooks-<st>.json` |
| Payroll (about 40 places) | `pipeline/payroll/lib/` (fetch, aggregate, reconcile, assemble) | `pipeline/payroll/<place>/`: `config.ts`, `fetch.ts`, `run.ts`; places with no usable file are listed in `pipeline/payroll/gaps.ts` | `npx tsx pipeline/payroll/<place>/run.ts [--offline]` | `data/payroll/<id>.json`, `data/sources/payroll-<st>.json` |

**Agency crosswalk.** `npm run pipeline:agencies` (`pipeline/agencies/`) reads the checkbook, budget, payroll and findings files of each place with two or more of the first three, and writes `data/agencies/<id>.json` (schema `schema/agencies.ts`) for each place with a hand-reviewed alias file (`pipeline/agencies/aliases/<id>.json`), plus the review report `docs/agencies-report.md`. Names match only exactly after one normalization, or through the alias file; the method and the review steps are in `docs/agencies-method.md`. The site joins the layers by it (`site/pages/agency-join.ts`) for the agency pages (`site/pages/agencies.ts`, `/<place>/agencies/<slug>/`) and Ask AI's `get_agency`.

`data/inventory/<id>.json` records, per place, what each government publishes and whether we can fetch it (written by the inventory agents, `docs/agents/inventory-place.md`); `npx tsx scripts/queue.ts` turns it into the build queue `docs/agents/queue.md`. `data/gaps.json` says, for readers, why a place has no budget, checkbook or payroll file.

### Scripts without an npm command

Run by hand with `npx tsx`:

- `pipeline/census/anomalies-run.ts`: the anomaly scan behind `docs/data-anomalies.md` (open cases), `docs/archive/data-anomalies-2026.md` (explained cases) and `tests/anomalies/allowlist.json`.
- `pipeline/flows/spotcheck.ts`, `trend-spotcheck.ts` and `crosscheck.ts`: `docs/flows-spotchecks.md` (the trend's checks are its section 6) and `docs/flows-census-crosscheck.md`.
- `pipeline/findings/spotcheck.ts`, `verify.ts`, `batches.ts` and `resummarize.ts`: the findings checks and summaries.
- `pipeline/transparency/volcker.ts` (criteria 13-16, one-off) and `normalize.ts`. The other transparency evidence in `data/transparency/<fips>.json` was gathered by browser agents and is edited by hand, with a change log (`pipeline/transparency/changelog.ts`).
- `pipeline/lib/robots-check.ts`: runs the robots.txt guard over every URL in `data/raw-manifests/` (`docs/operations.md`).
- `tests/site/page-shots.ts`, `tests/transparency/page-shots.ts`, `tests/ui/styleguide-shots.ts`: screenshots into `docs/screenshots/` (scripts, not tests). That folder is gitignored: screenshots are for looking at, not for committing. The few pictures the docs show are small JPEGs in `docs/images/`, and `tests/repo-images.test.ts` keeps it that way.
- `scripts/queue.ts`: regenerates `docs/agents/queue.md`.

## Folders and ownership

Parallel workers stay inside the folders they own. To change something outside them, write a note in `docs/requests.md` instead. With the parallel work done, the lead reviews every change; the roles below say whose folder it is when work is split again.

| Folder | Holds | Owner |
| --- | --- | --- |
| `schema/` | Types and runtime validation, shared tables | Lead (reviewed changes only) |
| `pipeline/census/` | State and state-and-local finances, the state table, anomaly scan and record notes (`data-notes.ts`) | Census data worker |
| `pipeline/cities/` | City governments, Census estimates (`estimated.ts`) and known understatements (`understated.ts`) | Cities worker |
| `pipeline/federal/` | Treasury MTS and public debt | Federal data worker |
| `pipeline/flows/` | USAspending federal awards | Flows worker |
| `pipeline/prices/` | CPI-U | Pages worker |
| `pipeline/geo/` | The projected state map | Pages worker |
| `pipeline/findings/` | Audit findings from the FAC | Findings worker |
| `pipeline/transparency/` | Transparency evidence, FAC timeliness and scores | Transparency worker |
| `pipeline/workforce/`, `pipeline/pensions/` | Census employment and payroll, and public pensions | Workforce and pensions workers |
| `pipeline/budgets/`, `pipeline/checkbooks/`, `pipeline/payroll/` | Per-place budgets, payment ledgers and payrolls: a shared `lib/` and one folder per place | One agent per place (`docs/agents/`); the lead owns each `lib/` |
| `pipeline/lib/` | Shared helpers: download with sha256, manifests, xlsx, zip, CSV, population, missing values, months, User-Agent | Census data worker |
| `data/` | Validated outputs (`places/`, `flows/`, `federal/`, `findings/`, `transparency/`, `prices/`, `geo/`, `mappings/`, `sources/<pipeline>.json`, `cities.json`, `census/published-lines.json`) and raw-file manifests. Raw files are not committed | Each pipeline writes its own; never hand-edited, except the transparency evidence |
| `site/ui/` | Design tokens, components, charts, number formatting, style guide | Design system worker |
| `site/pages/` | Page templates: home, states, cities, federal, compare, places, transparency, audit findings, methods, glossary, corrections, about, data | Pages worker |
| `site/ask/`, `api/ask.js` | Ask AI: the tools, the number check, the drawer, and the Vercel function that re-exports the built handler | Ask AI worker |
| `site/feedback/`, `api/feedback.js`, `api/feedback-admin.js` | The footer's feedback form (its script is in `ui.js`), the two functions the build bundles into `dist/_feedback/` (messages in Ask's Upstash under `feedback:`), and the owner's `/inbox/` page | Ask AI worker |
| `site/seo/` | Head tags, link-preview images, sitemap, robots, 404, launch switch (`LAUNCHED`, `SITE_URL`) | Scaffold worker |
| `site/build.ts`, `load.ts`, `provenance.ts` | Reads and validates `data/`, renders `dist/`, records `dist/build-info.json` | Scaffold worker |
| `tests/` | Unit, reconciliation and page tests, and screenshot scripts | Each worker adds tests for their own folder |
| `e2e/` | Playwright end-to-end, accessibility, keyboard and CSP tests | Each worker adds tests for their own pages |
| `docs/` | Project, architecture, methods, spot checks, operations, refresh runbook, reviews, requests; `docs/agents/` holds the instructions given to per-place agents | Lead; workers add their own methods and spot checks |
| `scripts/` | Repository chores (`queue.ts`) | Lead |
| Root config (`package.json`, `tsconfig.json`, `vercel.json`, `.github/`) | Toolchain, hosting headers, CI, the scheduled refresh, Dependabot, issue and pull request templates | Scaffold worker |

## Checks: what runs where

- **CI** (`.github/workflows/ci.yml`, on pull requests and pushes to main): `npm ci`, `npm run check`, `npm test`, `npm run build` (refuses uncommitted inputs), then `npm run e2e` against its own build. CI has no `data/raw/`, so the tests that re-read raw downloads are skipped there; it checks the data against committed extracts of each source's published totals instead (for example `data/census/published-lines.json`).
- **Raw-file reconciliation** (`tests/census/reconciliation.test.ts`, `tests/cities/reconciliation.test.ts`, `tests/cities/fiscal-year.test.ts`, `tests/workforce/reconciliation.test.ts`, parts of `tests/findings/findings.test.ts`, and the per-place budget, checkbook and payroll tests that re-read cached files) runs wherever `data/raw/` exists: locally after a pipeline run, and in the scheduled refresh. Such tests skip themselves with `it.skipIf(!existsSync(...))`.
- **Test layout.** `tests/<dataset>/` mirrors `pipeline/<dataset>/` (one test file per place for budgets, checkbooks and payroll; `tests/budgets/data.test.ts` and `tests/checkbooks/data.test.ts` check every committed file); `tests/site/` and `tests/ui/` render pages and components from the committed data; `e2e/` drives a real browser against a fresh build. On a machine with little memory, run `npx vitest run --pool=forks --maxWorkers=1`.
- **System tools.** The budget tests need `pdftotext` (poppler-utils; CI installs it) and `python3`. pdfplumber (`pip install pdfplumber`) is optional for tests: without it the tests that need it skip. The budget pipelines need all three.
- **Scheduled refresh** (`.github/workflows/refresh.yml`, `docs/operations.md`): runs one pipeline group, then `check`, `test` (with the raw files it just downloaded) and `build` with `ML_ALLOW_UNCOMMITTED=1`, and pushes to `data-refresh` (or `data-refresh-failed`), never to main.

## Rules every change follows

- **Missing is never zero.** Use `Amount` kinds (`value`, `not_reported`, `not_applicable`, `outside_basis`).
- **Money:** whole dollars as integers. Per-person figures use the population of the same fiscal year. Inflation adjustment happens at display time with one CPI table and one base-year setting.
- **Receipts:** every field maps to a `SourceRef`. Every source has a URL, year, retrieval date, sha256 and reuse terms.
- **Reconciliation:** pipeline totals must equal the source's own published totals (to the dollar after unit conversion), or the pipeline run and the tests fail (see "Checks" for where each test runs).
- **Dependencies:** under 10 runtime dependencies. Ask in `docs/requests.md` before adding one.
- **Performance budget:** under 50 KB of JavaScript per page (the build fails past it), and a build under 2.5 ms a page (`site/build-time.ts`). Past the time budget the build warns and CI annotates the run; it fails on time only with `ML_STRICT_BUILD_TIME=1` (past 4 ms a page), so time never blocks a deploy (`docs/operations.md`).
- **Accessibility:** WCAG 2.1 AA. Every chart has an equivalent table.
- **Style:**
  - Small single-purpose files and clear names.
  - No `any`, no dead code, no commented-out code.
  - Comments explain why.
- **No third-party trackers,** fonts from outside or external scripts on pages.
- **Neutral language:** records, not claims; no adjectives about spending.

## Commands

- `npm run build`: build `dist/` from `data/`
- `npm test`: unit, data and reconciliation tests (raw-file tests only where `data/raw/` exists)
- `npm run check`: types, lint and format check
- `npm run e2e`: Playwright end-to-end, axe and screenshots (uses `/usr/bin/google-chrome` locally)
- `npm run pipeline:<name>`: refresh data (`census`, `cities`, `workforce`, `pensions`, `federal`, `flows`, `prices`, `geo`, `findings`, `transparency`, `budgets`; see "Pipelines" and `docs/REFRESH.md`)

## Conventions (decided 2026-12-12)

- **Sources.** Every pipeline writes `data/sources/<pipeline>.json`. The build merges them and checks every `sourceId`.
- **Per person.** Uses the same year's population only. Otherwise the value is null and labeled "estimate not yet published".
- **Deficit.** Computed at display, never stored.
- **Debt.** `debtKind` decides what is comparable. Federal debt is held by the public; states and cities use Census gross outstanding debt.
- **Federal breakdown.** `spending.byFederalFunction` holds Treasury's 19 functions. `byFunction` holds only the lines that truly match state and local ones.
- **Fetching.** Pipelines and agents fetch with scripts (Node fetch with `NODE_USE_ENV_PROXY=1`, or curl), never with page-by-page web tools. Official data APIs come first.
- **Mixed years.** Each dataset keeps its own year label: for example "Federal fiscal year 2025 (Oct 2024–Sep 2025)" for flows, and "State fiscal year 2024" for Census. Numbers from different years are shown side by side with their labels, never added together or divided into each other. A ratio (like "federal aid as a share of state revenue") only uses figures from the same year.
- **Flows wording.** Say "federal awards obligated for work in <place>", not "money received". Every flows view shows the caveats: obligations, not cash; place of performance; pass-through to local governments is invisible.
- **Outside the basis.** `outside_basis` means the record's accounting basis leaves the activity out (utilities, transit and insurance trusts under Census general spending). It is shown as "not counted in this measure", never "doesn't provide". `not_applicable` means the government doesn't do it.
- **Receipts at scale.** Repeated item lists live once in `data/mappings/<id>.json` (field path → items). Records point to them with `SourceRef.mapping`. Every record also carries `receipts.population` for its population figure.
- **Revisions.** We use Census's latest release that matches its detail file. Records touched by a revision carry a note ("Census revised this figure in <release>"), and the Methods page explains revisions.
- **Derived files.** The place index the site publishes (`dist/data/index.json`) is built by the site build from the place files (`site/pages/index-data.ts`); no pipeline writes one, and none is committed under `data/`.
- **Search.** The header's search (`site/ui/interactions.ts`, ranking in `site/ui/search-rank.ts`) reads `dist/data/search.json` (places and the national pages, `site/pages/search-data.ts`) and, on a place's pages, that place's own `dist/data/search/<id>.json` (`site/pages/place-search.ts`), named by its tab bar and fetched the first time search has focus. A place's index holds its agencies (in the place's own word: Kansas City's cost centers), its largest payees, its job titles, its local governments and its tabs, built from the same plans as the pages; the build fails if a row leads to a page it doesn't write. Payees come only from the payee ledger (organizations) and payroll gives only agencies and titles, never a person. An agency row leads to the agency's joined page where the crosswalk has one (`data/agencies/`), once per index. Results are grouped (Places, Agencies, Payees, Jobs, Local governments, Pages), exact and leading matches first; `tests/ui/search-rank.test.ts`, `tests/site/place-search.test.ts` and `e2e/search.spec.ts` cover it.
- **Census's numbers are never changed.** Where Census coded or estimated something oddly, the record says so in a note (`pipeline/census/data-notes.ts`). A city record mostly estimated by Census (`imputedShare.mostlyEstimated`) or known to be understated (`understates`) gets a notice next to its headline, and its page doesn't lead with a change from the year before.
- **Transparency scores.** Until the criteria are approved, the site publishes the evidence without scores, ranks or bands (`PUBLISH_TRANSPARENCY_SCORES` in `site/pages/transparency-publish.ts`; `docs/operations.md`).
- **Launch.** The site stays closed to search engines (`LAUNCHED = false`, the `X-Robots-Tag` header) until the launch steps in `docs/operations.md`.
- **Feedback.** The footer's "Send feedback" form (`site/feedback/form.ts`) is on every page when the build has `FEEDBACK_ADMIN_TOKEN`, and on none without it; the functions answer 503 without it too. Messages go to Ask AI's Upstash database under `feedback:`, each with a 180-day lifetime, never with the reader's IP address (only a salted hash names the rate-limit counters). The owner reads them at `/inbox/` (unlisted, noindex), whose token stays in the page's memory. `docs/operations.md` says how to turn it on.
