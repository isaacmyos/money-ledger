# Architecture and working agreement

Read `docs/PROJECT.md` first, for what we're building and why. This file is how the code is organized and how parallel work stays clean.

## Shape

```
official sources -> pipeline/<source>/ -> data/ (validated JSON) -> site/build.ts -> dist/ (static HTML, CSS, JS)
```

- **One language:** TypeScript (strict), run with Node 22. No framework. HTML is rendered by plain functions that return strings.
- **The contract** is `schema/` (`types.ts` and `validate.ts` for place files, plus `flows.ts`, `federal.ts`, `findings.ts` and `mappings.ts`). The pipeline writes only data that validates; the site reads only data that validates.
- **Shared tables** live once: the states and their fiscal years and FAC UEIs in `pipeline/census/states.ts`, the function-to-service table (`FUNCTION_SERVICE`) in `schema/types.ts`, month names in `pipeline/lib/months.ts`, the repository address in `site/repo.ts`.

## Pipelines

Each pipeline downloads its raw files into `data/raw/<pipeline>/` (not committed), records each file's sha256 in `data/raw-manifests/<pipeline>.json`, reuses a cached file while its sha256 matches, and writes validated output plus `data/sources/<pipeline>.json`. Most take `--offline` to build from the cache only.

| Command | Source | Writes |
| --- | --- | --- |
| `npm run pipeline:census` | Census state and local finances, population | `data/places/<state fips>.json`, `data/census/published-lines.json`, `data/mappings/` |
| `npm run pipeline:cities` | Census finance unit files, government units, city population | `data/places/<city id>.json` (64 cities), `data/cities.json` |
| `npm run pipeline:federal` | Treasury Monthly Treasury Statement and public debt | `data/places/us.json`, `data/federal/` |
| `npm run pipeline:flows` | USAspending awards by place of performance | `data/flows/` (national, 51 states, 64 cities) |
| `npm run pipeline:prices` | BLS CPI-U | `data/prices/cpi-u.json` |
| `npm run pipeline:geo` | Census cartographic boundaries | `data/geo/` |
| `npm run pipeline:findings` | Federal Audit Clearinghouse findings | `data/findings/` |
| `npm run pipeline:transparency` | FAC single-audit dates (`fac.ts`), then the scores (`score.ts`) | `data/transparency/fac-single-audit.json`, `scores.json` |

Scripts without an npm command, run by hand with `npx tsx`:

- `pipeline/census/anomalies-run.ts`: the anomaly scan behind `docs/data-anomalies.md` and `tests/anomalies/allowlist.json`.
- `pipeline/flows/spotcheck.ts` and `crosscheck.ts`: `docs/flows-spotchecks.md` and `docs/flows-census-crosscheck.md`.
- `pipeline/findings/spotcheck.ts`, `verify.ts`, `batches.ts` and `resummarize.ts`: the findings checks and summaries.
- `pipeline/transparency/volcker.ts` (criteria 13-16, one-off) and `normalize.ts`. The other transparency evidence in `data/transparency/<fips>.json` was gathered by browser agents and is edited by hand, with a change log (`pipeline/transparency/changelog.ts`).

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
| `pipeline/lib/` | Shared helpers: download with sha256, manifests, xlsx, zip, CSV, population, missing values, months, User-Agent | Census data worker |
| `data/` | Validated outputs (`places/`, `flows/`, `federal/`, `findings/`, `transparency/`, `prices/`, `geo/`, `mappings/`, `sources/<pipeline>.json`, `cities.json`, `census/published-lines.json`) and raw-file manifests. Raw files are not committed | Each pipeline writes its own; never hand-edited, except the transparency evidence |
| `site/ui/` | Design tokens, components, charts, number formatting, style guide | Design system worker |
| `site/pages/` | Page templates: home, states, cities, federal, compare, places, transparency, audit findings, methods, glossary, corrections, about, data | Pages worker |
| `site/seo/` | Head tags, link-preview images, sitemap, robots, 404, launch switch (`LAUNCHED`, `SITE_URL`) | Scaffold worker |
| `site/build.ts`, `load.ts`, `provenance.ts` | Reads and validates `data/`, renders `dist/`, records `dist/build-info.json` | Scaffold worker |
| `tests/` | Unit, reconciliation and page tests, and screenshot scripts | Each worker adds tests for their own folder |
| `e2e/` | Playwright end-to-end, accessibility, keyboard and CSP tests | Each worker adds tests for their own pages |
| `docs/` | Project, architecture, methods, spot checks, operations, reviews, requests | Lead; workers add their own methods and spot checks |
| Root config (`package.json`, `tsconfig.json`, `vercel.json`, `.github/workflows/`) | Toolchain, hosting headers, CI and the scheduled refresh | Scaffold worker |

## Checks: what runs where

- **CI** (`.github/workflows/ci.yml`, on pull requests and pushes to main): `npm ci`, `npm run check`, `npm test`, `npm run build` (refuses uncommitted inputs), then `npm run e2e` against its own build. CI has no `data/raw/`, so the tests that re-read raw downloads are skipped there; it checks the data against committed extracts of each source's published totals instead (for example `data/census/published-lines.json`).
- **Raw-file reconciliation** (`tests/census/reconciliation.test.ts`, `tests/cities/reconciliation.test.ts`, `tests/cities/fiscal-year.test.ts`, parts of `tests/findings/findings.test.ts`) runs wherever `data/raw/` exists: locally after a pipeline run, and in the scheduled refresh.
- **Scheduled refresh** (`.github/workflows/refresh.yml`, `docs/operations.md`): runs one pipeline group, then `check`, `test` (with the raw files it just downloaded) and `build` with `ML_ALLOW_UNCOMMITTED=1`, and pushes to `data-refresh` (or `data-refresh-failed`), never to main.

## Rules every change follows

- **Missing is never zero.** Use `Amount` kinds (`value`, `not_reported`, `not_applicable`, `outside_basis`).
- **Money:** whole dollars as integers. Per-person figures use the population of the same fiscal year. Inflation adjustment happens at display time with one CPI table and one base-year setting.
- **Receipts:** every field maps to a `SourceRef`. Every source has a URL, year, retrieval date, sha256 and reuse terms.
- **Reconciliation:** pipeline totals must equal the source's own published totals (to the dollar after unit conversion), or the pipeline run and the tests fail (see "Checks" for where each test runs).
- **Dependencies:** under 10 runtime dependencies. Ask in `docs/requests.md` before adding one.
- **Performance budget:** under 50 KB of JavaScript per page (the build fails past it), and a full build under 5 seconds (it warns past 5 s and fails past 8 s; see `site/build.ts`).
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
- `npm run pipeline:<name>`: refresh data (`census`, `cities`, `federal`, `flows`, `prices`, `geo`, `findings`, `transparency`; see "Pipelines")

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
- **Census's numbers are never changed.** Where Census coded or estimated something oddly, the record says so in a note (`pipeline/census/data-notes.ts`). A city record mostly estimated by Census (`imputedShare.mostlyEstimated`) or known to be understated (`understates`) gets a notice next to its headline, and its page doesn't lead with a change from the year before.
- **Transparency scores.** Until the criteria are approved, the site publishes the evidence without scores, ranks or bands (`PUBLISH_TRANSPARENCY_SCORES` in `site/pages/transparency-publish.ts`; `docs/operations.md`).
- **Launch.** The site stays closed to search engines (`LAUNCHED = false`, the `X-Robots-Tag` header) until the launch steps in `docs/operations.md`.
