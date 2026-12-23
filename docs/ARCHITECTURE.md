# Architecture

Read [PROJECT.md](PROJECT.md) first, for what the site is and why. This file is how the code is organized: the shape, the three registries that tie a dataset together, where to start for each kind of change, what is checked where, and the conventions every change follows.

## Shape

```text
 official sources (Census, Treasury, USAspending, FAC, BLS, states' and cities' own files)
        |
        |  pipeline/<dataset>/          one folder per dataset; per-place folders inside it
        |  pipeline/lib/fetch/          every download: robots.txt, pacing, cache, sha256 receipts
        v
 data/<dataset>/                        validated JSON, committed (raw downloads are not)
 data/sources/, data/raw-manifests/     the receipts: what was read, from where, when, its sha256
        |
        |  site/load.ts + site/layers.ts       read and validate every file (schema/)
        |  site/pages/, site/ui/               render pages from plain functions
        v
 dist/  static HTML, CSS, JS (site/build.ts)    --> Vercel
   dist/_ask/       facts and handler   --> api/ask.js                  (Ask AI)
   dist/_feedback/  handlers            --> api/feedback*.js            (feedback form, inbox)

 pipeline/layers.ts  --> npm run refresh (pipeline/refresh/)  --> .github/workflows/refresh.yml
                                                             --> the dataset table in docs/REFRESH.md
```

- **One language.** TypeScript (strict), run with Node 22. No framework: HTML comes from plain functions that return strings. A few budget readers call small Python helpers (`python3 -I`, pdfplumber) and `pdftotext` for a second, independent reading of PDF budget books.
- **The contract is `schema/`.** One zod schema per dataset (`types.ts` and `validate.ts` for the Census place files). Pipelines write only data that validates, and the site reads only data that validates. The site imports no pipeline code (an ESLint rule): what both sides need is in `schema/` or `shared/`, and the dataset registry, `pipeline/layers.ts`, is the one pipeline file it reads.
- **Shared tables live once:** the states, their fiscal years and FAC identifiers in `pipeline/census/states.ts`, the function-to-service table (`FUNCTION_SERVICE`) in `schema/types.ts`, month names in `shared/months.ts`, the repository address in `site/repo.ts`.

## The three registries

A dataset is wired into the project through three lists, one entry each:

| Registry | One entry says | Read by |
| --- | --- | --- |
| [`pipeline/layers.ts`](../pipeline/layers.ts) | the script that builds it, its flags, what it writes, its receipts, schema, checks and tests, the settings that move each year, its schedule group and who runs it | `npm run refresh` (`pipeline/refresh/`), the scheduled workflow, the table in [REFRESH.md](REFRESH.md), and `tests/refresh/`, which fails when a data folder, receipt or entry point belongs to no entry |
| [`site/layers.ts`](../site/layers.ts) | its folder under `data/`, its schema, and the pages it adds under one of a place's tabs | `site/load.ts` (read and validate) and `site/pages/place-tabs.ts` (render) |
| [`site/ask/tools/index.ts`](../site/ask/tools/index.ts) | one Ask AI tool per file: a zod input, its line in the system prompt, the step the reader sees, and the code that answers | the Ask AI handler (`site/ask/handler.ts`), which sends the model the tools' definitions and checks every number in an answer against the tools' results (`site/ask/verify.ts`) |

The national datasets (Census finances, federal, flows, findings, prices) and budgets (a folder of cycles per place, not one file) are read by `site/load.ts` itself, and the transparency evidence by `site/pages/transparency-data.ts`.

## Folders

