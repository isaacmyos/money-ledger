// Michigan (state government). Fiscal year October 1 to September 30, named for the year it ends
// (FY 2026-27 is October 1, 2026 to September 30, 2027). The budget is annual: in February the
// Governor presents the executive budget recommendation, the Legislature passes the budget bills
// (since FY 2020-21 an Education omnibus and a General omnibus) and the Governor signs them,
// sometimes with line-item vetoes. Supplemental appropriations later in the year amend the adopted
// budget and are not recorded.
//
// Figures come from the Legislature's two nonpartisan fiscal agencies, read by ./fiscal.ts:
// - Proposed: the House Fiscal Agency's "Review and Analysis of the FY <yyyy-yy> Executive Budget
//   Recommendation" (February or March), Table 1 "FY <yyyy-yy> Executive Budget Recommendation by
//   Source of Funds", its table of FTE positions, and its GF/GP revenue estimates.
// - Adopted: the House Fiscal Agency's "Appropriations Summary and Analysis" for the fiscal year,
//   Table 1 "FY <yyyy-yy> Enacted Appropriations by Source of Funds", its table of authorized FTE
//   positions, and its GF/GP revenue estimates. For FY 2019-20, whose HFA summary prints only
//   year-to-date appropriations (supplementals included), the adopted figures come from the Senate
//   Fiscal Agency's "FY 2019-20 Appropriations Report, Part II - Initial Appropriations" (Table 5,
//   Table 19).
// A snapshot's stage comes from the edition of the report (editionStage), never from a column
// header; the column the figures come from must name the same stage. Pages are PDF indexes;
// pageLabel gives the agency's printed folio.
//
// Dates come from SFA's Part II reports (the Governor's presentation, the Legislature's passage and,
// through FY 2021-22, the signing), SFA's FY 2026-27 Part I report (the FY 2026-27 presentation),
// and the Legislature's bill pages (final passage and the Governor's approval of the omnibus bills).
//
// Not used, and why:
// - The State Budget Office's own Executive Budget books and the signed budget bills on
//   www.michigan.gov: every page answers the workspace with HTTP 403 (Akamai "Access Denied"),
//   checked 2026-12-12. The fiscal agencies' tables print the same Gross and GF/GP figures by
//   department (for FY 2026-27, HFA's and SFA's Table 1 agree to the dollar).
// - SFA's Part II report for FY 2023-24: its summary tables' headings and total rows are set in a
//   font without a text mapping, so the totals cannot be read; HFA's summary is used for every
//   year it covers.
//
// www.house.mi.gov serves its certificate without the "DigiCert Global G3 TLS ECC SHA384 2020 CA1"
// intermediate, so curl cannot verify it with the default trust store. It verifies with that
// intermediate added (https://cacerts.digicert.com/DigiCertGlobalG3TLSECCSHA3842020CA1-1.crt,
// SHA-256 69:9E:D6:5B:DD:3D:5E:79:07:76:D1:65:EA:7A:32:5B:7A:EA:F4:19:64:79:21:A9:2F:F2:8B:B0:68:0D:72:BA,
// chaining to DigiCert Global Root G3 in the system store): CURL_CA_BUNDLE pointing at the bundle
// plus the intermediate. TLS verification stays on, as for Connecticut, Florida and Ohio.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { cell, editionStage, folio, readRows, type SheetRow } from "./fiscal.ts";

const HFA = "Michigan House Fiscal Agency";
const SFA = "Michigan Senate Fiscal Agency";
const LEGISLATURE = "Michigan Legislature (Legislative Service Bureau)";
const TERMS =
  "Public record of the State of Michigan, published by the Michigan Legislature and its fiscal agencies; no license stated, reused as a public record with attribution";

type Stage = BudgetSnapshot["stage"];

/** "2026-27" for fiscal year 2027. */
const fyLabel = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;

// ---- documents ----

function hfaExec(fy: number): DocumentSpec {
  const short = `${String(fy - 1).slice(2)}-${String(fy).slice(2)}`;
  return {
    id: `hfa-exec-review-fy${fy}`,
    title: `Review and Analysis of the FY ${fyLabel(fy)} Executive Budget Recommendation`,
    publisher: HFA,
    url: `https://www.house.mi.gov/hfa/PDF/Alpha/Review_Analysis_ExecRec_Budget_FY${short}.pdf`,
    format: "pdf",
    file: `hfa-exec-review-fy${fy}.pdf`,
    coversYear: fy,
    terms: TERMS,
  };
}

function hfaSummary(fy: number): DocumentSpec {
  const short = `${String(fy - 1).slice(2)}-${String(fy).slice(2)}`;
  return {
    id: `hfa-appropriations-summary-fy${fy}`,
    title: `State of Michigan Fiscal Year ${fyLabel(fy)} Appropriations Summary and Analysis`,
    publisher: HFA,
    url: `https://www.house.mi.gov/hfa/PDF/RevenueForecast/Summ_Analysis_fy${short}.pdf`,
    format: "pdf",
    file: `hfa-appropriations-summary-fy${fy}.pdf`,
    coversYear: fy,
    terms: TERMS,
  };
}

function sfaInitial(fy: number, record: number): DocumentSpec {
  return {
    id: `sfa-initial-appropriations-fy${fy}`,
    title: `FY ${fyLabel(fy)} Appropriations Report, Part II - Initial Appropriations`,
    publisher: SFA,
    url: `https://sfa.senate.michigan.gov/api/Archive/DownloadRecord?id=${record}`,
    format: "pdf",
    file: `sfa-initial-appropriations-fy${fy}.pdf`,
    coversYear: fy,
    terms: TERMS,
  };
}

const SFA_GOVS_REC_2027: DocumentSpec = {
  id: "sfa-governors-recommendation-fy2027",
  title: "Overview of Governor Whitmer's FY 2026-2027 Budget, Appropriations Report - Part 1",
  publisher: SFA,
  url: "https://sfa.senate.michigan.gov/api/Archive/DownloadRecord?id=2808",
  format: "pdf",
  file: "sfa-governors-recommendation-fy2027.pdf",
  coversYear: 2027,
  terms: TERMS,
};

