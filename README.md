# Every Tax Dollar

[![CI](https://github.com/isaacmyos/money-ledger/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/isaacmyos/money-ledger/actions/workflows/ci.yml)

Every Tax Dollar is a nonpartisan record of how the federal government, every US state and the largest cities raise and spend public money. Every number links to the official source it came from, with the table, year and retrieval date.

![Minnesota's page: spending per resident, what it is made of, and the source for each figure](docs/screenshots/pages/minnesota-1280-top.png)

## Sources

All data comes from official sources. Each source's record (URL, year, retrieval date, SHA-256 of the file we read, and reuse terms) is in [`data/sources/`](data/sources/).

| Source                                                                                                                                    | What we use it for                                                                                                                                                                                                                    | Terms                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Census Bureau, Annual Survey of State and Local Government Finances](https://www.census.gov/programs-surveys/gov-finances.html)          | State, local and city revenue, spending and debt                                                                                                                                                                                      | Public domain                                                                                                                                                          |
| [Census Bureau, Annual Survey of State Government Finances](https://www.census.gov/programs-surveys/state.html)                           | State-government totals and fiscal-year dates                                                                                                                                                                                         | Public domain                                                                                                                                                          |
| [Census Bureau, Census of Governments](https://www.census.gov/programs-surveys/cog.html)                                                  | Which governments exist in each city                                                                                                                                                                                                  | Public domain                                                                                                                                                          |
| [Census Bureau, Population Estimates](https://www.census.gov/programs-surveys/popest.html)                                                | Residents, for per-person figures                                                                                                                                                                                                     | Public domain                                                                                                                                                          |
| [Census Bureau, Cartographic Boundary Files](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) | State outlines for maps                                                                                                                                                                                                               | Public domain                                                                                                                                                          |
| [Census Bureau, Annual Survey of Public Employment & Payroll](https://www.census.gov/programs-surveys/apes.html)                          | Public employees and payroll by function                                                                                                                                                                                              | Public domain                                                                                                                                                          |
| [Census Bureau, Annual Survey of Public Pensions](https://www.census.gov/programs-surveys/aspp.html)                                      | Pension assets, contributions, benefits and funded status                                                                                                                                                                             | Public domain                                                                                                                                                          |
| [Treasury, Monthly Treasury Statement](https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/)                              | Federal revenue and spending                                                                                                                                                                                                          | Public domain                                                                                                                                                          |
| [Treasury, Monthly Statement of the Public Debt](https://fiscaldata.treasury.gov/datasets/monthly-statement-public-debt/)                 | Federal debt                                                                                                                                                                                                                          | Public domain                                                                                                                                                          |
| [USAspending.gov](https://www.usaspending.gov/)                                                                                           | Federal awards by place of performance                                                                                                                                                                                                | Public domain                                                                                                                                                          |
| [Federal Audit Clearinghouse](https://app.fac.gov/dissemination/search/)                                                                  | Single audits: when they were filed, and what auditors found                                                                                                                                                                          | Public domain                                                                                                                                                          |
| [Bureau of Labor Statistics, CPI](https://www.bls.gov/cpi/)                                                                               | Inflation adjustment                                                                                                                                                                                                                  | Public domain                                                                                                                                                          |
| [Council of the District of Columbia, D.C. Code](https://code.dccouncil.gov/)                                                             | How the District's finances are classified                                                                                                                                                                                            | Public domain (government edict, as recorded in the source)                                                                                                            |
| Each state's and city's own checkbooks and budget books, and payroll files                                                                | Payments by agency, category and payee; enacted and proposed budgets; employees and pay by agency and job title (listed per place on its Sources tab, and in `data/sources/checkbooks-*.json`, `budgets-*.json` and `payroll-*.json`) | Public records of each government; a few carry their own license (see [data/checkbooks/LICENSES.md](data/checkbooks/LICENSES.md)); private individuals are never named |
| [The Volcker Alliance, Truth and Integrity in State Budgeting](https://www.volckeralliance.org/)                                          | Budget-practice indicators, in the transparency findings                                                                                                                                                                              | Not a US government work: cited with attribution, results restated in our own words                                                                                    |

## How the numbers are checked

- **Reconciliation tests.** Pipeline totals must equal the totals the source publishes, to the dollar after unit conversion, or the pipeline run and the tests fail. Raw downloads aren't committed, so CI checks the data against committed extracts of each source's published totals (such as `data/census/published-lines.json`). The tests that re-read the raw files (`tests/*/reconciliation.test.ts` and a few others) run only where `data/raw/` exists: locally after a pipeline run, and in every scheduled refresh. Plain CI skips them.
- **CI.** Every pull request and push to main runs `npm run check`, `npm test`, `npm run build` and `npm run e2e` (`.github/workflows/ci.yml`). The scheduled refresh runs the pipelines, then check, test (with the raw files) and build, and pushes to a `data-refresh` branch for review, never to main ([`docs/operations.md`](docs/operations.md)).
- **Independent review.** A reviewer who did not build the pipeline recomputed figures from the raw files with their own scripts. Findings, evidence and what was fixed are in [`docs/review/`](docs/review/2026-12-review.md); spot checks for each dataset are in `docs/*-spotchecks.md`.
- **Missing is never zero.** A figure a government didn't report is shown as not reported. Mistakes are logged on the site's corrections page.

## Run it

Requires Node 22, plus `pdftotext` (poppler-utils) and `python3` for the budget tests. The budget pipelines also need pdfplumber (`pip install pdfplumber`).

```sh
npm ci            # install
npm run build     # build the static site into dist/
npm test          # unit and reconciliation tests (low memory: npx vitest run --pool=forks --maxWorkers=1)
npm run check     # types, lint, format
npm run e2e       # Playwright: accessibility, keyboard, CSP (uses /usr/bin/google-chrome locally)
```

Serve `dist/` with any static file server. Link-preview images are drawn at build time and cached in `node_modules/.cache/`. Set `SITE_URL` to build for another domain.

To refresh data, run `npm run pipeline:<name>` for the national datasets (`census`, `cities`, `workforce`, `pensions`, `federal`, `flows`, `prices`, `geo`, `transparency`, `findings`), or a place's own pipeline for budgets, checkbooks and payroll; what each reads and writes is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#pipelines). A scheduled workflow refreshes the monthly and weekly sources ([`docs/operations.md`](docs/operations.md)); the yearly steps, in order, are in [`docs/REFRESH.md`](docs/REFRESH.md).

## Layout

| Folder           | Holds                                                                |
| ---------------- | -------------------------------------------------------------------- |
| `pipeline/`      | Downloaders and converters, one folder per source (and per place)    |
| `data/`          | Validated JSON the site reads, and raw-file manifests with checksums |
| `schema/`        | Types and validation: the contract between pipeline and site         |
| `site/`          | The static build, page templates and the design system (`site/ui/`)  |
| `api/`           | The Ask AI function on Vercel (the code is in `site/ask/`)           |
| `tests/`, `e2e/` | Unit, reconciliation, page and browser tests                         |
| `docs/`          | Project goals, architecture, methods, spot checks and reviews        |
| `scripts/`       | Repository chores, such as the per-place build queue                 |
| `.github/`       | CI, the scheduled data refresh, Dependabot and issue templates       |

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), [docs/PROJECT.md](docs/PROJECT.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first; the last has a map of where to start for each kind of change. Found a wrong number? Open an issue with the page and the source you compared it with. Security reports: [SECURITY.md](SECURITY.md).

## License

Code: MIT, see [LICENSE](LICENSE). Data: works of the US government are in the public domain, and the sources above record their terms. The exceptions are the Volcker Alliance report (copyrighted by its publisher; we cite it and restate results in our own words) and the D.C. Code (recorded as public domain as a government edict; check the Council's terms before reusing it). The Inter typeface in `site/seo/fonts/`, used only to draw link-preview images, is under the SIL Open Font License 1.1 (see `OFL.txt` there).