| Folder | Holds |
| --- | --- |
| `pipeline/<dataset>/` | Each dataset's pipeline. Per-place datasets (budgets, checkbooks, payroll, capital, contracts, tax breaks) have a shared `lib/` (what places have in common: the year checks and the category map in `checkbooks/lib/`, positions, Census lines and server-counted rosters in `payroll/lib/`, printed-table readers in `budgets/lib/`) and a small folder per place, named by the place's slug with "/" as "-" (`mn`, `ca-san-francisco`; `pipeline/lib/places.ts`, checked by `tests/refresh/registry.test.ts`) |
| `pipeline/lib/` | The pipelines' helpers: the fetch client (`fetch/`), the place directory and folder rule (`places.ts`), the flags every script takes and the main-module test (`cli.ts`: `--place`, `--year`, `isMain`), receipts and manifests, the place-layer runner (`place-layer.ts`), ArcGIS, Socrata and CKAN readers, CSV, XLSX, ZIP and PDF readers, money, population, gaps and inventory writers |
| `shared/` | Code the pipelines and the site both use, depending on neither: JSON read through a zod schema (`read-json.ts`), values the compiler can't prove present (`must.ts`), month names, the missing-is-never-zero rule (`missing.ts`), name keys for payees and agencies (`names.ts`, `agency-key.ts`), Census survey years, the state auditors, the transparency scoring rule |
| `pipeline/refresh/` | The refresh command: plan, run, snapshot, change summary, status, generated docs |
| `data/` | Validated outputs, receipts (`sources/`) and raw-file manifests (`raw-manifests/`); `gaps.json` says why a place lacks a dataset; `inventory/` records what each government publishes. `raw/` is the local download cache, never committed |
| `schema/` | Types and runtime validation: the contract between pipelines and site |
| `site/pages/` | Page modules: home, places and their tabs, federal, compare, transparency, audit findings, agencies, payees, payroll, local governments, methods, glossary, corrections, about |
| `site/ui/` | Design tokens, components (`components/`), charts, number and date formatting (`format.ts`), the style guide (built to `/styleguide/`) |
| `site/ask/`, `api/ask.js` | Ask AI: place lookup (`places.ts`), the per-place facts the build writes (`facts.ts`), the tools (`tools/`), the number check, the drawer; the Vercel function re-exports the built handler |
| `site/feedback/`, `api/feedback*.js` | The footer's feedback form, its two functions and the owner's `/inbox/` page |
| `site/seo/` | Head tags, link-preview images, sitemap, robots, 404, the launch switch (`LAUNCHED`, `SITE_URL`) |
| `site/build.ts`, `load.ts`, `provenance.ts` | The build: read and validate `data/`, render `dist/`, record `dist/build-info.json` |
| `tests/<dataset>/`, `tests/site/`, `tests/ui/`, `tests/ask/` | Unit, data and reconciliation tests (mirroring `pipeline/`), page and component tests |
| `e2e/` | Playwright: pages, keyboard, axe, the Content-Security-Policy, Ask AI and the feedback form in a browser |
| `scripts/` | Repository chores: `verify.sh` (what CI runs), `lint.ts` (ESLint with the warning baseline, `lint-baseline.json`), `queue.ts` (the per-place build queue) |
| `docs/` | Indexed in [docs/README.md](README.md): methods, runbooks, checks, requests, reviews |

## Start here

| You want to | Read | Then look at |
| --- | --- | --- |
| See how a number gets from a source to a page | "Shape" above | `pipeline/census/run.ts` (a full national pipeline), `site/load.ts`, `site/pages/place.ts` |
| Refresh a dataset or bump its year | [REFRESH.md](REFRESH.md) | `npm run refresh -- status`, the dataset's entry in `pipeline/layers.ts` |
| Add a place's budget, checkbook or payroll | [budgets-adding-a-place.md](budgets-adding-a-place.md), [checkbooks-adding-a-state.md](checkbooks-adding-a-state.md), [agents/payroll-place.md](agents/payroll-place.md) | one finished place, such as `pipeline/budgets/mn/`, `pipeline/checkbooks/tx-houston/`, `pipeline/payroll/mn/` |
| Add a place to capital, contracts or tax breaks | that dataset's method doc | `pipeline/lib/place-layer.ts`, one `pipeline/capital/<folder>/` folder (the place's slug with "/" as "-": `ca-san-francisco`) |
| Add a dataset | "The three registries" above, [CONTRIBUTING.md](../CONTRIBUTING.md) | the `capital` entries in `pipeline/layers.ts` and `site/layers.ts`, `site/pages/capital.ts`, `site/ask/tools/contracts.ts` |
| Change a page or the design system | `site/ui/styleguide.ts`; [redesign-2026-12.md](redesign-2026-12.md) for the history of its decisions | `site/pages/`, `site/ui/components/` |
| Change Ask AI | [operations.md](operations.md), "Ask AI" | `site/ask/` |
| Change the feedback form or inbox | [operations.md](operations.md), "Feedback form and inbox" | `site/feedback/` |
| Know why a figure looks odd | [data-anomalies.md](data-anomalies.md), the dataset's method doc | the record's `notes` in `data/` |
| Know what is still open | [code-review-3.md](code-review-3.md), the `docs/*-requests.md` files, [agents/queue.md](agents/queue.md) | |

## Checks: what runs where

- **CI** (`.github/workflows/ci.yml`, on pull requests and pushes to `main`), one job each: `check` (types; type-aware lint, whose warnings may not exceed `scripts/lint-baseline.json`; format; dead code with knip), `unit` (`npm test`), `site` (`npm run test:site`), `build` (once; refuses uncommitted inputs), and `e2e` in two halves against that build.
- **Raw-file reconciliation.** Raw downloads aren't committed, so CI checks the data against committed extracts of each source's published totals (for example `data/census/published-lines.json`). The tests that re-read raw files are declared with `hasRaw` (`tests/support/raw.ts`) and run only with `ML_RAW_TESTS=1`: `npm run test:raw`, and `npm run refresh` for the dataset it refreshed. Without it, `tests/setup/hide-raw.ts` also hides `data/raw/` from the tests, so a local run matches CI.
- **Test suites** (`vitest.config.ts`): `unit` (everything but the site tests), `site` (tests that load all of `data/` or render every page, with a 1.8 GB heap per worker). `tests/budgets/raw-slow.test.ts` (`BUDGETS_FULL_REREAD=1`) re-reads every budget page with pdfplumber, by hand before a budget release.
- **Scheduled refresh** (`.github/workflows/refresh.yml`, [operations.md](operations.md)): `npm run refresh` for the group due, then check, tests and build, and a push to `data-refresh` (or `data-refresh-failed`), never to `main`.
- **System tools.** The budget tests need `pdftotext` (poppler-utils) and `python3`; without pdfplumber the tests that need it skip.

