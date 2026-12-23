# Refreshing data

Every dataset the site publishes is declared once, in [`pipeline/layers.ts`](../pipeline/layers.ts): its script, what it writes, its receipts, its checks and tests, the settings that move each year, and who runs it. One command refreshes any of them.

## The common case

```sh
npm run refresh -- status                  # what is due, and which setting to change
                                           # edit the setting it names, if it names one
npm run refresh -- checkbooks --place austin
                                           # read the summary, then commit data/ on a branch
```

A refresh runs the dataset's own pipeline, then checks every file it wrote against its schema, its receipts and raw-file manifests, its gaps writer (`--check`) and its tests. It ends with a summary:

```text
capital  npx tsx pipeline/capital/run.ts --place 0667000                         2 min 14 s
  outputs  1 changed (data/capital/0667000.json); receipts 14 (2 newer); downloads 3 (1 changed upstream)
  San Francisco, CA (0667000)
    Capital plan                   FY2027-28          $5,812,330,114 → $5,901,002,551   +1.5%
                                   FY2028-29                     new → $4,220,118,000
  checks   pipeline/capital/gaps.ts --check: in step
  schema   9 files pass (outputs, receipts and manifests)
  tests    tests/capital/data.test.ts, ...: passed (41 passed) in 41 s

Needs a look
  - none
```

**Publishers' dates.** `npm run refresh -- dates [<dataset>...]` asks each portal's metadata and each other file's server when the publisher last updated what our receipts point to, and reads the dates printed on cached PDFs, without downloading any data ([source-dates.md](source-dates.md)). `status` then lists, under each dataset, the receipts whose source the publisher updated after we retrieved it ("source updated since we retrieved"), and a refresh's summary counts them among its receipts: the datasets worth a re-up.

**Needs a look** lists what a reviewer should open: a period that disappeared, a settled period that moved more than 1%, an output that shrank by more than a fifth, a file that changed upstream at the same address (a correction), skipped tests, and a file written outside the dataset's declared outputs. It never fails the run: the pipelines' own reconciliations do that. A red run names the failing step and keeps the full log in `.refresh/logs/<dataset>.log`.

Then commit `data/` (and any doc the run rewrote) on a branch, and open a pull request with the summary (`--summary summary.md` writes it as Markdown). CI runs everything again, including the browser tests.

The rule behind every step: **a new year must reconcile to the source's own published totals, exactly as the old years do.** If a check fails, find out why; never loosen a tolerance or a band to make a new year pass.

### Options

| Option | What it does |
| --- | --- |
| `--place <place>` | One place, repeatable: an id (`4805000`, `27`), a slug or its folder name (`tx/austin`, `tx-austin`, `mn`), a postal code (`MN`) or a name (`Austin`). Every pipeline script takes the same flag |
| `--offline` | Rebuild from the cache under `data/raw/`; never touch the network |
| `--fresh` | Fetch cached answers again (`ML_FETCH_MODE=fresh`), for datasets that read it; the others say so and reuse their cache |
| `--check` | Run no pipeline: validate the files, run the checks and the tests |
| `--only` | Don't also rebuild the derived datasets that read these (agencies, anomalies, transparency scores) |
| `--unchanged` | Fail if the run changed any file: a rebuild on unchanged inputs must be a no-op |
| `--no-tests`, `--plan`, `--summary <file>` | Skip the tests; print what would run and stop; write the summary as Markdown |

Also: `list [<dataset>]` (every dataset, or one with its places and settings), `group:<name>` (what the scheduled workflow runs in a group), `all --check` (validate and test everything), `docs` (rewrite the generated part of this page and of the workflow).

Name several datasets and the command runs them in the order they read each other (`npm run refresh -- census cities workforce pensions`), then the derived datasets that read them. Each pipeline is idempotent: a rerun rewrites only files whose content changed, and a file's dates come from its receipts, not the clock, so after one online run, iterate with `--offline`. `npm run refresh -- all --offline --no-tests --unchanged` proves it for every dataset whose cache you have (a dataset with no cache fails for want of it); `tests/refresh/rebuild.test.ts` proves it in CI for the datasets rebuilt from committed files alone.

## What runs by itself

`.github/workflows/refresh.yml` runs every dataset that can run unattended (`runs: scheduled` below), on its group's schedule, with the same command. It pushes the result to the `data-refresh` branch (`data-refresh-failed` when a check failed), never to `main`, with the change summary as the commit message and the job summary. One refresh runs at a time. Merging that branch is the same review as any other refresh (`docs/operations.md`).