/** A bill's page on legislature.mi.gov: "2026-SB-0878". */
function billPage(object: string, title: string, coversYear: number): DocumentSpec {
  return {
    id: `bill-${object.toLowerCase()}`,
    title,
    publisher: LEGISLATURE,
    url: `https://www.legislature.mi.gov/Bills/Bill?ObjectName=${object}`,
    format: "html",
    file: `bill-${object.toLowerCase()}.html`,
    coversYear,
    terms: TERMS,
  };
}

const SFA_INITIAL: Record<number, DocumentSpec> = {
  2020: sfaInitial(2020, 2830),
  2021: sfaInitial(2021, 2831),
  2022: sfaInitial(2022, 2832),
  2023: sfaInitial(2023, 2833),
  2024: sfaInitial(2024, 2834),
  2025: sfaInitial(2025, 2835),
  2026: sfaInitial(2026, 2836),
};

const BILLS = {
  sb845_2022: billPage("2022-SB-0845", "Senate Bill 845 of 2022 (Public Act 144 of 2022)", 2023),
  hb5783_2022: billPage("2022-HB-5783", "House Bill 5783 of 2022 (Public Act 166 of 2022)", 2023),
  sb173_2023: billPage("2023-SB-0173", "Senate Bill 173 of 2023 (Public Act 103 of 2023)", 2024),
  hb4437_2023: billPage("2023-HB-4437", "House Bill 4437 of 2023 (Public Act 119 of 2023)", 2024),
  hb5507_2024: billPage("2024-HB-5507", "House Bill 5507 of 2024 (Public Act 120 of 2024)", 2025),
  sb747_2024: billPage("2024-SB-0747", "Senate Bill 747 of 2024 (Public Act 121 of 2024)", 2025),
  sb166_2025: billPage("2025-SB-0166", "Senate Bill 166 of 2025 (Public Act 15 of 2025)", 2026),
  hb4706_2025: billPage("2025-HB-4706", "House Bill 4706 of 2025 (Public Act 22 of 2025)", 2026),
  sb878_2026: billPage("2026-SB-0878", "Senate Bill 878 of 2026 (Public Act 21 of 2026)", 2027),
  hb5630_2026: billPage("2026-HB-5630", "House Bill 5630 of 2026 (Public Act 25 of 2026)", 2027),
};

// ---- names ----

/** Renames that need judgment, keyed by the tidied printed name. */
const ALIASES: Readonly<Record<string, string>> = {
  "Labor and Economic Opportunity (MSF)": "Labor and Economic Opportunity",
  "Labor and Economic Devel. (MSF)": "Labor and Economic Opportunity",
  "Talent and Economic Devel. (MSF)": "Talent and Economic Development",
  "Lifelong Ed., Adv., and Potential": "Lifelong Education, Advancement, and Potential",
  "Lifelong Ed., Advance., and Potential": "Lifelong Education, Advancement, and Potential",
  "Tech., Mgmt. and Budget: Operations": "Technology, Management, and Budget: Operations",
  "Tech., Mgmt. and Budget: SBA Rent":
    "Technology, Management, and Budget: State Building Authority Rent",
  "Tech., Management, and Budget": "Technology, Management, and Budget",
  "Technology, Management, and Budget": "Technology, Management, and Budget",
  Executive: "Executive Office",
  "Treasury (Debt Service)": "Treasury: Debt Service",
  "Treasury (Operations)": "Treasury: Operations",
  "Treasury (Revenue Sharing)": "Treasury: Revenue Sharing",
  "Personal Income Tax": "Individual Income Tax",
  [tidyName("IDG/IDT")]: "Interdepartmental Grants and Transfers",
  [tidyName("IDGs")]: "Interdepartmental Grants and Transfers",
  [tidyName("GF/GP")]: "General Fund/General Purpose",
  [tidyName("General Fund/General Purpose")]: "General Fund/General Purpose",
  [tidyName("Local & Private")]: "Local and Private",
};

// ---- the reports' tables ----

/** How one report prints its source-of-funds table. */
interface FundsTable {
  page: number;
  /** The table's title as printed (checked on the page, case-insensitive). */
  title: string;
  /** The column-name prefix for receipts: "FY 2026-27 Executive Budget Recommendation". */
  columnPrefix: string;
  /** The column headers, left to right, as printed. */
  headers: string[];
  /** The total row's label. */
  total: RegExp;
}

interface PositionsTable {
  page: number;
  title: string;
  /** The budget year's column header as printed ("Executive Recommendation FY 2026-27"). */
  column: string;
  /** Words that must be printed in the budget year's column header. */
  headerWords: RegExp[];
  total: RegExp;
  basisKey: string;
  basis: string;
}

interface RevenueTable {
  page: number;
  title: string;
  /** "January 2026": the Consensus Revenue Estimating Conference the estimates come from. */
  conference: string;
  /** Figures per row (the budget year is always the second figure). */
  columns: number;
  /** The page whose text names the conference (the table's page, or the section's first page). */
  conferencePage: number;
}

interface Edition {
  doc: DocumentSpec;
  stageLabel: string;
  funds: FundsTable;
  positions: PositionsTable;
  revenue: RevenueTable | null;
  notes: string[];
}

const HFA_HEADERS = [
  "Gross",
  "IDG/IDT",
  "Adjusted Gross",
  "Federal",
  "Local",
  "Private",
  "State Restricted",
  "GF/GP",
];
const SFA_HEADERS = [
  "Gross",
  "IDGs",
  "Adjusted Gross",
  "Federal",
  "Local & Private",
  "State Restricted",
  "General Fund/General Purpose",
];

