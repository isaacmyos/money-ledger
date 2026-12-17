# Changelog

What changed on the site and in the code, newest first, in plain words. Data refreshes are not listed here: each one is a pull request from the scheduled refresh, with its change summary. Corrections to published figures are listed on the site's corrections page.

## December 2026

The first month: the site went from a project brief to 26 datasets for the federal government, the 50 states and DC, and 64 cities.

### What readers can see

- **Every place's finances.** Revenue, spending and debt for each state (Census, 2012 to 2024) and each of 64 cities (the Census 2024 finance survey), with per-resident figures, inflation adjustment, and a receipt for every number. The federal government's budget, deficit and debt come from Treasury's monthly statements.
- **Pages.** Home, states, cities, the federal government, compare, methods, glossary, corrections and about, with tabs on each place (Overview, Revenue, Spending, Debt, Workforce, Federal money, Audit findings, Transparency, Budget and Sources). One header, search and footer on every page.
- **Federal money.** Federal awards by place of performance from USAspending, by year from 2019, with the subawards states and cities passed on.
- **Audits and transparency.** What auditors found (Federal Audit Clearinghouse findings), when each single audit was filed, the latest reports of four states' own auditors, and the transparency evidence for every state. Scores are not published until the criteria are approved.
- **Workforce and pensions.** Public employment and payroll (Census ASPEP, 2012 to 2025), public pensions (Census ASPP), and payroll files by agency and job title for 38 places.
- **Budgets and spending.** Enacted and proposed budgets for about 100 places, budget against spending so far for 10, payments to vendors (checkbooks) for 41, and each place's grants, contracts (9 places), capital plans (7) and tax breaks (7 states), where the government publishes them.
- **Local governments.** Every county, city, town, township, school district and special district Census lists in 45 states, with spending, revenue, debt and employees by year.
- **Agencies.** One page per agency where a place's budget, checkbook and payroll can be matched by name, with a hand-reviewed crosswalk.
- **Ask AI.** A question box on every page whose answers come from the site's own data through tools, with every number checked by code before it is shown.
- **Feedback.** A "Send feedback" form in every page's footer, read by the owner at an unlisted inbox.
- **Missing is never zero.** A figure a government didn't report is shown as not reported, with the reason.

### How it is checked

- Every pipeline's totals must equal the source's own published totals, or the run and its tests fail.
- Two independent reviews recomputed figures from the raw files with their own scripts; findings and fixes are in `docs/review/`.
- Every pull request runs types, lint and format checks, the unit and site tests, the build, and browser tests with accessibility and Content-Security-Policy checks.

### For contributors

- **One refresh command.** Every dataset is declared once in `pipeline/layers.ts`; `npm run refresh` runs any of them, validates what it wrote, runs its checks and tests, and prints what changed. The scheduled workflow and the runbook (`docs/REFRESH.md`) are generated from the same list.
- **One fetch client** (`pipeline/lib/fetch/`) for every download, with the robots.txt check, pacing, receipts and three modes: reuse the cache, fetch again, or work offline.
- **Site and Ask AI registries.** A dataset joins a place's pages through one entry in `site/layers.ts`, and Ask AI gets a tool from one file in `site/ask/tools/`.
- **Test suites.** `npm test` runs the unit tests in about two minutes; the site tests, the raw-file reconciliations and the browser tests have their own commands, and `npm run verify` runs what CI runs.
- **Docs.** A docs index (`docs/README.md`), an architecture map, a data license draft (`DATA-LICENSE.md`), and this changelog.
