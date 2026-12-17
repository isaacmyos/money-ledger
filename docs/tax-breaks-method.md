# Tax breaks: method

Gap 12 of `docs/parity-mn.md`. A state's tax expenditure report estimates the revenue its taxes forgo through each exemption, exclusion, deduction, credit, deferral or special rate. The site shows the latest report of each state it can read, in the report's own terms, on a Tax breaks page under the state's Revenue tab (`/<state>/revenue/tax-breaks/`), in the state's search, and in Ask AI's `get_tax_breaks`.

Built December 17, 2026 for **Minnesota, New York and North Carolina**. Every other state either has a reason in `data/gaps.json` (dataset `tax_breaks`) or hasn't been read yet, and its Revenue tab says which.

## Rules

- **The report's own words.** Each file quotes the report's definition of a tax expenditure, what an estimate measures, and what the report says about adding its estimates (`report.definitions`, `report.totals`). Every quote is checked against the report's text when the pipeline runs: a quote that isn't there stops the run.
- **Nothing is added.** The site never sums estimates: not within a tax, not across a report, not across states. A total appears only where the report prints one (`statedTotals`, allowed only when `report.totals.stated`), beside the report's caveat. Most reports say their estimates can't be added: each is measured alone, all else held equal, and tax breaks interact.
- **No comparison across states.** States define a tax expenditure, the base it departs from, and the years they estimate differently (Minnesota excludes provisions that are budget expenditures; New York includes federal conformity only where it chose to; North Carolina leaves some intermediate-goods exemptions to an appendix without estimates). The pages say so, Ask's instructions say so, and no page or tool sets two states' figures side by side.
- **Missing is never zero.** An estimate the report doesn't give keeps the report's mark (`schema/tax-breaks.ts`): `small` (below the report's floor, which the file states), `na` (no estimate, including figures withheld for taxpayer confidentiality), `none` (not in effect that year, or "no net negative impact"), `incl` (counted in another line). A printed `0.0` is kept as 0.
- **Years in the report's terms.** Each table keeps its own columns: fiscal years (Minnesota, North Carolina; New York's real estate transfer tax), tax years or calendar years (New York's other taxes). A column is `forecast` when the year hadn't ended when the report was published, or the report calls it a forecast.

## Reading and checking each report

| State | Report | Read from | Checks against the report's own printed figures |
| --- | --- | --- | --- |
| Minnesota | 2026 Tax Expenditure Budget: Summary List, revised November 2, 2026 (Department of Revenue), fiscal 2026 to 2029, 333 provisions in 16 taxes | The department's spreadsheet, cell by cell (`pipeline/tax-breaks/mn/place.ts`) | The list prints no totals. Its cells are whole dollars as published; the run checks the column heads, the item numbering of every row and the list's note on `*`. Definitions are quoted from the 2024 Tax Expenditure Budget (see below). |
| New York | Annual Report on New York State Tax Expenditures, Fiscal Year 2027 (Department of Taxation and Finance and Division of the Budget, web edition updated February 17, 2026), 671 lines in 8 tables | The report's own HTML tables, cell by cell (`pipeline/tax-breaks/ny/place.ts`) | 207 printed totals: every cross-article credit's total across the taxes it is claimed under (Table 8) and every printed subtotal of lettered parts (Tables 1 to 7), each year, within $0.1 million per line added. One differs in the report's own arithmetic and is said on the page: Table 8's 2018 total for the Empire State film and commercial credits is $1.4 million less than its lines. |
| North Carolina | Biennial Tax Expenditure Report 2025 (Department of Revenue, January 2026), fiscal 2025-26 and 2026-27, 333 provisions in 15 taxes | The PDF's text (`pdftotext -layout`), chapter by chapter (`pipeline/tax-breaks/nc/place.ts`) | 34 figures of its Table 1: for each tax, the number of tax expenditures and the sum of the estimates of $100,000 and over, both exact; and the totals (332 provisions; $10,504.4 million). Table 1 leaves one provision out of its count, as its Note 1 says; the reader leaves out the same one. |

Where a reading can't be checked it isn't built: a PDF read must carry checks (`schema/tax-breaks.ts` refuses a `pdf` reading without them), and every check must hold within its stated tolerance, or name the report's own difference (`differs`), listed by name in the state's reader so a new difference still stops the run.

**What the checks found that the report itself doesn't reconcile.** North Carolina's Table 1 also counts estimates under $100,000 and unavailable estimates; its classification of "no net negative impact" and "included in item" lines isn't the same from one tax to the next, so those two columns are not used as checks (the counts and sums are, and match exactly). New York's Table 8 has the one difference above.

**Minnesota's 2026 report.** The department's link to the 2026 report (`/media/document/110316`) answered automated requests with an "Unusual Activity Blocked" page, so it wasn't read and nothing was done to get around it. The summary list on the same page (a spreadsheet under `/sites/default/files/`) was served normally and is the source of every figure. The definitions are quoted from the 2024 Tax Expenditure Budget, the latest report that could be read, whose criteria come from the same statute (Minnesota Statutes, section 270C.11); the page says so.

## Triage of the other states (December 17, 2026)

Transparency criterion 16 (`data/transparency/<fips>.json`) records which states publish a report; for most it cites the Volcker Alliance's 2021 data, not the state's own page, so each state's own site was checked where time allowed.

| State | Found | Verdict |
| --- | --- | --- |
| Arizona | Department of Revenue report page | **Refused**: robots.txt disallows ClaudeBot, Claude-Web and anthropic-ai. (The page was fetched once before its robots.txt was read in full; the copy was deleted and nothing was built from it.) Gap entry. |
| Colorado | tax.colorado.gov | **Blocked**: a bot challenge ("Just a moment..."). Gap entry. |
| Michigan | michigan.gov (Treasury) | **Blocked**: every request, robots.txt included, answered 403. Gap entry. |
| South Dakota | Open SD tax expenditures (searchable, fiscal 2022 to 2027) | **Refused**: robots.txt disallows everything for all agents. Gap entry. |
| Washington | Department of Revenue, Tax Exemptions 2024 | **Blocked**: 403 from the site's cache server for every request. Gap entry. |
| Texas | Tax Exemptions and Tax Incidence, January 2025 (Comptroller), PDF with ten tables and printed subtotals and totals | Usable and checkable; **not built yet**: its tables span pages with wrapped names, "Included with" cells across columns and figures to two decimals in some sections, so its reader needs more than this pass had. The best next candidate. |
| Ohio | FY 2026-2027 Tax Expenditure Report (PDF, archives.obm.ohio.gov) | The host didn't answer (no connection) on December 17, 2026. Try again. |
| New Jersey | 2023 report as a data.nj.gov entry (no columns: a file attachment) | Older than the budget's own tax expenditure report; not read further. |
| California, Illinois, Massachusetts, Oregon, Virginia | Report pages not found at the addresses tried (404) | Not read yet; no gap entry. |
| Florida, Pennsylvania | Their revenue sites answered; their reports weren't looked for in this pass | Not read yet. |
| Georgia, New Mexico, South Carolina, Vermont, West Virginia, Wisconsin, Oklahoma | Criterion 16 links to their reports (PDF) | Not read yet. |

## Files and commands

- Schema: `schema/tax-breaks.ts`. Data: `data/tax-breaks/<fips>.json` (Minnesota 83 KB, New York 213 KB, North Carolina 75 KB), receipts `data/sources/tax-breaks.json`, manifest `data/raw-manifests/tax-breaks.json`, raw files `data/raw/tax-breaks/<state>/` (5.3 MB, not committed).
- Built site: the three pages weigh 471 KB (New York 264 KB, Minnesota 112 KB, North Carolina 95 KB); each tax break's search row adds 195 KB to the three states' search indexes before compression (New York's whole index is 74 KB gzipped, under its 150 KB budget); Ask AI's facts for the three states grow by 220 KB.
- Run: `npx tsx pipeline/tax-breaks/run.ts [--offline] [--place <fips>]`. Gaps: `npx tsx pipeline/tax-breaks/gaps.ts [--check]`.
- Site: `site/pages/tax-breaks.ts` (page and the Revenue tab's line), `site/pages/tax-breaks-data.ts`; search rows in `site/pages/place-search.ts` (the page, and each tax break by its row); Ask: `site/ask/tax-breaks-facts.ts`, `site/ask/tax-breaks-tool.ts`.
- Tests: `tests/tax-breaks/` (schema, the readers rebuilt offline from cached raw files, every committed file), `tests/site/tax-breaks.test.ts`, `e2e/tax-breaks.spec.ts`.

## Adding a state

1. Find the state's latest report on its own site; read robots.txt (including any group naming Claude's agents) and the site's terms. A disallow, a bot challenge or terms that need acceptance stop the work: record the reason in `pipeline/tax-breaks/gaps.ts`.
2. Prefer a spreadsheet or the report's own web tables; read a PDF only if its tables come out of `pdftotext -layout` reliably and the report prints totals or subtotals to check them against.
3. Write `pipeline/tax-breaks/<state>/place.ts`: tables in the report's order, its own references and headings, its marks mapped to the schema's, its definitions quoted (checked against the text), and a check for every printed total. Register it in `pipeline/tax-breaks/places.ts`.
4. Run it, then `tests/tax-breaks`, and look at the page.