const BASIS_KEY = {
  gross: "mi-gross-part1",
  adjusted: "mi-adjusted-gross-part1",
  fteHfa: "mi-fte-hfa",
  fteSfa: "mi-fte-sfa-classified",
  revenue: "mi-gfgp-revenue-crec",
};

const BASIS = {
  gross:
    "Gross Part 1 (line-item) appropriations from every fund source (federal, local, private, state restricted and General Fund/General Purpose) plus interdepartmental grants and transfers (IDG/IDT), as the fiscal agency totals them by department; money one department pays another is counted in both. Appropriations made in boilerplate sections outside Part 1 (contingent receive-and-expend authorizations) and capital outlay appropriated in other acts are not included.",
  adjusted:
    "Adjusted Gross Part 1 appropriations: Gross less interdepartmental grants and transfers (IDG/IDT), so money one department pays another is counted once.",
  general:
    "General Fund/General Purpose (GF/GP) Part 1 appropriations: the State's unrestricted general revenue. State restricted revenue, part of which is also held in the General Fund, is not included.",
  fteHfa:
    "Authorized full-time equated (FTE) positions by department, as the House Fiscal Agency's table counts them (classified, unclassified and nonlegislative exempt positions).",
  fteSfa:
    "Full-time equated classified positions by department, as the Senate Fiscal Agency's table counts them (exempt positions in the Judiciary included).",
  revenue:
    "General Fund/General Purpose revenue as estimated at the Consensus Revenue Estimating Conference, net of refunds and earmarks to other funds, in millions of dollars; not actual collections.",
};

const SPENDING_TITLE = (t: FundsTable) => t.title;

function hfaExecEdition(
  fy: number,
  pages: { funds: number; positions: number; revenue: number },
  conference: string,
  notes: string[] = [],
): Edition {
  const l = fyLabel(fy);
  return {
    doc: hfaExec(fy),
    stageLabel: "Governor's executive budget recommendation",
    funds: {
      page: pages.funds,
      title: `FY ${l} Executive Budget Recommendation by Source of Funds`,
      columnPrefix: `FY ${l} Executive Budget Recommendation`,
      headers: HFA_HEADERS,
      total: /^TOTAL APPROPRIATIONS$/,
    },
    positions: {
      page: pages.positions,
      title: "Full-Time Equated (FTE) Positions",
      column: `Executive Recommendation FY ${l}`,
      headerWords: [/Executive/, /Recommendation/, new RegExp(`FY ${l}`)],
      total: /^TOTAL FTE APPROPRIATIONS$/,
      basisKey: BASIS_KEY.fteHfa,
      basis: BASIS.fteHfa,
    },
    revenue: {
      page: pages.revenue,
      title: "GF/GP Revenue Estimates",
      conference,
      columns: 7,
      conferencePage: pages.revenue,
    },
    notes,
  };
}

function hfaSummaryEdition(
  fy: number,
  conference: string,
  notes: string[] = [],
  pages = { funds: 23, positions: 26, revenue: 13 },
): Edition {
  const l = fyLabel(fy);
  return {
    doc: hfaSummary(fy),
    stageLabel: "Enacted appropriations",
    funds: {
      page: pages.funds,
      title: `FY ${l} Enacted Appropriations by Source of Funds`,
      columnPrefix: `FY ${l} Enacted Appropriations`,
      headers: HFA_HEADERS,
      total: /^TOTAL APPROPRIATIONS$/,
    },
    positions: {
      page: pages.positions,
      title: "Authorized Full-Time Equated (FTE) Positions",
      column: `FY ${l} Enacted`,
      headerWords: [/Enacted/, new RegExp(`FY ${l}`)],
      total: /^TOTAL FTE POSITIONS$/,
      basisKey: BASIS_KEY.fteHfa,
      basis: BASIS.fteHfa,
    },
    revenue: {
      page: pages.revenue,
      title: "GF/GP Revenue Estimates",
      conference,
      columns: 4,
      conferencePage: pages.revenue - 1,
    },
    notes,
  };
}

// ---- reading ----

