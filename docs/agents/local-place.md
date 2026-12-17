# Add one state's local governments to Every Tax Dollar

You are a worker on "Every Tax Dollar" (repo /home/claude/money-ledger). Your job is to add ONE state's local-government layer: every county, city and town, township, special district and school district Census lists in the state, with spending, revenue, debt and employees by year, per resident, searchable, on the state's **Local** tab, with pages for the largest. Minnesota (`data/local/27.json`) is the worked example. This layer closes gap 2 of `docs/parity-mn.md`.

The layer is national and comparable: every state is built from the same three Census sources, by the same code, so a Minnesota county compares with a Wisconsin one. A state's own auditor data (Minnesota's State Auditor files, which the Minnesota Money Ledger used) is a possible later enrichment, never the base.

## Read first

- `schema/local.ts`: the file you will write. Read every comment, especially the row layouts (`F`, `E`, `S`), `LOCAL_BUDGET` and `RECONCILE_TOLERANCE`.
- `pipeline/local/` (shared; for a new state you normally change nothing here):
  - `config.ts`: years, URLs, the caches it reuses.
  - `rows.ts`: Census items to the site's categories (the city pages' table, `pipeline/cities/mapping.ts`, plus the code-structure fallback for payments to the state or to other local governments).
  - `identity.ts`: following a government across Census's 14-digit (before 2017) and 12-digit IDs.
  - `reconcile.ts`: the checks against Census's published totals.
  - `run.ts`: the whole build.
- `site/pages/local.ts` (the tab, the unit pages, the table's JSON), `site/pages/local-client.ts` (the table's script), `site/ask/local.ts` (Ask AI's `get_local`).
- `tests/local/local.test.ts` and `tests/site/local.test.ts`.

## Sources (no new fetching for most states)

| What | Census source | Years | Where it's cached |
| --- | --- | --- | --- |
| Finances by government | Annual Survey of State and Local Government Finances, Individual Unit Files | 2012–2024; every government in 2012, 2017, 2022 (Census of Governments), a sample between | `data/raw/cities/` (cities pipeline, manifest `data/raw-manifests/cities.json`) |
| Published local totals | `<yy>statetypepu.txt` in the same zips: level 3 (all local governments), levels 5–9 (each kind, Census of Governments years) | same | same |
| Employees | ASPEP Individual Unit Files, March | 2012–2025; every government in 2012, 2017, 2022 | `data/raw/workforce/units/` (workforce pipeline) |
| Schools | Annual Survey of School System Finances (F-33), `elsec<yy>t.txt` | 2012–2024, every district every year | `data/raw/local/f33/` (this pipeline, manifest `data/raw-manifests/local.json`) |
| Special districts' functions | Government Units list 2024 | 2024 | `data/raw/cities/gov_units_2024.zip` |

The finance and ASPEP files are national: once cached they serve every state. The run reads them through the other pipelines' manifests with `offline: true`, so it never downloads them again and never rewrites those manifests. If a cache is missing, run `npx tsx pipeline/cities/run.ts` or `npx tsx pipeline/workforce/run.ts` first (they fetch the same files), rather than adding a second copy.

## Fetch rules (as for checkbooks)

The only files this pipeline fetches are the F-33 files, from `www2.census.gov`. The rules in `docs/agents/checkbook-place.md` apply word for word:

- Workspace only, through the shared fetch client (`pipeline/lib/fetch/`). No Chrome, ever.
- The honest User-Agent, "EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)" (`pipeline/lib/useragent.ts`). Never spoof headers.
- **robots.txt first**, every group that applies: `*`, EveryTaxDollarBot and any Claude-named group (ClaudeBot, Claude-User, Claude-SearchBot, Claude-Web, anthropic-ai). The fetch client checks it on every download (`pipeline/lib/fetch/robots.ts`). On December 16, 2026, `www2.census.gov/robots.txt` had no group for `*` or for any Claude agent that disallows these paths (it only names a few crawlers), and `www.census.gov` disallowed only search and system paths.
- No terms, no forms, no logins, no click-throughs. Census files are public domain.
- Dates in words in anything a reader sees ("December 16, 2026"); data fields keep ISO dates. The schema refuses an ISO date in `notes` and check notes.

A state's own data (a state auditor's local-government files) is enrichment only, and only after the owner approves it and its robots.txt and terms are checked the same way. Minnesota's State Auditor files were not added; see "Next steps".

## Build

```
npx tsx pipeline/local/run.ts --place WI                 # one state
npx tsx pipeline/local/run.ts --place WI --place IA --offline
npx tsx pipeline/local/run.ts --offline                  # every state already built
```