The rest are run by a maintainer (`by hand`: large downloads behind crawl delays, a key, or a person adding a budget book) or kept by a person (`a person`: hand-checked evidence, which the command validates and dates but never runs). `status` says which, and how old each one is.

## Before the first refresh

1. Work in a clean checkout on a branch: `git worktree add ../ml-refresh main`, then `npm ci` there.
2. Install what the pipelines call: `pdftotext` (poppler-utils), `unzip`, `python3` and `pip install pdfplumber`. Set `FAC_API_KEY` if you have one (the public `DEMO_KEY` allows about ten requests an hour). The command warns when a dataset needs something that is missing.
3. Run `npm run check && npm test && npm run build` once, so you know the starting point is green.

## When several are due

Earlier datasets feed later ones: per-person figures need population, city records need the Census year, and checkbook and payroll reconciliations compare against Census and workforce figures. The `After` column below is that order; in a year with many releases:

1. The population vintage, when Census publishes one: the settings in `census`, `cities` and `federal` (keep the three in step), then those datasets.
2. `census`, then `cities` (Census adds a survey year about two years after the fiscal year).
3. `workforce` and `pensions`.
4. `flows`, once its fiscal year is ready.
5. `checkbooks` and `payroll`, place by place, as each fiscal year closes.
6. `grants` (it reads the checkbooks and flows), `budgets` and `budget-execution` as books come out.
7. `subrecipients` and `auditor-reports`.

The derived datasets (`agencies`, `anomalies`, `transparency-scores`) rebuild by themselves after the datasets they read.

## Before merging

1. Read **Needs a look**, and explain each item in the pull request (or fix it).
2. Open three pages in a fresh build (one state, one city, the federal page) and compare one new figure on each with the source document.
3. Say what changed in the pull request: new years, revised records, anything readers would notice. Census revisions get their notes automatically; a revision of more than a few percent deserves a line in `docs/data-anomalies.md`.

## What usually breaks

- **The source moved or renamed a file.** New years often live at a new address, or a column is renamed (Census's state codes changed scheme in 2017; Minnesota's payroll columns changed in 2016). Fix the setting or the reader; keep the old years reading as before, with a test for each.
- **The source stopped.** A dataset frozen or retired, books moved to a viewer with no files, or new years that the method can't total honestly (a year holding a tenth of its rows). Never bridge the gap with an estimate or show a missing year as $0. Say so in the place's notes for readers (and in `data/gaps.json` when the place has no data at all), record what you found in `data/inventory/<id>.json`, and add the place to the dataset's `discontinued` entries in `pipeline/layers.ts` (`stopped` or `unusable`, with the date you looked), so `status` stops calling it due. It is due again after a year (six months for `unusable`), or as soon as the data has a newer year, when the entry must go.
- **A bot block or a new robots.txt rule.** A 403 from CloudFront, Akamai or Cloudflare, or a challenge page, stops the run by design. Never route around it: record it in `data/inventory/<id>.json` and, for readers, in `data/gaps.json`.
- **Reconciliation bands.** Checkbook and payroll runs compare each year with Census and with audited reports within a band. A new year outside the band is a finding to explain (a one-off transfer, a reorganization), recorded with the explanation the config already supports, never a wider band.
- **Stale caches.** Until a dataset reads `ML_FETCH_MODE` (the shared fetch client, in progress), a cached answer is reused while its sha256 matches; `--fresh` then says so, and deleting the dataset's folder under `data/raw/` is the way to fetch again. A checkout without `data/raw/` fetches everything.
- **Size budgets.** Payee ledgers and payroll files have size limits (`docs/agents/payroll-place.md`, `pipeline/checkbooks/lib/ledger.ts`); a new year can push a large place over. The build fails past 50 KB of JavaScript per page; a slow build only warns (`docs/operations.md`, "Build time").
- **Rate limits and outages.** FAC's `DEMO_KEY` allows about ten requests an hour; USAspending and Census occasionally time out. Rerun later: cached files are reused.

## After the refresh: the bulk data

Once a refresh is merged into `main`, rebuild the bulk export from it and release it: add the release's section to `scripts/export/CHANGES.md`, run `npm run verify`, push, then `npm run export:release` ([export.md](export.md), "Refreshing and releasing"). `npm run export` alone builds both bundles under `export/` (about 8 minutes) to look at first.

## Adding a dataset

Add an entry to `LAYERS` in `pipeline/layers.ts` (the `capital` entry is the model), then run `npm run refresh -- docs`. The tests in `tests/refresh/` fail until every file the dataset writes, every receipt and its entry point belong to it, and until this page and the workflow match the registry.