function pageCite(
  ctx: PlaceContext,
  doc: string,
  page: number,
): { page: number; pageLabel: string } {
  return { page, pageLabel: folio(ctx.pageText(doc, page)) };
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Throws unless the page prints `title` (case and spacing ignored). */
function expectTitle(ctx: PlaceContext, doc: string, page: number, title: string): void {
  if (!collapse(ctx.pageText(doc, page)).toLowerCase().includes(title.toLowerCase()))
    throw new Error(`${doc} p${page}: "${title}" is not printed on the page`);
}

function line(
  where: { doc: string; page: number; pageLabel: string },
  table: string,
  original: string,
  amount: number,
  column: string,
): BudgetLine {
  const { name, key } = normalizeLabel(original, ALIASES);
  return {
    key,
    name,
    original,
    amount,
    receipt: { doc: where.doc, ...pageOf(where), table, row: original, column },
  };
}

const pageOf = (w: { page: number; pageLabel: string }) => ({
  page: w.page,
  pageLabel: w.pageLabel,
});

function value(
  where: { doc: string; page: number; pageLabel: string },
  table: string,
  row: string,
  column: string,
  amount: number,
): BudgetValue {
  const receipt: BudgetCite = { doc: where.doc, ...pageOf(where), table, row, column };
  return { amount, receipt };
}

interface FundsRead {
  byDepartment: BudgetTable;
  general: BudgetTable;
  bySource: BudgetTable;
  totals: BudgetTotal[];
  columnLabel: string;
}

function readFunds(ctx: PlaceContext, e: Edition): FundsRead {
  const t = e.funds;
  const doc = e.doc.id;
  expectTitle(ctx, doc, t.page, t.title);
  const where = { doc, ...pageCite(ctx, doc, t.page) };
  const text = ctx.pageText(doc, t.page);
  const header = new RegExp(
    `^\\s*Department/Budget Area\\s+${t.headers.length === 8 ? "Gross\\s+IDG/IDT" : "Gross\\s+IDGs"}`,
  );
  const rows = readRows(text, { start: header, end: t.total, columns: t.headers.length });
  const total = rows.at(-1) as SheetRow;
  const body = rows.slice(0, -1);
  const col = (name: string) => {
    const i = t.headers.indexOf(name);
    if (i < 0) throw new Error(`${doc}: no column ${name}`);
    return i;
  };
  const label = (name: string) => `${t.columnPrefix}: ${name}`;
  const gfName = t.headers.at(-1) as string;
  const amount = (row: SheetRow, name: string) => cell(row, col(name));

  const departmentTable = (
    id: string,
    scope: "all_funds" | "general_fund",
    name: string,
  ): BudgetTable => {
    const lines: BudgetLine[] = [];
    for (const r of body) {
      const a = amount(r, name);
      if (a === null || a === 0) continue;
      lines.push(line(where, SPENDING_TITLE(t), r.label, a, label(name)));
    }
    const sum = amount(total, name);
    if (sum === null) throw new Error(`${doc}: the ${name} total is blank`);
    return {
      id,
      measure: "spending",
      scope,
      dimension: "department",
      basisKey: BASIS_KEY.gross,
      precision: 1,
      title: SPENDING_TITLE(t),
      total: value(where, SPENDING_TITLE(t), total.label, label(name), sum),
      lines,
    };
  };

  const byDepartment = departmentTable("spending-all-funds-by-department", "all_funds", "Gross");
  const general = departmentTable("spending-general-fund-by-department", "general_fund", gfName);

  // The total row, split by fund source: IDG/IDT plus the sources of Adjusted Gross make Gross.
  const sources = t.headers.filter((h) => h !== "Gross" && h !== "Adjusted Gross");
  const sourceLines: BudgetLine[] = [];
  for (const s of sources) {
    const a = amount(total, s);
    if (a === null || a === 0) continue;
    sourceLines.push(line(where, SPENDING_TITLE(t), s, a, label(s)));
  }
  const sourceTitle = `${SPENDING_TITLE(t)} (total row, by source of funds)`;
  const bySource: BudgetTable = {
    id: "spending-all-funds-by-fund-source",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.gross,
    precision: 1,
    title: sourceTitle,
    total: byDepartment.total,
    lines: sourceLines.map((l) => ({ ...l, receipt: { ...l.receipt, row: total.label } })),
  };
  const adjusted = amount(total, "Adjusted Gross");
  if (adjusted === null) throw new Error(`${doc}: the Adjusted Gross total is blank`);
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS_KEY.gross,
      basis: BASIS.gross,
      value: byDepartment.total,
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS_KEY.gross,
      basis: BASIS.general,
      value: general.total,
    },
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS_KEY.adjusted,
      basis: BASIS.adjusted,
      value: value(where, SPENDING_TITLE(t), total.label, label("Adjusted Gross"), adjusted),
    },
  ];
  return { byDepartment, general, bySource, totals, columnLabel: label("Gross") };
}

function readPositions(ctx: PlaceContext, e: Edition): { table: BudgetTable; total: BudgetTotal } {
  const t = e.positions;
  const doc = e.doc.id;
  expectTitle(ctx, doc, t.page, t.title);
  const text = ctx.pageText(doc, t.page);
  for (const w of t.headerWords)
    if (!w.test(text)) throw new Error(`${doc} p${t.page}: the positions header lacks ${w}`);
  const where = { doc, ...pageCite(ctx, doc, t.page) };
  const rows = readRows(text, {
    start: /^\s*Department\/Budget Area\b/,
    end: t.total,
    columns: 4,
  });
  const total = rows.at(-1) as SheetRow;
  const lines: BudgetLine[] = [];
  for (const r of rows.slice(0, -1)) {
    const a = cell(r, 1);
    if (a === null || a === 0) continue;
    lines.push(line(where, t.title, r.label, a, t.column));
  }
  const sum = cell(total, 1);
  if (sum === null) throw new Error(`${doc}: the positions total is blank`);
  const table: BudgetTable = {
    id: "positions-by-department",
    measure: "positions",
    scope: "all_funds",
    dimension: "department",
    basisKey: t.basisKey,
    precision: 0.1,
    title: t.title,
    total: value(where, t.title, total.label, t.column, sum),
    lines,
  };
  return {
    table,
    total: {
      measure: "positions",
      scope: "all_funds",
      basisKey: t.basisKey,
      basis: t.basis,
      value: table.total,
    },
  };
}

