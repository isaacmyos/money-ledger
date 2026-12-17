// State of Missouri. Fiscal year July 1 to June 30, named for the year it ends. Missouri budgets
// one year at a time (see ./documents.ts for the cycle and the documents).
//
// Proposed, FY 2022 to 2027: the Governor's Budget Summary (FY 2022: the Executive Budget book's
// summary section), column "FY <yyyy> Governor's Recommendation": the Fiscal Year Budget Summary
// by department (General Revenue, federal and other funds, and their total), its Total Operating
// Budget, Capital Improvements and Grand Total; the Budget FTE Summary by department; and "General
// Revenue Collections and Estimates", the budget year's "Revenue Estimate" column, recorded as
// "Budgeted revenue estimate (General Revenue Collections and Estimates)" under the lead's ruling.
// Adopted, FY 2022 to 2027: OA's Totals by Department, column "FY <yyyy> After Veto
// Recommendation Budget", in the same layout as the Budget Summary.
//
// Vetoes (the lead's clarification, from Nebraska): the Governor of Missouri may veto or reduce
// items of an appropriation bill, and the General Assembly may override them in its September veto
// session. OA's After Veto column is the bills as truly agreed and finally passed less the
// vetoes, as of the day the Governor signs them, so sustained vetoes are already out and nothing
// is subtracted here; each adopted snapshot says so and gives the General Assembly Passed total
// the same table prints. An override would be missing from the column, so the House's bill
// histories (documents.house.mo.gov/xml/<session>.zip, read by hand) were checked for every
// operating, capital and federal relief bill of FY 2022 to 2027: the House voted to override
// items in September 2021 (HB 4, 11, 12, 19) and September 2023 (HB 8, 19), and the Senate's
// veto-session journals (senate.mo.gov) show those overrides failed or were never taken up; in
// 2022, 2024, 2025 and 2026 every attempt failed in the House or none was made. OA's next Totals by Department restates each year as
// "Final Budget" with the same operating total as its After Veto column (FY 2022, 2024, 2025 and
// 2026), which confirms that no override changed the figures.
//
// Not recorded: supplemental appropriations for a year (House Bill 14 or 15 of the next session),
// which amend the adopted budget; reappropriations (House Bill 17), counted in the year first
// appropriated; Senate Bill 1 of the 2025 First Extraordinary Session; adopted revenue (OA's
// Totals by Department prints none; the Consensus Revenue Estimate is announced before the
// session and printed in the Governor's summary); adopted positions (the Totals by Department
// print none; OA's TAFP fact sheets give each department's FTE, not read). House Budget Committee
// documents are refused by house.mo.gov's robots.txt ("Disallow: /*?" covers its
// AppropriationNotes.aspx?fileid=... files). Dates of passage are in the House's XML bill histories,
// a zip of XML files that is not a document format the schema takes, and the House's bill pages
// are refused by robots.txt; the Governor's signed letters on budplan.oa.mo.gov and the veto
// letters on documents.house.mo.gov are scanned images. So the timeline holds the fiscal-year
// start for every year (OA's appropriation-bills pages) and, for FY 2026 and 2027, the
// Governor's State of the State and signing (governor.mo.gov; earlier releases are not online).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, printedFigure, quotedEvent, totalOf } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { figure, readBlocks, type Block, type BlockPageSpec, type FundRow } from "./blocks.ts";
import { DOCUMENTS, YEARS, type MoYear } from "./documents.ts";

/** One department printed two ways across the years. */
const DEPARTMENT_ALIASES: Readonly<Record<string, string>> = {
  "Higher Ed and Workforce Development": "Higher Education and Workforce Development",
  "American Recovery Plan Act": "American Rescue Plan Act",
};

const OPERATING_BASIS =
  'Operating appropriations from all funds (General Revenue, federal funds and other state funds) in the operating appropriation bills, House Bills 1 to 13 and the federal relief bill (House Bill 20) where there is one, as the Office of Administration totals them ("Total Operating Budget"). Transfers between funds are counted where the bills appropriate them, so some money is counted twice; tax refunds, reappropriations of earlier years\' authority and capital improvements are not included, nor are supplemental appropriations passed in the next session';
