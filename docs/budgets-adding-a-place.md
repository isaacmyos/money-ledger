# Budgets: adding a place

A recipe for an agent adding one place's budgets. Read [budgets-method.md](budgets-method.md) first: it defines stages, roles, bases, receipts and the checks. The two pilots are worked examples: `pipeline/budgets/tx-el-paso/4824000.ts` (El Paso, PDF books) and `pipeline/budgets/mn-minneapolis/2743000.ts` (Minneapolis, a ClearGov book read through its data API).

You make the judgments (which document, which table, which column, which basis). The code does the reading, the receipts and the arithmetic. Never type a figure by hand.

## Rules

- Touch only your place's folder `pipeline/budgets/<folder>/`, named by its slug with "/" as "-" (`mn`, `tx-el-paso`; `tests/refresh/registry.test.ts` fails on any other name): the place file `<placeId>.ts`, readers, a helper if the place needs a parser (like `tx-el-paso/el-paso-changes.ts`) and your `aliases.ts` (see "Stage aliases" below); `pipeline/budgets/places.ts`; and the outputs the runner writes: `data/budgets/<placeId>/`, `data/sources/budgets/<placeId>.json`, `data/raw-manifests/budgets/<placeId>.json`. Shared code changes go through the budgets owner.
- Fetch only with curl or the runner (both send the shared User-Agent from `pipeline/lib/useragent.ts`). No page-by-page web tools, no added headers (Referer, cookies), no CAPTCHA or login workarounds. A site that refuses (403, a login page) is recorded as unavailable in the place file's notes, with the URL and the status you saw.
- Downloads are untrusted: put scratch copies in a new empty folder (for example `/tmp/budgets-<placeId>/`), and run Python on them only with `python3 -I`.

## 1. Choose the documents

Start from `data/inventory/<placeId>.json`, items `budget_enacted` and `budget_proposed`. You want, in order:

1. The **adopted** book for the latest cycle.
2. The **proposed** book for the same cycle (also called recommended, requested, preliminary, tentative, executive or governor's budget). If none is published, look in the adopted book for a schedule of changes to the proposed budget (El Paso's Schedule A and B) or a column labeled proposed.
3. The **adopted** book for the latest year Census has for the place (the last `fiscalYear` in `data/places/<placeId>.json`), for the cross-check.
4. A source for each date: the budget resolution or ordinance (usually in the adopted book's appendix), the book's title page, a hearing notice, or the government's own news release.

Check that each file downloads before writing code:

```sh
UA="EveryTaxDollarBot/1.0 (+https://github.com/isaacmyos/money-ledger)"
curl -sS -A "$UA" -r 0-2000 -o /dev/null -w "%{http_code} %{content_type}\n" "<url>"
```

A `206` or `200` with `application/pdf` is good. Budget library pages often list their PDFs in the HTML (or in a `data-` attribute holding JSON); read the page with curl and pull the links out.

## 2. Find the tables

Extract the whole book once, keeping page breaks:

```sh
mkdir -p /tmp/budgets-<placeId> && cd /tmp/budgets-<placeId>
curl -sS -A "$UA" -o book.pdf "<url>"
pdfinfo book.pdf | grep Pages
pdftotext -layout book.pdf book.txt
```

Then list the pages that hold candidate tables (`\f` separates pages, so the index plus one is the PDF page):

```sh
python3 -I - <<'EOF'
import re
pages = open("book.txt").read().split("\f")
want = r"all funds|by department|by agency|summary by|by fund|revenue[s]? by|sources? of funds|general fund|full.time|FTE|positions|schedule [A-Z0-9]"
for i, p in enumerate(pages, 1):
    heads = [l.strip() for l in p.split("\n")[:12] if re.search(want, l, re.I)]
    if heads: print(i, " | ".join(heads)[:160])
EOF
```

Use the table of contents too: books print their own page numbers (folios), which often differ from the PDF page index. Print a page with `pdftotext -layout -f N -l N book.pdf -` and confirm.

### Which table is which

| You need | Look for | Prefer |
| --- | --- | --- |
| All funds by department | "All Funds Expenditures Summary by Department", "Expenditures by Department, all funds", "Schedule 3", "Appropriations by Agency" | One table with every department and a printed grand total |
| General fund by department | "General Fund Expenditures by Department", "General Fund Summary" | The same department list as the all-funds table |
| By fund | "Fund Category Summary", "Expenditures by Fund Type", "Four Year Summary by Fund" | A table whose total equals the all-funds total |
| Revenue by source | "Revenue by Source", "Revenues by Type", "Sources of Funds" | All funds and general fund separately |
| Positions | "FTE Positions by Department", "Authorized Staffing", "Position Summary" | All funds and general fund separately |
| Proposed (from the adopted book) | "Changes to the Proposed Budget", "Council Amendments", a "Proposed" column | A schedule with printed totals for the proposed budget |

For each table decide, and write in the place file:

- the **column**: the one whose header names the budget year and its stage ("FY 2027 ADOPTED", "FY 2027 Recommended Budget"). Never an actual, estimate, amended, revised, outlook or projected column; the stage check refuses them.
- the **scope** (`all_funds`, `general_fund`, `non_general_fund`) and the **basis**: what the book's total includes (transfers, internal service funds, component units, capital). Give tables on the same basis the same `basisKey`; the checks then require their totals to agree, which is how you confirm you have the right tables.
- the **page** (PDF index) and the **pageLabel** ("printed page 151").
- the **title** as printed, and the **unit** (whole dollars, thousands, millions).

If the all-funds table is split by fund rather than department (Boise prints all funds by fund only), record what exists. Do not build a department table by adding up other tables.

## 3. Write the place file

Copy the shape of `tx-el-paso/4824000.ts`:

```ts
export const PLACE: PlaceBudgetSpec = {
  placeId: "<placeId>",
  placeName: "<name as in data/places>",
  fiscalYearStartMonth: <1-12>,
  documents: [{ id, title, publisher, url, format: "pdf", file, coversYear, terms }],
  cycles: (ctx) => [cycleFy2027(ctx), cycleFy2023(ctx)],
  census: { comparisons: [{ fiscalYear, cycle, snapshot, differences: [...] }], unavailable: null },
};
```

- **Document titles** say the stage ("... Adopted Budget", "... Proposed Budget"): a figure from a column that names no stage (a fund name, "Budgeted") is accepted only when the document's title names the snapshot's stage.
- **Tables** come from `layoutTable(ctx, { ...meta, layout, column, columnLabel })` in `lib/build.ts`. The layout (`lib/layout.ts`) needs:
  - `start`: a pattern for the column-header line just above the first row. If the header spans two lines, match the lower one, or the upper line's words become part of the first label.
  - `end`: an anchored pattern for the total row's label (`/^Grand Total$/`, `/^TOTAL REVENUES$/`).
  - `columns`: how many figures each row prints (count the columns, including change and percent columns).
  - `footnotes: true` if rows end in a footnote number; `trailingText: true` for slides with notes after the figures; `unlabeledTotal` if the total row has no label; `skip` for repeated headers or notes inside the table.
  - `continuedOn: [{ page, pageLabel }]` for a table that runs onto later pages (each with the same header).
  - `scale: 1000` with `precision: 1000` for a table printed in thousands (1000000 for millions).
- **Totals** use `totalOf(table, basis)`; single printed figures use `printedFigure(ctx, { ...cite, match })`.
- **Positions** use `measure: "positions"`, `precision: 0.01`.
- **Spreadsheets**: a document may be `format: "xlsx"` or `"xls"` (read it yourself, for example with a small `python3 -I` reader that prints stored cell values only, never formulas or macros; `pipeline/lib/xlsx.ts` reads only .xlsx). A spreadsheet has no pages, so its receipts carry `page: null` plus `sheet` (the tab's name, as in the workbook) and `range` (the cell or cells in A1 form, `"F455"` or `"B455:F455"`); `pageLabel` still says in words where to look (`sheet "TableTrack", row 455`). The schema requires a sheet and range on every spreadsheet receipt and refuses them on any other format. `TableMeta` takes `sheet` and `range` as well, for tables built with `lineOf`. The second reading skips spreadsheets, so check a few cells by eye in the workbook.
- **Names**: put renames that need judgment (one agency printed two ways) in the place's alias table, keyed by the tidied name.
- **Events** use `quotedEvent(ctx, ...)` with a short quote copied from the page (whitespace may differ; words may not). Mark `status: "held"` only when the source says it happened.
- **Derived figures** (only when the book prints the parts, as El Paso's Schedule A does) carry `derived: { method, inputs }`; the method must name the stage ("proposed = adopted minus ...").
- **Census differences**: list what this place's budget counts that Census does not, and the reverse, with figures from the book where it gives them (transfers in, internal service funds, transit, capital outside the budget, component units).

If Census's year has no readable adopted book, set `comparisons: []` and say why in `unavailable`.

### Fiscal-year labels, multi-year and biennial books

- `fiscalYear` is the year the fiscal year ends. "FY 2026-27" is 2027. Write the dates in `cycleLabel`.
- Read only the budget year's column as the proposal or adoption. Record a later year only when the book calls it planned or proposed (`role: "planned_out_year"`), never an outlook, forecast or projection.
- Use the prior year's "adopted" column of a newer book only when that year's own book cannot be read; mark it `prior_year_restated` and say why in the notes.
- For a biennial budget, name the cycle `fy2026-2027`, set `cadence: "biennial"`, and record one snapshot per fiscal year with `role: "biennium_year"`, each from its own column. If the book prints only a biennial total for a table, put it in the cycle's `biennium` (a `CycleDraft.biennium`: label "2025-27", snapshots with no fiscal year), never in a year's snapshot: a two-year figure is not a fiscal-year figure (see "Two-year totals" in `docs/budgets-method.md`). If the state prints no fiscal-year figure at all, leave `snapshots` empty and put every figure in `biennium`, each stage with a spending total, and give the Census cross-check's `unavailable` reason (see "Biennium-only cycles"). Annual budgets printed in two-year books (Minneapolis) stay `annual`.
- A state's enacted appropriations bill is an adopted document; the governor's recommendation is the proposal. Supplemental appropriations later in the year amend the adopted budget; do not record them as adopted.

### Events, authorized positions and the second reading

- Event kinds: `proposed_released`, `proposed_filed`, `notice_published`, `hearing`, `committee_report` (a committee reports the bill to its chamber), `floor_vote` (a chamber votes on it), `adopted`, `fiscal_year_start`. Record a committee's report or a chamber's vote as such, not as a `hearing`.
- A cap on positions the budget authorizes (Massachusetts's FTE cap) is the measure `authorized_positions`, labeled "Authorized positions (cap)", not `positions`, which is a count of FTE.
- A large book can set `secondReadingFingerprint: true` in the place spec so tests recheck a hash and not every page; see "The second reading and its fingerprint" in `docs/budgets-method.md`.

### Stage aliases

The stage check reads a column header for a stage word ("Proposed", "Enacted"...). When a publisher's own shorthand names its stage but the general words do not recognise it (`Governor's Rec 2026`, `EOS 25 Fcst 2026`), the budgets lead may approve an alias (ask in `docs/budgets-requests.md`; never add one unapproved; an alias the lead approved on request may carry `approved: "YYYY-MM-DD"`). Each place declares its approved aliases in its own folder, so places never edit a shared table:

- `pipeline/budgets/<folder>/aliases.ts`, exporting `ALIASES: readonly StageAlias[]` (`import type { StageAlias } from "../lib/stage-aliases.ts"`), or
- `pipeline/budgets/<folder>/aliases.py`, which prints a JSON list of `{pattern, flags?, stage, publisher, meaning}` when run as `python3 -I aliases.py` (`pattern` is JavaScript regular-expression source).

`lib/stage-aliases.ts` finds and loads every such file when it starts; you register nothing. Each entry names a `pattern` that matches a **whole** column header as your place file records it (it must start with `^` and end with `$`), the `stage` (`proposed` or `adopted`), the `publisher` whose shorthand it is and what it `meaning`s. A header matching an alias names that stage and only that stage; the general "not a budget" words (estimate, forecast...) are not applied to it. The loader refuses an unanchored pattern, a missing field, or the same pattern declared twice. Aliases apply to every place's headers, so keep each pattern specific to its publisher's wording. Cover each alias with a case in `tests/budgets/stage-aliases.test.ts` (or your own test file) including a header it must not match. Only an alias that would serve every place belongs in `GENERIC_ALIASES` in the lib, and that goes through the budgets owner.

## 4. Run and fix

Register the place in `places.ts`, then:

```sh
npx tsx pipeline/budgets/run.ts --place <placeId>
```

A `BLOCKED` message lists every failed check. Fix the cause, never the figures:

| Message | Usual cause |
| --- | --- |
| `has N figures, expected M` | Wrong `columns`, a footnote column (`footnotes`), text after the figures (`trailingText`) |
| `table header ... not found` / `total row ... not found` | Wrong page, or the pattern does not match the printed header or total label |
| `lines add up to X, the table's total is Y` | A subtotal row read as a line (add it to `skip`), a wrapped label merged into the wrong row, the wrong column, or a table continued on the next page |
| `table total ... differs from the ... total` | Two tables on different bases share a `basisKey`; or the wrong column |
| `general fund ... is more than all funds` | The all-funds table is on a narrower basis (excludes transfers) than the general-fund table, or the columns are swapped |
| `is not a proposed column` / `names no stage` | The column is from the other stage, or the document title does not say what the book is |
| `is not a proposed or adopted budget` | An actual, estimate, amended or outlook column |
| `not read by pdfplumber` | The pdftotext reading split or merged a figure; check the page by eye |
| `quote not found` | The quote is not copied from the cited page |

Then run the tests: `npx vitest run tests/budgets` (the raw re-extraction test runs locally, where the books are cached) and `npm run check`.

## 5. Before you commit

- Open three figures from each table in the PDF at the recorded page and confirm row, column and value.
- Confirm the proposed and adopted totals differ the way the book's narrative says (or are equal where it says so).
- Read the Census comparison's ratio against its differences: a ratio far from 1 needs a reason in the list.
- Stage explicit paths only, check `git diff --cached`, and commit the place file, its outputs and the index entry together.