function readRevenue(
  ctx: PlaceContext,
  e: Edition,
  fy: number,
): { table: BudgetTable; total: BudgetTotal } | null {
  const t = e.revenue;
  if (!t) return null;
  const doc = e.doc.id;
  const text = ctx.pageText(doc, t.page);
  const lines0 = text.split("\n");
  const titleAt = lines0.findIndex((l) =>
    /GENERAL FUND\/GENERAL PURPOSE REVENUE ESTIMATES|GF\/GP REVENUE ESTIMATES/.test(l),
  );
  if (titleAt < 0) throw new Error(`${doc} p${t.page}: no GF/GP revenue estimates table`);
  const conference = new RegExp(`${t.conference} Consensus Revenue Estimating Conference`);
  if (!conference.test(collapse(ctx.pageText(doc, t.conferencePage))))
    throw new Error(
      `${doc} p${t.conferencePage}: the page does not name the ${t.conference} conference`,
    );
  // The column header: the last line naming fiscal years above the first row (income tax), the
  // budget year second. A line above it may name the years compared ("FY 2026-27 ... FY 2027-28").
  const tail = lines0.slice(titleAt);
  const firstRow = tail.findIndex((l) => /^\s*(Individual|Personal) Income Tax\b/.test(l));
  const header =
    tail
      .slice(0, Math.max(0, firstRow))
      .filter((l) => /FY \d{4}-\d{2}\s+FY \d{4}-\d{2}/.test(l))
      .at(-1) ?? "";
  const years = [...header.matchAll(/FY (\d{4}-\d{2})/g)].map((m) => m[1]);
  if (years[0] !== fyLabel(fy - 1) || years[1] !== fyLabel(fy))
    throw new Error(`${doc} p${t.page}: revenue columns are ${years.join(", ")}`);
  const rows = readRows(tail.join("\n"), {
    start: new RegExp(
      header
        .trim()
        .replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")
        .replace(/\s+/g, "\\s+"),
    ),
    end: /^Net (Total )?GF\/GP Revenue$/,
    columns: t.columns,
    skip: /^GF\/GP Tax Revenue\b/,
  });
  const where = { doc, ...pageCite(ctx, doc, t.page) };
  const column = `FY ${fyLabel(fy)}`;
  const title = `Budgeted revenue estimate (${t.title}, ${t.conference} Consensus Revenue Estimating Conference, millions of dollars)`;
  const millions = (n: number) => Math.round(n * 1_000_000);
  const lines: BudgetLine[] = [];
  const total = rows.at(-1) as SheetRow;
  for (const r of rows.slice(0, -1)) {
    const a = cell(r, 1);
    if (a === null || a === 0) continue;
    lines.push(line(where, title, r.label, millions(a), column));
  }
  const sum = cell(total, 1);
  if (sum === null) throw new Error(`${doc}: the revenue total is blank`);
  const table: BudgetTable = {
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS_KEY.revenue,
    precision: 100_000,
    title,
    total: value(where, title, total.label, column, millions(sum)),
    lines,
  };
  return {
    table,
    total: {
      measure: "revenue",
      scope: "general_fund",
      basisKey: BASIS_KEY.revenue,
      basis: BASIS.revenue,
      value: table.total,
    },
  };
}

const COMMON_NOTES: Record<Stage, string[]> = {
  proposed: [
    "Read from the House Fiscal Agency's review of the Governor's executive budget recommendation: Table 1 (by department and source of funds), its table of FTE positions and its GF/GP revenue estimates. The State Budget Office's own budget book on michigan.gov could not be read from the workspace (HTTP 403).",
    "Revenue is the budgeted revenue estimate the recommendation was built on: the consensus estimates of the January Consensus Revenue Estimating Conference, as the review prints them; revenue changes the Governor proposed are described in the review and are not added to them. It is an estimate, not actual collections.",
  ],
  adopted: [
    "Read from the House Fiscal Agency's summary of the enacted appropriations: Table 1 (by department and source of funds), its table of authorized FTE positions and its GF/GP revenue estimates. Supplemental appropriations enacted later in the fiscal year are not included.",
    "Revenue is the budgeted revenue estimate the enacted budget was built on (the May Consensus Revenue Estimating Conference, unless the snapshot says otherwise), as the summary prints it. It is an estimate, not actual collections.",
  ],
};

function snapshot(ctx: PlaceContext, e: Edition, fy: number): BudgetSnapshot {
  const stage = editionStage(e.doc.title);
  const funds = readFunds(ctx, e);
  const positions = readPositions(ctx, e);
  const revenue = readRevenue(ctx, e, fy);
  const tables = [funds.byDepartment, funds.general, funds.bySource, positions.table];
  const totals = [...funds.totals, positions.total];
  if (revenue) {
    tables.push(revenue.table);
    totals.push(revenue.total);
  }
  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: e.stageLabel,
    role: "budget_year",
    columnLabel: funds.columnLabel,
    totals,
    tables,
    notes: [...(e.doc.publisher === HFA ? COMMON_NOTES[stage] : []), ...e.notes],
  };
}

// ---- events ----

const sfaCite = (ctx: PlaceContext, doc: DocumentSpec, page: number, quote: string) => ({
  doc: doc.id,
  ...pageCite(ctx, doc.id, page),
  table: "Overview",
  row: null,
  column: null,
  quote,
});

const billCite = (doc: DocumentSpec, quote: string) => ({
  doc: doc.id,
  page: null,
  pageLabel: "bill page, History table",
  table: "History",
  row: null,
  column: null,
  quote,
});

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  receipt: BudgetCite & { quote: string };
}

const presented = (
  ctx: PlaceContext,
  fy: number,
  date: string,
  doc: DocumentSpec,
  page: number,
  quote: string,
): EventSpec => ({
  kind: "proposed_released",
  date,
  label: `Governor Whitmer presents the FY ${fyLabel(fy)} executive budget recommendation`,
  receipt: sfaCite(ctx, doc, page, quote),
});

const passedSfa = (
  ctx: PlaceContext,
  date: string,
  label: string,
  doc: DocumentSpec,
  quote: string,
): EventSpec => ({ kind: "adopted", date, label, receipt: sfaCite(ctx, doc, 9, quote) });

const fromBill = (date: string, label: string, doc: DocumentSpec, quote: string): EventSpec => ({
  kind: "adopted",
  date,
  label,
  receipt: billCite(doc, quote),
});

// ---- years ----

interface Year {
  fy: number;
  proposed: Edition;
  adopted: Edition;
  events: (ctx: PlaceContext) => EventSpec[];
  notes: string[];
}

