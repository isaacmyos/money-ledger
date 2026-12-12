# Architecture and working agreement

Read `docs/PROJECT.md` first, for what we're building and why. This file is how the code is organized and how parallel work stays clean.

## Shape

```
official sources -> pipeline/ -> data/ (validated JSON) -> site/build.ts -> dist/ (static HTML, CSS, JS)
```

- **One language:** TypeScript (strict), run with Node 22. No framework. HTML is rendered by plain functions that return strings.
- **The contract** is `schema/types.ts` plus `schema/validate.ts`. The pipeline writes only data that validates; the site reads only data that validates.

## Folders and ownership

Parallel workers stay inside the folders they own. To change something outside them, write a note in `docs/requests.md` instead.

| Folder | Holds | Owner |
| --- | --- | --- |
| `schema/` | Types and runtime validation | Lead (reviewed changes only) |
| `pipeline/census/` | Census state, local and city finance downloaders and converters | Census data worker |
| `pipeline/federal/` | Treasury Monthly Treasury Statement (MTS) and USAspending converters | Federal data worker |
| `pipeline/lib/` | Shared helpers: download with sha256, CPI, population | Census data worker |
| `data/` | Validated outputs (`places/*.json`, `index.json`, `sources.json`, `federal/*.json`) and raw-file manifests (raw files themselves are not committed) | Data workers write; never hand-edited |
| `site/ui/` | Design tokens, components, charts, number formatting | Design system worker |
| `site/pages/` | Page templates (home, state, city, federal, compare, transparency, methods, corrections) | Pages worker (after the design system exists) |
| `site/build.ts` | Reads `data/`, renders pages into `dist/` | Scaffold worker |
| `tests/` | Unit, reconciliation and page tests, and screenshot scripts | Each worker adds tests for their own folder |
| `e2e/` | Playwright end-to-end, accessibility, keyboard and CSP tests | Each worker adds tests for their own pages |
| Root config (`package.json`, `tsconfig.json`, CI) | Toolchain | Scaffold worker |

## Rules every change follows

- **Missing is never zero.** Use `Amount` kinds (`value`, `not_reported`, `not_applicable`).
- **Money:** whole dollars as integers. Per-person figures use the population of the same fiscal year. Inflation adjustment happens at display time with one CPI table and one base-year setting.
- **Receipts:** every field maps to a `SourceRef`. Every source has a URL, year, retrieval date, sha256 and reuse terms.
- **Reconciliation:** pipeline totals must equal the source's own published totals (to the dollar after unit conversion), or the tests fail. Tests that need the raw downloads run only where `data/raw/` exists (a pipeline run or a scheduled refresh); CI checks committed extracts of the published totals.
- **Dependencies:** under 10 runtime dependencies. Ask in `docs/requests.md` before adding one.
- **Performance budget:** under 50 KB of JavaScript per page (the build fails past it), and a full build under 5 seconds (it warns past 5 s and fails past 8 s; see `site/build.ts`).
- **Accessibility:** WCAG 2.1 AA. Every chart has an equivalent table.
- **Style:**
  - Small single-purpose files and clear names.
  - No `any`, no dead code, no commented-out code.
  - Comments explain why.
- **No third-party trackers,** fonts from outside or external scripts on pages.
- **Neutral language:** records, not claims; no adjectives about spending.

## Commands (provided by the scaffold)

- `npm run build`: build `dist/` from `data/`
- `npm test`: unit and reconciliation tests
- `npm run check`: types, lint and format check
- `npm run e2e`: Playwright end-to-end, axe and screenshots (uses `/usr/bin/google-chrome` locally)
- `npm run pipeline:<name>`: refresh data (`census`, `cities`, `federal`, `flows`, `prices`, `geo`, `transparency`, `findings`)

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
- **Derived files.** `data/index.json` is built by the site build from the place files; no pipeline writes it.
