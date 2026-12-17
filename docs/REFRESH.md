# Yearly refresh runbook

Most monthly and weekly data refreshes itself (`.github/workflows/refresh.yml`, `docs/operations.md`). Once a year, when new releases come out and fiscal years close, someone has to tell the pipelines about the new year. This page says what to change, in what order, how to check the result and what usually breaks.

The rule that governs every step: **a new year must reconcile to the source's own published totals, exactly as the old years do.** If a check fails, find out why; never loosen a tolerance or a band to make a new year pass.

## What refreshes by itself, and what doesn't

| Data | Automatic | What needs a person each year |
| --- | --- | --- |
| Federal (Treasury MTS, public debt) | Monthly; picks up new months and fiscal years | The population vintage (`CENSUS_2025_URL` in `pipeline/federal/config.ts`) when Census publishes a new one |
| Transparency (FAC dates) and audit findings | Weekly | Nothing, unless FAC changes its API |
| Subrecipients' single audits (`data/subrecipients/`) | No | Move `YEARS` in `pipeline/findings/subrecipients/fetch.ts` once a new audit year has filled in (most audits are due nine months after the fiscal year ends), run `NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/subrecipients/run.ts` (with a `FAC_API_KEY`: the DEMO_KEY takes hours), review new names in `docs/findings-subrecipients-report.md` into `aliases.json`, then `npx tsx pipeline/findings/subrecipients/spotcheck.ts` and its table in `docs/findings-method.md` |
| State auditor reports (`data/auditor-reports/`) | No | Rerun `NODE_USE_ENV_PROXY=1 npx tsx pipeline/auditor-reports/run.ts` (delete `data/raw/auditor-reports/` first: the lists change as reports come out); reread each office's robots.txt and terms, update `pipeline/auditor-reports/offices.ts`, and run `npx tsx pipeline/auditor-reports/record.ts` |
| Federal awards (USAspending) | Monthly, for one fiscal year | Move `FISCAL_YEAR` and `PERIOD` in `pipeline/flows/config.ts` once the next year's submissions are certified and its population estimate exists (the comment there explains the timing) |
| Federal awards by year (`data/flows/trend.json`) | Monthly, with the year above: every year from `TREND_FIRST_YEAR` (2019) to `FISCAL_YEAR` is rewritten from USAspending, and `FISCAL_YEAR + 1` is the marked "still being reported" year | Nothing beyond moving `FISCAL_YEAR`: the trend then gains a settled year and a new open one. Rerun `npx tsx pipeline/flows/trend-spotcheck.ts` and read the new rows of `docs/flows-spotchecks.md`, section 6 |
| Fiscal condition (General Fund and rainy-day fund balances) | No: no usable national source (`docs/fiscal-method.md`) | Reread NASBO's terms and Pew's robots.txt and home page; update `docs/fiscal-method.md` and the `checked` dates of the `fiscal` entries in `data/gaps.json` |
| Prices (CPI-U) | Paused (`REFRESH_PAUSED`, `docs/operations.md`) | Resume only through an allowed source |
| Census state and local finances, cities | Quarterly run, but only for the years listed | Add the new survey year to `pipeline/census/years.ts` (and `FINANCE_YEARS` in `pipeline/cities/config.ts`) |
| Workforce (Census employment and payroll) | No | `LAST_YEAR` in `pipeline/workforce/config.ts` |
| Pensions | No | `LATEST_YEAR` in `pipeline/pensions/sources.ts` |
| Population estimates | No | The vintage URLs and year lists in `pipeline/census/years.ts`, `pipeline/cities/config.ts` and `pipeline/federal/config.ts` (three places; keep them in step) |
| Grants (`data/grants/`) | No | After the checkbooks and flows steps: `SUBAWARD_LAST_YEAR` and `SUBAWARD_SETTLED_THROUGH` in `pipeline/grants/config.ts`, a grant dataset's `firstYear` if its window moves, then `NODE_USE_ENV_PROXY=1 npx tsx pipeline/grants/run.ts` and `npx tsx pipeline/grants/spotcheck.ts` (`docs/grants-method.md`) |
| Contracts and purchasing (`data/contracts/`, 9 places) | No | Delete `data/raw/contracts/<place>/` (the cached queries; a cached answer is reused while its sha256 matches). Louisiana: when the Office of State Procurement posts a new year's source data workbook and annual report, add the year to `LA_YEARS` in `pipeline/contracts/louisiana/place.ts` (the run stops unless the workbook equals the report's Overview). Then run `NODE_USE_ENV_PROXY=1 npx tsx pipeline/contracts/run.ts`: the years move with each dataset's own date, and each run stops unless its sums equal the publisher's totals by year. Then reread the candidates' robots.txt and terms, update `pipeline/contracts/triage.ts` (and its date) and run `npx tsx pipeline/contracts/record.ts` (`docs/contracts-method.md`) |
| Checkbooks (41 places) | No | `lastYear` (the latest complete fiscal year) in each `pipeline/checkbooks/<place>/config.ts` |
| Payroll (about 40 places) | No | `lastYear` (or the year list) in each `pipeline/payroll/<place>/config.ts` |
| Budgets (about 100 places) | No | A new cycle in each place file: the proposed book when it is released, the adopted book after passage |
| Budget and spending so far (9 places, `data/budgets/<id>/execution.json`) | No | Delete `data/raw/budgets/<id>/execution/` (the cached queries), add the new fiscal year to the place's `YEARS` in `pipeline/budgets/<place>/execution.ts` when its dataset has it (Austin's dataset moves to the next year on its own: change `FY` and `QUARTER`; Boston's dataset holds one adopted year, whose column name and quoted description change each year: change `FY` and the definition; Nashville's layer adds a column once a year; Delaware's adds a year each July), move a comparison year when a newer annual report is out, then `NODE_USE_ENV_PROXY=1 npx tsx pipeline/budgets/run-execution.ts` and the method doc's "Second figures" table |