const SFA_2020_EDITION: Edition = {
  doc: SFA_INITIAL[2020] as DocumentSpec,
  stageLabel: "Initial appropriations (as enacted)",
  funds: {
    page: 16,
    title: "Appropriations by Source of Funds FY 2019-20 Initial Appropriations",
    columnPrefix: "FY 2019-20 Initial Appropriations",
    headers: SFA_HEADERS,
    total: /^TOTAL BUDGET AREA APPROPS$/,
  },
  positions: {
    page: 46,
    title: "Full-Time Equated Positions",
    column: "FY 2019-20 Initial Positions",
    headerWords: [/Initial/, /FY 2019-20/],
    total: /^TOTAL POSITIONS$/,
    basisKey: BASIS_KEY.fteSfa,
    basis: BASIS.fteSfa,
  },
  revenue: null,
  notes: [
    "Read from the Senate Fiscal Agency's FY 2019-20 Part II report (initial appropriations): Table 5 (by department and source of funds) and Table 19 (classified FTE positions). The House Fiscal Agency's FY 2019-20 summary prints year-to-date appropriations, with supplementals, so it is not used for this year.",
    "SFA's initial appropriations for FY 2019-20 reflect the budget bills as signed on September 30, 2019 (after line-item vetoes of $947.1 million Gross) and the State Administrative Board transfers of October 1, 2019, which moved funds between line items within departments and did not change any department's Gross (SFA Part II report, page 1). Supplementals enacted later are not included.",
    "SFA's department list differs from HFA's: it does not split the Auditor General from the Legislature or the State Building Authority rent from Technology, Management, and Budget, and it combines local and private funds. Its positions are classified positions only.",
    "Revenue is not recorded for this snapshot: the House Fiscal Agency's FY 2019-20 summary is year-to-date, and SFA's report prints revenue estimates revised after enactment.",
  ],
};