## Rules every change follows

- **Missing is never zero.** Use the `Amount` kinds (`value`, `not_reported`, `not_applicable`, `outside_basis`).
- **Money:** whole dollars as integers. Per-person figures use the population of the same fiscal year. Inflation adjustment happens at display time with one CPI table and one base-year setting.
- **Receipts:** every figure maps to a `SourceRef`; every source has an address, year, retrieval date, sha256 and reuse terms, the publisher's page for it and when the publisher last updated it (`page`, `sourceUpdated`: [source-dates.md](source-dates.md)), filled in by `stampReceipts` as each pipeline writes its receipts.
- **Reconciliation:** pipeline totals equal the source's own published totals (to the dollar after unit conversion), or the run and its tests fail.
- **Fetching:** every request goes through `pipeline/lib/fetch/`: robots.txt honored, the honest User-Agent (`pipeline/lib/useragent.ts`), paced per host, cached with a receipt. Official data APIs come first. `ML_FETCH_MODE` (`cache`, `fresh`, `offline`) chooses whether a cached answer is reused.
- **Dependencies:** under 10 runtime dependencies; ask in `docs/requests.md` before adding one.
- **Performance:** under 50 KB of JavaScript per page (the build fails past it) and a build under 2.5 ms a page (`site/build-time.ts`; it warns, and fails only with `ML_STRICT_BUILD_TIME=1`).
- **Accessibility:** WCAG 2.1 AA. Every chart has an equivalent table.
- **Pages:** a strict Content-Security-Policy (no inline style or script), no trackers, no outside fonts or scripts.
- **Style:** small single-purpose files, clear names, no `any`, no dead or commented-out code; comments explain why.
- **Neutral language:** records, not claims; no adjectives about spending (CONTRIBUTING.md, "Neutrality rules").

## Conventions

- **Sources.** Every pipeline writes its receipts under `data/sources/` and its raw-file manifests under `data/raw-manifests/`: `<dataset>.json`, or `<dataset>/<place id>.json` where a dataset keeps one per place (budgets, budget execution, checkbooks, payroll). The build merges them and checks every `sourceId`.
- **Per person.** Uses the same year's population only. Otherwise the value is null and labeled "estimate not yet published".
- **Deficit.** Computed at display, never stored.
- **Debt.** `debtKind` decides what is comparable. Federal debt is held by the public; states and cities use Census gross outstanding debt.
- **Federal breakdown.** `spending.byFederalFunction` holds Treasury's 19 functions; `byFunction` holds only the lines that truly match state and local ones.
- **Mixed years.** Each dataset keeps its own year label ("Federal fiscal year 2025 (Oct 2024–Sep 2025)" for flows, "State fiscal year 2024" for Census). Figures from different years are shown side by side with their labels, never added together or divided into each other.
- **Flows wording.** "Federal awards obligated for work in <place>", not "money received". Every flows view says: obligations, not cash; place of performance; pass-through to local governments is invisible.
- **Outside the basis.** `outside_basis` means the record's accounting basis leaves the activity out (utilities, transit and insurance trusts under Census general spending), shown as "not counted in this measure", never "doesn't provide". `not_applicable` means the government doesn't do it.
- **Receipts at scale.** Repeated item lists live once in `data/mappings/<id>.json`; records point to them with `SourceRef.mapping`.
- **Revisions.** We use Census's latest release that matches its detail file; a revised record says so in a note, and the Methods page explains revisions.
- **Census's numbers are never changed.** Where Census coded or estimated something oddly, the record says so in a note (`pipeline/census/data-notes.ts`); a city record mostly estimated by Census, or known to be understated, gets a notice beside its headline.
- **Derived files.** The build derives the place index (`dist/data/index.json`), the search indexes (`dist/data/search.json` and one per place) and Ask AI's facts (`dist/_ask/`) from `data/`; none is committed.
- **Search.** The header's search reads `dist/data/search.json` and, on a place's pages, that place's own index (agencies, largest payees, job titles, local governments, tabs). Payees come only from the payee ledger (organizations); payroll gives only agencies and titles, never a person.
- **Transparency scores.** Not published until the criteria are approved (`PUBLISH_TRANSPARENCY_SCORES` in `site/pages/transparency-publish.ts`).
- **Launch.** The site stays closed to search engines (`LAUNCHED = false`, the `X-Robots-Tag` header) until the launch steps in [operations.md](operations.md).
- **Feedback.** The footer's form appears only when the build has `FEEDBACK_ADMIN_TOKEN`. Messages are kept 180 days in Ask AI's Upstash database, never with the reader's IP address.