## Before you start

1. Work on a branch in a clean checkout: `git worktree add ../ml-refresh main`, then `npm ci` there.
2. Install the system tools the pipelines need: `pdftotext` (poppler-utils), `python3` and `pip install pdfplumber`.
3. Behind an HTTPS proxy, prefix network runs with `NODE_USE_ENV_PROXY=1`. Set `FAC_API_KEY` if you have one (the public `DEMO_KEY` allows about ten requests an hour).
4. Run `npm run check && npm test && npm run build` once before changing anything, so you know the starting point is green.

## Order

Earlier steps feed later ones: per-person figures need population, city records need the Census year, and checkbook and payroll reconciliations compare against Census and workforce figures.

1. **Population.** When Census publishes a new vintage (each spring for states, early summer for cities), update the URLs and year lists named above, then rerun the pipelines that use them (steps 2 and 3, and `npm run pipeline:federal`).
2. **Census finances.** Census publishes state and local finances about two years after each fiscal year. Add the survey year to `pipeline/census/years.ts` (its Individual Unit File zip; from 2022 on the published totals come from the GS00LOCALFIN bulk table). Run `npm run pipeline:census`, then `npm run pipeline:cities`. Census revises recent years when it adds one: revised records get a "Census revised this figure" note automatically (`docs/census-mapping.md`, "Revisions").
3. **Workforce and pensions.** Bump `LAST_YEAR` / `LATEST_YEAR`, then `npm run pipeline:workforce` and `npm run pipeline:pensions`. Both fail unless the new year equals Census's published tables.
4. **Federal awards.** When the comment in `pipeline/flows/config.ts` says the next fiscal year is ready, move `FISCAL_YEAR` and `PERIOD`, then `npm run pipeline:flows`. The same run rewrites the trend (`data/flows/trend.json`): it refuses to write unless the new `FISCAL_YEAR` column equals the year's state files to the dollar and its city files within a dollar. Then run `npx tsx pipeline/flows/trend-spotcheck.ts`, which compares every year's national total and three states with USAspending's Spending over Time and rewrites section 6 of `docs/flows-spotchecks.md`; any row off by more than a dollar needs an explanation there before merging. A local cache keeps old responses (`data/raw/flows/`); delete it, or let the scheduled refresh run, to pick up agencies' late corrections to past years.
5. **Checkbooks.** For each place whose fiscal year has closed (the year each `config.ts` names; most end June 30 or September 30), bump `lastYear` and run `npx tsx pipeline/checkbooks/<place>/run.ts`. Read the run's reconciliation lines: the year's total against the portal's own total, against Census, and against the audited financial report where the place has one. A year that is still being posted belongs in the next refresh.
6. **Payroll.** Same pattern: bump the year in `pipeline/payroll/<place>/config.ts`, run `npx tsx pipeline/payroll/<place>/run.ts`. Watch the size budgets in `docs/agents/payroll-place.md`.
7. **Grants.** After checkbooks (their runs rewrite `data/checkbooks/grants/`) and federal awards (the city UEIs come from `data/flows/`): move the subaward years in `pipeline/grants/config.ts` when a federal year closes, run `NODE_USE_ENV_PROXY=1 npx tsx pipeline/grants/run.ts`, then `npx tsx pipeline/grants/spotcheck.ts` and update the spot-check table in `docs/grants-method.md`. Delete `data/raw/grants/` first to pick up primes' late subaward reports for past years.
8. **Budgets.** Budgets come out on each government's own calendar, not once a year for everyone. When a place releases a proposed or adopted book, add the document and the cycle to its place file (`docs/budgets-adding-a-place.md`, "Write the place file") and run `npm run pipeline:budgets -- --place <id>`. `docs/agents/budget-place.md` is the step-by-step version. Budget and spending so far runs after the budget books and the checkbooks (its comparisons read both): delete each place's `data/raw/budgets/<id>/execution/`, run `NODE_USE_ENV_PROXY=1 npx tsx pipeline/budgets/run-execution.ts`, and read each comparison line it prints; a difference that grows needs a reason in the place's spec before merging (`docs/budgets-method.md`, "Budget and spending so far"). The as-of dates and "in progress" marks come from the data, so a refresh moves them by itself.
9. **Audits.** Subrecipients and state auditor reports, as in the table above (`docs/findings-method.md`, "Subrecipients" and "State auditor reports").
10. **Regenerate derived files and docs.** `npx tsx pipeline/census/anomalies-run.ts` (then review `tests/anomalies/allowlist.json`), `npx tsx scripts/queue.ts`, and the spot checks for any dataset whose method changed (`docs/*-spotchecks.md`).