const YEARS: Year[] = [
  {
    fy: 2027,
    proposed: hfaExecEdition(2027, { funds: 21, positions: 25, revenue: 11 }, "January 2026", [
      "The recommendation moves $9,331.4 million Gross of Medicaid special payments funded by the hospital Quality Assurance Assessment Program and the Insurance Provider Assessment from boilerplate receive-and-expend authorization (Sec. 1833 and 1834) back into Part 1 (HFA review, Overview pages 2 and 13, and Budget Detail page 63, item 4, Provider Tax Revenue Reincorporation). The FY 2025-26 enacted budget had moved them out of Part 1, so the recommendation's Gross and Adjusted Gross are not comparable with the enacted figures of either year on that account; GF/GP is unaffected.",
    ]),
    adopted: hfaSummaryEdition(2027, "May 2026", [
      "Health and Human Services' enacted Part 1 Gross ($30.7 billion) is close to FY 2025-26's ($30.0 billion), not the Governor's $41.0 billion, which included the reincorporated Medicaid special payments (see the proposed snapshot's note).",
    ]),
    events: (ctx) => [
      presented(
        ctx,
        2027,
        "2026-02-11",
        SFA_GOVS_REC_2027,
        5,
        "On February 11, 2026, Governor Gretchen Whitmer presented her Executive Budget recommendations",
      ),
      fromBill(
        "2026-07-03",
        "The Senate and House adopt the conference report on the General omnibus budget bill (Senate Bill 878)",
        BILLS.sb878_2026,
        "7/03/2026 SJ 62 Pg. 858 SENATE ADOPTED CONFERENCE REPORT WITH IMMEDIATE EFFECT",
      ),
      fromBill(
        "2026-07-03",
        "The House and Senate adopt the conference report on the Education omnibus budget bill (House Bill 5630)",
        BILLS.hb5630_2026,
        "7/03/2026 SJ 62 Pg. 861 SENATE ADOPTED CONFERENCE REPORT WITH IMMEDIATE EFFECT",
      ),
      fromBill(
        "2026-07-21",
        "Governor Whitmer approves the General omnibus (Public Act 21 of 2026)",
        BILLS.sb878_2026,
        "APPROVED BY GOVERNOR 7/21/2026 12:50 PM",
      ),
      fromBill(
        "2026-07-21",
        "Governor Whitmer approves the Education omnibus (Public Act 25 of 2026)",
        BILLS.hb5630_2026,
        "approved by the Governor 07/21/2026 01:48 PM",
      ),
    ],
    notes: [],
  },
  {
    fy: 2026,
    proposed: hfaExecEdition(2026, { funds: 22, positions: 26, revenue: 11 }, "January 2025"),
    adopted: hfaSummaryEdition(2026, "May 2025", [
      "The enacted budget moved $6,016.6 million Gross of hospital Quality Assurance Assessment Program payments and $3,314.8 million Gross of Insurance Provider Assessment payments (with their federal match; no GF/GP) out of Part 1 into boilerplate receive-and-expend authorizations (Sec. 1834 and 1833) that take effect only if the revenue is available (HFA summary, Budget Detail page 75, Health and Human Services items 4 and 5). They are not in these Part 1 figures. Health and Human Services' Part 1 Gross is $30.0 billion here against $39.2 billion in the Governor's recommendation, whose review mentions no such move.",
    ]),
    events: (ctx) => [
      presented(
        ctx,
        2026,
        "2025-02-05",
        SFA_INITIAL[2026] as DocumentSpec,
        9,
        "On February 5, 2025, Governor Gretchen Whitmer presented her Executive Budget recommendations",
      ),
      passedSfa(
        ctx,
        "2025-10-03",
        "The Legislature passes the Education omnibus (Senate Bill 166) and the General omnibus (House Bill 4706)",
        SFA_INITIAL[2026] as DocumentSpec,
        "On October 3, 2025, the Legislature passed the FY 2025-26 Education omnibus budget bill",
      ),
      fromBill(
        "2025-10-07",
        "Governor Whitmer approves the Education omnibus (Public Act 15 of 2025)",
        BILLS.sb166_2025,
        "APPROVED BY GOVERNOR 10/7/2025 12:00 PM",
      ),
      fromBill(
        "2025-10-07",
        "Governor Whitmer approves the General omnibus (Public Act 22 of 2025)",
        BILLS.hb4706_2025,
        "approved by the Governor 10/07/2025 12:14 PM",
      ),
    ],
    notes: [
      "The budget was passed on October 3 and signed on October 7, 2025, after fiscal year 2026 began on October 1 (SFA Part II report; bill pages).",
    ],
  },
  {
    fy: 2025,
    proposed: hfaExecEdition(2025, { funds: 22, positions: 26, revenue: 11 }, "January 2024"),
    adopted: hfaSummaryEdition(2025, "May 2024", [
      "The Senate Fiscal Agency's Part II report prints FY 2024-25 initial Gross appropriations of $82,515,538,300, $315,300 more than this HFA total; the difference is not reconciled here.",
    ]),
    events: (ctx) => [
      presented(
        ctx,
        2025,
        "2024-02-07",
        SFA_INITIAL[2025] as DocumentSpec,
        9,
        "On February 7, 2024, Governor Gretchen Whitmer presented her Executive Budget recommendations",
      ),
      passedSfa(
        ctx,
        "2024-06-27",
        "The Legislature passes the Education omnibus (House Bill 5507) and the General omnibus (Senate Bill 747)",
        SFA_INITIAL[2025] as DocumentSpec,
        "On June 27, 2024, the Legislature passed the FY 2024-25 Education omnibus budget bill (House Bill 5507)",
      ),
      fromBill(
        "2024-07-23",
        "Governor Whitmer approves the Education omnibus (Public Act 120 of 2024)",
        BILLS.hb5507_2024,
        "approved by the Governor 07/23/2024 02:45 PM",
      ),
      fromBill(
        "2024-07-24",
        "Governor Whitmer approves the General omnibus (Public Act 121 of 2024), with line-item vetoes",
        BILLS.sb747_2024,
        "APPROVED BY GOVERNOR WITH LINE ITEM(S) VETOED 07/24/2024 11:27 AM",
      ),
    ],
    notes: [],
  },
  {
    fy: 2024,
    proposed: hfaExecEdition(2024, { funds: 22, positions: 26, revenue: 11 }, "January 2023"),
    adopted: hfaSummaryEdition(2024, "May 2023"),
    events: (ctx) => [
      presented(
        ctx,
        2024,
        "2023-02-08",
        SFA_INITIAL[2024] as DocumentSpec,
        9,
        "On February 8, 2023, Governor Gretchen Whitmer presented her Executive Budget recommendations",
      ),
      passedSfa(
        ctx,
        "2023-06-28",
        "The Legislature passes the Education omnibus (Senate Bill 173) and the General omnibus (House Bill 4437)",
        SFA_INITIAL[2024] as DocumentSpec,
        "On June 28, 2023, the Legislature passed the FY 2023-24 Education omnibus budget bill (Senate Bill 173)",
      ),
      fromBill(
        "2023-07-20",
        "Governor Whitmer approves the Education omnibus (Public Act 103 of 2023)",
        BILLS.sb173_2023,
        "APPROVED BY GOVERNOR 07/20/2023 12:51 PM",
      ),
      fromBill(
        "2023-07-31",
        "Governor Whitmer approves the General omnibus (Public Act 119 of 2023), with line-item vetoes",
        BILLS.hb4437_2023,
        "approved by the Governor with line item(s) vetoed 07/31/2023 02:50 PM",
      ),
    ],
    notes: [],
  },
  {
    fy: 2023,
    proposed: hfaExecEdition(2023, { funds: 22, positions: 26, revenue: 11 }, "January 2022"),
    adopted: hfaSummaryEdition(2023, "May 2022"),
    events: (ctx) => [
      presented(
        ctx,
        2023,
        "2022-02-09",
        SFA_INITIAL[2023] as DocumentSpec,
        9,
        "On February 9, 2022, Governor Gretchen Whitmer presented her Executive Budget recommendations",
      ),
      passedSfa(
        ctx,
        "2022-06-30",
        "The Legislature passes the Education omnibus (Senate Bill 845)",
        SFA_INITIAL[2023] as DocumentSpec,
        "On June 30, 2022, the Legislature passed the FY 2022-23 Education omnibus budget bill (Senate Bill 845)",
      ),
      passedSfa(
        ctx,
        "2022-07-01",
        "The Legislature passes the General omnibus (House Bill 5783)",
        SFA_INITIAL[2023] as DocumentSpec,
        "In the early morning hours of July 1, 2022, the Legislature passed the remainder of the general budget",
      ),
      fromBill(
        "2022-07-14",
        "Governor Whitmer approves the Education omnibus (Public Act 144 of 2022), with line-item vetoes",
        BILLS.sb845_2022,
        "APPROVED BY GOVERNOR WITH LINE ITEM(S) VETOED 07/14/2022 10:57 AM",
      ),
      fromBill(
        "2022-07-20",
        "Governor Whitmer approves the General omnibus (Public Act 166 of 2022), with line-item vetoes",
        BILLS.hb5783_2022,
        "approved by the Governor with line item(s) vetoed 07/20/2022 12:39 PM",
      ),
    ],
    notes: [],
  },
  {
    fy: 2022,
    proposed: hfaExecEdition(2022, { funds: 22, positions: 26, revenue: 12 }, "January 2021"),
    adopted: hfaSummaryEdition(2022, "May 2021"),
    events: (ctx) => [
      presented(
        ctx,
        2022,
        "2021-02-10",
        SFA_INITIAL[2022] as DocumentSpec,
        9,
        "On February 10, 2021, Governor Gretchen Whitmer presented her fiscal year (FY) 2021-22 budget",
      ),
      passedSfa(
        ctx,
        "2021-06-30",
        "The Legislature passes the FY 2021-22 School Aid budget bill",
        SFA_INITIAL[2022] as DocumentSpec,
        "On June 30, 2021, the Legislature passed the FY 2021-22 School Aid budget bill",
      ),
      passedSfa(
        ctx,
        "2021-07-13",
        "Governor Whitmer signs the School Aid budget bill, with two vetoes",
        SFA_INITIAL[2022] as DocumentSpec,
        "was signed on July 13, 2021, with two vetoes",
      ),
      passedSfa(
        ctx,
        "2021-09-22",
        "The Legislature passes the Higher Education and Community Colleges budgets (House Bill 4400) and the General omnibus (Senate Bill 82)",
        SFA_INITIAL[2022] as DocumentSpec,
        "on September 22, 2021, the Legislature passed the FY 2021-22 Higher Education and Community Colleges budgets (in HB 4400) and the remainder of the general budget (in SB 82)",
      ),
      passedSfa(
        ctx,
        "2021-09-29",
        "Governor Whitmer signs the remaining Education omnibus and the General omnibus, with vetoes",
        SFA_INITIAL[2022] as DocumentSpec,
        "both were signed on September 29, 2021, with vetoes",
      ),
    ],
    notes: [],
  },
  {
    fy: 2021,
    proposed: hfaExecEdition(2021, { funds: 22, positions: 26, revenue: 12 }, "January 2020"),
    adopted: hfaSummaryEdition(2021, "August 2020", [
      "The enacted budget was balanced on the consensus revenue estimates of the August 24, 2020 conference, held because of the COVID-19 pandemic (SFA Part II report); the revenue estimates here are that conference's.",
      "The Governor vetoed one $100 placeholder in the School Aid budget (SFA Part II report, page 1). SFA's initial Gross for FY 2020-21 is $62,759,877,600, $100 less than this HFA total.",
    ]),
    events: (ctx) => [
      presented(
        ctx,
        2021,
        "2020-02-06",
        SFA_INITIAL[2021] as DocumentSpec,
        9,
        "On February 6, 2020, Governor Gretchen Whitmer presented her fiscal year (FY) 2020-21",
      ),
      passedSfa(
        ctx,
        "2020-09-23",
        "The Legislature passes the Education omnibus (Senate Bill 927) and the General omnibus (House Bill 5396)",
        SFA_INITIAL[2021] as DocumentSpec,
        "On September 23, 2020, the Legislature passed the FY 2020-21 School Aid Act and general budget omnibus bills",
      ),
      passedSfa(
        ctx,
        "2020-09-30",
        "Governor Whitmer signs the budget bills (Public Acts 165 and 166 of 2020)",
        SFA_INITIAL[2021] as DocumentSpec,
        "The budget bills presented to the Governor were signed on September 30, 2020",
      ),
    ],
    notes: [],
  },
  {
    fy: 2020,
    proposed: hfaExecEdition(2020, { funds: 23, positions: 27, revenue: 12 }, "January 2019", [
      "Governor Whitmer presented this recommendation on March 5, 2019. Department names are those of the time: the Department of Environmental Quality (later Environment, Great Lakes, and Energy) and Talent and Economic Development (later Labor and Economic Opportunity).",
    ]),
    adopted: SFA_2020_EDITION,
    events: (ctx) => [
      presented(
        ctx,
        2020,
        "2019-03-05",
        SFA_INITIAL[2020] as DocumentSpec,
        9,
        "On March 5, 2019, Governor Gretchen Whitmer presented her fiscal year (FY) 2019-20",
      ),
      passedSfa(
        ctx,
        "2019-09-12",
        "The Legislature passes the FY 2019-20 School Aid budget bill",
        SFA_INITIAL[2020] as DocumentSpec,
        "On September 12, 2019, the Legislature passed the FY 2019-20 School Aid Fund (SAF) budget bill",
      ),
      passedSfa(
        ctx,
        "2019-09-19",
        "The Legislature passes the remaining FY 2019-20 budget bills",
        SFA_INITIAL[2020] as DocumentSpec,
        "on September 19, 2019, the Legislature passed the remaining FY 2019-20 budget bills",
      ),
      passedSfa(
        ctx,
        "2019-09-30",
        "Governor Whitmer signs the budget bills (Public Acts 52 to 67 of 2019), with line-item vetoes",
        SFA_INITIAL[2020] as DocumentSpec,
        "The budget bills presented to the Governor were signed on September 30, 2019, with veto messages returned to the Legislature",
      ),
    ],
    notes: [
      "The proposed figures are HFA's and the adopted figures SFA's (see the adopted snapshot's notes): both total Gross Part 1 appropriations by department, but their department lists and position counts differ.",
    ],
  },
];

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const events = y.events(ctx).map((e) => quotedEvent(ctx, { ...e, status: "held" }));
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${fyLabel(y.fy)} (October 1, ${y.fy - 1} to September 30, ${y.fy})`,
    cadence: "annual",
    events,
    snapshots: [snapshot(ctx, y.proposed, y.fy), snapshot(ctx, y.adopted, y.fy)],
    notes: [
      "Michigan's fiscal agencies print appropriations in whole dollars, rounded to the hundred. Gross counts money one department pays another (interdepartmental grants and transfers) in both departments; Adjusted Gross, recorded as a separate total, counts it once.",
      "The Governor's recommendation also projects the following fiscal year as an expression of intent; that projection is not recorded.",
      ...y.notes,
    ],
  };
}

export const MICHIGAN: PlaceBudgetSpec = {
  placeId: "26",
  placeName: "Michigan",
  fiscalYearStartMonth: 10,
  documents: [
    ...YEARS.flatMap((y) => [y.proposed.doc, y.adopted.doc]),
    ...Object.values(SFA_INITIAL).filter((d) => d.id !== SFA_INITIAL[2020]?.id),
    SFA_GOVS_REC_2027,
    ...Object.values(BILLS),
  ],
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were enacted in July 2023; Census counts what was spent in fiscal 2024.",
          "Gross counts interdepartmental grants and transfers in both the paying and the receiving department ($1,256,333,700 in FY 2023-24, HFA Table 1); Census counts each dollar once.",
          "Part 1 appropriations only: supplemental appropriations enacted during the year, boilerplate (section) appropriations and work-project carry-forwards from earlier years are outside the budget figure and inside Census spending.",
          "Capital outlay: the Gross figure for Capital Outlay is zero; capital projects are funded through other acts and the State Building Authority, and Census counts capital spending as it is made.",
          "The state universities: the budget appropriates the State's operating support to them (Higher Education); Census counts the universities' own spending, from tuition and other income, as state government spending.",
        ],
      },
    ],
    unavailable: null,
  },
};
