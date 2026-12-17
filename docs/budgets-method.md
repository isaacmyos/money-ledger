# Budgets: method

What a government proposed and adopted for a fiscal year, read from its own budget book, with a receipt for every number. This is the shared framework behind the budget pages; the recipe for adding a place is [budgets-adding-a-place.md](budgets-adding-a-place.md).

Budget figures are plans. They are not what was spent (Census and the audited reports record that), and they are never added to or divided by the Census figures elsewhere on the site.

## Files

| Path | What it holds |
| --- | --- |
| `schema/budgets.ts` | Types and runtime validation (the contract) |
| `pipeline/budgets/run.ts` | The runner: `npx tsx pipeline/budgets/run.ts [--place <placeId>] [--offline]` |
| `pipeline/budgets/lib/` | Shared code: download (`fetch.ts`), PDF text (`pdf.ts`, `pdf_numbers.py`), layout tables (`layout.ts`), names (`normalize.ts`), tables and receipts (`build.ts`), checks (`checks.ts`), assembly (`assemble.ts`), Census cross-check (`census.ts`) |
| `pipeline/budgets/<folder>/<placeId>.ts` | One file per place: its documents and which page and table holds which figure. Registered in `places.ts` |
| `data/budgets/<placeId>/<cycle>.json` | One budget cycle (`fy2027`, or `fy2026-2027` for a biennium) |
| `data/budgets/<placeId>/census-crosscheck.json` | Adopted all-funds budget against Census general expenditure, or why that comparison cannot be made |
| `data/raw/budgets/<placeId>/` | The downloaded books (not committed) |
| `data/raw-manifests/budgets/<placeId>.json` | URL, sha256, bytes and retrieval date of each downloaded file |
| `data/sources/budgets/<placeId>.json` | One `Source` per document, merged by the site build with every other pipeline's sources |
| `tests/budgets/` | Unit tests, data tests (CI), re-extraction from the raw books (local), the Minneapolis port check (local) |

## The record

A **cycle file** is one government's decision about one budget: the documents read, the dated steps (events), one or more **snapshots**, the checks that passed, and notes.

A **snapshot** is the budget for one fiscal year at one stage:

- `stage`: `proposed` (the executive's budget before the legislature acts: proposed, recommended, preliminary, requested, tentative, governor's budget) or `adopted` (what the legislature passed: adopted, approved, enacted, appropriated).
- `stageLabel`: the book's own name for the version ("City Manager's Preliminary Budget", "Mayor's Recommended Budget"). A cycle may hold two proposed versions (El Paso's preliminary budget in May and the proposed budget filed in July); their ids differ.
- `role`: `budget_year` (the year the book proposes or adopts), `biennium_year` (one year of a two-year appropriation), `planned_out_year` (a later year shown as a plan, not appropriated, such as Minneapolis's 2028), or `prior_year_restated` (an earlier year's adopted figures as the next book restates them, used only when that year's own book cannot be read, with a note saying so).
- `columnLabel`: the header of the column the figures come from, exactly as printed.
- `totals`: headline figures, each with a `measure` (`spending`, `revenue`, `positions`, `authorized_positions`), a `scope` (`all_funds`, `general_fund`, `non_general_fund`) and a **basis**.
- `tables`: printed tables, each split by one `dimension` (`department`, `fund`, `source`, `category`) with the book's stated total.

**Positions and authorized positions.** `positions` counts full-time-equivalent positions (to the hundredth). `authorized_positions`, labeled "Authorized positions (cap)" (`MEASURE_LABELS`), is a legal ceiling the budget sets, such as Massachusetts's FTE cap: it is its own measure, never added to or compared with `positions`, and the site must not show it as actual FTE.

Each table **line** keeps the normalized name and key and the label exactly as printed (`original`).

### Basis

"All funds" means different things in different books. Each total and table carries a plain-English `basis` and a short `basisKey`. Totals and tables with the same measure, scope and `basisKey` must agree; figures on different bases are never compared or added. Common differences:

- **Transfers between funds** are counted twice in most all-funds totals (once in the fund that transfers, once in the fund that spends). The basis says so.
- **The general fund** usually includes its transfers out. Minneapolis prints both ($753.1 million with transfers, $738.2 million without, for 2027 recommended); the record uses the figure its tables print and says which.
- **Component units and independent boards** (parks boards, housing authorities) are in some all-funds totals and not others.
- **Capital** is often appropriated outside the annual budget (El Paso's Capital Improvement Plan) or only in part.

### Receipts

Every number has a receipt:

| Field | Meaning |
| --- | --- |
| `doc` | A document in the cycle file's `documents`, which holds its URL, sha256, bytes, retrieval date, page count and source id |
| `page` | The 1-based page index in the PDF (what a PDF viewer shows and what `pdftotext -f` takes); null for JSON and HTML |
| `pageLabel` | How a reader finds the page: "printed page 151", "slide 18", or "ClearGov book page 1133398" |
| `table` | The table's title as printed |
| `row`, `column` | Row label and column header as printed |
| `derived` | Only for a figure the book does not print: the method, and the cites of every input |

Printed page numbers (folios) often differ from PDF page indexes: El Paso's FY 2023 book runs three ahead (PDF page 123 is printed page 120). Both are recorded.

A **derived** figure is used only where the book prints the parts. El Paso's proposed budget as filed is not published as a separate book; its totals are printed in Schedule A of the adopted book ("Beginning Proposed All Funds Revenues/Expenditures"), and each department's proposed figure is the adopted figure minus the change Schedule A lists for it. The derived receipt cites both.

Events (proposal released or filed, notice published, hearings, committee reports, floor votes, adoption, start of the fiscal year) carry a short quote from the cited page, which the pipeline confirms is on that page before writing. `status` is `held` only when the source says it happened; a date announced ahead is `scheduled`. Use `hearing` for a public hearing, `committee_report` where a committee reports the budget bill to its chamber (Ways and Means, Appropriations, Finance) and `floor_vote` where a chamber votes on it; `adopted` is final passage. A budget moves between chambers, so the three legislative kinds may fall in any order among themselves.

### Names

`normalize.ts` only tidies spelling: labels printed in capitals are title-cased ("PARKS & RECREATION" becomes "Parks and Recreation"), "&" becomes "and", spacing is collapsed, acronyms (CDBG, HUD, SIF and a few others) stay capitals, and mixed-case labels keep their case. The key is the lowercased name with punctuation removed ("Mayor's Office" is `mayors-office`). Any rename that needs judgment (one agency printed two ways) goes in the place file's alias table, never in the shared code.

A row printing a dash or zero in the chosen column is left out (the department has no budget that year); it changes no sum.

### Money and precision

Whole dollars, as the book prints them. Tables printed in thousands or millions are converted with the unit stated in the table header, and the table's `precision` records the printed unit (1000 for thousands), so rounding checks scale. ClearGov stores figures to the cent or finer and its books print whole dollars; figures are rounded the same way. Positions are FTE to hundredths (`precision` 0.01).

## Checks

Every check runs before a cycle is written. **Any failure blocks the place**: the runner prints `BLOCKED <placeId> <cycle>` with every problem and writes nothing for that place (the download manifest is kept). The checks passed are recorded in the cycle file's `checks`, and `tests/budgets/data.test.ts` runs them again on the committed files.

1. **Lines add up** (`sum-*`): each table's lines sum to its printed total, within the book's rounding (half the printed unit per figure, lines plus total).
2. **Totals agree** (`total-*`): each table's total equals the snapshot total with the same measure, scope and basis, within one printed unit. Every table must have such a total.
3. **General fund within all funds** (`general-within-all-*`): for each measure, every general-fund total is at most every all-funds total.
4. **General plus other equals all** (`general-plus-other-*`): where a book prints general, other and all funds, the first two add to the third (within $1).
5. **Stage labels** (`stage-*`): the snapshot's column names its stage and not the other. Every printed figure comes from a column that names the snapshot's stage; where the column names no stage (a fund name, "FY 2027 Budgeted"), the document's title must. No figure may come from an actual, estimate, amended, revised, outlook, projected or year-to-date column. A derived figure's method must name the stage.
6. **Proposed and adopted are distinct** (`proposed-adopted-distinct`): no printed figure is used as both a proposed and an adopted figure for the same year.
7. **Units and names** (`units-*`): money is whole dollars; no two lines of a table normalize to the same key.
8. **Timeline order** (`timeline-order`): proposal, notice, the legislative steps (hearings, committee reports, floor votes) and adoption run in that order.
9. **Second reading** (`second-reading`): every figure read with `pdftotext -layout` is also among the numbers pdfplumber reads on the same page (`pdf_numbers.py`, which also closes the digit gaps spreadsheet exports leave, such as "2 23,849,039"). Runs when pdfplumber is installed (`pip install --break-system-packages pdfplumber`). Tables printed sideways on a portrait page (characters not upright, as in North Carolina's Tables 3 and 5) come out of pdfplumber with every line reversed; where a page has such characters, `pdf_numbers.py` reads their lines a second time, reversed, besides the page's own text, so their figures are confirmed too. A page of upright text is read exactly as before.

### The second reading and its fingerprint

The second reading opens every cited PDF page, which is slow for a large book (Virginia's acts run to 2,000 pages). A place may set `secondReadingFingerprint: true` in its spec. The pipeline (`run.ts`) then reads the pages once, always, and when every figure is confirmed stores on the `second-reading` check a `fingerprint`: the sha256 of every PDF figure as `<document sha256>|<page>|<amount>`, sorted (`lib/fingerprint.ts`; derived figures are not read and so not in it). A fingerprint says exactly which figures from which bytes pdfplumber confirmed.

- `tests/budgets/data.test.ts` recomputes the fingerprint from the committed data alone, in milliseconds: a changed figure, page or document breaks it.
- `tests/budgets/raw.test.ts` rebuilds the place from its cached books and, where the rebuilt figures hash to the committed fingerprint, does not read the pages again.
- `tests/budgets/raw-slow.test.ts` reads every page again with pdfplumber and requires the same fingerprint. It is **skipped by default**; run it with `BUDGETS_FULL_REREAD=1 npx vitest run tests/budgets/raw-slow.test.ts` (it needs the cached books, `pdftotext` and pdfplumber, and takes minutes per place), for example before a release or after changing `pdf_numbers.py`.

A place that does not set the flag is unchanged: no fingerprint is stored and `raw.test.ts` reads its pages each time.
10. **Quotes**: each event's quote is on its cited page.

Parsers check their own inputs too: a table row with the wrong number of figures, a missing header or total row, or a schedule whose rows do not add to its printed total stops the place.

## Census cross-check

`census-crosscheck.json` compares an adopted all-funds budget with Census general expenditure (`data/places/<placeId>.json`) for the same fiscal year. It is a check of scale, never a reconciliation, and it never blocks a place. The two differ by design:

- **Plan versus spending**: the budget is set before the year; Census counts what was spent.
- **Transfers and internal service funds**: budgets count transfers between funds twice and budget internal billing (self-insurance, fleet, IT charges) again in the paying funds; Census counts each dollar once.
- **Utilities, transit, liquor stores and insurance trusts** are outside Census general expenditure and inside most all-funds budgets.
- **Capital** appropriated outside the annual budget, or from bonds and grants of earlier years, is in Census's spending and not the year's budget.
- **Component units** may be in one and not the other.

Each comparison lists the differences that apply to that place.

| Place | Year | Adopted all-funds budget | Census general expenditure | Ratio |
| --- | --- | --- | --- | --- |
| El Paso | FY 2023 (Sep 2022 to Aug 2023) | $1,171,086,079 | $1,207,844,000 | 0.970 |
| Minneapolis | none | | | |

Minneapolis has no comparison: Census's latest year is 2023, and the City's adopted books for 2022 to 2025 are on lims.minneapolismn.gov, which refuses requests from this workspace (HTTP 403).

## Fiscal years, multi-year books and biennial budgets

- **Fiscal year labels.** A fiscal year is named for the calendar year it ends in, as everywhere on the site: El Paso's FY 2027 is September 1, 2026 to August 31, 2027. Books that write "FY 2026-27" or "2026-2027" mean the year ending in 2027. `cycleLabel` spells out the dates; `fiscalYearStartMonth` is the first month.
- **Multi-year books.** A book's columns usually run actuals, the current year's adopted, the budget year and sometimes later years. Only the budget year's column is the book's proposal or adoption. Later years are `planned_out_year` snapshots when the book presents them as a plan (Minneapolis's "FY 2028 Planned Budget"); outlooks and forecasts are not recorded. The current year's "adopted" column in next year's book is used only as `prior_year_restated`, when that year's own adopted book cannot be read, because books restate prior years for reorganizations.
- **Biennial budgets.** Where a legislature appropriates two years at once (many states), the cycle is `fy2026-2027`, `cadence` is `biennial`, and each year is its own snapshot with role `biennium_year`. Never add the two years into one snapshot: a biennial total is the sum of two snapshots, computed at display.
- **Two-year totals.** Where the book appropriates a table for the biennium as a whole (Washington's accounts other than the General Fund-State, each section's TOTAL APPROPRIATION), a cycle may carry an optional `biennium`: `{ label: "2025-27", snapshots: [...] }`, snapshots with the same totals, tables, stage and notes as a year's but **no fiscal year and no role**. The label is the cycle's two years as the state names them (`fy2026-2027` is "2025-27"); the schema refuses a biennium on an annual cycle, a label that is not the cycle's, a snapshot id repeated among the cycle's snapshots, and positions (a two-year table records money). Its figures are never split into fiscal years, halved or added to a year's; the site shows them as two-year figures. The same checks run on them (sums, totals, stage labels, whole dollars, the second reading), and the two-year all-funds total must be at least the years' General Fund added together (`biennium-covers-years-*`).
- **Biennium-only cycles.** Where a state appropriates only for the biennium as a whole and prints no fiscal-year figure at all (Wyoming; North Dakota and Oregon read the same way), the cycle has no fiscal-year snapshots: `snapshots` is empty and every figure is in `biennium`. The schema allows an empty `snapshots` only in a `biennial` cycle whose biennium has at least one stage with a spending total; every other cycle still needs a fiscal-year snapshot. Nothing is halved, split or assigned to a year. The checks record `biennium-only` on such a cycle (each of its stages has a spending total), and `proposed-adopted-distinct` covers the biennium's proposed and adopted figures too. The Census cross-check, which is per fiscal year, is never made for such a cycle: a place whose every cycle is biennium-only records why in `unavailable`. On the site the Budget tab shows the biennium's proposed and adopted figures as two-year totals ("2025–27 biennium, two-year total") and says the state budgets two years at a time and prints no single-year figure; the Overview's budget card, which needs a fiscal-year figure, is left out.
- **Annual budgets in two-year books.** Minneapolis recommends two years but adopts one; its cycle is annual, and the second year is a `planned_out_year`.

## Pilots

### Minneapolis (2743000)

Ported from the Minneapolis ledger (`source/scripts/build_data.py`), which read the 2027-28 Mayor's Recommended Budget from ClearGov's dynamic tables. Those tables are read here from ClearGov's public API (`gw.cleargov.com/api/cleardocs/26434/pages/<page>/...`), the data behind the book's pages, so each figure has a URL and sha256. `tests/budgets/mn-minneapolis-port.test.ts` confirms every figure equals the table the ledger saved, and that the API still serves the same tables.

| Table | ClearGov page | Used for |
| --- | --- | --- |
| Schedule 3, expenditures by department, all funds | 1133398 | All-funds spending by department and total |
| Schedule 3, General Fund | 1133399 | General fund by department |
| Schedule 3, six other fund types | 1138141, 1138136, 1138138, 1138121, 1138134, 1138124 | Spending by fund (each page's total) |
| Schedule 2, revenues by type, all funds | 1131429 | All-funds revenue by source |
| Schedule 2, General Fund | 1131432 | General fund revenue by source |
| Schedule 5, budgeted FTE by department | 1075749 | Positions |

Cycles: `fy2027` (2027 recommended, 2028 planned; events from the City's releases of August 12, September 29 and December 10, 2026; adoption scheduled for December 15, 2026, not yet recorded) and `fy2026` (2026 adopted, restated in the 2027-28 book because the 2026 adopted book is behind the 403; positions left out because that column is headed "FY 2026 Budgeted", which does not say adopted). The ledger's levy, per-$1,000 and capital figures came from images and narrative pages and are not part of this schema.

### El Paso (4824000)

| Document | PDF page | Table | Used for |
| --- | --- | --- | --- |
| FY 2027 adopted book | 151 | All Funds Expenditures Summary by Department | All-funds spending by department and total ($1,408,767,689) |
| | 153 | General Fund Expenditures Summary by Department | General fund ($658,495,045) |
| | 160 | FY 2027 Adopted Fund Category Summary | Spending by fund |
| | 140, 152 | Expenditures by category, all funds and general fund | By category |
| | 114 | Revenue by source, all funds | All-funds revenue |
| | 102 | Five Year Adopted General Fund Budget Comparison | General fund revenue |
| | 104, 105 | FTE Positions and Changes by Department | Positions |
| | 797-799 | Schedule A and B, changes to the proposed budget | Proposed as filed ($1,406,916,136; general fund $655,320,318) |
| | 3, 782 | Title page; budget resolution | Dates: filed July 17, notice August 7, hearing August 17, adopted August 18, 2026 |
| FY 2027 preliminary overview (slides) | 18, 20, 39 | Preliminary budget by fund; general fund revenue; next steps | Preliminary budget ($1,405,421,994) |
| FY 2023 adopted book | 123, 126, 84, 107, 73, 74 | The same summaries for FY 2023 | The Census cross-check year |

## Budget and spending so far

How much of a year's budget has been spent, and budgets by program, for the places that publish their budget and their actual spending side by side in one machine-readable dataset (gap 9 of `docs/parity-mn.md`). This is a separate record from the budget books above: its budget figure is the dataset's own (often the budget as amended, or all the spending authority the year has), and it is never compared with, added to or divided by the books' proposed and adopted figures, or Census's.

### Files

| Path | What it holds |
| --- | --- |
| `schema/budgets.ts` ("execution") | `BudgetExecutionFile`, its tables, comparisons and gaps, and `validateBudgetExecution` |
| `pipeline/budgets/run-execution.ts` | The runner: `npx tsx pipeline/budgets/run-execution.ts [--place <placeId>] [--offline]` |
| `pipeline/budgets/lib/execution.ts` | Download (through `fetch.ts`, so robots.txt and the cache rules are the budget books'), the shared checks, assembly, sources |
| `pipeline/budgets/lib/execution-soda.ts` | A table from two SoQL queries (`pipeline/lib/soda.ts`): sums grouped by agency (or by agency and program), and the same sums over all the rows; `tableFromSums`, the shared reader the other portals' answers are turned into; a `scale` for a dataset kept in thousands; definitions from an attached data dictionary where the dataset's columns have none |
| `pipeline/budgets/lib/execution-arcgis.ts`, `execution-ckan.ts` | The same two queries on an ArcGIS layer (statistics queries; definitions from the layer's field descriptions; as-of from its last data edit) and on a CKAN DataStore resource (`datastore_search_sql`; definitions quoted from the dataset's description; as-of from the resource's last change) |
| `pipeline/budgets/ca-san-diego/execution.ts` | San Diego's two CSV files (budget, actuals) read as text (`ctx.text`), summed in cents by year, scope and department; the only place whose budget and spending are two datasets, matched on the same department, fund and account columns |
| `pipeline/budgets/lib/execution-acfr.ts`, `execution-checkbook.ts`, `execution-book.ts` | The second figures: a printed cell of an annual report's budgetary comparison schedule, a checkbook's year total (`data/checkbooks/`), a budget book's adopted total (`data/budgets/<id>/<cycle>.json`) |
| `pipeline/budgets/<place>/execution.ts` | One spec per place: the dataset, the columns and their definitions, the years and scopes, and the comparisons. Registered in `pipeline/budgets/execution-places.ts` |
| `data/budgets/<placeId>/execution.json` | The record |
| `data/sources/budget-execution/<placeId>.json`, `data/raw-manifests/budget-execution/<placeId>.json` | One source per query or report; the downloads' URLs and sha256 |
| `data/raw/budgets/<placeId>/execution/` | The cached query answers and reports (not committed) |
| `site/pages/budget-execution.ts` | The Budget tab's section; `site/pages/agencies.ts` (`executionCard`) the agency pages' card; `site/ask/execution-facts.ts` what `get_budget` returns |
| `tests/budgets/execution.test.ts`, `execution-data.test.ts`, `tests/site/budget-execution.test.ts`, `e2e/budget-execution.spec.ts` | Schema, reader and checks on samples; committed data, comparisons and a rebuild from the cache (local); pages and Ask; the browser at 390 and 1280 px with axe |

### The record

A **table** is one fiscal year, one scope and one split:

- `scope`: `all_funds` (every row of the dataset, whatever the publisher counts in it; `basis` says what) or `general_fund` (the rows of the General Fund, by the fund code or category the dataset names). A table never mixes scopes, and its title names its scope.
- `dimension`: `department`, `fund` or `program`. A program line names the agency it belongs to (`parent`), and its key starts with the agency's.
- `columns`: the budget, spent and encumbered columns, each with the dataset's field name, its label and its **definition quoted word for word** from the dataset's own column description (the pipeline refuses a definition that differs). A column the publisher doesn't define has `definition: null`, and the page says so.
- `budgetKind`: which budget figure the source states: `adopted`, `revised` (adopted plus the year's amendments and transfers), `available` (all the spending authority the year has) or `unstated`.
- `status` and `asOf`: `asOf` is the date the data runs to as the publisher states it (the dataset's "rows last updated" date from its view document, or Austin's `thru_quarter`). A year whose data runs to a date before it ended is `in_progress`, and the page says "spending so far, not the year's total"; otherwise `ended` (the publisher may still post closing entries; the audited figure is the annual report's).
- Each line and total: `budget`, `spent`, `encumbered` in whole dollars, null where the source states nothing for that row (shown as "Not stated", never zero), and `share`, spent divided by budget to four decimals, null where either is null or the budget isn't positive.
- `missing`: every year (and scope) in the place's window that the data doesn't have, with the reason, so the page can say it instead of showing nothing or zero. An agency in one year's data and not another's is named under the table.

### Checks

The pipeline refuses to write a place when any of these fails; `tests/budgets/execution-data.test.ts` runs them again on the committed files.

1. **Lines add up** (`execution-lines-sum`): in cents, the grouped query's lines equal the total query's sums, within a cent a line for the portal's floating-point sums; and in whole dollars, within half a dollar a line. The two queries must count the same rows.
2. **Shares** (`execution-share`): every percent is the row's spent over its budget.
3. **Status** (`execution-status`): in progress exactly when the as-of date is on or before the year's last day.
4. **Scopes** (`execution-scopes`): the General Fund's budget and spending are never larger than the same year's all funds.
5. **Comparisons** (`execution-reconciled`): each comparison's own figure is the table's total (spent, plus encumbered where the other figure counts encumbrances), and the difference is stated.

### Second figures

Every place's totals are set against a second published figure where one exists, and the difference is stated with its reasons in the publishers' own terms (`reconciliations` in the file, shown under "What these figures are").

| Place | Year | Ours | Second figure | Difference |
| --- | --- | --- | --- | --- |
| Los Angeles | FY 2025, General Fund | Expenditures plus encumbrances: $9,628,759,874 | FY 2025 ACFR, General Fund budget and actual (budgetary basis), PDF page 68: total expenditures $7,084,411 thousand plus transfers to other funds $2,522,727 thousand = $9,607,138,000 | +$21,621,874 (0.23%): the dataset counts each appropriation's spending to date (after June 30) and today's encumbrances; the ACFR closes at June 30 and lapsed $57.3 million of encumbrances |
| Mesa | FY 2025, all funds | Amended budget: $2,690,000,000 | FY 2025 ACFR, citywide budgetary comparison schedule, PDF page 126: final budget $2,690,000 thousand | none |
| Mesa | FY 2025, all funds | Actual expenditures: $1,996,776,010 | The same schedule, actual (budgetary basis): $1,937,895 thousand | +$58,881,010 (3.0%): the dataset leaves out internal transfers and adjustments, is unaudited and updated monthly under current activity assignments |
| Massachusetts | FY 2025, General Fund | Total Expenses: $62,836,141,750 | CTHRU Statewide Spending (the checkbook, pegc-naaa), fund 0010 payments, budget fiscal year 2025: $50,071,920,792 | +$12,764,220,958 (25.5%): recorded, not explained away. The Comptroller doesn't define what the spending dataset leaves out; by department the budget dataset is larger mostly for the Office of the Comptroller ($5.82 billion), the State Treasurer ($2.25 billion) and the Department of Revenue ($1.48 billion) |
| Austin | FY 2026, all funds | Expenditures: $7,762,466,526 | eCheckbook payments, fiscal 2026 (the Payees tab): $4,024,967,415 | Scale only: the checkbook leaves out wages and salaries and counts debt service, land and capital payments |
| San Francisco | FY 2026 and FY 2027, programs | Adopted budget by program: $15,990,860,523 and $16,851,826,113 | The adopted Annual Appropriation Ordinance's net total uses (the Budget tab's figures) | none |
| Dallas | FY 2027, General Fund | Current Budget: $2,046,112,405 | Adopted budget book, Expenses by Department, General Fund (the Budget tab) | none |
| Dallas | FY 2026, General Fund | Current Budget: $1,983,739,927 | The same, fiscal 2026: $1,963,072,642 | +$20,667,285 (1.05%): the current budget is the adopted one as amended during the year (the data dictionary's "Current Budget") |
| Nashville | FY 2022 to FY 2025, the six funds | Budgeted Expenses: $2,723,616,000; $3,112,902,900; $3,504,068,500; $3,386,957,800 | The adopted ordinance's Summary of Appropriations in Appropriated Funds: $2,650,161,200; $2,957,119,900; $3,363,833,800; $3,294,864,000 | +2.8%, +5.3%, +4.2%, +2.8%: recorded, not explained away. The dataset doesn't say whether its budget is as adopted or as amended |
| Nashville | FY 2022 to FY 2025, GSD General Fund | Budgeted Expenses: $1,199,851,800; $1,412,542,900; $1,636,150,900; $1,537,068,000 | The ordinance's GSD General Fund appropriations: $1,135,078,000; $1,280,568,900; $1,490,780,400; $1,447,805,200 | +5.7%, +10.3%, +9.8%, +6.2%: as above |
| Delaware | FY 2025 and FY 2026, programs | Appropriated, all funds: $7,486,885,900 and $8,019,404,400; General Fund: $6,129,215,800 and $6,580,847,000 | The Budget Act's Section 1 totals (the Budget tab) | none, every one |
| San Diego | FY 2021 to FY 2023, General Fund and all operating funds | Amount budgeted (adopted), expense accounts: General Fund $1,620,936,801; $1,743,548,431; $1,955,008,750; all funds $3,654,361,964; $3,858,448,205; $4,240,319,495 | The adopted books' Schedule I (General Fund expenditures) and Schedule II (operating funds), the Budget tab's figures | none, every one, to the dollar. Spending has no second figure: the annual reports aren't read |
| Boston | FY 2027, programs, General Fund | FY27 Budget: $4,942,387,983 | Adopted budget, Volume I, Table 1, General Fund total expenditures ($4,942.4 million as printed) | −$12,017: the book's rounding |

### Places

Triaged December 17, 2026 from the inventory's `budget_enacted` items, with a second pass the same day over the candidates the first left open (14 states and 20 cities marked machine-readable; the record for each is `items.budget_execution` in `data/inventory/<id>.json`, with robots.txt and terms).

| Place | Dataset | What is built |
| --- | --- | --- |
| Massachusetts | CTHRU Budgets (kv7m-35wn), public domain | Total Available for Spending against Total Expenses, by department, all funds and the General Fund (fund 0010), fiscal 2022 to 2027 |
| Los Angeles | City Budget and Expenditures (uyzw-yi8n), CC BY 4.0 | Total Budget against Total Expenditures and Encumbrances, by department, General Fund only (fund 100), budget fiscal years 2022 to 2027. Other funds record spending with no budget in the dataset (Water and Power, Airports, Harbor, pensions), so no all-funds percent is shown |
| Mesa | Open Budget Expenses (29q3-4ewh), CC BY-NC-SA 3.0 US | Amended Budget against Actual Expenditures, by department, all funds and the General Fund, fiscal 2022 to 2027 |
| Austin | Program Budget Operating Budget Vs Expense (g5k8-8sud), public domain | Budget against expenditures through the fourth quarter of fiscal 2026, by department (all funds and the General Fund, fund 1000) and by program. Only the current year is published; the columns are undefined, so the budget figure is "unstated" |
| San Francisco | Budget (xdgd-c79v), PDDL | The adopted budget by program within each department, fiscal 2026 and 2027; no spending (the Spending and Revenue dataset records more fiscal 2025 spending than the whole ordinance, and neither says how they relate) |
| Dallas | Operating Budget (e2fs-y4nb), ODC-By 1.0 | Current Budget against Expense and Encumbrance, by department (appropriation), General Fund only, budget years 2026 (ended) and 2027 (in progress, no expenses posted at the data's date, October 27, 2026). The expense and encumbrance columns are defined only in the data dictionary attached to the dataset (a PDF), which the pipeline reads and the tables quote. Other fund types are left out: internal service funds charge the departments, and bond programs carry expenses with no budget |
| Nashville | Metro Budget to Actual Expenses (FY2010 - Present), ArcGIS, Metro's Open Data Executive Order | Budgeted Expenses against Actual Expenses, by department, all six funds in the dataset and the GSD General Fund, fiscal 2021 to 2025 (the layer is updated once a year; fiscal 2026 isn't in it yet). Definitions from the layer's field descriptions; the metadata PDF says the data agree with the audited statements. The budget is "unstated": the dataset doesn't say adopted or amended |
| Delaware | Annual Appropriated Expense and Positions Budgets (2fby-ie7g) | Budget by program: the appropriated expense budget by appropriation unit within department, all appropriated funds and the General Fund, fiscal 2025 and 2026; amounts kept in thousands to one decimal (exact to $100) |
| San Diego | Operating Budget and Operating Actuals (City of San Diego open data, CSV on seshat.datasd.org, with data dictionaries), PDDL; the portal's terms bind by use and are accepted under the owner's standing decision | Adopted budget ("Amount budgeted") against spending ("Amount spent"), by department, all funds and the General Fund, fiscal 2019 to 2023; two datasets of the Department of Finance matched on fiscal year, department and fund type, expense accounts only (account numbers beginning with 5, as the dictionaries say). The actuals file, updated July 31, 2026, has no year after fiscal 2023, so fiscal 2024 to 2026 are listed as missing |
| Boston | Operating Budget (Analyze Boston, CKAN), PDDL | Budget by program: the adopted fiscal 2027 General Fund budget by program within department (220 programs); "#Missing" rows and the dataset's total row left out |

Held, with the reason (each also in the inventory):

- **Connecticut** (43fc-9893): its budget column is "Recommended Amount", undefined, and not the enacted appropriation (FY 2025 General Fund $23.95 billion against $22.99 billion gross appropriations in the act).
- **Houston** (the Budget dataset): each year's Actuals column is an undated year-to-date snapshot taken when the resource was published (FY 2025: $1.33 billion against $8.33 billion adopted).
- **Charlotte**: one Amount column whose basis (adopted or actual) isn't stated.
- **Hawaii**: robots.txt disallows the CKAN API for all agents. **New Hampshire** and **Vermont**: robots.txt unreadable from the workspace, so the guard refuses the host.
- **Not budget against actual**: Maryland (one version a year, nothing after fiscal 2021), New York (disbursements with no budget column; appropriations are another measure), Honolulu (a year's budget and actuals are in datasets a year apart), and the places whose data are appropriations only (California's download needs the page's scripts; Delaware, Illinois, Indiana, Virginia, Sacramento, Chicago, New York City, Philadelphia, Providence).
- **Decided December 17, 2026 (the second pass), held:** Burlington (General Fund Budget by Fiscal Year: no description, no field definitions and no data dictionary; RunningActual sums to about five times Actual, so which column is a year's spending can't be said in the publisher's words); New Mexico (the Sunshine Portal's budget CSVs are plain downloads, but its columns are defined only by their names, and what "Adjusted" adds isn't stated); Nebraska (appropriations by agency and fund in an HTML table, no spending and no download link; a download would be a form postback); Seattle (approved amounts by program with no definition at all); Raleigh (adopted budgets for fiscal 2012 to 2019 only, "Update Frequency: Never"); Las Vegas (approved amounts with no field described, revenue and spending rows together); New York's program table (ctxp-cw4g is defined, but the Budget tab's total is the same dataset's sum and the overview PDF prints none, so there is no second figure to set it against). San Diego was built in a third pass the same day (above). Each reason is in the place's `items.budget_execution`.

### On the site

- **Budget tab**, after "Proposed versus adopted": "Budget and spending so far": every year and scope on file in one table (budget, spent, percent, in progress or ended, and the years the data leaves out, in words); then, side by side on a wide screen, the latest year and the last ended year, each a sortable table of agencies (budget, spent, encumbered where published, percent), with the date the data runs to and the funds counted. Then "Budget by program" where published, and "What these figures are": the source's definitions, quoted, and the comparisons above.
- **Agency pages**: "Budget and spending so far", year by year, only where an agency's line in the dataset has exactly the key of one of the crosswalk's budget names for it (`site/pages/agency-join.ts`, `executionFacts`); a year with no such line, or more than one, says so. Of the agencies with pages, Massachusetts matches 147 of 156, Mesa 35 of 35 and Los Angeles 23 of 45; of the second pass, Nashville's card shows on 44 agency pages, Dallas's on 25 and Delaware's program lines on 24; Austin's dataset names departments "Austin Police" and so on, which match none, and San Francisco's tables are by program only.
- **Ask AI**: `get_budget` adds `spending_so_far` (each year's totals with its status and as-of date, the largest lines, the comparisons and the years not in the data) and `programs`.

Size: the nine files are 1.9 MB in `data/` (San Diego's, the tenth, 197 KB; its two cached CSV files are 127 MB under `data/raw/`, not committed) (the second pass: Delaware 210 KB, Nashville 197 KB, Boston 118 KB, Dallas 36 KB), and the section adds under 250 KB of HTML to each Budget tab (the second pass: 17 to 52 KB each; sortable tables print plain figures, with one receipt chip per table). Their cached queries are 0.7 MB under `data/raw/budgets/<id>/execution/`.

## Known limits

- The property tax levy (Minneapolis's levy components and five-year path) is not modeled; it needs its own measure with a basis per state's levy law.
- El Paso's proposed figures by department are derived from Schedule A, and proposed general-fund positions are not given (Schedule B does not say which fund pays for the positions it changes).
- Only the summary tables are read. Program, division and line-item detail stays in the books, except the program breakdowns read from publishers' datasets ("Budget and spending so far").
- A table printed as an image cannot be read; a place whose summary tables are images needs OCR, which this pipeline does not do.