Each pipeline is idempotent: rerunning with `--offline` rebuilds from the cached files, and an output is rewritten only when its content changes. So after the first online run, iterate with `--offline`.

## How to verify

1. `npm run check`, then the full tests with the raw files present: `npx vitest run --pool=forks --maxWorkers=1`. With `data/raw/` in place the reconciliation tests that CI skips also run.
2. `npm run build` and `npm run e2e`.
3. Read `git diff --stat -- data/`. Expect new years added and a handful of revised records; a rewrite of many old years means a source changed format or the pipeline read the wrong vintage.
4. Open three pages in the built site (one state, one city, the federal page) and compare one new figure on each with the source document by hand.
5. Say what changed in the pull request: new years, revised records and anything readers would notice. The Corrections page (`corrections()` in `site/pages/info.ts`) has no log yet; it says corrections will be listed from launch, so once the site is launched, add the update there too.
6. Open a pull request. CI runs everything again, including the browser tests.

## What usually breaks

- **The source moved or renamed a file.** New years often live at a new URL pattern, or a column is renamed (Census's state codes changed scheme in 2017; Minnesota's payroll columns changed in 2016). Fix the config or reader; keep the old years reading as before, with a test for each.
- **A bot block or a new robots.txt rule.** A 403 from CloudFront, Akamai or Cloudflare, or a challenge page, stops the run by design. Never route around it: record it in `data/inventory/<id>.json` and, for readers, in `data/gaps.json`.
- **Reconciliation bands.** Checkbook and payroll runs compare each year with Census and with audited reports within a band. A new year outside the band is a finding to explain (a one-off transfer, a reorganization), recorded with the explanation the config already supports, never a wider band.
- **Census revisions.** Adding a year can change the last two or three years. The notes are automatic, but read the diff: a revision larger than a few percent deserves a line in `docs/data-anomalies.md`.
- **Fresh checkouts re-fetch everything.** A checkout without `data/raw/` downloads every file again. Manifests must replace an entry, never add a second one for the same file (`upsertEntry` in `pipeline/lib/manifest.ts`; `tests/manifest.test.ts` checks the committed manifests).
- **Size budgets.** Payee ledgers and payroll files have size limits (`docs/agents/payroll-place.md`, `pipeline/checkbooks/lib/ledger.ts`); a new year can push a large place over. The build also fails past 50 KB of JavaScript per page or 8 s of build time.
- **Formatting.** Regenerated JSON must pass `prettier --check`; pipelines write through `writeJsonIfChanged`, which formats it, so a failure here usually means a file was written another way.
- **Rate limits and outages.** FAC's `DEMO_KEY` allows about ten requests an hour; USAspending and Census occasionally time out. Rerun later; cached files are reused.
