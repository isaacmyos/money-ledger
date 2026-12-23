# Every Tax Dollar

[![CI](https://github.com/isaacmyos/money-ledger/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/isaacmyos/money-ledger/actions/workflows/ci.yml)
[![Code license: MIT](https://img.shields.io/badge/code_license-MIT-blue.svg)](LICENSE)

**Live site: [everytaxdollar.vercel.app](https://everytaxdollar.vercel.app)**

Every Tax Dollar is a nonpartisan record of how the federal government, every US state and the largest cities raise and spend public money. Every number links to the official source it came from, with the table, year and retrieval date.

- **Look up a place:** revenue, spending, debt, public employees, pensions, federal awards and audit findings for the federal government, the 50 states and DC, and 64 cities.
- **Follow the money further:** budgets, payments to vendors, payroll by agency and job, grants, contracts, capital plans and tax breaks, wherever a state or city publishes them.
- **Check any figure:** each one has a receipt in [`data/sources/`](data/sources/) naming the file it came from and its SHA-256, and the pipelines' totals must equal the source's own.

![Minnesota's page: spending per resident, what it is made of, and the source for each figure](docs/images/minnesota-overview.jpg)

## Quick start

Requires Node 22 (`.nvmrc`). The budget tests also need `pdftotext` (poppler-utils) and `python3`.

```sh
git clone https://github.com/isaacmyos/money-ledger.git && cd money-ledger
npm ci
npm run build     # the static site, from data/ into dist/ (about a minute)
npm run serve     # dist/ at http://localhost:4173, with the production headers
npm test          # the unit tests (about 2 minutes)
npm run check     # types, lint, format and dead code
```

The data is committed, so nothing needs downloading to build the site or run the tests.

### Tests

- `npm test`: the unit tests (schemas, pipeline logic, components, Ask AI tools). Run them on every change.
- `npm run test:site`: the tests that load all of `data/` and render every page (about 4 GB of memory). Run them when pages or data change.
- `npm run test:raw`: the unit tests plus the reconciliations that re-read raw downloads in `data/raw/`, after a pipeline run. `npm run refresh` runs them for the dataset it refreshed.
- `npm run e2e`: Playwright in Chromium (`npx playwright install chromium` once): pages, keyboard, accessibility (axe) and the Content-Security-Policy.
- `npm run verify`: everything CI runs, on one build. Run it before a pull request.

`npm run test:all` runs the unit and site tests together. Add a path to run one folder: `npm test -- tests/checkbooks`.

## How to refresh data

Every dataset is declared once, in [`pipeline/layers.ts`](pipeline/layers.ts), and one command refreshes any of them:

```sh
npm run refresh -- status            # what is due, and which setting to change
npm run refresh -- capital           # fetch, build, validate, check, test and summarize the change
npm run refresh -- list              # every dataset, its schedule and who runs it
```

The datasets that can run unattended refresh on a schedule, from weekly to yearly (`.github/workflows/refresh.yml`), each run pushing to a `data-refresh` branch for review, never to `main`. The others (checkbooks, payroll, budget books) are refreshed by a maintainer with the same command. The runbook, with every dataset's command and the settings that move each year, is [docs/REFRESH.md](docs/REFRESH.md).

## How to add a place or a dataset

- **A place for an existing dataset:** follow that dataset's guide: [budgets](docs/budgets-adding-a-place.md), [checkbooks](docs/checkbooks-adding-a-state.md), [payroll](docs/agents/payroll-place.md); the method doc for every other dataset is listed in [docs/README.md](docs/README.md).
- **A new dataset:**
  1. a schema in `schema/`, and a pipeline in `pipeline/<dataset>/` that writes validated files and receipts (shared helpers are in `pipeline/lib/`);
  2. an entry in [`pipeline/layers.ts`](pipeline/layers.ts), so `npm run refresh` can run, check and test it;
  3. an entry in [`site/layers.ts`](site/layers.ts) and a page module in `site/pages/`, so a place's pages show it;
  4. if Ask AI should answer from it, one file in [`site/ask/tools/`](site/ask/tools/) and a line in its `index.ts`;
  5. a method doc (`docs/<dataset>-method.md`) with a "Refreshing" section.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) maps the code, and [CONTRIBUTING.md](CONTRIBUTING.md) has the rules every change follows.

## How the numbers are checked

- **Reconciliation.** Pipeline totals must equal the totals the source publishes, to the dollar after unit conversion, or the pipeline run and its tests fail. Raw downloads aren't committed, so CI checks the data against committed extracts of each source's published totals (such as `data/census/published-lines.json`); the tests that re-read the raw files run after each refresh.
- **CI.** Every pull request and push to `main` runs the checks, the unit and site tests, the build and the browser tests ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).
- **Independent review.** A reviewer who did not build the pipeline recomputed figures from the raw files with their own scripts. Findings, evidence and what was fixed are in [`docs/review/`](docs/review/2026-12-review.md); each dataset's spot checks are listed in [docs/README.md](docs/README.md).
- **Missing is never zero.** A figure a government didn't report is shown as not reported. Mistakes are logged on the site's corrections page; changes to the site and code are in [CHANGELOG.md](CHANGELOG.md).

## Sources

All data comes from official sources. Each source's record (address, year, retrieval date, SHA-256 of the file read, and reuse terms) is in [`data/sources/`](data/sources/).

- [Census Bureau, Annual Survey of State and Local Government Finances](https://www.census.gov/programs-surveys/gov-finances.html): state, local and city revenue, spending and debt.
- [Census Bureau, Annual Survey of State Government Finances](https://www.census.gov/programs-surveys/state.html): state-government totals and fiscal-year dates.
- [Census Bureau, Census of Governments](https://www.census.gov/programs-surveys/cog.html): which governments exist in each city.
- [Census Bureau, Population Estimates](https://www.census.gov/programs-surveys/popest.html): residents, for per-person figures.
- [Census Bureau, Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html): state outlines for maps.
- [Census Bureau, Annual Survey of Public Employment & Payroll](https://www.census.gov/programs-surveys/apes.html): public employees and payroll by function.
- [Census Bureau, Annual Survey of Public Pensions](https://www.census.gov/programs-surveys/aspp.html): pension assets, contributions, benefits and funded status.
- [Treasury, Monthly Treasury Statement](https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/): federal revenue and spending.
- [Treasury, Monthly Statement of the Public Debt](https://fiscaldata.treasury.gov/datasets/monthly-statement-public-debt/): federal debt.
- [USAspending.gov](https://www.usaspending.gov/): federal awards by place of performance, and subawards passed on by state and city governments.
- [Federal Audit Clearinghouse](https://app.fac.gov/dissemination/search/): single audits (when they were filed, what auditors found), including those of the organizations each state and city passed federal money to.
- [Bureau of Labor Statistics, CPI](https://www.bls.gov/cpi/): inflation adjustment.
- State auditors' report lists (California State Auditor, Office of the District of Columbia Auditor, Minnesota Office of the Legislative Auditor, Texas State Auditor's Office): the titles, dates, agencies and links of their latest reports.
- [Council of the District of Columbia, D.C. Code](https://code.dccouncil.gov/): how the District's finances are classified.
- Each state's and city's own checkbooks and budget books, budget-against-actual data, payroll files, grant lists, contract lists, tax expenditure reports and capital budgets: listed on each place's Sources tab and in its receipts. Private individuals are never named.
- [The Volcker Alliance, Truth and Integrity in State Budgeting](https://www.volckeralliance.org/): budget-practice indicators, in the transparency findings.

## Bulk data for research and AI

Everything the site publishes, in one versioned download: a tidy table per dataset (one row per figure, in Parquet and gzipped CSV), a DuckDB file with every table and its column comments, `facts.jsonl` (plain-English sentences, one per headline figure, each with its source's title, address and dates), a datasheet with the misuse rules, and a Frictionless `datapackage.json`. Every row carries its receipt (`source_id`, resolved in the sources table) and its source's license; a commercial-safe bundle leaves out the rows under NonCommercial licenses. Sources under a NoDerivatives license (Oklahoma's budget books) are in neither bundle.

- **Download:** the `data-<date>` releases on [GitHub Releases](https://github.com/isaacmyos/money-ledger/releases).
- **Build it yourself:** `npm run export` writes both bundles to `export/` from the committed `data/` folder; the same commit gives the same bytes. [docs/export.md](docs/export.md) says how it is built, checked and released.
- **Before you add anything up,** read the datasheet's misuse rules: never add across datasets, scopes or years; contract values and capital amounts aren't spending; "so far" isn't final; missing means not published, never zero.
- **Cite it** as [CITATION.cff](CITATION.cff) says.

## License

The code is under the [MIT License](LICENSE). The project's own compiled data (the compilation, mappings, crosswalks, receipts and the bulk export) is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The data keeps each source's terms: works of the US government are in the public domain, and the state and city sources that attach a license (some of them attribution, share-alike or noncommercial licenses) are listed in [DATA-LICENSE.md](DATA-LICENSE.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). Found a wrong number? [Open an issue](https://github.com/isaacmyos/money-ledger/issues/new/choose) with the page and the source you compared it with. Security reports: [SECURITY.md](SECURITY.md).