const OPERATING_GR_BASIS =
  'Operating appropriations from General Revenue, the State\'s general fund, in the same bills ("Total Operating Budget", General Revenue)';
const GRAND_BASIS =
  'Operating appropriations plus new capital improvement appropriations, all funds ("Grand Total"). Reappropriations of earlier years\' capital authority are counted in the year first appropriated, not again';
const GRAND_GR_BASIS =
  'Operating plus new capital improvement appropriations from General Revenue ("Grand Total", General Revenue)';
const FTE_BASIS =
  "Full-time-equivalent positions the Governor's recommended operating budget funds, by department, as the Budget FTE Summary prints them (its last total row)";
const FTE_GR_BASIS = "Full-time-equivalent positions funded from General Revenue";
const REVENUE_BASIS =
  "Budgeted revenue estimate: General Revenue collections by source for the budget year, before refunds, as the Governor's Budget Summary prints them: the revenue estimate the recommendation rests on (the Consensus Revenue Estimate the Governor's budget office and the House Budget and Senate Appropriations chairs agree in December). An estimate, not collections";
const NET_REVENUE_BASIS =
  "Budgeted revenue estimate: net General Revenue collections for the budget year (collections less refunds), as the Governor's Budget Summary prints them. An estimate, not collections";

const docTitle = (id: string): string => {
  const d = DOCUMENTS.find((x) => x.id === id);
  if (!d) throw new Error(`unknown document ${id}`);
  return d.title;
};

/** "printed page N" from the folio at the foot of the page, or the PDF page. */
function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const last = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  return last && /^\d{1,3}$/.test(last) ? `printed page ${last}` : `PDF page ${page}`;
}

interface BlockTableSpec extends BlockPageSpec {
  doc: string;
  pages: number[];
  column: number;
}

/** Every block of a summary that runs over several pages; the end block is on the last page. */
function readSummary(ctx: PlaceContext, spec: BlockTableSpec): Block[] {
  const blocks: Block[] = [];
  for (const [i, page] of spec.pages.entries()) {
    const found = readBlocks(ctx.pageText(spec.doc, page), page, spec);
    const ends = found.filter((b) => spec.end.test(b.heading));
    if (i < spec.pages.length - 1 ? ends.length > 0 : ends.length !== 1)
      throw new Error(`${spec.doc}: the table's last block ${spec.end} is not on page ${page}`);
    blocks.push(...found);
  }
  return blocks;
}

interface TableArgs {
  ctx: PlaceContext;
  spec: BlockTableSpec;
  columnLabel: string;
  title: string;
}

function blockCite(a: TableArgs, block: Block, row: FundRow): BudgetCite {
  return {
    doc: a.spec.doc,
    page: block.page,
    pageLabel: pageLabelOf(a.ctx, a.spec.doc, block.page),
    table: a.title,
    row: `${block.heading}: ${block.rows[row].printed}`,
    column: a.columnLabel,
  };
}

/** The block's figure in the table's column; null where the column is blank. */
function cell(a: TableArgs, block: Block, row: FundRow): number | null {
  const text = block.rows[row].cells[a.spec.column];
  return text === null || text === undefined ? null : figure(text);
}

function blockValue(a: TableArgs, block: Block, row: FundRow): BudgetValue {
  const amount = cell(a, block, row);
  if (amount === null)
    throw new Error(`${a.spec.doc} p${block.page}: ${block.heading} ${row} is blank`);
  return { amount, receipt: blockCite(a, block, row) };
}

function line(a: TableArgs, block: Block, row: FundRow, original: string): BudgetLine | null {
  const amount = cell(a, block, row);
  if (amount === null || amount === 0) return null;
  const { name, key } = normalizeLabel(original, DEPARTMENT_ALIASES);
  return { key, name, original, amount, receipt: blockCite(a, block, row) };
}

