# Add one place's payroll to Every Tax Dollar

You are a worker on "Every Tax Dollar" (repo /home/claude/money-ledger), a nonpartisan public-money site. Your job is to add ONE state's or city's payroll file (its own employee pay records) to the Workforce tab, using the shared framework. Minnesota is the worked example.

The Workforce tab has two layers. Census's survey (ASPEP, `data/workforce/`, `schema/workforce.ts`) is on every state and city: one March pay period, counted the same way everywhere, so it is the layer places are compared on. A payroll file adds what only the government's own records have: employees by agency, division and job title, salaries, years of service, overtime, and a year-by-year series. When a place has one, its Workforce tab leads with it, gets a page per agency, large division and job title, and keeps Census below as "How <place> compares with other states". A place without one keeps the Census view and a line saying why (from `data/gaps.json`, dataset `payroll`) or that it hasn't been added yet.

## Read first

- `docs/agents/payroll-triage.md` (the place's row and the build order) and the `payroll` item of `data/inventory/<placeId>.json`: the source URLs, fields present, dataset IDs, license and any blocked reason found in triage.
- `schema/payroll.ts`: the file you will write. Read every comment.
- `pipeline/payroll/lib/` (shared; don't edit it, see Rules):
  - `types.ts`: the row shapes your adapter produces (`PositionRow`, `EarningsRow`, `PayLine`).
  - `aggregate.ts`: counting, salaries, tenure, suppression, deduplication, pay-type mapping (`earningsFromPayLines`) and year labels (`yearPeriod`).
  - `reconcile.ts`, `assemble.ts` and `fetch.ts`.
- `pipeline/payroll/mn/` (`config.ts`, `fetch.ts`, `read.ts`, `run.ts`) and `tests/payroll/mn.test.ts`.
- `docs/agents/checkbook-place.md`: its fetch rules apply here word for word. They are repeated below.

## Find the file

Look for the place's own payroll or salary data: a state comptroller's or budget office's "state employee salaries" page, an open-data portal dataset, a city HR or finance "employee compensation" file. You need row-level records (one row per employee or per position, or per pay line) with at least an agency or department, a job title and pay. Better files also carry the employment schedule (full-time, part-time), a hire date, a pay rate and overtime split out.

Not usable: a search box that returns one person at a time; a file behind a login, form or terms click-through; aggregates only (then there is nothing the Census layer doesn't already show). Record those as gaps (see "When it can't be built").

Newspaper and watchdog salary databases are not sources: use the government's own file.

## Fetch rules (as for checkbooks)

- Fetch only from the workspace (curl, or Node via `pipeline/payroll/lib/fetch.ts`). Never use Chrome or the user's machine.
- Always the honest User-Agent: "EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)" (`pipeline/lib/useragent.ts` sets it). Never spoof headers, never solve CAPTCHAs, never log in.
- **robots.txt first.** Read every group that applies: `*`, EveryTaxDollarBot, and any group naming Claude's agents (ClaudeBot, Claude-User, Claude-SearchBot, Claude-Web, anthropic-ai). A Disallow in any of them binds us. `cachePayrollFile` checks it on every download (`pipeline/lib/fetch/robots.ts`); read it yourself too, and honor non-standard lines a host adds (Minnesota's `Visit-time` window and `Request-rate` are passed as `visitHoursUtc` and `pauseMs`).
- **No terms, no forms.** Never accept terms, a disclaimer, a license click-through or a cookie banner; never submit a form, even as a scripted POST. If the data is behind one, stop and report it. If a portal's terms say downloading means accepting obligations (indemnity, venue), stop and report: that is the owner's decision.
- A bot block (a CloudFront, Akamai or Cloudflare 403, a challenge page) means blocked. Don't route around it.
- Documented public APIs (Socrata `/resource/`, CKAN actions) follow the reviewed allowlist in `pipeline/lib/fetch/robots.ts`; don't add hosts to it.
- Raw files are cached under `data/raw/payroll/<code>/` (gitignored), with url, sha256, size and retrieval date in `data/raw-manifests/payroll/<placeId>.json`. `cachePayrollFile` does both, streams to disk and reuses a verified cache, so `--offline` reruns touch no network and rewrite nothing.
- Never weaken TLS verification. The one exception is a server that leaves out its intermediate certificate: see `docs/agents/checkbook-place.md`.

## Build

Write `pipeline/payroll/<folder>/`, where `<folder>` is the place's slug with "/" as "-": the state's postal code lowercased (`mn`), or the state's and the city's (`ca-san-francisco`); `tests/refresh/registry.test.ts` fails on any other name. The config's `code` is a short name for the raw cache (`data/raw/payroll/<code>/`) and the manifest's label:

1. `config.ts`: URLs, years, the source ids, and in the publisher's own words what the file **includes** and **leaves out** (`coverage`), what it can't show (`gaps`: age, benefits, hours, demographics), plain `definitions` (headcount, salary, wages, tenure), and the Census band (`aspepBand`, below). Say where each statement comes from in a comment.
2. `fetch.ts`: cache every year's file with `cachePayrollFile`.
3. `read.ts`: one year's file to `PositionRow[]` and `EarningsRow[]` (or `PayLine[]` through `earningsFromPayLines` with the place's pay-type map). Find columns by header name and stop on a missing one. Stream large files (`pipeline/checkbooks/lib/xlsx.ts` `xlsxRows`, `csv-stream.ts`).
4. `run.ts`: `aggregateYear` per year (`detail: true` for the latest only), the checks from `reconcile.ts`, then `assemblePayroll` and `writePayroll`. Copy Minnesota's shape.

Decisions the adapter makes, and must say in `definitions` or `notes`:

- **The person key.** Whatever ties a person's positions to their pay within a year: the file's own ID, an employee number, a row number when each row is one person. It stays in memory; the schema has no field for it. **Never read the name column**, not even as a key: if the only key is the name, hash it in memory (`createHash("sha256")`) and drop it.
- **Active on the headcount date.** Use the file's own flag (MN: `ACTIVE_ON_JUNE_30_YYYY`). With none, use people with a position at the end of the period (no separation date before it) and say so. Calendar-year files use `{ kind: "calendar" }` and December 31.
- **Schedule** to `full_time`, `part_time` or `other`; **temporary** from the appointment type (temporary, seasonal, limited-term, emergency; not academic terms).
- **Annual rate.** Turn the pay rate into a yearly one with the publisher's own hours (MN: hourly × 2,088, biweekly × 26.1). No rate: `null`, not 0.
- **Hire date** for tenure: the most recent hire into service if published, else the first.
- **Pay types.** Regular (including paid leave and holidays), overtime (including call-back and overload), other (differentials, on-call, severance, payouts, awards). Reimbursements that aren't pay map to `null` and are left out. An unmapped type stops the run.
- **Repeats.** `identical-repeats` when the file gives each person's yearly totals on one row (exact copies are dropped, differing rows added and counted); `sum` when rows are parts (pay periods, positions).
- **Division.** The level between agency and job title, if the file has one. It is optional: an agency with a single division gets none. Divisions under 10 people are folded (`MIN_DIVISION`), so cost-center codes don't flood a page.
- **Years.** Publish a year only if the file has the same scope all year (the checkbook "one scope per year" rule). Cover as many years as are published with the same columns (2015 on preferred).

## Size budgets (non-negotiable)

Every deploy stores a full copy of `dist/`, and the hosting plan caps total storage, so each place's payroll output is held to a budget (`PAYROLL_BUDGET` in `site/pages/payroll.ts`):

- **At most 200 HTML files and 10 MB** under `/<place>/workforce/` in `dist/`; aim for **8 MB or less**. `tests/site/payroll.test.ts` ("size budget") renders every place with a payroll file and fails past either limit. Minnesota: 200 files, 6.9 MB.
- **Which pages exist** is decided by `pagePlan`, not by you: the tab, the list of every job title, one page per agency, one per division of 250 or more people, then job titles, largest first (those with 50 or more people, or the 150 largest), as many as the 200-file budget leaves room for. Every other title is a row in the list of every title (`/<place>/workforce/jobs/`, one plain table that `/payroll.js` sorts and filters); every other division is a row on its agency's page.
- **Keep pages light**: the agency, division and job pages use plain tables, not bar rows with a popover per figure. If a place's agencies or titles are so many that the budget fails, raise `MIN_DIVISION` in your adapter's thinking (fold more) or ask in `docs/payroll-requests.md` for a smaller plan; never raise the budget yourself.
- **`data/payroll/<id>.json` is never copied into `dist/`.** Ask AI gets a compact summary (`site/ask/facts.ts`, `payrollOf`): every agency, the 150 largest titles plus the overtime and pay leaders. Minnesota's whole Ask file is 160 KB; the test holds it under 250 KB.

## Fields and labels

A field the file doesn't publish is never shown as a measured zero: the pages leave it out and say once, on the org card, that the file doesn't publish it (with a link to "How we count"). The file records what it publishes in `fields` and what its levels are called in `labels` (`schema/payroll.ts`); `assemblePayroll` writes both.

- **Read off the rows, nothing to declare:** `payRates` (any `annualRate`), `hireDates` (any `hired`), `wages` (anyone paid anything in any year) and `payTypes` (any overtime or other pay in any year). Without rates the pages show wages paid instead of salaries; without hire dates they leave years of service out; without wages (a file of salaries alone, like Oregon's) they leave out every wage, overtime and people-paid figure and lead with the headcount and the median full-time salary; without a pay-type split (gross pay alone, like Baltimore's) they leave out overtime and other pay; with neither wages nor rates (a count alone, like Austin's) they show no pay column, average, salary or pay figure anywhere. Put gross pay in `regular` and leave `overtime` and `other` at 0, so the split reads as unpublished.
- **Declare in `run.ts`, in the meta you pass to `assemblePayroll`:**
  - `fields.schedule`: `{ kind: "published" }` (the default) when the file has a full- or part-time field. `{ kind: "proxy", from, labels }` when another field stands in (a pay basis, a compensation method, an employment type): `from` says what, and `labels` names the three groups in the file's own terms, `null` for a group the stand-in never fills (it is left out, not shown as 0%). `{ kind: "none" }` when nothing does; the schedule is left out.
  - `fields.headcount: { kind: "year" }` when the headcount is everyone who held a position at any time in the year rather than the people on the payroll on one day (Oregon's file from fiscal 2022). The default is `{ kind: "date" }`; the pages then say "People who held a position in fiscal 2026" instead of "Employees on June 30, 2026". `{ kind: "date", stated: false }` when the file is one day's count but the publisher doesn't say which day (Austin): `headcountDate` stays the year's last day for filing only, and the pages say "Employees in the fiscal 2024 count" and "counted once a year; the City doesn't publish the date", never a day. Don't write a guessed day into `definitions` or `notes` either. When the publisher keeps a dated list on a cadence and the site reads one of them a year (Charlotte's fourth-quarter snapshot, of one each quarter), add `snapshot: { name: "fourth-quarter snapshot", cadence: "quarterly" }`: the pages say "Employees in the City's fourth-quarter snapshot of 2026" and "The City lists its employees each quarter and doesn't publish the day of each list", not "counted once a year". `{ kind: "roster", cadence, updated }` when the file is the publisher's current roster, replaced on a cadence (`"monthly"` and so on) with no past rosters kept (Virginia Beach, Seattle, Illinois, DC, Memphis): set `headcountDate` to the publisher's own date for the roster, its last update, with `updated: "stated"`, or, when it gives none, to the day it was read, with `updated: "read"`. The pages say "Employees on the City's roster last updated December 14, 2026" (or "as read on"), and "The City replaces its roster each month". A file of one year or one roster shows no trend, no by-year table, no change from or since an earlier year and no range across years; its Census check reads as one comparison.
  - `fields.ratesWithoutSchedule: true` when the file does give pay rates but no full- or part-time field, so full-time salaries can't be told apart (Louisville). Pass no rates to the aggregation (`payRates` reads false) and declare `schedule: { kind: "none" }`; the pages then say the file "publishes pay rates but no full- or part-time field" rather than "no pay rates".
  - A roster's `cadence` is `"daily"`, `"weekly"`, `"biweekly"`, `"monthly"`, `"quarterly"`, `"semiannual"`, `"annual"` or `"irregular"`. When the publisher dates the roster by a month with no day ("Data is as of January 2025", Memphis), add `asOf: "2025-01"`: the pages say "the City's roster as of January 2025" and give `headcountDate` only after it ("published September 30, 2025").
  - A `{ kind: "date" }` count on a day the publisher names that isn't the year's last (Kansas City's June counts): set each year's `headcountDate` to that day. The pages name each year's day and never say "the last day of the year".
  - `fields.headcount: { kind: "budget" }` when each year's count is the budget's positions, with no count day (Maryland's budgeted full-time equivalents): set `headcountDate` to the year's last day for filing only. The pages say "for fiscal 2025, as the State's budget lists them", never a day or "counted once a year". Pair it with `labels.headcount`.
  - `labels.headcount` when the file counts something other than people (New York's listing: `{ one: "filled position", many: "filled positions" }`). The headline, tables, notes, Census line, privacy note and Ask AI then use it; write `definitions.headcount` the same way, since the tab quotes its first sentence.
  - `groupings` (in the meta, beside `labels`) for "agencies" that are the publisher's own grouping (New York's "Multiple Agencies", titles used by more than one agency), each `{ agency: <id>, note }`: the pages list them after the agencies, marked and with the note, leave them out of the agency count, and never say a title is "most at" one.
  - `fields.jobs: false` when the file has no job level at all (Kansas City's count by department). Give the rows any placeholder job; the assembler empties every job list, and the pages show no job titles, job pages or job columns, saying once that the file publishes no job titles. Don't stand a department in for a job.
  - `fields.payToDate: true` when the wages are pay so far in the year, through the headcount date (a roster's year-to-date gross, as Illinois's): the pages, tables and Ask AI then say "Pay so far in 2026, through December 13, 2026", never a year's wages, and no figure calls it a whole year.
  - The District of Columbia's payroll goes under its Census scope, state and local (`payrollScope` in `site/pages/extras-data.ts`), since Census files its one government there; its pages say "the District" and "the District government". Any other state's goes under its state government, a city's under its city government.
  - `fields.temporary: false` when the file has no appointment type (temporary, seasonal, limited-term). The assembler then sets every temporary count to 0 and the pages leave the line out. A count from job titles alone ("Seasonal Aide") isn't an appointment type.
  - `labels.job` when the job level isn't job titles (Houston: `{ one: "job category", many: "job categories" }`), and `labels.division` when the level between agency and job isn't a unit of the agency (San Francisco: `{ one: "job family", many: "job families" }`). The pages and the suppression note use them; the note names divisions only when some agency has them.
  - `breakdowns` (in the meta) when the file has a work-location county, a bargaining unit or a tier above the agency (a branch of government, the publisher's grouping of departments): give each position `facets: { county, union, tier }` in the adapter (`null` or `""` for no value; leave a kind out where the file has no such column) and label each kind in the meta, `{ label: { one, many }, field: <the column>, note? }`. The aggregation counts each person once in their main position's value, takes salaries by position, folds values under 3 people and withholds the wages of any remainder under 3; the Workforce tab shows them side by side (`breakdownCards`) and Ask AI's `get_workforce` answers by them. A kind on the rows without a label, or a label without rows, stops the run. Built for Minnesota (county, bargaining unit, branch) and San Francisco (organization group) on December 17, 2026.
- `tests/site/payroll.test.ts` ("fields a file doesn't publish") checks every place's pages against its `fields` and `labels`: no "$0" in a file without wages, no wage, overtime or temporary figure where the file has none, no pay figure or label in a file with no pay, no day in a file whose count day is unstated, no "Hover or tap any bar" on a card without bars, no "1 employees", and one sentence saying what isn't published.

## Privacy (non-negotiable)

- Aggregates only: counts, sums, medians, averages and histograms. No name, ID, or a row that is one person.
- Any job title, division or agency with fewer than 3 people (`MIN_GROUP`) is folded into "Other" and never named; the schema refuses a listed group under that size, and the site says so (`suppression.note`).
- Don't add a "top earners" list of people, or anything sorted by a person's pay.
- Tests must show the output holds no name and no ID-length number (see `tests/payroll/mn.test.ts`, "holds no employee names or IDs").

## Reconcile

`run.ts` adds these checks; the file refuses to validate if any fails:

- `wage_split`: regular + overtime + other equal the file's total wages (when it has a total).
- `source_total`: our total wages equal the file's total-wages column summed as written.
- `tree_sum`: agencies plus "Other" add up to the headcount.
- `aspep_headcount` and `aspep_payroll`: against Census's survey for the same government (`data/workforce/<id>.json`; the state government for a state, the city government for a city), for each year both have. Payroll year Y is compared with Census's March of year Y. The ratio never equals 1: Census counts one March pay period, payroll files count the people on the payroll on one day, and files leave out branches Census counts (Minnesota: the University of Minnesota, which runs its own payroll, the Metropolitan Council, the Historical Society). Set `aspepBand` to the range the ratio keeps every year and write why in `justification`, from the publisher's own coverage notes. Minnesota's headcount ratio is 0.52 to 0.56 (band 0.50 to 0.62); annual wages are 6.95 to 7.86 times Census's one-month March payroll (band 6.5 to 8.5).
- `published_crosscheck`: any other published figure for the same file and year (Minnesota: the Minnesota Money Ledger's counts, wages and overtime, fiscal 2020 to 2026, all equal).

A ratio outside the band is a missing file, a doubled sheet or a scope change: find out which. Hold back a year whose totals jump for reasons the publisher doesn't explain.

## Dates in words

Every reader-facing string (coverage, gaps, definitions, notes, reconciliation notes, labels) writes dates in words ("June 30, 2026"). Data fields keep ISO dates. The schema refuses an ISO date in reader text.

## Gaps

If the payroll can't be built, mark the inventory's `payroll` item `blocked` with its `blockedReason`, then write the reader's sentence in `pipeline/payroll/gaps.ts`: a city where nothing was found takes the shared sentence (add it to `TEMPLATE` with its name and page label); any other place gets a hand-written entry in `READER` (a reason from `GAP_REASONS` in `schema/gaps.ts`, one or two plain sentences with no tool, vendor or robots.txt words, and the official page). Run `npx tsx pipeline/payroll/gaps.ts` to rewrite the payroll entries of `data/gaps.json`; it stops if a blocked place has no sentence or a sentence has no blocked place, and `tests/site/gap-tabs.test.ts` fails if the file is out of step. When a place's payroll file lands, delete its sentence and rerun. Built or a gap, set the place's inventory `payroll` item (`buildable`, with a note on what was built; or `blocked`, with `blockedReason`) and its row in docs/agents/payroll-triage.md ("yes…" or "no") to match: `npx tsx pipeline/payroll/gaps.ts --check` and `tests/site/gap-tabs.test.ts` fail when data/payroll, data/gaps.json, the inventory and the triage table disagree. The Workforce tab shows the reason under Census's survey ("Why there's no payroll file here"), the Sources tab links to it, and Ask AI's `get_workforce` gives it.

## Licenses

Record the data's terms in each source's `terms` in `data/sources/payroll/<placeId>.json` (Minnesota: public data under the Minnesota Government Data Practices Act). If the publisher attaches a license, quote its attribution in the source's `terms` too.

## Tests

Add `tests/payroll/<folder>.test.ts`, modeled on `tests/payroll/mn.test.ts`: the years, every check passing, the headline figures of the latest year summed by hand from the raw file (a test that reads raw files gets a 60-second timeout), the Census band, suppression, and no names or IDs. Then run:

- `npx vitest run --pool=forks --maxWorkers=1 tests/payroll tests/site/payroll.test.ts`
- `CI=true npm run -s check`
- `npm run -s build`

The site needs no code for a new place: `data/payroll/<id>.json` lights up the layer, its pages and Ask AI's `get_workforce` by existing.

## Rules

- Other workers commit in this repo at the same time. Touch only `pipeline/payroll/<folder>/`, `data/payroll/<placeId>.json`, `data/raw/payroll/<code>/` (gitignored), `data/raw-manifests/payroll/<placeId>.json`, `data/sources/payroll/<placeId>.json`, `tests/payroll/<folder>*` and, for a gap, your place's entry in `data/gaps.json`.
- If the shared lib, the schema or the pages need a change, don't edit them: write the request to `docs/payroll-requests.md`.
- Commit ONLY your files, by naming them: `git commit -m "..." -- <your paths>`. Never `git add -A`, `git commit -a` or a bare `git commit`. Messages end with:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_018yzVKNgR46c9rLAaHVn5GN
- Don't push.
- Use the Write and Edit tools for files. Never use WebFetch or WebSearch.
- Delete your scratch files when done; the disk is small.

## Final message (under 100 words)

Years covered, the source and route, headcount, median full-time salary and total wages for the latest year, the Census ratios against the band, the suppressed-group counts, and any problems or gaps recorded.