The run, per state:

1. Reads every finance year's directory, newest first, so each government's name and county are the latest Census gives. Governments are keyed by the 12-digit ID (2017 on).
2. Builds the crosswalk from 14-digit IDs (ASPEP 2021–2025 carry both), then maps 2012–2016 governments by it, then by a unique match of kind, county and name. A government that both miss keeps its 14-digit ID: it was dissolved or merged before 2017. Two governments of one year never merge into one.
3. Turns each government's items into a finance row: the site's revenue sources and spending functions inside Census general revenue and spending (`rows.ts`). **Every general item must land in exactly one field, or the run stops and names the code.** Debt is Census's debt outstanding (44T, 49U, 64V). The row also keeps what came from and went to other local governments (D items; M and Q items) and the share of dollars Census estimated (flag I).
4. Adds ASPEP's total line per government and year (full-time, part-time, March payroll). Lines with a supplement or sub code (agencies of a government) are added to their parent. A government with employees but no finances in these files (New Hampshire's school administrative units) is listed under its 14-digit ID with employees only: Census's employment totals count it.
5. Adds F-33 rows to school districts, newest year first: from 2022 by state and 6-digit ID, before that by the 14-digit ID, then by NCES ID. School systems that are part of a county, city or township (F-33 unit type 1–3) aren't listed separately; their finances are in the parent's, and a note says how many. So are F-33 systems the finance files fold into another district (Montana's elementary and high school districts under one board), with a note giving the count.
6. Links the site's own cities (`data/cities.json`, `financeUnit.censusId`) and special districts' functions.
7. Sums the totals by kind and year, runs the checks, writes `data/local/<fips>.json` only if it validates, and writes `data/sources/local.json` and the manifest.

The run prints each check. A state with a failed check is held back: its file isn't written, the run goes on with the other states and exits with an error listing the failures. Record a held state in your report; it stays off the site until the gap is explained.

## Reconciliation (non-negotiable)

`reconcile.ts` ties the units to Census's published local totals, the same file the site's state-and-local figures come from:

- **`local_total`** (Census of Governments years): every government's general revenue less revenue from other local governments, general spending less payments to other local governments, and debt, against level 3. Census counts money passed between local governments once, so the units are compared net of it.
- **`type_total`** (same years): the same for each kind against levels 5–9.
- Both must match within `RECONCILE_TOLERANCE` (0.25%). Minnesota: 2012 and 2017 match to the thousand dollars; 2022 within 0.16% (Census revised its cities' special assessments in the July 2026 unit file after making the state-by-level file).
- **`coverage`** (sample years): the listed governments' share of Census's estimate for all of them; it may not exceed 1. Minnesota: 87% to 90%.
- **`employees`** (2012, 2017, 2022): every government's March employees against the Workforce tab's local figure (state and local less the state government, `data/workforce/<fips>.json`), within 2%. Minnesota: 99.3% to 99.8%.

A failure means a mapping gap, a duplicated or lost government, a parse slip, or Census's own revision of the unit file: find which. Never widen the tolerance to pass a state; the state stays out and the lead decides.

Held back so far (December 16, 2026). The finance cases come from Census revising its 2022 unit file (item file of July 15, 2026; zip posted August 4, 2026) after it made the 2022 state-by-level file. Census's newest published local totals, GS00LOCALFIN (posted September 24, 2026), carry the same unrevised figures, so no published release matches the revised file:

- **Illinois:** townships' debt, 2022: $74.4 million in the unit file against $76.2 million published (long-term debt, item 49U), 97.7%.
- **Pennsylvania:** townships' revenue and spending, 2022: 99.7% and 99.65% (items E29, E89, U99 and others revised).
- **California:** cities' revenue, 2022: 99.72%.
- **Iowa:** cities' revenue, 2022: 99.2% (special assessments, item U20, are -$15.4 million in the unit file and $36.6 million published).
- **New Jersey:** employees, 2022: the ASPEP unit file has 384,085 local and 157,454 state government employees; Census's published tables have 397,170 and 144,369 (96.7% for local).
- **Oklahoma:** cities' revenue, 2022: 99.33% (special assessments, item U20, are -$18.9 million in the unit file and $24.4 million published).

A held state gets a reader's reason through the gaps mechanism: add it to `HELD` in `pipeline/local/gaps.ts` and run `npx tsx pipeline/local/gaps.ts`, which writes its `local` entry in `data/gaps.json` (reason `not_reconciled`). Its Local tab then says why, links Census's finance page, and points to the state-and-local totals and the Cities page; Ask AI's `get_local` gives the same reason. When Census publishes totals that match, rerun the state, remove it from `HELD`, and rerun the gaps writer.

## Size budget (non-negotiable)

Each deploy stores a full copy of `dist/`. Per state, the layer under `/<st>/local/` holds at most `LOCAL_BUDGET`: **60 files and 2 MB, aiming for 1.5 MB**. `tests/site/local.test.ts` holds every state with a file to it.

- Pages go only to the largest governments (`localPlan`): the 4 largest of each kind, then the rest by spending in the lead year, up to `LOCAL_PAGES` (40). The site's own cities never get a second page; their rows link to their city pages. Unit pages use plain tables, no popover per figure, to stay near 21 KB.
- Everything else is a row in the one table, served as `index.json` plus one `y<year>.json` per finance year (13 files), all years kept. The JSON is compact: columns, not objects; unit indices as gaps; each county name once; common words in names shortened (`local-names.ts`).
- Minnesota: 55 files, 1.4 MB. Texas (5,594 governments): 55 files, 1.8 MB. A state over 2 MB needs a smaller plan from the lead, never a bigger budget.
- Ask AI's file for a state (`dist/_ask/local/<fips>.json`) is outside this budget: about 0.6 MB for Minnesota, 1 MB for Texas.
- In memory: the loader checks every state's file against the schema one at a time and lets it go; pages, the table's JSON and Ask AI read a state's file again when they need it, keeping the last two (`site/reread-files.ts`). All the files together would hold about 200 MB.
- `data/local/<fips>.json` (Minnesota: 2.9 MB) is never copied into `dist/`.

## What the site shows (no code per state)

The file lights up the state's **Local** tab (it replaces the Cities tab in the bar; `/<st>/cities/` stays, under Local):

- Above the fold: governments listed, what they spent (Census's net total), per resident, employees in March, then "By kind of government" beside "Largest".
- The table of every government: search, kind and year filters, totals or per resident (per student for school districts; employees per 1,000 residents), sort by any column; 100 rows in the HTML for readers without JavaScript.
- "How the governments add up to Census's total": the reconciliation, year by year.
- A page per large government: KPI tiles, where it goes and where it comes from (school districts: F-33 revenue by level, salaries and benefits), every year, and the median of governments of the same kind and size in the state.
- Ask AI's `get_local`: a government by name, a ranking within a kind and year, or the state's totals by kind, every figure computed in code.

## Tests

Add your state to the Minnesota-style checks only if something about it is special. Then run:

- `npx vitest run --pool=forks --maxWorkers=1 tests/local tests/site/local.test.ts tests/site/tabs.test.ts` (the site test checks every state's size and that each of the site's cities in it links to its city page)
- `CI=true npm run -s check`
- `npm run -s build` and, for a first state of a new shape, `npx playwright test e2e/local.spec.ts`.

## Rollout order

1. **States with Census data only, smallest first**, to grow confidence in the crosswalk and the budget: the 49 other states and DC in any order; each is one run plus the tests. Hawaii (no townships, few special districts) and DC (one government, no local layer of its own: skip and say so on the tab) are the edge cases to check by hand.
2. **Stress tests early:** Illinois (about 7,000 governments, many special districts), Pennsylvania and Ohio (thousands of townships), Texas (1,000 school districts): watch the JSON bytes and the build time.
3. **Then state enrichment**, one triaged state at a time: Minnesota's State Auditor files (cities 2023, counties 2021, towns 2023) are fresher than Census for cities. Each needs its own robots and terms check, an owner decision, and a reconciliation against the Census layer before it is shown beside it, never instead of it.

## Rules

- Other workers commit in this repo at the same time. Touch only `data/local/<fips>.json`, `data/sources/local.json`, `data/raw-manifests/local.json`, `data/raw/local/` (gitignored), and tests for your state. Changes to `pipeline/local/`, `schema/local.ts` or `site/pages/local.ts` are shared: make them deliberately and run every state's tests.
- Commit ONLY your files, by naming them: `git commit -m "..." -- <paths>`. Never `git add -A` or `git commit -a`. Messages end with the trailers the lead gives you.
- Don't push. Delete scratch files; the disk is small. Run vitest with `--pool=forks --maxWorkers=1`: memory is shared.

## Next steps (not built yet)

- Peer medians across states (a city of 20,000 to 49,999 residents against the same size nationally), once several states are in.
- The 2012 to 2016 names of governments that changed kind (a township that became a city) are separate rows today; a crosswalk by FIPS place code could join them.
- Minnesota State Auditor enrichment (see Rollout order, step 3).