const one = (blocks: Block[], heading: RegExp, what: string): Block => {
  const found = blocks.filter((b) => b.bill === null && heading.test(b.heading));
  if (found.length !== 1 || !found[0])
    throw new Error(`${what}: ${found.length} blocks headed ${heading}, expected 1`);
  return found[0];
};

interface SpendingTables {
  tables: BudgetTable[];
  totals: BudgetTotal[];
}

/** Departments (all funds and General Revenue), fund sources, and operating plus capital. */
function spendingTables(a: TableArgs, blocks: Block[], precision: number): SpendingTables {
  const departments = blocks.filter((b) => b.bill !== null);
  const operating = one(blocks, /^Total Operating Budget$/, a.spec.doc);
  const capital = one(blocks, /^Capital Improvements/, a.spec.doc);
  const grand = one(blocks, /^Grand Total$/, a.spec.doc);
  const meta = (
    id: string,
    scope: BudgetTable["scope"],
    dimension: BudgetTable["dimension"],
    basisKey: string,
    total: BudgetValue,
    lines: (BudgetLine | null)[],
  ): BudgetTable => ({
    id,
    measure: "spending",
    scope,
    dimension,
    basisKey,
    precision,
    title: a.title,
    total,
    lines: lines.filter((l): l is BudgetLine => l !== null),
  });
  const byDepartment = meta(
    "spending-by-department",
    "all_funds",
    "department",
    "operating",
    blockValue(a, operating, "Total"),
    departments.map((b) => line(a, b, "Total", b.heading)),
  );
  const grByDepartment = meta(
    "general-revenue-by-department",
    "general_fund",
    "department",
    "operating",
    blockValue(a, operating, "General Revenue"),
    departments.map((b) => line(a, b, "General Revenue", b.heading)),
  );
  const byFund = meta(
    "spending-by-fund-source",
    "all_funds",
    "fund",
    "operating",
    blockValue(a, operating, "Total"),
    (["General Revenue", "Federal Funds", "Other Funds"] as const).map((r) =>
      line(a, operating, r, operating.rows[r].printed.replace(/1$/, "")),
    ),
  );
  const withCapital = meta(
    "operating-and-capital",
    "all_funds",
    "category",
    "operating-and-capital",
    blockValue(a, grand, "Total"),
    [line(a, operating, "Total", operating.heading), line(a, capital, "Total", capital.heading)],
  );
  const grWithCapital = meta(
    "general-revenue-operating-and-capital",
    "general_fund",
    "category",
    "operating-and-capital",
    blockValue(a, grand, "General Revenue"),
    [
      line(a, operating, "General Revenue", operating.heading),
      line(a, capital, "General Revenue", capital.heading),
    ],
  );
  return {
    tables: [byDepartment, grByDepartment, byFund, withCapital, grWithCapital],
    totals: [
      totalOf(withCapital, GRAND_BASIS),
      totalOf(byDepartment, OPERATING_BASIS),
      totalOf(grWithCapital, GRAND_GR_BASIS),
      totalOf(grByDepartment, OPERATING_GR_BASIS),
    ],
  };
}

const BILL_HEADER = /^\s*Bill\b/;

