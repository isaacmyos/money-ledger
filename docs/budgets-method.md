# Budgets: method

What a government proposed and adopted for a fiscal year, read from its own budget book, with a receipt for every number. This is the shared framework behind the budget pages; the recipe for adding a place is [budgets-adding-a-place.md](budgets-adding-a-place.md).

Budget figures are plans. They are not what was spent (Census and the audited reports record that), and they are never added to or divided by the Census figures elsewhere on the site.

## Files

| Path | What it holds |
| --- | --- |
| `schema/budgets.ts` | Types and runtime validation (the contract) |
| `pipeline/budgets/run.ts` | The runner: `npx tsx pipeline/budgets/run.ts [--place <placeId>] [--offline]` |
| `pipeline/budgets/lib/` | Shared code: download (`fetch.ts`), PDF text (`pdf.ts`, `pdf_numbers.py`), layout tables (`layout.ts`), names (`normalize.ts`), tables and receipts (`build.ts`), checks (`checks.ts`), assembly (`assemble.ts`), Census cross-check (`census.ts`) |
| `pipeline/budgets/places/<placeId>.ts` | One file per place: its documents and which page and table holds which figure. Registered in `places/index.ts` |
| `data/budgets/<placeId>/<cycle>.json` | One budget cycle (`fy2027`, or `fy2026-2027` for a biennium) |
| `data/budgets/<placeId>/census-crosscheck.json` | Adopted all-funds budget against Census general expenditure, or why that comparison cannot be made |
| `data/raw/budgets/<placeId>/` | The downloaded books (not committed) |
| `data/raw-manifests/budgets-<placeId>.json` | URL, sha256, bytes and retrieval date of each downloaded file |
| `data/sources/budgets-<placeId>.json` | One `Source` per document, merged by the site build with every other pipeline's sources |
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

Ported from the Minneapolis ledger (`source/scripts/build_data.py`), which read the 2027-28 Mayor's Recommended Budget from ClearGov's dynamic tables. Those tables are read here from ClearGov's public API (`gw.cleargov.com/api/cleardocs/26434/pages/<page>/...`), the data behind the book's pages, so each figure has a URL and sha256. `tests/budgets/minneapolis-port.test.ts` confirms every figure equals the table the ledger saved, and that the API still serves the same tables.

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

## Known limits

- The property tax levy (Minneapolis's levy components and five-year path) is not modeled; it needs its own measure with a basis per state's levy law.
- El Paso's proposed figures by department are derived from Schedule A, and proposed general-fund positions are not given (Schedule B does not say which fund pays for the positions it changes).
- Only the summary tables are read. Program, division and line-item detail stays in the books.
- A table printed as an image cannot be read; a place whose summary tables are images needs OCR, which this pipeline does not do.
