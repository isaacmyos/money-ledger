# Code review 3: data refresh, duplication and open-source polish (December 17, 2026)

A read-only audit of the repository at `4053c47`, against the owner's bar:

1. nobody can come up with ways to improve the code;
2. it looks like a high-quality open-source project;
3. adding high-quality re-ups of data (refreshes and updates) is easy and simple.

In two weeks the project grew from a few layers to 26 datasets, much of it built by parallel agents. Each layer works and reconciles to its sources, and the rules that matter most hold everywhere: zod at every boundary, receipts for every figure, missing never shown as zero, idempotent writes. What hasn't kept up is the frame around the layers. There is no single answer to "how do I refresh X", ten copies of the download-and-cache code, three copies of one place-layer pipeline, Ask AI and page wiring spread across five files, and docs that describe the project as it was on December 14.

This document ranks the findings, proposes one target design for refreshes (a layer registry and one CLI), and ends with a plan in five workstreams that agents can run in parallel without touching each other's files.

`docs/code-review.md` (December 16) is the previous review; its open items are folded in here and marked "(from review 1)".

## How this was measured

| What | How | Result |
| --- | --- | --- |
| Code size | `git ls-files '*.ts'` | 1,467 TypeScript files, 360,452 lines; `pipeline/budgets` alone 367 files and 130,606 lines |
| Duplication | `npx jscpd` 5.4 (min. 8 lines, 70 tokens), no config in the repo | Whole tree (`pipeline site schema tests scripts api e2e`): 647 exact clones, 8,805 duplicated lines (2.5%) in 1,364 files. `pipeline/` alone: 343 clones, 4,798 lines. `tests/` alone: 263 clones, 3,433 lines (4.8%). Exact clones undercount: the copies that matter most (below) differ in names, so the counts in section 2 come from reading the files |
| Dead code | `npx knip` 6.56 with every script as an entry point, config in `/tmp` | 33 unused exports and 35 unused types once exports used in their own file are ignored (826 exports are used only in their own file); 2 hand-run scripts reported as unused files; 1 unlisted dependency |
| Long functions, casts | A TypeScript-AST script in `/tmp` | 220 functions of 150 lines or more; 148 files over 500 lines; 1,944 `as` casts (not counting `as const`), 3,543 non-null assertions (`x!`), 4 `eslint-disable` |
| Check, test, build time | Each step alone under `flock`, on the shared 2-core, 8 GB machine | `tsc` 31 s, `eslint .` 28 s, `prettier --check .` 47 s (both failed only on another agent's scratch folder, X3); the `unit` test project alone did not finish in 30 minutes (stopped at the limit; see X1) |
| CI | `gh run view` (read-only) of the latest green run | 11 minutes: check 50 s, test 3 min 50 s, build 25 s, e2e 5 min (it builds the site again) |
| Repository | `git count-objects -vH`, `git rev-list --objects --all` | `.git` 207 MB (146 MB packed, 61 MB loose); 475 MB of tracked data, 35 MB of everything else |
| GitHub settings | `gh api` (read-only) | Public; `main` protected but no required status check; no releases or tags; no description or topics; the repository's homepage is `money-ledger-nu.vercel.app`, not `everytaxdollar.vercel.app` |

Scratch (configs, reports, scripts) lived in `/tmp/cr3` and has been deleted. The AST and jscpd counts are of the working tree, which also held another agent's uncommitted payroll edits in a few files; line counts quoted for single files are at `4053c47`.

## Verdict against the three bars

1. **"Can't come up with ways to improve it."** Not yet. Within each layer the code is careful, but across layers the same problems were solved many times over (downloads, receipts, CLI flags, month names, table markup, tool wiring), and the newest layers copied the previous one instead of extracting what they shared. Lint is not type-aware, so the compiler-level smells (3,543 `x!`, 1,944 casts) aren't visible to anyone.
2. **"Looks like a high-quality open-source project."** Close at the edges, not at the center. The root is clean, the actions are pinned, and there are issue forms, Dependabot, a code of conduct and a security policy. Missing: a README first screen that says what the site is and links to it, a data license, releases or a changelog, a docs index, CODEOWNERS, a required status check, and a test suite a contributor can run in minutes.
3. **"Easy and simple to add high-quality re-ups."** No. Of 26 datasets, 8 refresh on a schedule (one of them paused). The rest are run by hand, with six different ways to name a place on the command line, year settings hand-edited in about 90 files (not counting the 100 budget place files), caches that never expire (the runbook says to delete a cache folder in seven places), and no way to see what a refresh changed except `git diff --stat`. This is the biggest gap, and the design in section 1.3 closes it.

## Ranked findings

Severity: **High** means it blocks one of the owner's three bars or will cause a wrong or stale number; **Medium** makes change slower or riskier; **Low** is polish. Effort: S under an hour, M about a day, L several days. "WS" is the workstream in section 6.

| # | Finding | Sev. | Effort | WS |
| --- | --- | --- | --- | --- |
| R1 | No single way to refresh: 18 of 26 datasets are outside the scheduled refresh, 14 have no npm script, and there are six ways to name a place | High | L | W1 |
| R2 | Online runs never refetch a cached answer: picking up new data means deleting `data/raw/<layer>/` by hand | High | M | W2 (+W1) |
| R3 | A maintainer can't see what a refresh changed: no before/after totals, new years or removed periods | High | M | W1 |
| R4 | Year settings in about 90 files must be bumped by hand each year; nothing says which are due | High | M | W1, W2 |
| X1 | Locally, `npm test` runs every raw-file reconciliation test because `data/raw/` exists: the unit project alone takes over 30 minutes | High | M | W4 |
| D1 | Ten download-and-cache implementations (plus a dozen place-level bypasses) | High | L | W2 |
| D3 | `capital`, `contracts` and `tax-breaks` are one pipeline copied three times (`run.ts`, `lib/fetch.ts`, `lib/place.ts`) | Medium | M | W2 |
| N1 | Folder names: `la` is Louisiana in budgets and Los Angeles in checkbooks and payroll; three naming styles; the site reads pipeline folder names | Medium | M | W5 |
| A1 | Adding an Ask AI tool touches 6 places in 4 shared files; `tools.ts` is 1,806 lines | Medium | M | W3 |
| S2 | Adding a layer to the site touches `load.ts`, `extras-data.ts`, `place-tabs.ts` (1,405 lines), a page module and a data module | Medium | M | W3 |
| S1 | The new layers' page modules copy `esc`, `table`, `row`, `muted`, `link`, `shortLabel` and the row limits | Medium | S | W3 |
| Q1 | ESLint is not type-aware (`tseslint.configs.recommended`); no rule sees floating promises, needless casts or `x!` | Medium | M | W4 |
| DOC1 | `docs/ARCHITECTURE.md` and `docs/REFRESH.md` are out of date and partly wrong; REFRESH.md is a wall of table cells, not a runbook | Medium | M | W1, W4 |
| C1 | The site imports 14 pipeline modules (33 imports) | Medium | M | W3 |
| D5 | Receipt and manifest file names follow three schemes, even within one layer | Medium | S | W5 |
| D6 | `data/gaps.json` has six programmatic writers in three styles, plus hand edits | Medium | S | W2 |
| D4 | The 79 per-place checkbook and payroll `run.ts` files repeat their orchestration: 79 `main()` functions, 14,676 lines | Medium | L | later |
| D8 | Small helpers copied: `MONTHS` in 35 files (beside `pipeline/lib/months.ts`, which calls itself "the one list"), 54 cents parsers, 7 `dateInWords` | Medium | S | W2 |
| P1 | README's first screen doesn't link to the site, has one badge, and its sources table is padded to lines of up to 968 characters | Medium | S | W4 |
| P2 | No data license, changelog, releases, docs index or CODEOWNERS | Medium | S | W4 |
| X2 | CI renders the whole site three times (site tests, `npm run build`, e2e's own build) in one 11-minute job | Medium | M | W4 |
| Q2 | 3,543 non-null assertions and 1,944 casts (408 `as string` in budgets, mostly regex groups) | Medium | M | W2, W4 |
| Q3 | Long files and functions: `pipeline/cities/run.ts` `main` is 578 lines, `pipeline/local/run.ts` `main` 479, `agenciesTab` 404 | Low | M | W2, W3 |
| Q4 | 71 code comments cite review ids ("review I9", "review M19"); config comments narrate history | Low | S | all |
| Q5 | Dead code is small: 33 exports, 35 types, an unused barrel, an unlisted dependency (from review 1) | Low | S | W4 |
| X3 | Untracked scratch at the root (`tmp-fbx/` during this audit) makes `npm run check` fail, because lint and Prettier walk the whole tree | Low | S | W4 |
| G1 | Generated data in git: keep it, but shard the largest files by year | Low | M | later |

## 1. Data refresh

### 1.1 How each dataset is refreshed today

"Sched." is the group in `.github/workflows/refresh.yml` (it has five: federal, prices, flows, transparency, quarterly). "Flags" are what the entry point accepts. "Year settings" are what a person edits when a new year comes out.

| Dataset | Entry point | npm script | Sched. | Flags | Writes | Receipts and manifest | Year settings | Method doc |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Census state finances | `pipeline/census/run.ts` | `pipeline:census` | quarterly | `--offline` | `data/places/<fips>.json`, `data/census/`, `data/mappings/` | `sources/census.json`, `raw-manifests/census.json` | `pipeline/census/years.ts` | `census-mapping.md` |
| Cities | `pipeline/cities/run.ts` | `pipeline:cities` | quarterly | `--offline` | `data/places/<7-digit>.json`, `data/cities.json` | `cities.json` | `FINANCE_YEARS`, vintage URL in `pipeline/cities/config.ts` | `cities-method.md` |
| Federal | `pipeline/federal/run.ts` | `pipeline:federal` | federal | `--offline` | `data/places/us.json`, `data/federal/` | `federal.json` (own manifest writer) | `CENSUS_2025_URL` | none (`federal-spot-checks.md`) |
| Prices (CPI-U) | `pipeline/prices/run.ts` | `pipeline:prices` | prices (paused) | `--offline` | `data/prices/` | `prices.json` | none | none |
| Federal awards | `pipeline/flows/run.ts`, then `spotcheck.ts`, `trend-spotcheck.ts` by hand | `pipeline:flows` | flows | `--offline` | `data/flows/` | `flows.json` | `FISCAL_YEAR`, `PERIOD` | none (`flows-spotchecks.md`) |
| Boundaries | `pipeline/geo/run.ts` | `pipeline:geo` | quarterly | `--offline` | `data/geo/` | `geo.json` | none | none |
| Audit findings | `pipeline/findings/run.ts` | `pipeline:findings` | transparency | `--offline` | `data/findings/` | `findings.json` | none | `findings-method.md` |
| Transparency (FAC dates, scores) | `fac.ts` then `score.ts` | `pipeline:transparency` | transparency | `--offline` | `data/transparency/fac-single-audit.json`, `scores.json` | `transparency.json` | none | `transparency-criteria.md` |
| Transparency evidence | hand edits by browser agents | none | none | n/a | `data/transparency/<fips>.json` | n/a | n/a | `transparency-normalization.md` |
| Subrecipients | `pipeline/findings/subrecipients/run.ts` | none | none | `--offline`, `--years=2025,2024` | `data/subrecipients/`, `docs/findings-subrecipients-report.md` | `findings-subrecipients.json` | `YEARS` in `fetch.ts` | `findings-method.md` |
| State auditor reports | `pipeline/auditor-reports/run.ts`, then `record.ts` | none | none | `--offline`, `--state=27` | `data/auditor-reports/`, `gaps.json`, `inventory/` | `auditor-reports.json` | `offices.ts` | `findings-method.md` |
| Workforce | `pipeline/workforce/run.ts` | `pipeline:workforce` | none | `--offline` | `data/workforce/` | `workforce.json` | `LAST_YEAR` | `workforce-method.md` |
| Pensions | `pipeline/pensions/run.ts` | `pipeline:pensions` | none | `--offline` | `data/pensions/` | `pensions.json` | `LATEST_YEAR` | `pensions-method.md` |
| Local governments | `pipeline/local/run.ts`, `gaps.ts` | none | none | positional `MN WI`, `--offline` | `data/local/<fips>.json` (63 MB) | `local.json` | follows Census years | `docs/agents/local-place.md` only |
| Budgets (about 100 places) | `pipeline/budgets/run.ts` | `pipeline:budgets` | none | `--place <id>`, `--offline` | `data/budgets/<id>/<cycle>.json` | `budgets-<id>.json` (sources and manifests) | a new cycle in each place file | `budgets-method.md` |
| Budget execution (10 places) | `pipeline/budgets/run-execution.ts` | none | none | `--place <id>` (repeatable), `--offline` | `data/budgets/<id>/execution.json` | sources `budgets-execution-<id>.json`, manifest `budget-execution-<id>.json` | `YEARS`, `FY`, `QUARTER`, `FIRST`, `LAST` per place | `budgets-method.md` |
| Checkbooks (41 places) | 41 × `pipeline/checkbooks/<folder>/run.ts` | none | none | `--offline`, `--review` | `data/checkbooks/<id>.json`, `payees/`, `grants/` | `checkbooks-<folder>.json` | `lastYear` in 40 `config.ts` | `checkbooks-method.md` |
| Payroll (38 places) | 38 × `pipeline/payroll/<folder>/run.ts`, `gaps.ts` | none | none | `--offline` | `data/payroll/<id>.json` | `payroll-<folder>.json` | `lastYear` or year lists in 31 `config.ts` | `workforce-method.md` |
| Grants | `pipeline/grants/run.ts`, `spotcheck.ts` | none | none | `--place <id>`, `--kind`, `--offline` | `data/grants/` | `grants.json` | `SUBAWARD_LAST_YEAR`, `SUBAWARD_SETTLED_THROUGH`, `csvFiles` | `grants-method.md` |
| Contracts | `pipeline/contracts/run.ts`, `record.ts`, `triage.ts` | none | none | `--place <id>`, `--offline` | `data/contracts/` | `contracts.json` | `LA_YEARS`; the rest move with the data | `contracts-method.md` |
| Capital | `pipeline/capital/run.ts`, `gaps.ts` | none | none | `--place <id>`, `--offline` | `data/capital/` | `capital.json` | Boston resource ids | `capital-method.md` |
| Tax breaks | `pipeline/tax-breaks/run.ts`, `gaps.ts` | none | none | `--place <fips>`, `--offline` | `data/tax-breaks/` | `tax-breaks.json` | report addresses in each `place.ts` | `tax-breaks-method.md` |
| Agency crosswalk | `pipeline/agencies/run.ts` | `pipeline:agencies` | none | `--place <id>` | `data/agencies/`, `docs/agencies-report.md` | none (reads data/) | none; hand-reviewed `aliases/<id>.json` | `agencies-method.md` |
| Fiscal condition | none: 51 hand-written `fiscal` entries in `data/gaps.json` | none | none | n/a | `data/gaps.json` | n/a | the `checked` dates | `fiscal-method.md` |
| Inventory and build queue | agents (`docs/agents/inventory-place.md`), `scripts/queue.ts` | none | none | n/a | `data/inventory/`, `docs/agents/queue.md` | n/a | n/a | n/a |
| Census anomaly scan | `pipeline/census/anomalies-run.ts` | none | none | none | `docs/data-anomalies.md`, its archive, `tests/anomalies/allowlist.json` | n/a | n/a | `census-mapping.md` |

### 1.2 Findings

**R1. No single way to refresh (High).**
- *Evidence.* The table above. Eight datasets are scheduled (prices is paused). Fourteen have no npm script. A place is named by `--place <id>`, `--place <id>` repeated, `--state=27`, positional postal codes, or not at all (checkbooks and payroll run one script per place; census and the other national layers have no place flag); years by `--years=a,b` in one layer and by editing code in the rest. Dependencies between layers exist but are only written in prose: local reads the cities and workforce caches; grants needs checkbooks and flows; agencies needs budgets, checkbooks, payroll and findings; budget execution reads the budget books and checkbooks, and copies files out of other layers' caches (`seed` in `pipeline/budgets/lib/execution.ts`).
- *Change.* The layer registry and the `refresh` CLI in 1.3.
- *Effort* L. *Risk* low: the orchestrator runs today's entry points as they are.

**R2. Cached answers never expire (High).**
- *Evidence.* `fetchRaw` in `pipeline/lib/download.ts` returns the cached copy whenever the manifest knows the URL and the sha256 matches, online or not. That is right for a PDF at a fixed address, and wrong for an API query whose answer changes (Socrata, ArcGIS, CKAN, USAspending, FAC). So `docs/REFRESH.md` tells the maintainer to "delete `data/raw/<layer>/<place>/`" for contracts, capital, tax breaks, grants, budget execution and auditor reports (and to delete the flows cache to pick up late corrections), and `pipeline/budgets/run-execution.ts` says the same in its header. The scheduled refresh only works because Actions starts without `data/raw/`.
- *Change.* One fetch mode, chosen per run: `cache` (the default: reuse a cached answer younger than the layer's `maxAgeDays`), `fresh` (fetch again, compare sha256, keep the old retrieval date when unchanged) and `offline`. It is read from `ML_FETCH_MODE` by the single fetch client (D1), so the orchestrator passes it without any layer changing its flags. Delete every "delete `data/raw/...` first" line from the docs.
- *Effort* M. *Risk* medium: a `fresh` run of a layer whose upstream drifted rewrites its outputs. That is the point, and the change summary (R3) shows it.

**R3. No change summary (High).**
- *Evidence.* `writeJsonIfChanged` returns whether a file changed; three scripts use the answer to print a line, the rest ignore it. Runs print their own log lines, each in its own format. The scheduled refresh's job summary is `git diff --stat -- data` plus `grep -iE "reconcil|Test Files|Tests "` over the test log. A reviewer can't see that Austin's 2025 total moved 3%, that a period disappeared, or that a source file changed upstream.
- *Change.* The change summary in 1.3: totals before and after, places changed, periods added or removed, upstream files that changed, and a "Needs a look" list. Written to the terminal and, with `--summary <file>`, as Markdown for the pull request.
- *Effort* M. *Risk* low.

**R4. Year settings scattered and silent (High).**
- *Evidence.* `lastYear` in 40 checkbook configs (30 say 2026; the others stop at 2019 to 2025 on purpose or by neglect, and nothing says which), year settings in 31 payroll configs, the population vintage in three files (`pipeline/census/years.ts`, `pipeline/cities/config.ts`, `pipeline/federal/config.ts`; from review 1), plus `LAST_YEAR`, `LATEST_YEAR`, `FISCAL_YEAR`, `PERIOD`, `SUBAWARD_*`, `LA_YEARS`, the execution `YEARS`, `FY`, `QUARTER`, `FIRST`, `LAST`. Nothing reports which are due.
- *Change.* (a) The registry lists each layer's settings (`knobs`), so `refresh status` can print them next to "data runs through 2024, a 2025 file is expected since January". (b) For checkbooks and payroll, derive the default last year from the place's fiscal-year end and a per-place `lagMonths`, keeping `lastYear` only as an override with a reason (W2 for the derivation, then a mechanical pass). (c) One `pipeline/lib/vintages.ts` for population vintages (from review 1).
- *Effort* M. *Risk* medium for (b): a place whose data posts late fails its reconciliation, and `status` says why.

**DOC1. The runbook and the architecture doc are out of date (Medium).**
- *Evidence.*
  - `docs/REFRESH.md` says "the build also fails past ... 8 s of build time"; it only warns, per page, since `5a1aef2`.
  - REFRESH.md has no entry for local governments, the agency crosswalk or geo. It writes `NODE_USE_ENV_PROXY=1` (a sandbox setting, per `docs/operations.md`) into public instructions.
  - Its "Budget and spending so far" cell is a 900-character procedure inside a table cell.
  - `docs/ARCHITECTURE.md` lists neither local, grants, contracts, capital, tax breaks nor budget execution in its pipeline tables or its folder-ownership table, and its schema list misses 8 of the 24 schema files.
  - README's "To refresh data" paragraph names 13 of the 26 datasets.
  - `pipeline/budgets/run-execution.ts` says it writes `data/raw-manifests/budget-execution-<id>.json` and `data/sources/budgets-execution-<id>.json`: that's true, but they are two spellings of one layer.
- *Change.* REFRESH.md becomes one page: what is automatic, the four commands a maintainer runs (`refresh status`, edit the settings it names, `refresh <layer>`, open a PR with the summary), a generated table of datasets (from the registry, checked by a test), and "what usually breaks". Each layer's step-by-step moves to a "Refreshing" section in its method doc, which the registry links. ARCHITECTURE.md drops its pipeline tables and links to the generated one, so it can't drift again.
- *Effort* M. *Risk* low.

### 1.3 Target design: a layer registry and one refresh command

One file declares every dataset. Everything that today has to be remembered, such as which script, which flags, what runs first, what to check, which settings to bump and which tests cover it, is read from it. The orchestrator runs each layer's existing entry point as a subprocess, so no layer has to change for the registry to work. Layers become simpler later (D3, D4, N1) without the registry's interface changing.

#### The registry: `pipeline/layers.ts`

```ts
// Every dataset the site publishes, and how it is refreshed. The refresh command, the scheduled
// workflow's groups and the dataset table in docs/REFRESH.md are all read from this list.
import type { z } from "zod";

export type Group =
  | "weekly"    // FAC: findings, transparency dates
  | "monthly"   // Treasury, USAspending, and the place datasets whose periods move with the data
  | "quarterly" // Census finances and cities
  | "yearly"    // a person moves a year setting (workforce, pensions, checkbooks, payroll, ...)
  | "release"   // on each publisher's own calendar (budget books, tax expenditure reports)
  | "derived"   // rebuilt from other layers' outputs (agencies, anomaly scan)
  | "manual";   // hand-edited evidence; checked, never run (transparency evidence, fiscal gaps)

export interface Layer {
  /** "capital": the data/ folder, the gaps dataset and the CLI name. */
  id: string;
  title: string;
  group: Group;
  /** Layers whose outputs or caches this one reads; the command runs them first when asked to. */
  after?: readonly string[];
  /** Why the layer is not run (prices: no allowed source). */
  paused?: string;
  /** "ci": the scheduled workflow may run it; "local": too large, slow or key-bound for Actions. */
  runner: "ci" | "local";
  run?: {
    script: string;                              // "pipeline/capital/run.ts"
    place?: (id: string) => readonly string[];   // (id) => ["--place", id]
    /** Checkbooks and payroll today: one script per place. Goes away with D4. */
    perPlace?: Readonly<Record<string, string>>;
  };
  /** The place ids it builds; national layers leave it out. */
  places?: () => readonly string[];
  /** Globs of what it writes. Two layers' globs never overlap (a test checks). */
  outputs: readonly string[];
  receipts: { sources: string; manifests: string };
  /** The schema each output must pass. */
  schema: z.ZodType;
  /** The figures the change summary compares: one series per place and dataset. */
  summarize: (file: unknown, path: string) => readonly Series[];
  /** Vitest globs run after this layer is refreshed. */
  tests: readonly string[];
  /** Commands run with --check after the pipeline: gaps writers, spot checks. */
  checks?: readonly { script: string; args: readonly string[] }[];
  /** The method doc, whose "Refreshing" section is the human part of the procedure. */
  method: string;
  /** Settings a person edits for a new year, shown by `refresh status`. */
  knobs?: readonly { file: string; name: string; says: string }[];
  /** What a run needs besides Node. */
  needs?: readonly ("pdftotext" | "python3" | "pdfplumber" | "FAC_API_KEY")[];
  /** How old a cached API answer may be before a `cache` run fetches it again. */
  maxAgeDays?: number;
}

export interface Series {
  placeId: string;
  key: string;    // "capital-plan"
  label: string;  // "Capital plan"
  points: readonly { period: string; value: number; settled: boolean }[];
}
```

Example entries:

```ts
{
  id: "capital", title: "Capital budgets", group: "monthly", runner: "ci",
  run: { script: "pipeline/capital/run.ts", place: (id) => ["--place", id] },
  places: () => CAPITAL_PLACES.map((p) => p.placeId),
  outputs: ["data/capital/*.json"],
  receipts: { sources: "data/sources/capital.json", manifests: "data/raw-manifests/capital.json" },
  schema: capitalFileSchema, summarize: summarizeCapital,
  tests: ["tests/capital/**", "tests/site/capital.test.ts"],
  checks: [{ script: "pipeline/capital/gaps.ts", args: ["--check"] }],
  method: "docs/capital-method.md#refreshing", maxAgeDays: 25,
  knobs: [{ file: "pipeline/capital/boston/place.ts", name: "resource ids", says: "Boston posts each spring's plan as a new file" }],
},
{
  id: "local", title: "Local governments", group: "yearly", runner: "local",
  after: ["cities", "workforce"],   // reads their cached unit files
  run: { script: "pipeline/local/run.ts", place: (id) => [postalOf(id)] },
  ...
},
{
  id: "fiscal", title: "Fiscal condition (not available)", group: "manual", runner: "ci",
  outputs: [], schema: gapsFileSchema, summarize: () => [],
  tests: ["tests/fiscal/**"], method: "docs/fiscal-method.md",
  // checked, never run: every state has a "fiscal" gap whose `checked` date is under a year old
},
```

#### The command: `npm run refresh`

```
npm run refresh -- list                          every layer: group, runner, places, last retrieved
npm run refresh -- status                        what is due: settings to bump, stale caches, failed checks
npm run refresh -- capital                       fetch what is stale, build, validate, check, test, summarize
npm run refresh -- capital --place 0667000       one place
npm run refresh -- capital --offline             rebuild from the cache only
npm run refresh -- capital --fresh               fetch every answer again (ML_FETCH_MODE=fresh)
npm run refresh -- capital --check               no pipeline: validate outputs and receipts, run checks and tests
npm run refresh -- group:monthly                 what the scheduled workflow runs
npm run refresh -- all --offline --check         the whole tree, from the cache (a release check)
npm run refresh -- docs [--check]                rewrite (or verify) the generated table in docs/REFRESH.md
```

Steps for each layer, in `after` order:

1. **Before.** Hash every output file and keep its `summarize` series.
2. **Run.** Spawn the entry point (or each per-place script) with the place flags and `ML_FETCH_MODE`. Stream its log to the terminal and to `.refresh/logs/<layer>.log` (gitignored). A non-zero exit stops this layer and the layers after it; the others go on.
3. **Validate.** Every output against the layer's schema; the receipts with `validateSources`; the manifests with `manifestSchema` and the "one entry per path" rule (today in `tests/manifest.test.ts`); no output outside the layer's globs changed (a layer that writes somewhere undeclared is a bug).
4. **Check.** The layer's `checks` with `--check` (for example the gaps writers), so `data/gaps.json` can't drift from the code.
5. **Test.** `vitest run` on the layer's `tests` globs. With `data/raw/` present the raw-file reconciliation tests run too, which is exactly when they should (X1).
6. **Summarize.** Compare before and after (below).

#### The change summary

```
capital  pipeline/capital/run.ts --place 0667000                                   2 min 14 s
  outputs  1 changed (data/capital/0667000.json); receipts 14 (2 newer); manifest 3 new, 1 changed upstream
  San Francisco
    Capital plan       FY2026-27   $5,812,330,114 → $5,901,002,551   +1.5%
                       FY2027-28   new                $4,220,118,000
  checks   pipeline/capital/gaps.ts --check: in step
  tests    tests/capital (3 files), tests/site/capital.test.ts: passed in 41 s

Needs a look
  - none
```

"Needs a look" lists: a period that disappeared; a settled period (not the latest) whose value moved by more than 1%; an output that shrank by more than 20%; a source whose sha256 changed while its URL didn't (an upstream correction); a test skipped for want of a raw file. It never fails the run (the pipelines' own reconciliation already does that); it tells the reviewer where to look. With `--summary <file>` the same text is written as Markdown, which the workflow uses as the pull request body.

#### Status: what is due

`refresh status` prints one line per layer (and per place for per-place layers): the latest period in the data (from `summarize`), the newest retrieval date in its receipts, and what is due, with the file and setting to change:

```
checkbooks  Austin (4805000)    through FY2025    FY2026 closed 2026-09-30, expected by 2027-01   bump lastYear in pipeline/checkbooks/austin/config.ts
workforce   national            through 2024      2025 ASPEP released 2026-11                     bump LAST_YEAR in pipeline/workforce/config.ts
fiscal      51 states           checked 2026-12-16                                                 ok
```

The rules behind "expected" are small per-layer functions in the registry (fiscal-year end plus the place's lag; Census's usual release month), not guesses: where a layer has no rule, `status` shows the latest period and the last retrieval date and nothing more.

#### The scheduled workflow

GitHub reads `schedule:` from the YAML file, so the crons can't be computed at run time. Instead:

- The registry's groups carry their crons. `refresh.yml`'s `schedule:` list and the `workflow_dispatch` choices are written from them, and `tests/refresh/workflow.test.ts` fails when the file and the registry disagree.
- The plan job runs `npx tsx pipeline/refresh/cli.ts plan --schedule "$SCHEDULE"` and gets the groups as JSON, replacing today's two hand-kept `case` statements.
- The run step is `npm run refresh -- group:$GROUP --summary "$RUNNER_TEMP/summary.md"`, and only `runner: "ci"` layers are in a scheduled group. The checks step keeps `npm run check`, the tests and the build.
- The job summary is the change summary. Recommended (an owner decision, since it needs `pull-requests: write`): open or update a pull request from `data-refresh` with the summary as its body, instead of leaving a branch for someone to find.

Proposed groups: **weekly** (findings, transparency dates); **monthly** (federal, flows, and the place layers whose periods move with their data: capital, contracts, budget execution, grants' subawards); **quarterly** (census, cities); **yearly** and **release** are `runner: "local"`: checkbooks and payroll download gigabytes behind crawl delays (Baltimore asks for 60 seconds between requests), budgets need pdfplumber and a person to add each new book, and subrecipients need a FAC key. Geo moves from quarterly to yearly: Census redraws boundaries once a year.

#### Generated docs

`refresh docs` writes the dataset table in `docs/REFRESH.md` between `<!-- layers:begin -->` and `<!-- layers:end -->`: dataset, group, runner, command, runs after, year settings, method doc. `tests/refresh/docs.test.ts` fails when it is out of step. The table in section 1.1 above is what it would look like.

#### Guard tests that keep the registry true

- Every folder under `data/` (except `raw/`, `sources/`, `raw-manifests/`, `inventory/`) is some layer's output, and every `data/sources/*.json` and `data/raw-manifests/*.json` belongs to one layer.
- Every `pipeline/*/run*.ts` is some layer's entry point; no two layers' outputs overlap.
- Every layer's `method` file exists and has a "Refreshing" heading.
- Every layer's `tests` globs match at least one file.

### 1.4 How each dataset maps onto the registry

| Layer id | Group, runner | Run | After | Notes |
| --- | --- | --- | --- | --- |
| `census` | quarterly, ci | `pipeline/census/run.ts` | none | the anomaly scan writes docs, so it is a `derived` layer of its own (`anomalies`, below), not a check |
| `cities` | quarterly, ci | `pipeline/cities/run.ts` | census | outputs `data/places/???????.json`, `data/cities.json`; census owns `data/places/??.json` |
| `federal` | monthly, ci | `pipeline/federal/run.ts` | none | owns `data/places/us.json`; needs a method doc |
| `prices` | monthly, ci, `paused` | `pipeline/prices/run.ts` | none | `paused` replaces the `REFRESH_PAUSED` special case in the workflow docs |
| `flows` | monthly, ci | `pipeline/flows/run.ts` | none | `checks`: `spotcheck.ts`, `trend-spotcheck.ts` (both rewrite docs; give them `--check`) |
| `geo` | yearly, ci | `pipeline/geo/run.ts` | none | |
| `findings` | weekly, ci | `pipeline/findings/run.ts` | none | |
| `transparency-fac` | weekly, ci | `fac.ts`, then `score.ts` | findings | the one layer with two scripts: model as two layers (`transparency-fac`, `transparency-scores`) |
| `transparency-evidence` | manual | none | none | checks only: schema, change log present (`pipeline/transparency/changelog.ts`) |
| `subrecipients` | yearly, local | `pipeline/findings/subrecipients/run.ts` | findings | `needs: FAC_API_KEY`; flag `--years=` stays until normalized |
| `auditor-reports` | yearly, local | `pipeline/auditor-reports/run.ts` | none | `place: (id) => ["--state=" + id]`; `checks`: `record.ts --check` |
| `workforce` | yearly, ci | `pipeline/workforce/run.ts` | none | |
| `pensions` | yearly, ci | `pipeline/pensions/run.ts` | none | |
| `local` | yearly, local | `pipeline/local/run.ts` | cities, workforce | `place: (id) => [postal]`; 63 MB of output; needs a method doc (only an agent recipe exists) |
| `budgets` | release, local | `pipeline/budgets/run.ts` | census | `needs`: pdftotext, python3, pdfplumber; `status` shows each place's latest cycle and its age |
| `budget-execution` | monthly, ci | `pipeline/budgets/run-execution.ts` | budgets, checkbooks | outputs `data/budgets/*/execution.json` (inside budgets' folder; the overlap test needs an exclusion, or move the file to `data/budget-execution/<id>.json` in W5) |
| `checkbooks` | yearly, local | `perPlace`: 41 scripts | census | `summarize` by year total; `knobs`: each `lastYear` |
| `payroll` | yearly, local | `perPlace`: 38 scripts | workforce | `checks`: `pipeline/payroll/gaps.ts --check` |
| `grants` | monthly, ci | `pipeline/grants/run.ts` | checkbooks, flows | `checks`: `spotcheck.ts --check` |
| `contracts` | monthly, ci | `pipeline/contracts/run.ts` | none | `checks`: `record.ts --check` |
| `capital` | monthly, ci | `pipeline/capital/run.ts` | none | the model entry |
| `tax-breaks` | release, ci | `pipeline/tax-breaks/run.ts` | none | `checks`: `gaps.ts --check` |
| `agencies` | derived, ci | `pipeline/agencies/run.ts` | budgets, checkbooks, payroll, findings | writes `docs/agencies-report.md`; a new name needs a person to review aliases, so a refresh that adds unmatched names lists them under "Needs a look" |
| `anomalies` | derived, ci | `pipeline/census/anomalies-run.ts` | census, cities | writes docs and `tests/anomalies/allowlist.json` |
| `fiscal` | manual | none | none | checks only: a `fiscal` gap for every state, `checked` under a year old |
| `inventory` | manual | none | none | checks only: schema (`tests/inventory.test.ts`); `scripts/queue.ts --check` |

### 1.5 What doesn't fit, and what to do about it

- **Hand-edited evidence** (transparency evidence, fiscal gaps, inventory, agency aliases). They are layers with no `run`: the registry gives them a schema, tests and an age rule, so `status` still says when they were last checked. That is the honest model: they are data, maintained by people.
- **Layers that write docs** (`agencies`, `anomalies`, `subrecipients`, the spot checks). Generated reports under `docs/` blur "docs a person wrote" with "output". Keep them (they are useful in review), but declare them as outputs, and give each writer `--check` so CI can tell whether they are in step.
- **Per-place script layers** (checkbooks, payroll). `perPlace` absorbs them now; D4 later gives each a single entry with `--place`.
- **Local** reads the caches of other layers instead of their outputs, so `--offline` on a fresh machine can't rebuild it. Declare `after: ["cities", "workforce"]` now; in W2, have it read through the shared cache client by URL, so the dependency is on receipts, not on folder layout.
- **Budgets** are added by a person, one book at a time, and that is right: no command can know a budget book's address before it is published. The registry's job is `status` ("Minnesota's latest cycle is FY2026-27, adopted May 2025; the FY2028-29 proposal is usually out in January") and running the checks.

## 2. Duplication and inconsistency

### 2.1 Measurement

jscpd (exact clones, at least 8 lines and 70 tokens), run on `pipeline/` and `tests/` separately:

| Layer | Pipeline: duplicated lines (clones) | Tests: duplicated lines (clones) | Largest pairs |
| --- | --- | --- | --- |
| checkbooks | 1,930 (142) | 906 (66) | Austin and Dallas (166), Austin and Providence (122), Austin and Mesa (118), Anchorage and Las Vegas (102) |
| payroll | 1,639 (117) | 1,972 (167) | Salt Lake City and Utah (174), Delaware and Maryland (167), Missouri and Vermont (139) |
| budgets | 1,062 (72) | 326 (18) | Memphis and Oklahoma City (120), Billings and Cheyenne (91) |
| capital, contracts, tax breaks | 89 (5), across the three `lib/` folders | | |
| site | 126 (10) in `site/pages` (`local-client.ts` and `payees-client.ts`: 45) | 110 (8) in `tests/site` (capital, contracts, grants, tax breaks), and 83 more in the screenshot scripts | |
| e2e | | 140 (4): `agencies.spec.ts` against four other specs, 35 lines each | |

These are floors. The three place-layer pipelines (D3) are 90% the same code with different identifiers, which jscpd doesn't count.

### 2.2 D1. Ten download-and-cache implementations (High)

Each of these reads a manifest, checks a cached file's sha256, fetches through the robots.txt guard with the User-Agent, writes the file and upserts the manifest entry:

| File | Transport | Notes |
| --- | --- | --- |
| `pipeline/lib/download.ts` (`fetchRaw`) | fetch, in memory | used by 12 layers |
| `pipeline/checkbooks/lib/stream-download.ts` | fetch, streamed to disk | |
| `pipeline/payroll/lib/fetch.ts` | fetch, streamed | a second streaming copy (imports `sha256OfFile` from checkbooks), plus robots `Visit-time` and pauses |
| `pipeline/budgets/lib/fetch.ts` | `curl`, synchronous | |
| `pipeline/flows/fetcher.ts` | POST and GET, fingerprinted | |
| `pipeline/grants/fetcher.ts` | POST | a copy of `flows/fetcher.ts` (the diff is the pause and GET support) |
| `pipeline/federal/fetcher.ts` and `federal/manifest.ts` | fetch | its own manifest writer, `JSON.stringify` instead of `formatJson` |
| `pipeline/findings/fac-api.ts` | fetch | |
| `pipeline/transparency/fac.ts` | fetch | |
| `pipeline/checkbooks/az/fetch.ts`, `ca/fetch.ts` | curl and fetch | place-level copies with their own manifest updates |

Beside them, `seed` in `pipeline/budgets/lib/execution.ts` copies a file out of another layer's cache into its own, manifest entry and all: a cache-to-cache dependency no registry or doc records.

And place-level bypasses with their own fetch or curl: `pipeline/budgets/{sd,billings,cheyenne}/prefetch.ts`, `pipeline/checkbooks/{baltimore,fortworth,louisville,manchester,sacramento,phoenix}/fetch.ts`, `pipeline/payroll/{nm,phoenix,saltlakecity,ut}/fetch.ts`. Most route through a shared helper's guard, but the guarantee "every request is robots-checked, paced and receipted" lives in a dozen places instead of one.

- *Change.* One client, `pipeline/lib/fetch/`:
  - `fetchCached(ctx, request, { path, label, stream?, maxBytes?, pauseMs?, visitHoursUtc? })`, where `request` is a URL or `{ url, method: "POST", body }` (fingerprinted as flows does);
  - fetch modes `cache | fresh | offline` (R2);
  - streaming to disk with hashing for any size;
  - retries, the robots.txt guard, pacing per host, and `Crawl-delay` and `Visit-time` from robots.txt;
  - an injectable transport (`fetch`, or a `curl` transport for the hosts that need no-redirect or TLS quirks: Billings, Cheyenne, Portland ME).

  The manifest lives in the context (`ctx.manifest`) and is saved once per run by the orchestrating `run.ts`. Then a test (`tests/pipeline-boundaries.test.ts`) fails on any `fetch(`, `"curl"` or `writeFileSync(` into `data/raw/` outside `pipeline/lib/fetch/`.
- *Evidence the move is safe.* The same method review 1 used: rebuild each converted layer `--offline` with no network (`unshare -n`) and require `git status data/` to be clean, then run once online in `cache` mode and require the same.
- *Effort* L (one layer at a time; flows, grants and federal first, since they are small). *Risk* medium: streaming and curl quirks. The injected-transport tests in `tests/budgets/prefetch.test.ts` are the model.

### 2.3 D2. API clients: ArcGIS, Socrata, CKAN (Medium)

`pipeline/lib/arcgis.ts`, `soda.ts` and `ckan.ts` exist (from review 1), but the newer layers grew their own on top:

- `pipeline/capital/lib/fetch.ts` and `pipeline/contracts/lib/fetch.ts` each define `sodaQuery` (the same LIMIT check), `sodaMetadata`, `sourceOf` and `toCents`, line for line;
- `pipeline/capital/lib/arcgis.ts` redefines the layer, item, statistics and count shapes that `pipeline/lib/arcgis.ts` already exports (`arcgisLayer`, `arcgisItem`, `arcgisStatsAnswer`, `arcgisCount`);
- `pipeline/contracts/lib/fetch.ts` has its own `arcgisAllRows` pager and `ckanRecords` (beside `readCkanRecords`);
- `pipeline/checkbooks/lib/socrata.ts` builds CSV URLs its own way;
- `pipeline/budgets/raleigh/arcgis.ts` builds statistics URLs by hand (`arcgisStatisticsUrl` exists);
- `pipeline/budgets/houston/ckan.ts` writes its SQL and reads answers by hand.

*Change.* Make `pipeline/lib/{arcgis,soda,ckan}.ts` complete: URL builders, answer schemas, readers, the LIMIT and `exceededTransferLimit` and `records_truncated` checks, a pager, metadata to `{ name, license, asOf }`. Each layer's `lib/fetch.ts` shrinks to nothing or to a few lines. *Effort* M. *Risk* low with byte-identical offline rebuilds.

### 2.4 D3. One place-layer pipeline, written three times (Medium; the cheapest big win)

`pipeline/capital/run.ts`, `pipeline/contracts/run.ts` and `pipeline/tax-breaks/run.ts` are the same 70 lines: parse `--place` and `--offline`, read the manifest, build each place, validate, write, save the manifest, print one line per dataset, merge the other places' receipts when one place is run, sort and write the sources. Their `lib/fetch.ts` files define the same `*Context`, `get`, `sourceOf`, `toCents`, and their `lib/place.ts` files the same `{ placeId, name, kind, build(ctx) }`.

*Change.* `pipeline/lib/place-layer.ts`:

```ts
export interface PlaceLayer<F> {
  id: string;                                   // "capital": manifest worker, sources and data folder
  places: readonly LayerPlace<F>[];
  validate: (file: unknown, where: string) => F;
  describe: (file: F) => string[];              // the run's log lines
}
export async function runPlaceLayer<F>(layer: PlaceLayer<F>, argv = process.argv): Promise<void>;
```

Each `run.ts` becomes about 10 lines. Grants and auditor reports can move onto it next; budgets and budget execution have the same shape with a different `build`. *Effort* M. *Risk* low.

### 2.5 D4. The per-place `fetch.ts` and `run.ts` files: thin config or copied logic? (Medium, long-term)

Copied logic, mostly in `run.ts`:

| | Files | Lines | Average | Largest |
| --- | --- | --- | --- | --- |
| checkbooks `fetch.ts` | 41 | 8,574 | 209 | 546 (`az`) |
| checkbooks `run.ts` | 41 | 16,176 | 394 | 570 (`fortworth`) |
| checkbooks `config.ts` | 41 | 9,167 | 223 | 417 |
| payroll `fetch.ts` | 38 | 3,637 | 95 | 287 |
| payroll `run.ts` | 38 | 13,077 | 344 | 565 (`ok`) |
| payroll `config.ts` | 38 | 9,585 | 252 | 599 (`boston`) |

The payroll fetchers are close to thin: they mostly name URLs and call `cachePayrollFile`. The checkbook fetchers carry real copies (a 403-aware redirect follower in Baltimore and Louisville; ArcGIS statistics readers in Anchorage and Las Vegas). The `run.ts` files are where the copying is: 79 `main()` functions, 14,676 lines (median 130 lines for checkbooks, 244 for payroll), each repeating options, fetch, per-year build, ratio checks, assembly, writing and logging around genuinely place-specific guards (for example Mesa's checks that the dataset's license, attribution and description still say what the run assumes).

*Change, and its limits.* Don't force these into one framework: the place-specific guards are the valuable part. Do it in two steps.
1. Lift the skeleton into `runCheckbookPlace(spec)` and `runPayrollPlace(spec)`, where `spec` holds `fetch`, `guards` (a list of named checks), `buildYear` and `notes`.
2. Move each place over during its next yearly refresh, when someone is reading it anyway, with an offline rebuild showing no change.

Start with the clone pairs jscpd found (Austin and Dallas, Delaware and Maryland, Salt Lake City and Utah). *Effort* L, spread out. *Risk* medium per place; low if done one place at a time with the offline-rebuild rule.

### 2.6 D5. Receipts and manifests: three naming schemes (Medium)

- `data/sources/` has `budgets-<placeId>.json` (by id), `checkbooks-<folder>.json` and `payroll-<folder>.json` (by folder name: `checkbooks-sf`, `payroll-saltlakecity`), and one file per layer for capital, contracts, tax breaks, grants and the national layers.
- Budget execution writes `sources/budgets-execution-<id>.json` but `raw-manifests/budget-execution-<id>.json`.
- The one-file-per-layer layers then need the "one place: merge its receipts into the file, keeping the others'" block that capital, contracts and tax breaks each carry.

*Change.* One rule: `data/sources/<layer>/<placeId>.json` and `data/raw-manifests/<layer>/<placeId>.json` for per-place layers, `data/sources/<layer>.json` for national ones. `site/load.ts` already merges every file under `data/sources/`; make it recursive. The merge blocks disappear. The manifest `worker` field becomes the layer id. *Effort* S plus a mechanical rename (W5). *Risk* low: source ids don't change, only file names.

### 2.7 D6. Gaps and inventory writers (Medium)

`data/gaps.json` is written by `pipeline/lib/gaps-file.ts` (capital, tax breaks), by its own code in `pipeline/payroll/gaps.ts`, `pipeline/local/gaps.ts`, `pipeline/contracts/record.ts` and `pipeline/auditor-reports/record.ts` (each calling Prettier with its own options), and by hand (51 `fiscal`, 73 `checkbook` and 15 `budget` entries). `data/inventory/` is written by `payroll/gaps.ts`, `contracts/record.ts`, `auditor-reports/record.ts` and agents.

*Change.* Every programmatic writer goes through `writeDatasetGaps(dataset, entries, check)` (it already takes `--check`), and a matching `writeInventoryFields(placeId, layer, fields, check)`. The hand-kept `fiscal`, `checkbook` and `budget` entries move to `pipeline/<layer>/gaps.ts` declarations like capital's, so every entry has an owner in code and `refresh --check` covers it. *Effort* S to M. *Risk* low.

### 2.8 D7. PDF and CSV readers (Low)

`pipeline/budgets/lib/pdf.ts` has `pdfPageText`, `pdfPageCount` and the pdfplumber bridge, but 15 other files call `pdftotext` directly (budgets `ma`, `va`, `wa`, `wv`; `capital/boston`; `checkbooks/chicago`, `la`, `ny`; `contracts/louisiana`; `payroll/de`, `md`, `tx`; `tax-breaks/lib/fetch.ts`, `tax-breaks/tx`). CSV parsing is in `pipeline/lib/csv.ts` (in memory) and `pipeline/checkbooks/lib/csv-stream.ts` (streamed), which payroll and others import from checkbooks; `checkbooks/ca/fast-csv.ts` and `checkbooks/va/fetch.ts` have their own.

*Change.* Move `pdf.ts` and `csv-stream.ts` to `pipeline/lib/` (they aren't budget- or checkbook-specific), add `pdfLayoutText`, and route the direct callers through them. A missing `pdftotext` then fails in one place with "install poppler-utils" (review 1, 1.1d). *Effort* S. *Risk* low.

### 2.9 D8. Small helpers copied everywhere (Medium; cheap)

| Helper | Copies | Shared version |
| --- | --- | --- |
| `const MONTHS = [...]` | 35 files | `pipeline/lib/months.ts`, whose comment says it is "the one list the pipelines and the site use" |
| cents parsers (`cents`, `parseCents`, `toCents`, `soqlCents`, `centsOf`) | 54 functions: checkbooks 23, payroll 17, contracts 3, federal 3, grants 3 | none general; `pipeline/lib/money.ts` exists |
| `dateInWords` | 7 | `site/ui/format.ts` has the site's |
| `sourceOf(id, o, entry)` | 3 | none |
| `const sleep` | 5 | none |
| `--offline` parsing | 32 files | `runOptions` and `payrollRunOptions` each in their own dataset |
| the `import.meta.url === file://...` main guard | 46 files | none |

*Change.* `pipeline/lib/money.ts` gets one `cents(text | number, { rounding })` with the variants as options, and a table test of every input form the 54 copies accept. `pipeline/lib/cli.ts` gets `parseArgs` (Node's `util.parseArgs`) with the common flags, and `isMain(import.meta)`. `pipeline/lib/receipts.ts` gets `sourceOf`. Then a codemod replaces the copies. *Effort* S each, M in total. *Risk* low for months and sleep; medium for cents (rounding differs between copies, so keep each variant as a named option, never "fix" one silently).

### 2.10 S1. Site page modules for the new layers (Medium; cheap)

`site/pages/capital.ts`, `contracts.ts` and `grants.ts` each define `esc` (with space collapsing), `table(caption, heads, rows)`, `row(head, ...cells)`, `muted`, `link`, `shortLabel`, `AGENCY_ROWS = 15` and a `NOT_PAYMENTS` notice. `agencies.ts` has its own `table` and `esc`; `findings-depth.ts` and `findings-national.ts` their own `table`; `payees.ts` and `extra-tabs.ts` their own `esc`. Couplings that follow from it:

- `capital.ts` and `contracts.ts` import `reportDateWords` from `findings-depth-data.ts`;
- `contracts.ts` imports `payeeHrefs` from `grants.ts`;
- `grants.ts` imports `nameKey` from `pipeline/checkbooks/lib/normalize.ts`.

*Change.* `site/ui/components/data-table.ts`: `dataTable({ caption, heads, rows, numeric })`, `rowHead`, `muted`, `linkOr`, and a `cleanText` in `site/ui/format.ts` (the space collapsing). Move `reportDateWords` and `payeeHrefs` to `site/pages/shared/`. *Acceptance:* `dist/` byte-identical before and after (diff every HTML file). *Effort* S. *Risk* low.

### 2.11 S2. Wiring a layer into the site (Medium)

Adding grants, contracts, tax breaks and capital meant, for each:

- a reader in `site/load.ts`;
- an optional map in `site/pages/extras-data.ts`;
- an `if` block in `renderPlace` in `site/pages/place-tabs.ts` choosing the tab and calling `frame(...)`;
- a page module and a `-data.ts` module;
- a `*Line` sentence called from a tab;
- the Ask wiring (A1).

`site/load.ts` also lists the `pipeline/checkbooks/` and `pipeline/budgets/` folders to decide which places say "Coming" (from review 1, still open), so renaming a pipeline folder silently changes a page.

*Change.* `site/layers.ts`, the site's side of the registry:

```ts
export interface SiteLayer<F> {
  id: string;                                  // "capital"
  dir: string;                                 // "data/capital"
  validate: (json: unknown, where: string) => F;
  /** Sub-pages under a tab: Capital under Budget, Contracts under Payees. */
  pages?: readonly { tab: TabKey; page: (c: Context) => SubPage | null }[];
  /** One sentence on a tab that links to it. */
  line?: { tab: TabKey; text: (c: Context) => string };
  ask?: AskLayer<F>;                           // facts and a tool (A1)
}
```

`load.ts` loops over the list (the four per-layer reads become one), `extras-data.ts` holds `Map<layerId, Map<placeId, unknown>>` behind a typed getter, and `renderPlace` loops over `pages`. "Coming" is read from the pipeline registry's `places()` (W5, after W1), not from folder names. *Effort* M. *Risk* low with the byte-identical `dist/` rule.

### 2.12 A1. Ask AI tools (Medium)

Adding `get_contracts` touched:

1. `TOOL_DEFS` in `site/ask/tools.ts` (the JSON schema);
2. `RUN` in `tools.ts` (dispatch);
3. the `stepLabel` switch in `tools.ts`;
4. a system-prompt line in `site/ask/answer.ts`;
5. the `AskPlace` type and the builder in `site/ask/facts.ts`;
6. two new files, `contracts-tool.ts` and `contracts-facts.ts`.

Tools read their input as `Record<string, unknown>` through `str(input["place"])`, and the JSON schema is written by hand beside it. `tools.ts` is 1,806 lines at `4053c47`: place resolution, fifteen tools, the definitions and the dispatch.

*Change.* One file per tool under `site/ask/tools/`, each exporting:

```ts
export const getContracts = defineTool({
  name: "get_contracts",
  input: z.object({ place: placeName }),          // z.toJSONSchema gives input_schema
  description: "...",
  prompt: "For a place's contracts or purchase orders ... call get_contracts. ...",
  step: ({ place }) => `Looked up ${place}'s contracts`,
  run: (facts, { place }) => contractsResult(...),
});
```

`site/ask/tools/index.ts` lists them, and `TOOL_DEFS`, the dispatch, the step labels and the prompt's tool lines are all derived from the list. Place resolution moves to `site/ask/places.ts`. A test checks that every tool has a prompt line and a step label, and that its input schema round-trips. *Effort* M. *Risk* low: `tests/ask/accuracy.test.ts` and the e2e Ask spec cover behavior. Leave `site/ask/store.ts` alone while the feedback work is open.

### 2.13 C1. The site imports the pipelines (Medium)

33 imports from 14 pipeline modules: `transparency/{audits,evidence,scores-schema,score}.ts`, `lib/{read-json,months,missing}.ts`, `checkbooks/lib/normalize.ts`, `agencies/normalize.ts`, `prices/schema.ts`, `cities/units.ts`, `auditor-reports/offices.ts`. Some are schemas living in the wrong folder (`prices/schema.ts`, `transparency/scores-schema.ts`, `evidence.ts`); some are neutral helpers (`read-json`, `months`, `missing`, `nameKey`).

*Change.* Schemas move to `schema/`. Neutral helpers move to a new top-level `shared/`, which both sides may import. An ESLint `no-restricted-imports` rule forbids `site/**` from importing `pipeline/**`. *Effort* M. *Risk* low (moves only), but the moved files are imported widely, so it runs after W2 (section 6).

## 3. Code quality

**Q1. Lint is not type-aware (Medium).**
- *Evidence.* `eslint.config.js` uses `tseslint.configs.recommended`. None of `no-floating-promises`, `no-misused-promises`, `no-unnecessary-type-assertion`, `no-non-null-assertion`, `switch-exhaustiveness-check`, `restrict-template-expressions`, `prefer-nullish-coalescing` or `consistent-type-imports` runs.
- *Change.*
  1. Phase 1 (W4): `tseslint.configs.strictTypeChecked` and `stylisticTypeChecked` with `parserOptions.projectService`, as warnings. Add the boundary rules: no `pipeline/**` from `site/**` (C1); no `fetch`, `node:child_process` or `writeFileSync` into `data/raw` outside `pipeline/lib/fetch/` (D1).
  2. Phase 2 (after W2 and W3 land): errors, with ESLint's bulk suppressions (`eslint --suppress-all`, `eslint-suppressions.json`) as the baseline, so new code is strict from that day and the baseline only shrinks (`--prune-suppressions`).
  3. `no-unnecessary-type-assertion` and `non-nullable-type-assertion-style` auto-fix a share of the 1,944 casts.
- *Cost.* Typed lint is slower than today's 28 s; measure it, and keep it in the `check` job, not in a pre-commit hook. *Effort* M. *Risk* low with the baseline.

**Q2. Casts and non-null assertions (Medium).** 3,543 `x!` and 1,944 `as` casts, concentrated in budgets (961 casts, including 408 `as string`, mostly regex groups under `noUncheckedIndexedAccess`), payroll (136) and the tests. Each `x!` is a crash site with no message. *Change.* `pipeline/lib/assert.ts` with `must(value, "what was expected")` and `group(match, n, "what")`, adopted when files are touched; the Q1 baseline makes the count visible and lets it only go down. *Effort* M over time. *Risk* low.

**Q3. Long files and functions (Low to Medium).**
- *Evidence.* 220 functions of 150 lines or more. The worst outside the budget readers:
  - `pipeline/cities/run.ts` `main` (578 lines) and `pipeline/local/run.ts` `main` (479);
  - `site/pages/extra-tabs.ts` `agenciesTab` (404) and `site/pages/place.ts` `flowsSection` (290);
  - eleven payroll `main`s of 270 to 393 lines;
  - test bodies of up to 496 lines (`tests/checkbooks/nv.test.ts`).
- Files over 1,400 lines: `site/pages/payroll.ts` (1,941), `site/ask/tools.ts` (1,806), `site/pages/extra-tabs.ts` (1,609), `site/pages/place.ts` (1,550) and `site/pages/place-tabs.ts` (1,405), plus 24 budget place files of 1,050 to 1,535 lines. The budget place files are long because budget books are; they are declarative tables plus readers, and splitting them by document (`readers/<doc>.ts`) is optional.
- *Change.* Split `cities/run.ts` and `local/run.ts` into steps (`fetch`, `build`, `reconcile`, `write`) as their tests allow; split `tools.ts` per A1; split `place-tabs.ts` per S2; split `payroll.ts` (site) into the agency, job and overview pages it renders.
- *Effort* M each. *Risk* low with byte-identical outputs.

**N1. Naming (Medium).**
- *Folders.* Three styles: postal codes (`mn`), run-together names (`saltlakecity`, `kansascity`, `fortworth`, `virginiabeach`, `charlestonsc`, `portlandme`) and hyphenated (`los-angeles`, `san-francisco`, `oklahoma-city`). The same city has different folders in different layers:
  - San Diego: `budgets/sandiego`, `capital/san-diego`, `contracts/san-diego`;
  - San Francisco: `budgets/san-francisco`, `checkbooks/sf`, `payroll/sf`;
  - Oklahoma City: `budgets/okc`, `capital/oklahoma-city`;
  - Louisiana: `budgets/la`, `contracts/louisiana`.

  And one name means two places: **`la` is Louisiana in `pipeline/budgets/la/` and Los Angeles in `pipeline/checkbooks/la/` and `pipeline/payroll/la/`**. Two budget place files live in `pipeline/budgets/places/` (Minneapolis, El Paso) instead of their own folders (from review 1).
- *The rule to adopt.* A per-place folder is named by the place's URL slug with `/` replaced by `-`: `mn`, `ca-san-diego`, `ca-san-francisco`, `ok-oklahoma-city`, `me-portland`, `or-portland`. It comes straight from `place.slug` in the place files, can't collide, sorts by state and matches the site's URLs. A test derives every folder name from the data and fails on any other.
- *Ids against slugs.* Data files, receipts and manifests are keyed by place id (`0666000`); folders by slug; nothing else. Each place's main file is `place.ts` in every layer (today `<id>.ts`, `books.ts`, `readers.ts`, `config.ts` or `run.ts`, depending on the layer).
- *CLI flags.* `--place <id>`, repeatable, in every layer, also accepting a slug; `--offline`; `--check` where a writer has one. Retire `--state=`, positional postal codes and `--years=` (to `--year`, repeatable).
- *Effort* M (mechanical, `git mv`, one commit per layer). *Risk* medium: every import path in the layer changes, so it runs alone (W5).

**Q4. Comments that tell history (Low).** 71 comments in code cite review ids ("review I9", "review M19", "site review I2"), and some narrate what used to be ("1152 MB was too tight: payroll.test.ts ran out of heap..." in `vitest.config.ts`; "single tests had been raised one at a time"). Keep the reason, drop the story: "The site tests load all of data/ (about 650 MB) and walk every page; 1,792 MB of heap and 60 s per test leave room on a 7 GB runner." The review ids belong in commit messages. *Effort* S per workstream, for the files it owns. *Risk* none.

**Q5. Dead code (Low).**
- knip, ignoring exports used in their own file: 33 unused exports and 35 unused types, the largest group the barrel `site/ui/index.ts` (11 exports, used only by `tests/ui/components.test.ts`; from review 1).
- A duplicate export: `BOOKS` and `DOCUMENTS` in `pipeline/budgets/jacksonms/documents.ts`.
- One unlisted dependency: `topojson-specification`, imported by `pipeline/geo/project.ts` (from review 1).
- knip reports two hand-run scripts as unused files (`pipeline/checkbooks/lib/given-names-build.ts`, `site/ui/fonts-fetch.ts`). They are used, but scripts hidden in `lib/` and `ui/` folders are hard to find: register them as layer `tools` or move them to `scripts/`.
- 826 exports are used only inside their own file; turn on knip's `ignoreExportsUsedInFile` in CI and unexport them as files are touched.
- `vitest.config.ts` includes `pipeline/**/*.test.ts` and `site/**/*.test.ts`, which match no files.
- *Change.* Remove; add a knip config and a non-blocking CI report (from review 1). *Effort* S.

**Q6. Error handling (Low; mostly good).** Pipelines fail loudly; there are 33 `catch {}` blocks, nearly all deliberate fallbacks (a printed page number, an optional reading). One to tighten: `pipeline/checkbooks/ok/fetch.ts` catches any error from a DataStore download and records the file as "unread", so a robots.txt refusal or a bot block on that host would show up as "could not be summed by the DataStore" on the page instead of stopping the run. Catch only the DataStore's own failure answer. *Effort* S.

**Q7. Tests: organization and names (Low).**
- `tests/<layer>/` mirrors `pipeline/<layer>/`, which is good.
- Two whole-data tests sit in the `unit` project without its memory settings: `tests/fiscal/gap.test.ts` and `tests/flows/trend.test.ts` both call `loadSiteData`.
- Test files repeat fixtures and harness code across layers (site tests for capital, contracts, grants and tax breaks: 110 cloned lines; e2e specs: 35-line setup blocks).
- Screenshot scripts live in `tests/` though they are not tests (from review 1).
- Test bodies run to 496 lines, because one `describe` holds every check for a place.
- *Change.*
  - Move the two tests to the `site` project.
  - Add `tests/support/` with `siteFixture()`, `pageFor(path)` and the e2e page setup.
  - Move `tests/**/page-shots.ts`, `tests/site/popovers.ts` and `tests/ui/styleguide-shots.ts` to `scripts/shots/`.
  - Split the long place tests into `describe` blocks per check.

## 4. Open-source polish

**P1. README (Medium).**
- *What's there.* A good one-sentence description, a screenshot, a CI badge, sources, how numbers are checked, run commands, layout, license.
- *What's missing.*
  - A link to the live site: `everytaxdollar.vercel.app` appears nowhere in README.
  - A license badge, and "what you can do here" in three bullets.
  - A quick start that works on a laptop: `npm ci && npm run build && npx serve dist`; the fast test command; e2e without `/usr/bin/google-chrome`.
  - How to add a place or a dataset: one paragraph and links to the guides.
  - A pointer to the data license (P2).
- *Formatting.* The sources table is Prettier-padded into 21 lines of more than 500 characters (the longest is 968), which is unreadable in an editor. Make it a two-column list ("Source: what we use it for, terms"), or move it to `docs/sources.md` and keep five lines in README.
- *GitHub settings (owner).* The repository's homepage field points to `money-ledger-nu.vercel.app`; there is no description and there are no topics.
- *Effort* S. *Risk* none.

**P2. Licenses, changelog, releases, docs index, ownership (Medium).**
- **Data license.** README says the data are "works of the US government ... in the public domain", but most layers now come from states and cities with their own terms (recorded per source in `data/sources/`, summarized in `docs/data-terms.md` and `data/checkbooks/LICENSES.md`). Add `DATA-LICENSE.md`. State the license of the compiled data (the owner chooses; CC BY 4.0 or ODC-By fit a noncommercial public project and require the attribution the receipts already carry), and that each source keeps its own terms (link `docs/data-terms.md`). Owner decision.
- **Changelog and releases.** No tags, no releases. A data project benefits from dated releases: tag each merged data refresh (`data-2026-12-17`), with the change summary (R3) as the release notes. Keep `CHANGELOG.md` for code and site changes, and link the Corrections page to it.
- **Docs index.** `docs/` has 41 files at the top level: methods, spot checks, request logs, plans, reviews, generated reports. Add `docs/README.md` grouping them (Start here; Methods by dataset; Checks; Operations; Reviews and history; Agent instructions). Moving the files into subfolders is optional, and must keep the three paths the site links to (`agencies-method.md`, `findings-method.md`, `transparency-criteria.md`).
- **CODEOWNERS.** `* @isaacmyos`, plus `data/` and `pipeline/` lines if reviewers are added.
- **SECURITY.md** is fine; add the supported scope (the site, the Ask and feedback functions).
- **CODE_OF_CONDUCT.md** is a short custom text. Adopt the Contributor Covenant 2.1, the norm GitHub's community profile looks for, with the private-advisory contact.
- **Issue and PR templates** are good. Add a "New data source or place" issue form, since that is the most likely outside contribution.
- **Repository settings (owner).** Require the CI check on `main` (the branch is protected but no status check is required); turn on "Automatically delete head branches".
- *Effort* S each.

**X3. Root clutter and `.gitignore` (Low).** The tracked root is clean. During the audit the working tree had `dist/` (554 MB, built December 16), `test-results/` and another agent's `tmp-fbx/` (since removed). `dist/` and `test-results/` are ignored; `tmp-fbx/` was not, and its three files made both `eslint .` and `prettier --check .` fail (`prefer-const` in `tmp-fbx/c.ts` and `tmp-fbx/v.ts`). Any agent's scratch folder will do the same. *Change.* Lint and format only the code folders (`eslint schema site pipeline scripts tests e2e api *.ts`; Prettier with an allowlist via `.prettierignore` negation, or the same folder list), and ignore `tmp*/`, `scratch/` and `.refresh/`. *Effort* S.

**G1. Tracked data and history (Low now, growing).**
- *Evidence.* `.git` is 207 MB. History by folder: `docs/screenshots` 73 MB (dead since `a8fc2de`, never rewritten), `data/checkbooks` 36 MB, `data/local` 33 MB in only 67 blobs (`data/local/48.json` is 5.4 MB and rewritten whole on each run), `data/budgets` 12 MB, `docs/images` 11 MB. Tracked data in the working tree is 475 MB.
- *Opinion.* Keep the generated data in git. Reviewable diffs of `data/` are the project's audit trail, Vercel builds from git, and a release-asset scheme would add a download step to every build and test. Instead:
  - shard the files over 2 MB by year (`data/local/<fips>/<year>.json`, `data/payroll/<id>/<year>.json`), so a refresh adds a file instead of rewriting one;
  - add a size guard test: no tracked file over 5 MB, no layer over its stated budget;
  - leave history alone. A rewrite of a public repository breaks every clone and fork, and only the owner could decide it.
- *Effort* M. *Risk* medium (the site loader and schemas change shape).

**P3. package.json (Low).**
- No `description`, `repository`, `homepage`, `bugs` or `keywords`.
- `engines` says `>=22` while `.nvmrc` pins 22; say `"node": ">=22 <23"`, or test 24 in CI too.
- Script names: 12 `pipeline:<x>` scripts, and nothing for the other 14 datasets. Proposed set:
  - `check` (types, lint, format) and `test` (fast unit only);
  - `test:site`, `test:raw`, `test:all`;
  - `build`, `e2e`, `verify` (what CI runs);
  - `refresh` (the CLI);
  - drop the 12 `pipeline:*` scripts once `refresh` covers them (keep them one release as aliases).

**X2. CI (Medium).**
- *Evidence.*
  - One job, about 11 minutes: check 50 s, test 3 min 50 s, build 25 s, e2e 5 min.
  - The site is rendered three times: by the site tests' global setup (`tests/site/site-pages.ts`), by `npm run build`, and by Playwright's web server, which builds again because CI doesn't set `ML_E2E_PREBUILT`.
  - Playwright's browsers aren't cached.
  - No required status check.
- *Change.*
  - Three jobs. `check`: types, lint, format, knip report. `unit`: fast tests. `site`: build once, upload `dist/` as an artifact, run the site tests against it, and e2e with `ML_E2E_PREBUILT`.
  - Cache `~/.cache/ms-playwright`.
  - Name the jobs so the owner can require `check`, `unit` and `site`.
  - Expected wall time: about 6 minutes.
  - Making the site tests read the built pages instead of rendering their own is the larger change (M): the site tests become checks on `dist/`, which is what readers get.
- *Effort* M. *Risk* low.

## 5. Developer experience

**X1. The local test suite is unusable on this machine (High).**
- *Evidence.*
  - With `data/raw/` present (28 GB here), every reconciliation test that re-reads a raw file runs, because each test skips itself only when its file is missing (`it.skipIf(!existsSync(...))`, in 98 test files; 83 at review 1).
  - The `unit` project alone (`npx vitest run --project unit`) ran for 30 minutes and was stopped at the time limit without finishing. One worker had read 6.7 GB from disk by then.
  - The same suite takes under 4 minutes in CI, which has no raw files.
  - poppler's `pdftotext` also printed 234 "Syntax Error" and "Syntax Warning" lines into the test output in those 30 minutes.
- *Change.*
  - Raw-file tests become opt-in: a `tests/support/raw.ts` helper (`describeRaw`, `itRaw`) that runs only with `ML_RAW_TESTS=1` (set by `npm run test:raw` and by `refresh` for the layer it refreshed) and otherwise reports "skipped: raw files are not part of the default run". Move the 98 files to it with a codemod.
  - Silence pdftotext's stderr in `pipeline/lib/pdf.ts` (keep it on failure).
  - Projects: `unit` (no data/ loads, no raw; target under 2 minutes on 2 cores), `site` (loads data/, renders pages), `raw` (opt-in).
- *Effort* M. *Risk* low: the raw tests still run in the refresh, where they belong.

**X4. Can a new contributor run everything in under 10 minutes on 8 GB? (Medium).**
- *Today, from a fresh clone (no raw files).*
  - `npm ci`: under a minute.
  - `npm run check`: about 2 minutes (here: tsc 31 s, eslint 28 s, Prettier 47 s).
  - `npm test`: 4 to 8 minutes. The site project needs 1.8 GB per worker, so two workers fit in 8 GB; more do not, and vitest defaults to one per core.
  - `npm run build`: 25 to 40 s.
  - `npm run e2e`: 5 to 10 minutes, and on macOS or Windows it fails before starting, because `playwright.config.ts` hard-codes `/usr/bin/google-chrome` unless `CI` is set.
  - About 15 minutes in all on Linux, if nothing goes wrong; not runnable on a Mac.
- *Target.* `npm run check && npm test` under 3 minutes; `npm run verify` (check, unit, site, build, e2e on one build) under 10 minutes on a 4-core, 8 GB laptop.
- *Changes.*
  - X1, X2.
  - Playwright uses its own Chromium unless `ML_CHROME` names a browser.
  - `vitest.config.ts` caps the site project's workers at `Math.max(1, Math.floor(freeGB / 2))`, so a memory kill can't happen silently. A kill should be reported as one: a worker exit with code 134 or 137 is reported with the hint.
  - `scripts/verify.sh` in the repository (from review 1: the lead's pre-push script lives outside it).
- *Effort* M.

**X5. Fast and slow suites, concretely.**

| Suite | What | When |
| --- | --- | --- |
| `unit` | schema, lib, pipeline logic with fixtures, UI components, Ask tools with the fixture facts | every save, every push; under 2 min |
| `site` | tests that load `data/` or read rendered pages (`tests/site/**`, `tests/transparency/pages.test.ts`, `tests/ask/{accuracy,methods,mount}.test.ts`, `tests/fiscal/gap.test.ts`, `tests/flows/trend.test.ts`, the `data.test.ts` files that read every committed file) | every push; in CI against the built `dist/` |
| `raw` | reconciliation against `data/raw/` | `npm run test:raw`; automatically inside `refresh <layer>` for that layer |
| `slow` | `tests/budgets/raw-slow.test.ts` (`BUDGETS_FULL_REREAD=1`) | by hand before a budget release |
| `e2e` | Playwright, axe, CSP | every push in CI; locally before UI changes |

## 6. Plan: five workstreams

Four workstreams run in parallel on disjoint files. The fifth (renames) runs alone after W2 and W3 have landed, because it moves files the others edit. Every workstream follows `/home/claude/work/agent-rules.md`. Every refactor proves itself the same way:

- data: an offline rebuild of each touched layer, with no network (`unshare -n`), leaves `git status data/` clean;
- site: the built `dist/` is byte-identical except `build-info.json`;
- tests and check: the touched tests and `npm run check` pass.

Shared files are owned by exactly one workstream; another workstream that needs a change in one asks its owner (the requests are listed below). Commits use the temporary-index method in the agent rules, which writes whole files, so two workstreams editing one file would lose each other's work.

Before starting: at the time of this audit another agent had uncommitted payroll work in `pipeline/payroll/lib/`, `pipeline/payroll/{mn,sf}/`, `schema/payroll.ts`, `site/pages/payroll.ts`, `site/ask/tools.ts` and `site/ask/facts.ts`, and the feedback-form agent in `site/feedback/`, `api/feedback*.js` and `site/ask/store.ts`. W2 and W3 start on those files only after that work is committed.

### W1. Refresh registry and command (L, 3 to 4 days)

- **Owns.**
  - New: `pipeline/layers.ts`, `pipeline/refresh/**` (`cli.ts`, `plan.ts`, `run.ts`, `snapshot.ts`, `summary.ts`, `status.ts`, `docs.ts`), `tests/refresh/**`, the `summarize` functions (in `pipeline/refresh/summaries/`).
  - Existing: `.github/workflows/refresh.yml`, `docs/REFRESH.md`, `docs/operations.md` (commit after the feedback form's work has landed: it edits that file's last section).
- **Doesn't touch.** Any layer's code. It runs today's entry points with today's flags.
- **Asks.** W4 adds `"refresh": "tsx pipeline/refresh/cli.ts"` to `package.json` (path fixed now) and `.refresh/` to `.gitignore`. W2 implements `ML_FETCH_MODE` in the shared client; until then `--fresh` is accepted and reported as "not yet supported by <layer>".
- **Acceptance.**
  1. `refresh list` shows all 26 datasets of section 1.4, and the guard tests of 1.3 pass: every data folder, receipt file and entry point belongs to exactly one layer, and no outputs overlap.
  2. `refresh capital --offline` on this machine rebuilds with no change and prints a summary. A test with a fixture shows before-and-after totals, a new period and a removed period under "Needs a look".
  3. `refresh all --check` validates every output, receipt and manifest and runs each layer's tests (raw tests only for the layer refreshed), in under 10 minutes here without raw tests.
  4. `refresh status` lists due settings for checkbooks, payroll, workforce, pensions, flows, grants and budget execution, naming file and setting.
  5. `refresh.yml` derives its groups from the registry (plan job), its schedule list is checked by a test, and a manual `workflow_dispatch` dry run (`--plan`) lists the groups. Running it on GitHub is for the lead.
  6. `docs/REFRESH.md` is at most two screens plus the generated table, and `refresh docs --check` passes. Every "delete `data/raw/...`" instruction is gone or marked "until W2's fetch modes land".

### W2. One pipeline library (L, 3 to 5 days)

- **Owns.**
  - `pipeline/lib/**`: the new `fetch/`, `place-layer.ts`, `cli.ts`, `receipts.ts`, `assert.ts`, `vintages.ts`; completing `arcgis.ts`, `soda.ts`, `ckan.ts`, `money.ts`, `months.ts`; moving `pdf.ts` and `csv-stream.ts` in.
  - `pipeline/{capital,contracts,tax-breaks,grants,flows,federal,auditor-reports}/**`.
  - `pipeline/findings/fac-api.ts` and `pipeline/transparency/fac.ts`.
  - `pipeline/budgets/lib/{fetch,execution,pdf}.ts`, `pipeline/budgets/raleigh/arcgis.ts`, `pipeline/budgets/houston/ckan.ts`.
  - `pipeline/checkbooks/lib/**` and `pipeline/payroll/lib/**`.
  - The gaps and inventory writers: `pipeline/{payroll,local}/gaps.ts`, `contracts/record.ts`, `auditor-reports/record.ts`.
  - The tests of those folders (`tests/{capital,contracts,tax-breaks,grants,flows,federal,auditor-reports,manifest*,read-json*}`).
  - New: `tests/pipeline-boundaries.test.ts`.
  - Per-place folders: only the mechanical replacement of copied helpers (`MONTHS`, `sleep`, `sourceOf`, the main guard, `--offline` parsing), and of a fetch path where D1 requires it.
- **Doesn't touch.** CLI flags or output paths: W1's registry runs these scripts. Normalized flags come in W5. It also leaves `site/`, `schema/` (beyond adding a type) and the per-place `run.ts` orchestration (D4) alone.
- **Acceptance.**
  1. One `fetchCached` client: `tests/pipeline-boundaries.test.ts` fails on any `fetch(`, `"curl"` or raw-file write outside `pipeline/lib/fetch/`, and passes.
  2. `ML_FETCH_MODE=cache|fresh|offline` works in every layer, with a unit test with an injected transport, including `maxAgeDays`.
  3. `capital/run.ts`, `contracts/run.ts` and `tax-breaks/run.ts` are each under 20 lines on `runPlaceLayer`; their `lib/fetch.ts` files are gone or under 30 lines; grants and flows share one USAspending client.
  4. jscpd over `pipeline/` (today 343 clones, 4,798 duplicated lines, measured as above) drops by at least 25%; the per-place clone pairs are D4's, later. No `const MONTHS = [` outside `pipeline/lib/months.ts`; one cents parser family with a table test.
  5. Every `data/gaps.json` and `data/inventory/` writer goes through the shared writers, and each has `--check`.
  6. For every touched layer, an offline rebuild with no network leaves `data/` unchanged (listed in the commit message).

### W3. Site and Ask structure (M to L, 2 to 3 days)

- **Owns.** `site/pages/**`, `site/ui/components/**` (new `data-table.ts`), `site/ui/format.ts`, `site/load.ts`, `site/layers.ts` (new), `site/ask/**` except `store.ts` and anything the feedback form owns, `tests/site/**`, `tests/ask/**`, `tests/ui/**`, and the e2e specs for these pages.
- **Asks.** W4: ESLint's `no-restricted-imports` rule for `site/**` (in phase 2).
- **Phase 1 (parallel).**
  - S1, the shared table helpers.
  - S2, `site/layers.ts`, with load and `renderPlace` looping over it.
  - A1, one file per Ask tool with zod inputs and a derived prompt.
  - Split `site/ask/tools.ts` and `site/pages/place-tabs.ts`.
  - Move schemas that live in pipeline folders but are read by the site: `pipeline/prices/schema.ts` to `schema/prices.ts` and `pipeline/transparency/scores-schema.ts` to `schema/transparency-scores.ts`, updating their other importers (`pipeline/transparency/score.ts`, `tests/prices/{coverage,cpi,paused}.test.ts`, `tests/transparency/score.test.ts`; none is W2's).
- **Phase 2 (after W2).** `shared/` for `read-json`, `months`, `missing` and `nameKey`. Replace `loadAvailability`'s folder listing with the registry's `places()` (after W1).
- **Acceptance.**
  1. `dist/` byte-identical after each step (except `build-info.json`).
  2. No `function table(` and no local `esc` in `site/pages/*.ts`.
  3. Adding a site layer is one entry in `site/layers.ts` plus its page module. Adding an Ask tool is one file plus one line in `tools/index.ts`, with a test that every tool has a prompt line, a step label and an input schema.
  4. `site/ask/tools.ts` under 400 lines; `place-tabs.ts` under 900.
  5. After phase 2, `grep -r "from \"../../pipeline" site` finds nothing.
  6. The Ask accuracy tests and the e2e Ask, shell, pages and visual specs pass.

### W4. Tooling, tests, CI and open-source polish (M, 2 days plus a phase 2)

- **Owns.**
  - Root config: `package.json`, `package-lock.json`, `eslint.config.js` (and later `eslint-suppressions.json`), `vitest.config.ts`, `playwright.config.ts`, `tsconfig.json`, `.gitignore`, `.prettierignore`, `.nvmrc`, `.github/**` except `refresh.yml`.
  - Root docs: `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, new `DATA-LICENSE.md`, `CHANGELOG.md`, `docs/README.md`, `docs/ARCHITECTURE.md`.
  - `scripts/**` (`verify.sh`, `shots/`), `tests/setup/**`, new `tests/support/**`, `tests/prettierignore.test.ts`, `tests/repo-*.test.ts`, and the shot scripts moved out of `tests/`.
- **Phase 1 (parallel).**
  - Lint and format only the code folders (X3).
  - Vitest projects `unit`, `site`, `raw` (X5), with the two misfiled whole-data tests moved; npm scripts (`test`, `test:site`, `test:raw`, `test:all`, `verify`, `refresh`).
  - CI split into three jobs on one build, with the Playwright cache and `ML_E2E_PREBUILT` (X2); Playwright's own Chromium locally.
  - Typed ESLint as warnings plus the boundary rules (Q1, phase 1).
  - knip config and a CI report.
  - README, data license, changelog, docs index, CODEOWNERS, issue form.
  - ARCHITECTURE.md brought up to date; it links to REFRESH.md's generated table instead of keeping its own pipeline tables.
- **Phase 2 (after W2 and W3).**
  - The raw-test codemod to `tests/support/raw.ts` (X1). It touches every layer's tests, so it waits until W2's test edits have landed.
  - Typed ESLint as errors with a suppressions baseline (Q1, phase 2).
- **Asks of the owner** (settings agents don't change): require the CI checks on `main`; set the repository's homepage, description and topics; choose the data license; turn on head-branch deletion.
- **Acceptance.**
  1. `npm run check` passes with stray scratch folders in the tree.
  2. `npm test` (unit) under 3 minutes on this machine with `data/raw/` present, and it runs no raw-file test.
  3. CI wall time under 7 minutes, with one site build per run.
  4. `npm run e2e` starts on a machine without `/usr/bin/google-chrome`.
  5. README's first screen has the site link, two badges, a three-line "what it is" and a quick start.
  6. `docs/README.md` lists every doc under a heading.
  7. Phase 2: `eslint` with `strictTypeChecked` errors and a committed baseline; the raw tests run only with `ML_RAW_TESTS=1`.

### W5. Names and layout (M, 1 to 2 days; alone, after W2 and W3)

- **Owns, for its duration.** The per-place folders of `pipeline/{budgets,checkbooks,payroll,capital,contracts,tax-breaks}/`, their tests' file names, `data/sources/` and `data/raw-manifests/` file names, and the registry entries in `pipeline/layers.ts` (by agreement with W1, which is finished by then).
- **Does.**
  - Renames every place folder to the slug rule (N1), one `git mv` commit per layer. Moves Minneapolis and El Paso out of `pipeline/budgets/places/`. Names each place's main file `place.ts`.
  - Moves receipts and manifests to `data/sources/<layer>/<placeId>.json` and `data/raw-manifests/<layer>/<placeId>.json` (D5); the loader becomes recursive (one line in `site/load.ts`, by agreement with W3).
  - Normalizes CLI flags to `--place` (repeatable, id or slug), `--offline`, `--check` and `--year`, and simplifies the registry's `run` entries to match.
  - Moves `execution.json` to `data/budget-execution/<id>.json` if the registry's overlap test still needs an exception.
  - Adds a test that derives every folder name from the place files.
- **Acceptance.**
  1. No folder name means two places.
  2. A test fails on a folder that breaks the rule.
  3. `refresh all --offline --check` passes. `data/` is unchanged except for moved receipt and manifest files, whose contents are identical (checked by sha256).
  4. `dist/` is byte-identical.

### After the five

- **D4.** Move checkbook and payroll places to `runCheckbookPlace` and `runPayrollPlace`, one place per yearly refresh, starting with the clone pairs.
- **G1.** Shard the data files over 2 MB by year, with a size guard test.
- **Q2 and Q3.** Burn down the suppressions baseline and the long functions as files are touched; publish the counts (casts, `x!`, functions of 150 lines or more, jscpd lines) in the CI summary so the trend is visible.
- **R4(b).** Derive checkbook and payroll last years from fiscal-year ends and lags.

## Appendix: commands used

```sh
git ls-files '*.ts' | xargs wc -l
npx jscpd --min-lines 8 --min-tokens 70 --format typescript --reporters json --output /tmp/cr3/jscpd \
  --ignore "**/node_modules/**,**/dist/**,**/data/**,**/tmp-fbx/**" pipeline site schema tests scripts api e2e
npx knip --config /tmp/cr3/knip.json --reporter json          # once as is, once with ignoreExportsUsedInFile
node /tmp/cr3/scripts/fnlen.mjs                               # TypeScript AST: long functions, casts, x!
node /tmp/cr3/scripts/mainlen.mjs                             # main() length in per-place run.ts
flock /tmp/ml-heavy.lock npx tsc --noEmit                     # 31 s
flock /tmp/ml-heavy.lock npx eslint .                         # 28 s (fails on tmp-fbx/)
flock /tmp/ml-heavy.lock npx prettier --check .               # 47 s (fails on tmp-fbx/)
flock /tmp/ml-heavy.lock npx vitest run --project unit        # stopped at 30 min, unfinished
git count-objects -vH
git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectsize:disk) %(rest)'
gh run list -w CI; gh run view <id> --json jobs; gh api repos/isaacmyos/money-ledger[/...]   # read-only
```