function proposedSnapshot(ctx: PlaceContext, y: MoYear): BudgetSnapshot {
  const p = y.proposed;
  const yearWords = [new RegExp(`FY ${y.fy}`), /Governor['’]s/, /Recommendation/];
  const money: TableArgs = {
    ctx,
    spec: {
      doc: p.doc,
      pages: p.spending,
      start: BILL_HEADER,
      mustShow: [p.title, ...yearWords],
      columns: 3,
      column: 2,
      end: /^Grand Total$/,
    },
    columnLabel: p.column,
    title: `Fiscal Year ${y.fy} Budget Summary`,
  };
  const spending = spendingTables(money, readSummary(ctx, money.spec), 1);

  const fteYear = p.fteColumn.split(" ").slice(0, 2).join(" ");
  const fte: TableArgs = {
    ctx,
    spec: {
      doc: p.doc,
      pages: p.fte,
      start: BILL_HEADER,
      mustShow: [p.fteTitle, new RegExp(fteYear), /Governor['’]s/, /Recommendation/],
      columns: 3,
      column: 2,
      end: /^(Grand Total|Total Budget)$/,
    },
    columnLabel: p.fteColumn,
    title: `Fiscal Year ${y.fy} Budget FTE Summary`,
  };
  const fteBlocks = readSummary(ctx, fte.spec);
  const fteDepartments = fteBlocks.filter((b) => b.bill !== null);
  const fteTotal = one(fteBlocks, /^(Grand Total|Total Budget)$/, p.doc);
  const fteTable = (id: string, scope: BudgetTable["scope"], row: FundRow): BudgetTable => ({
    id,
    measure: "positions",
    scope,
    dimension: "department",
    basisKey: "budget-fte",
    precision: 0.01,
    title: fte.title,
    total: blockValue(fte, fteTotal, row),
    lines: fteDepartments
      .map((b) => line(fte, b, row, b.heading))
      .filter((l): l is BudgetLine => l !== null),
  });
  const positions = fteTable("positions-by-department", "all_funds", "Total");
  const grPositions = fteTable(
    "general-revenue-positions-by-department",
    "general_fund",
    "General Revenue",
  );

  const revenueColumn = `General Revenue Collections and Estimates: Revenue Estimate FY ${y.fy}`;
  const revenueTitle = "Budgeted revenue estimate (General Revenue Collections and Estimates)";
  const revenuePage = ctx.pageText(p.doc, p.revenue);
  if (
    !revenuePage.includes("GENERAL REVENUE COLLECTIONS AND ESTIMATES") ||
    !/Revenue\s+Revenue/.test(revenuePage)
  )
    throw new Error(
      `${p.doc} p${p.revenue}: not the General Revenue Collections and Estimates table`,
    );
  const revenuePageLabel = pageLabelOf(ctx, p.doc, p.revenue);
  const revenue = layoutTable(ctx, {
    id: "general-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "general-revenue-collections",
    precision: 1,
    doc: p.doc,
    page: p.revenue,
    pageLabel: revenuePageLabel,
    title: revenueTitle,
    layout: {
      start: new RegExp(`^Collections\\s+FY ${y.fy - 2}\\s+FY ${y.fy - 1}\\s+FY ${y.fy}\\s*$`),
      end: /^Total General Revenue Collections$/,
      columns: 3,
    },
    column: 2,
    columnLabel: revenueColumn,
  });
  const netRevenue = printedFigure(ctx, {
    doc: p.doc,
    page: p.revenue,
    pageLabel: revenuePageLabel,
    table: revenueTitle,
    row: "Net General Revenue Collections",
    column: revenueColumn,
    match: /^\s*Net General Revenue Collections\s/,
  });

  const notes = [
    `The Governor's recommended budget for Fiscal Year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy}), as the Office of Administration's ${p.doc === "mo-executive-budget-fy2022" ? "Executive Budget book prints it in its budget summary" : "Budget Summary of the Executive Budget prints it"}. Supplemental appropriations recommended for the current year (House Bill 14 or 15) are printed beside it and not read.`,
    `Operating spending is the Total Operating Budget; with new capital improvements it is the Grand Total (${spending.totals[0]?.value.amount.toLocaleString("en-US")} dollars). The Governor's later amendments to the recommendation are published separately and not read.`,
    `Revenue is the budgeted revenue estimate the recommendation rests on, General Revenue only (net of refunds: ${netRevenue.amount.toLocaleString("en-US")} dollars); federal and other funds' revenue is not printed.`,
  ];
  if (y.fy === 2024)
    notes.push(
      "The Budget Summary prints the Governor's capital improvements recommendation for FY 2024 as 0, so the Grand Total equals the operating budget.",
    );
  if (y.fy === 2025)
    notes.push(
      'OA\'s posted Budget Summary is marked "Updated 3/4/24 to correct totals" on its budget summary pages; that edition is read.',
    );
  if (y.fy === 2026)
    notes.push(
      `The posted Budget Summary is the "UPDATED" edition (budplan.oa.mo.gov, September 2025). Its FTE summary's Total Operating Budget row leaves out the 106 federal FTE of House Bill 20 that its department rows and Grand Total count; the Grand Total is recorded.`,
    );
  if (y.fy === 2026 || y.fy === 2027)
    notes.push(
      `The net General Revenue estimate equals the Consensus Revenue Estimate the Governor announced with the House Budget and Senate Appropriations chairs in December ${y.fy - 2} (governor.mo.gov press release, ${y.fy === 2027 ? "December 17, 2025: $13.65 billion" : "December 11, 2024: $13.56 billion"}).`,
    );
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's Executive Budget (recommended)",
    role: "budget_year",
    columnLabel: p.column,
    totals: [
      ...spending.totals,
      totalOf(positions, FTE_BASIS),
      totalOf(grPositions, FTE_GR_BASIS),
      totalOf(revenue, REVENUE_BASIS),
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: "general-revenue-net",
        basis: NET_REVENUE_BASIS,
        value: netRevenue,
      },
    ],
    tables: [...spending.tables, positions, grPositions, revenue],
    notes,
  };
}

/** What the veto session did, from the House's bill histories (read by hand; see the header). */
const OVERRIDES: Record<number, string> = {
  2027: "No override of these bills is recorded in the House's bill histories (as of November 30, 2026).",
  2026: "In the veto session of September 10, 2025 the House failed to override items of House Bills 3, 4, 8, 10 and 11; no veto was overridden.",
  2025: "In the veto session of September 11, 2024 the House failed to override an item of House Bill 2010; no veto was overridden.",
  2024: "In the veto session of September 13, 2023 the House voted to override items of House Bills 8 and 19 (Highway Patrol and Capitol Police pay, Interstate 44, a St. Louis police center), but the Senate adjourned sine die without taking them up (Senate Journal, Veto Session, September 13, 2023), so the vetoes stood.",
  2023: "No override of these bills was attempted in the 2022 veto session (the House's bill histories record none).",
  2022: "In the veto session of September 15, 2021 the House voted to override items of House Bills 4, 11, 12 and 19, but in the Senate the motions on House Bills 4 and 12 failed and none was made on House Bills 11 and 19 (Senate Journal, Veto Session, September 15, 2021), so the vetoes stood.",
};

/**
 * The override note, and where OA's next Totals by Department restates the year ("FY <yyyy> Final
 * Budget", its first column), the check that the restated operating total equals the After Veto
 * total, so no override or later change is missing from it.
 */
function overrideNote(ctx: PlaceContext, y: MoYear, afterVeto: number): string {
  const history = OVERRIDES[y.fy];
  if (!history) throw new Error(`FY ${y.fy}: no override history recorded`);
  const next = YEARS.find((n) => n.fy === y.fy + 1);
  if (!next) return history;
  const blocks = readSummary(ctx, {
    doc: next.adopted.doc,
    pages: next.adopted.pages,
    start: /^\s*Bill\s+Department\b/,
    mustShow: [new RegExp(`FY ${y.fy}`), /Final/],
    columns: 4,
    column: 0,
    end: /^Grand Total$/,
  });
  const restated = one(blocks, /^Total Operating Budget$/, next.adopted.doc).rows.Total.cells[0];
  if (restated === null || restated === undefined)
    throw new Error(`${next.adopted.doc}: no FY ${y.fy} Final total`);
  if (y.fy === 2023) {
    // The FY 2024 table restates FY 2023 on a different footing; it is reported, not used.
    if (figure(restated) === afterVeto)
      throw new Error("FY 2023: the restatement now agrees; update the note");
    return `${history} OA's Fiscal Year 2024 Totals by Department prints a different "FY 2023 Final Budget" (operating total ${figure(restated).toLocaleString("en-US")} dollars), and the FY 2024 Budget Summary prints FY 2023 appropriations of 47,127,074,237 dollars, General Revenue 367,966,000 dollars below this column; neither says why, so the After Veto column, the bills as signed, is kept.`;
  }
  if (figure(restated) !== afterVeto)
    throw new Error(
      `${next.adopted.doc}: FY ${y.fy} Final Budget ${restated} differs from the After Veto total ${afterVeto}`,
    );
  return `${history} OA's Fiscal Year ${next.fy} Totals by Department restates the year's operating budget ("FY ${y.fy} Final Budget") at the same total, ${afterVeto.toLocaleString("en-US")} dollars.`;
}

function adoptedSnapshot(ctx: PlaceContext, y: MoYear): BudgetSnapshot {
  const column = `FY ${y.fy} After Veto Recommendation Budget`;
  const money: TableArgs = {
    ctx,
    spec: {
      doc: y.adopted.doc,
      pages: y.adopted.pages,
      start: /^\s*Bill\s+Department\b/,
      mustShow: [new RegExp(`FY ${y.fy}`), /General Assembly/, /After Veto/, /Recommendation/],
      columns: 4,
      column: 2,
      end: /^Grand Total$/,
    },
    columnLabel: column,
    title: docTitle(y.adopted.doc),
  };
  const blocks = readSummary(ctx, money.spec);
  const spending = spendingTables(money, blocks, 1);
  const operating = one(blocks, /^Total Operating Budget$/, y.adopted.doc);
  const passed = operating.rows.Total.cells[1];
  const passedGr = operating.rows["General Revenue"].cells[1];
  if (passed === null || passed === undefined || passedGr === null || passedGr === undefined)
    throw new Error(`${y.adopted.doc}: no General Assembly Passed total`);
  const vetoed = figure(passed) - (spending.totals[1]?.value.amount ?? NaN);
  if (!(vetoed >= 0))
    throw new Error(`${y.adopted.doc}: the After Veto total is above the passed total`);
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "Appropriation bills as signed, after the Governor's vetoes",
    role: "budget_year",
    columnLabel: column,
    totals: spending.totals,
    tables: spending.tables,
    notes: [
      `The appropriation bills for Fiscal Year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy}) as truly agreed and finally passed, less the Governor's line-item vetoes, as the Office of Administration's ${docTitle(y.adopted.doc)} prints them in its After Veto column.`,
      `Vetoes: the After Veto column already leaves out every item the Governor vetoed or reduced, so nothing is subtracted. The same table's General Assembly Passed column totals ${figure(passed).toLocaleString("en-US")} dollars for the operating budget (General Revenue ${figure(passedGr).toLocaleString("en-US")}); the operating vetoes come to ${vetoed.toLocaleString("en-US")} dollars. ${overrideNote(ctx, y, spending.totals[1]?.value.amount ?? NaN)}`,
      "Supplemental appropriations for the year (passed in the next session) amend the adopted budget and are not recorded; nor are reappropriations of earlier years' authority.",
    ],
  };
}

function events(ctx: PlaceContext, y: MoYear): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  const press = (
    kind: BudgetEvent["kind"],
    doc: string,
    date: string,
    label: string,
    quote: string,
  ) =>
    out.push(
      quotedEvent(ctx, {
        kind,
        date,
        label,
        status: "held",
        receipt: {
          doc,
          page: null,
          pageLabel: "press release",
          table: "Press release",
          row: null,
          column: null,
          quote,
        },
      }),
    );
  if (y.fy === 2027) {
    press(
      "proposed_released",
      "mo-governor-sos-2026",
      "2026-01-13",
      "Governor Kehoe presents his Fiscal Year 2027 budget with the State of the State address",
      "January 13, 2026 Jefferson City Today, exactly one year since being sworn in as Missouri's 58th Governor, Governor Mike Kehoe delivered the 2026 State of the State Address to the Missouri General Assembly, outlining his legislative priorities and budget for Fiscal Year (FY) 2027",
    );
    press(
      "adopted",
      "mo-governor-signs-fy2027",
      "2026-06-30",
      "Governor Kehoe signs the Fiscal Year 2027 budget bills, with line-item vetoes",
      "June 30, 2026 Jefferson City Today, Governor Mike Kehoe signed the Fiscal Year 2027 (FY27) state operating and capital improvement budget bills",
    );
  }
  if (y.fy === 2026) {
    press(
      "proposed_released",
      "mo-governor-sos-2025",
      "2025-01-28",
      "Governor Kehoe presents his Fiscal Year 2026 budget priorities with the State of the State address",
      "January 28, 2025 Jefferson City Today, Governor Mike Kehoe delivered his first State of the State Address to the Missouri General Assembly, outlining his legislative and budget priorities for Fiscal Year 2026 (FY26)",
    );
    press(
      "adopted",
      "mo-governor-signs-fy2026",
      "2025-06-30",
      "Governor Kehoe signs the Fiscal Year 2026 budget bills, with 208 line-item vetoes",
      "today Governor Mike Kehoe signed the Fiscal Year 2026 (FY26) state operating and capital improvement budget bills",
    );
  }
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y.fy - 1}-07-01`,
      label: `Fiscal Year ${y.fy} begins; the operating appropriation bills take effect`,
      status: "held",
      receipt: {
        doc: y.billsPage.doc,
        page: null,
        pageLabel: "appropriation bills page",
        table: "House Bill effective dates",
        row: null,
        column: null,
        quote: y.billsPage.quote,
      },
    }),
  );
  return out;
}

function cycle(ctx: PlaceContext, y: MoYear): CycleDraft {
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal Year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), adoptedSnapshot(ctx, y)],
    notes: [
      "Stages come from the document: the Governor's Budget Summary is the proposal, the Office of Administration's Totals by Department after the Governor signs the bills is the enacted budget. Their column headers are recorded as printed.",
      "Missouri's Governor presents the budget in January, with the Consensus Revenue Estimate agreed in December; the General Assembly passes the appropriation bills in early May; the Governor signs them, with line-item vetoes, by June 30, and the veto session in September may override vetoes.",
      ...(y.fy < 2026
        ? [
            "Dates of the proposal, passage and signing are not recorded for this year: the Governor's press releases from before 2025 are no longer on governor.mo.gov, the House's bill pages are refused by its robots.txt, and the signed letters are scanned images.",
          ]
        : [
            "Dates of passage are not recorded: the House's bill histories are published as a zip of XML files, which the schema does not take, and its bill pages are refused by its robots.txt.",
          ]),
    ],
  };
}

export const MISSOURI: PlaceBudgetSpec = {
  placeId: "29",
  placeName: "Missouri",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is appropriations, legal authority to spend set before the year; Census counts what was spent. Agencies lapse unspent authority, and the Governor may restrict General Revenue spending during the year.",
          "Transfers between the State's funds are appropriated and counted in the budget where they are made, so that money is counted again where it is spent; Census counts each dollar once.",
          "FY 2024's appropriations include federal pandemic relief (House Bill 20, American Rescue Plan Act), much of which was spent in later years or reappropriated; Census counts it in the year spent.",
          "Census counts capital outlay when spent, including spending from capital appropriations of earlier years carried forward by reappropriation; the budget counts only the year's new capital improvement appropriations.",
          "Census state government finances include the public universities' spending from their own revenue (tuition, auxiliaries), which the appropriation bills do not appropriate; they count only the State's aid to the universities.",
          "Census general expenditure leaves out insurance trust spending (unemployment compensation, employee retirement) and liquor stores; whatever of these the bills appropriate is in the budget only.",
        ],
      },
    ],
    unavailable: null,
  },
};