<!-- generated by `npm run refresh -- docs` from pipeline/layers.ts: begin -->

## Datasets

| Dataset | What | Group | Runs | After |
| --- | --- | --- | --- | --- |
| [census](#census) | State finances (Census) | quarterly | scheduled (quarterly) | - |
| [cities](#cities) | City finances (Census) | quarterly | scheduled (quarterly) | census |
| [federal](#federal) | Federal budget (Treasury) | monthly | scheduled (monthly) | - |
| [prices](#prices) | Consumer prices (BLS CPI-U) | monthly | paused | - |
| [flows](#flows) | Federal awards (USAspending) | monthly | scheduled (monthly) | transparency-fac |
| [geo](#geo) | State boundaries (Census) | yearly | scheduled (yearly) | - |
| [findings](#findings) | Audit findings (FAC) | weekly | scheduled (weekly) | transparency-fac |
| [transparency-fac](#transparency-fac) | Single audit dates (FAC) | weekly | scheduled (weekly) | - |
| [transparency-scores](#transparency-scores) | Transparency scores | derived | after its inputs | transparency-fac, transparency-evidence |
| [transparency-evidence](#transparency-evidence) | Transparency evidence | manual | a person | - |
| [subrecipients](#subrecipients) | Subrecipients' single audits (FAC) | yearly | by hand | findings |
| [auditor-reports](#auditor-reports) | State auditors' reports | yearly | by hand | - |
| [workforce](#workforce) | Public employment (Census ASPEP) | yearly | scheduled (yearly) | - |
| [pensions](#pensions) | Public pensions (Census ASPP) | yearly | scheduled (yearly) | - |
| [local](#local) | Local governments (Census) | yearly | by hand | cities, workforce |
| [budgets](#budgets) | Budgets (budget books) | release | by hand | census |
| [budget-execution](#budget-execution) | Budget and spending so far | monthly | scheduled (monthly) | budgets, checkbooks |
| [checkbooks](#checkbooks) | Checkbooks (payments) | yearly | by hand | census |
| [payroll](#payroll) | Payroll | yearly | by hand | workforce |
| [grants](#grants) | Grants | monthly | scheduled (monthly) | checkbooks, flows |
| [contracts](#contracts) | Contracts and purchasing | monthly | scheduled (monthly) | - |
| [capital](#capital) | Capital budgets | monthly | scheduled (monthly) | - |
| [tax-breaks](#tax-breaks) | Tax breaks (tax expenditure reports) | release | scheduled (release) | - |
| [agencies](#agencies) | Agency crosswalk | derived | after its inputs | budgets, checkbooks, payroll, findings |
| [anomalies](#anomalies) | Census anomaly scan | derived | after its inputs | census, cities |
| [fiscal](#fiscal) | Fiscal condition (not available) | manual | a person | - |
| [inventory](#inventory) | Source inventory and build queue | manual | a person | - |

## Dataset notes

### census

State finances (Census).

- **Run.** `npm run refresh -- census`: scheduled quarterly
- **Entry point.** `pipeline/census/run.ts`
- **Writes.** `data/places/<state>.json`, `data/census/published-lines.json`, `data/mappings/*.json`
- **Receipts.** `data/sources/census.json`, `data/raw-manifests/census.json`
- **Setting.** `unitZips` in `pipeline/census/years.ts`: add each new survey year's Individual Unit File when Census publishes it (about two years after the fiscal year)
- **Setting.** `POPULATION_FILES` in `pipeline/census/years.ts`: the population vintage; keep it in step with pipeline/cities/config.ts and pipeline/federal/config.ts
- **Due.** 21 months after the next year ends, our allowance because Census publishes state finances about two years after the fiscal year
- **Note.** Census revises its recent years when it adds one; revised records get a "Census revised this figure" note by themselves (docs/census-mapping.md, "Revisions"). A revision of more than a few percent deserves a line in docs/data-anomalies.md.
- **Needs.** `unzip`
- **Tests.** `tests/census/*.test.ts`, `tests/schema.test.ts`
- **Method.** [docs/census-mapping.md](census-mapping.md)

### cities

City finances (Census).

- **Run.** `npm run refresh -- cities`: scheduled quarterly
- **Entry point.** `pipeline/cities/run.ts`
- **Writes.** `data/places/<city>.json`, `data/cities.json`
- **Receipts.** `data/sources/cities.json`, `data/raw-manifests/cities.json`
- **Setting.** `FINANCE_YEARS` in `pipeline/cities/config.ts`: add the new survey year after census has it
- **Due.** 21 months after the next year ends, our allowance because Census publishes local finances about two years after the fiscal year
- **Tests.** `tests/cities/*.test.ts`
- **Method.** [docs/cities-method.md](cities-method.md)

### federal

Federal budget (Treasury).

- **Run.** `npm run refresh -- federal`: scheduled monthly
- **Entry point.** `pipeline/federal/run.ts`
- **Writes.** `data/places/us.json`, `data/federal/summary.json`, `data/federal/ytd.json`, `data/federal/functions-*.json`
- **Receipts.** `data/sources/federal.json`, `data/raw-manifests/federal.json`
- **Setting.** `CENSUS_2025_URL` in `pipeline/federal/config.ts`: the population vintage, when Census publishes a new one
- **Tests.** `tests/federal/*.test.ts`
- **Method.** [docs/federal-spot-checks.md](federal-spot-checks.md)

### prices

Consumer prices (BLS CPI-U).

- **Run.** `npm run refresh -- prices`: scheduled monthly
- **Paused.** no allowed source serves BLS's values (docs/operations.md, "Documented public APIs"); an online run keeps the committed file and says SKIPPED
- **Entry point.** `pipeline/prices/run.ts`
- **Writes.** `data/prices/cpi-u.json`
- **Receipts.** `data/sources/prices.json`, `data/raw-manifests/prices.json`
- **Note.** Resume only through an allowed source, and record the ruling in docs/operations.md.
- **Tests.** `tests/prices/*.test.ts`
- **Method.** [docs/operations.md](operations.md)

### flows

Federal awards (USAspending).

- **Run.** `npm run refresh -- flows`: scheduled monthly
- **Entry point.** `pipeline/flows/run.ts`
- **Writes.** `data/flows/national.json`, `data/flows/trend.json`, `data/flows/<id>.json`
- **Receipts.** `data/sources/flows.json`, `data/raw-manifests/flows.json`
- **Setting.** `FISCAL_YEAR` in `pipeline/flows/config.ts`: and PERIOD: move once the next year's submissions are certified and its population estimate exists (the comment there explains the timing)
- **Due.** 9 months after the next year ends, our allowance because a federal fiscal year needs certified submissions and a Census population estimate
- **Check.** `pipeline/flows/spotcheck.ts --check` runs with every refresh
- **By hand.** `npx tsx pipeline/flows/trend-spotcheck.ts`: after FISCAL_YEAR moves: compares every year with USAspending's Spending over Time and rewrites section 6 of docs/flows-spotchecks.md; a row off by more than a dollar needs an explanation there
- **By hand.** `npx tsx pipeline/flows/spotcheck.ts`: when its check fails: reruns the three states' re-queries and rewrites sections 1 and 2 of docs/flows-spotchecks.md
- **Note.** The run rewrites the trend (data/flows/trend.json) from 2019 to FISCAL_YEAR and refuses to write unless the new year equals the year's state files to the dollar.
- **Note.** Agencies correct past years late. Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.
- **Tests.** `tests/flows/*.test.ts`
- **Method.** [docs/flows-spotchecks.md](flows-spotchecks.md)

### geo

State boundaries (Census).

- **Run.** `npm run refresh -- geo`: scheduled yearly
- **Entry point.** `pipeline/geo/run.ts`
- **Writes.** `data/geo/states.json`
- **Receipts.** `data/sources/geo.json`, `data/raw-manifests/geo.json`
- **Tests.** none of its own yet
- **Method.** [docs/ARCHITECTURE.md](ARCHITECTURE.md)

### findings

Audit findings (FAC).

- **Run.** `npm run refresh -- findings`: scheduled weekly
- **Entry point.** `pipeline/findings/run.ts`
- **Writes.** `data/findings/summary.json`, `data/findings/<id>.json`
- **Receipts.** `data/sources/findings.json`, `data/raw-manifests/findings.json`
- **By hand.** `npx tsx pipeline/findings/spotcheck.ts`: prints the spot-check table for docs/findings-method.md
- **By hand.** `npx tsx pipeline/findings/aln-titles.ts`: rewrites the program titles (aln-titles.json) from the flows cache
- **Needs.** `FAC_API_KEY`
- **Tests.** `tests/findings/findings.test.ts`
- **Method.** [docs/findings-method.md#refreshing](findings-method.md#refreshing)

### transparency-fac

Single audit dates (FAC).

- **Run.** `npm run refresh -- transparency-fac`: scheduled weekly
- **Entry point.** `pipeline/transparency/fac.ts`
- **Writes.** `data/transparency/fac-single-audit.json`
- **Receipts.** `data/sources/transparency.json`, `data/raw-manifests/transparency.json`
- **Needs.** `FAC_API_KEY`
- **Tests.** `tests/transparency/fac-audits.test.ts`
- **Method.** [docs/transparency-criteria.md](transparency-criteria.md)

### transparency-scores

Transparency scores.

- **Run.** `npm run refresh -- transparency-scores`: after its inputs
- **Entry point.** `pipeline/transparency/score.ts`
- **Writes.** `data/transparency/scores.json`
- **Tests.** `tests/transparency/score.test.ts`
- **Method.** [docs/transparency-criteria.md](transparency-criteria.md)

### transparency-evidence

Transparency evidence.

- **Run.** none: checked only: a person, because each state's criteria are read by a person in a browser, with the dates they checked
- **Writes.** `data/transparency/<state>.json`, `data/transparency/volcker-and-acfr-pending.json`, `docs/transparency-normalization.md`
- **Due.** when a place was last checked more than 365 days ago
- **By hand.** `npx tsx pipeline/transparency/normalize.ts`: applies one rule per criterion to every state and lists each change; --write applies them and rewrites docs/transparency-normalization.md
- **By hand.** `npx tsx pipeline/transparency/volcker.ts`: criteria 13 to 16 from the Volcker Alliance's workbook, when a new edition is out
- **Tests.** `tests/transparency/normalize.test.ts`, `tests/transparency/notes.test.ts`
- **Method.** [docs/transparency-normalization.md](transparency-normalization.md)

### subrecipients

Subrecipients' single audits (FAC).

- **Run.** `npm run refresh -- subrecipients`: by hand, because the public DEMO_KEY takes hours; it needs a FAC_API_KEY
- **Entry point.** `pipeline/findings/subrecipients/run.ts`
- **Writes.** `data/subrecipients/*.json`, `docs/findings-subrecipients-report.md`
- **Receipts.** `data/sources/findings-subrecipients.json`, `data/raw-manifests/findings-subrecipients.json`, `data/raw-manifests/findings-subrecipients-spotcheck.json`
- **Setting.** `YEARS` in `pipeline/findings/subrecipients/fetch.ts`: move once a new audit year has filled in (most audits are due nine months after the fiscal year ends)
- **Due.** 15 months after the next year ends, our allowance because single audits are due nine months after the fiscal year, and a year fills in after that
- **By hand.** `npx tsx pipeline/findings/subrecipients/spotcheck.ts`: the spot-check table in docs/findings-method.md
- **Note.** Review new names in docs/findings-subrecipients-report.md into aliases.json.
- **Needs.** `FAC_API_KEY`
- **Tests.** `tests/findings/subrecipients.test.ts`
- **Method.** [docs/findings-method.md#subrecipients](findings-method.md#subrecipients)

### auditor-reports

State auditors' reports.

- **Run.** `npm run refresh -- auditor-reports [--place <place>]`: by hand, because each office's robots.txt and terms are reread by a person before a run
- **Entry point.** `pipeline/auditor-reports/run.ts`
- **Writes.** `data/auditor-reports/*.json`
- **Receipts.** `data/sources/auditor-reports.json`, `data/raw-manifests/auditor-reports.json`
- **Gaps.** its `auditor_reports` entries in `data/gaps.json`
- **Setting.** `OFFICES` in `pipeline/auditor-reports/offices.ts`: each office's lists, robots.txt and terms
- **By hand.** `npx tsx pipeline/auditor-reports/record.ts`: after changing offices.ts: records the triage in data/inventory/ and data/gaps.json
- **Note.** The lists change as reports come out. Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.
- **Tests.** `tests/auditor-reports/*.test.ts`
- **Method.** [docs/findings-method.md#state-auditor-reports](findings-method.md#state-auditor-reports)

### workforce

Public employment (Census ASPEP).

- **Run.** `npm run refresh -- workforce`: scheduled yearly
- **Entry point.** `pipeline/workforce/run.ts`
- **Writes.** `data/workforce/<id>.json`, `data/workforce/functions.json`, `data/workforce/published-totals.json`
- **Receipts.** `data/sources/workforce.json`, `data/raw-manifests/workforce.json`
- **Setting.** `LAST_YEAR` in `pipeline/workforce/config.ts`: the newest ASPEP year
- **Due.** 11 months after the next year ends, our allowance because the 2025 survey (March 2025) was published by December 2026
- **Note.** The run fails unless the new year equals Census's published tables.
- **Tests.** `tests/workforce/*.test.ts`
- **Method.** [docs/workforce-method.md](workforce-method.md)

### pensions

Public pensions (Census ASPP).

- **Run.** `npm run refresh -- pensions`: scheduled yearly
- **Entry point.** `pipeline/pensions/run.ts`
- **Writes.** `data/pensions/census-summary-tables.json`, `data/pensions/<state>.json`, `data/pensions/<city>.json`
- **Receipts.** `data/sources/pensions.json`, `data/raw-manifests/pensions.json`
- **Setting.** `LATEST_YEAR` in `pipeline/pensions/sources.ts`: the newest ASPP survey year
- **Due.** 11 months after the next year ends, our allowance because the 2025 survey was published by December 2026
- **Tests.** `tests/pensions/*.test.ts`
- **Method.** [docs/pensions-method.md](pensions-method.md)

### local

Local governments (Census).

- **Run.** `npm run refresh -- local [--place <place>]`: by hand, because it reads the cities and workforce pipelines' raw caches, which only a machine that ran them has
- **Entry point.** `pipeline/local/run.ts`
- **Writes.** `data/local/*.json`
- **Receipts.** `data/sources/local.json`, `data/raw-manifests/local.json`
- **Gaps.** its `local` entries in `data/gaps.json`
- **Setting.** `EMPLOYEE_YEARS` in `pipeline/local/config.ts`: and SCHOOL_YEARS; finance years follow pipeline/census/years.ts
- **Check.** `pipeline/local/gaps.ts --check` runs with every refresh
- **Tests.** `tests/local/*.test.ts`
- **Method.** [docs/agents/local-place.md](agents/local-place.md)

### budgets

Budgets (budget books).

- **Run.** `npm run refresh -- budgets [--place <place>]`: by hand, because a person adds each new book to the place's file once it is published; reading PDFs needs pdftotext and pdfplumber
- **Entry point.** `pipeline/budgets/run.ts`
- **Writes.** `data/budgets/*/fy*.json`, `data/budgets/*/census-crosscheck.json`
- **Receipts.** `data/sources/budgets/*.json`, `data/raw-manifests/budgets/*.json`
- **Gaps.** its `budget` entries in `data/gaps.json`
- **Setting.** `cycles` in `pipeline/budgets/{folder}/{id}.ts`: add the proposed book when it is released and the adopted book after passage (docs/budgets-adding-a-place.md, "Write the place file")
- **Due.** 0 months after the next year begins, our allowance because a fiscal year's adopted budget is passed before the year begins
- **Discontinued.** 3 places whose sources have nothing newer the site can use (`discontinued` in `pipeline/layers.ts`): `status` calls each stopped or unusable instead of due until the check is old, and `npm run refresh -- status budgets` lists them
- **Note.** docs/agents/budget-place.md is the step-by-step version. A blocked place writes nothing; its downloads are kept for the next run.
- **Needs.** `pdftotext`, `python3`, `pdfplumber`
- **Tests.** `tests/budgets/*.test.ts`, `!tests/budgets/execution*.test.ts`
- **Method.** [docs/budgets-method.md](budgets-method.md)

### budget-execution

Budget and spending so far.

- **Run.** `npm run refresh -- budget-execution [--place <place>]`: scheduled monthly
- **Entry point.** `pipeline/budgets/run-execution.ts`
- **Writes.** `data/budgets/*/execution.json`
- **Receipts.** `data/sources/budget-execution/*.json`, `data/raw-manifests/budget-execution/*.json`
- **Setting.** `YEARS` in `pipeline/budgets/{folder}/execution.ts`: add the new fiscal year when the dataset has it (Austin: FY and QUARTER; Boston: FY and the quoted definition; San Diego: FIRST, LAST and NOT_IN_ACTUALS)
- **Due.** 2 months after the next year begins, our allowance because a dataset usually adds the new fiscal year within its first months
- **Discontinued.** 1 place whose source has nothing newer the site can use (`discontinued` in `pipeline/layers.ts`): `status` calls it stopped or unusable instead of due until the check is old, and `npm run refresh -- status budget-execution` lists it
- **Note.** Read each comparison line the run prints: a difference that grows needs a reason in the place's spec before merging, and a newer annual report can move a comparison year.
- **Note.** Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.
- **Needs.** `pdftotext`
- **Tests.** `tests/budgets/execution*.test.ts`
- **Method.** [docs/budgets-method.md#budget-and-spending-so-far](budgets-method.md#budget-and-spending-so-far)

### checkbooks

Checkbooks (payments).

- **Run.** `npm run refresh -- checkbooks [--place <place>]`: by hand, because a full run downloads gigabytes behind crawl delays (Baltimore asks for 60 seconds between requests)
- **Entry point.** `pipeline/checkbooks/{folder}/run.ts`
- **Writes.** `data/checkbooks/*.json`, `data/checkbooks/payees/*.json`, `data/checkbooks/grants/*.json`, `data/checkbooks/LICENSES.md`
- **Receipts.** `data/sources/checkbooks/*.json`, `data/raw-manifests/checkbooks/*.json`, `data/raw-manifests/checkbooks-names.json`
- **Gaps.** its `checkbook` entries in `data/gaps.json`
- **Setting.** `lastYear` in `pipeline/checkbooks/{folder}/config.ts`: the latest complete fiscal year, once the portal has all of it
- **Due.** 3 months after the next year ends, our allowance because a portal posts a year's last payments within a few months of the year's end
- **Discontinued.** 5 places whose sources have nothing newer the site can use (`discontinued` in `pipeline/layers.ts`): `status` calls each stopped or unusable instead of due until the check is old, and `npm run refresh -- status checkbooks` lists them
- **Note.** Read the run's reconciliation lines: the year's total against the portal's own total, against Census, and against the audited financial report where there is one. A year still being posted belongs in the next refresh.
- **Tests.** `tests/checkbooks/*.test.ts`
- **Method.** [docs/checkbooks-method.md](checkbooks-method.md)

### payroll

Payroll.

- **Run.** `npm run refresh -- payroll [--place <place>]`: by hand, because it downloads large files behind crawl delays and visit hours
- **Entry point.** `pipeline/payroll/{folder}/run.ts`
- **Writes.** `data/payroll/*.json`
- **Receipts.** `data/sources/payroll/*.json`, `data/raw-manifests/payroll/*.json`
- **Gaps.** its `payroll` entries in `data/gaps.json`
- **Setting.** `lastYear` in `pipeline/payroll/{folder}/config.ts`: or the year list, once the publisher has the year
- **Due.** 4 months after the next year ends, our allowance because a payroll file usually has a year within a few months of its end
- **Discontinued.** 6 places whose sources have nothing newer the site can use (`discontinued` in `pipeline/layers.ts`): `status` calls each stopped or unusable instead of due until the check is old, and `npm run refresh -- status payroll` lists them
- **Check.** `pipeline/payroll/gaps.ts --check` runs with every refresh
- **Note.** Watch the size budgets in docs/agents/payroll-place.md.
- **Tests.** `tests/payroll/*.test.ts`
- **Method.** [docs/workforce-method.md](workforce-method.md)

### grants

Grants.

- **Run.** `npm run refresh -- grants [--place <place>]`: scheduled monthly
- **Entry point.** `pipeline/grants/run.ts`
- **Writes.** `data/grants/*.json`
- **Receipts.** `data/sources/grants.json`, `data/raw-manifests/grants.json`, `data/raw-manifests/grants-spotcheck.json`
- **Gaps.** its `grants` entries in `data/gaps.json`
- **Setting.** `SUBAWARD_LAST_YEAR` in `pipeline/grants/config.ts`: and SUBAWARD_SETTLED_THROUGH, when a federal year closes
- **Setting.** `csvFiles` in `pipeline/grants/portals.ts`: California's Grants Portal posts one award file a fiscal year: add its address, read from the dataset's page
- **Due.** 12 months after the next year ends, our allowance because primes report a federal year's subawards over the following year
- **By hand.** `npx tsx pipeline/grants/spotcheck.ts`: the subaward spot check; update its table in docs/grants-method.md
- **Note.** Primes report subawards for past years late. Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.
- **Tests.** `tests/grants/*.test.ts`
- **Method.** [docs/grants-method.md](grants-method.md)

### contracts

Contracts and purchasing.

- **Run.** `npm run refresh -- contracts [--place <place>]`: scheduled monthly
- **Entry point.** `pipeline/contracts/run.ts`
- **Writes.** `data/contracts/*.json`
- **Receipts.** `data/sources/contracts.json`, `data/raw-manifests/contracts.json`
- **Gaps.** its `contracts` entries in `data/gaps.json`
- **Setting.** `LA_YEARS` in `pipeline/contracts/la/place.ts`: when Louisiana's Office of State Procurement posts a new year's workbook and annual report; the other datasets' years move with their data
- **Check.** `pipeline/contracts/record.ts --check` runs with every refresh
- **By hand.** `npx tsx pipeline/contracts/record.ts`: after rereading the candidates' robots.txt and terms and updating triage.ts (and its date)
- **Note.** Each run stops unless its sums equal the publisher's totals by year. Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.
- **Needs.** `pdftotext`
- **Tests.** `tests/contracts/*.test.ts`
- **Method.** [docs/contracts-method.md](contracts-method.md)

### capital

Capital budgets.

- **Run.** `npm run refresh -- capital [--place <place>]`: scheduled monthly
- **Entry point.** `pipeline/capital/run.ts`
- **Writes.** `data/capital/*.json`
- **Receipts.** `data/sources/capital.json`, `data/raw-manifests/capital.json`
- **Gaps.** its `capital` entries in `data/gaps.json`
- **Setting.** `resource ids` in `pipeline/capital/ma-boston/place.ts`: Boston posts each spring's plan as a new file
- **Check.** `pipeline/capital/gaps.ts --check` runs with every refresh
- **Note.** The periods move with each dataset (New York City adds each July's adopted budget, San Francisco each summer's two-year budget, San Diego each adopted year), and each period must equal the portal's own sum. Cached answers are reused while their sha256 matches and they are younger than the layer's maxAgeDays; `--fresh` fetches every one again.
- **Needs.** `pdftotext`
- **Tests.** `tests/capital/*.test.ts`
- **Method.** [docs/capital-method.md](capital-method.md)

### tax-breaks

Tax breaks (tax expenditure reports).

- **Run.** `npm run refresh -- tax-breaks [--place <place>]`: scheduled release
- **Entry point.** `pipeline/tax-breaks/run.ts`
- **Writes.** `data/tax-breaks/*.json`
- **Receipts.** `data/sources/tax-breaks.json`, `data/raw-manifests/tax-breaks.json`
- **Gaps.** its `tax_breaks` entries in `data/gaps.json`
- **Setting.** `the report's address` in `pipeline/tax-breaks/{folder}/place.ts`: a new edition has a new address (and new year words); Massachusetts reads a new fy folder of its budget site
- **Due.** 12 months after the next year ends, our allowance because states publish a new edition every year or two
- **Check.** `pipeline/tax-breaks/gaps.ts --check` runs with every refresh
- **Note.** The run stops if a quoted definition is no longer in the report, a column changed, or a line doesn't match the report's printed totals (a new difference in the report's own arithmetic has to be named in the reader).
- **Needs.** `pdftotext`
- **Tests.** `tests/tax-breaks/*.test.ts`
- **Method.** [docs/tax-breaks-method.md](tax-breaks-method.md)

### agencies

Agency crosswalk.

- **Run.** `npm run refresh -- agencies [--place <place>]`: after its inputs
- **Entry point.** `pipeline/agencies/run.ts`
- **Writes.** `data/agencies/*.json`, `docs/agencies-report.md`
- **Note.** A new name needs a person: read docs/agencies-report.md and add aliases to pipeline/agencies/aliases/<id>.json.
- **Tests.** `tests/agencies/*.test.ts`
- **Method.** [docs/agencies-method.md](agencies-method.md)

### anomalies

Census anomaly scan.

- **Run.** `npm run refresh -- anomalies`: after its inputs
- **Entry point.** `pipeline/census/anomalies-run.ts`
- **Writes.** `docs/data-anomalies.md`, `docs/archive/data-anomalies-*.md`
- **By hand.** `npx tsx pipeline/census/anomalies-run.ts --classify`: redrafts tests/anomalies/allowlist.json once every new case has been looked at (needs data/raw)
- **Tests.** `tests/anomalies/*.test.ts`
- **Method.** [docs/census-mapping.md](census-mapping.md)

### fiscal

Fiscal condition (not available).

- **Run.** none: checked only: a person, because there is no usable national source; a person rereads NASBO's terms and Pew's robots.txt
- **Gaps.** its `fiscal` entries in `data/gaps.json`
- **Setting.** `checked` in `data/gaps.json`: the dates of the fiscal entries, once rechecked
- **Due.** when a place was last checked more than 365 days ago
- **Tests.** `tests/fiscal/*.test.ts`
- **Method.** [docs/fiscal-method.md](fiscal-method.md)

### inventory

Source inventory and build queue.

- **Run.** none: checked only: a person, because each place's sources are surveyed by a person or an agent (docs/agents/inventory-place.md)
- **Writes.** `data/inventory/*.json`, `docs/agents/queue.md`
- **Due.** when a place was last checked more than 365 days ago
- **By hand.** `npx tsx scripts/queue.ts`: regenerates docs/agents/queue.md from data/inventory/
- **Tests.** `tests/inventory.test.ts`
- **Method.** [docs/agents/inventory-place.md](agents/inventory-place.md)

<!-- generated: end -->
