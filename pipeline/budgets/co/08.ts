// Colorado (state government). Fiscal year July 1 to June 30, named for the year it ends (FY 2026-27
// is July 1, 2026 to June 30, 2027, fiscal year 2027). The budget is annual. By November 1 the
// Governor's Office of State Planning and Budgeting (OSPB) submits the Governor's budget request to
// the Joint Budget Committee (JBC); the JBC drafts the Long Bill (the general appropriation act),
// which the General Assembly passes in April; the Governor signs it, and other bills of the session
// add appropriations. Supplemental bills in the next session amend the adopted budget and are not
// recorded as adopted.
//
// Documents (stage from the edition, never from a column heading):
// - Proposed: the Governor's November 1 budget request. Its budget tables (department operating
//   requests by fund source, and FTE) are printed in the transmittal letter for FY 2023-24 and FY
//   2024-25 (Attachments 10 and 11) and published as a Google Sheet linked from the letter for FY
//   2025-26 on ("Budget Tables are only available online"), read here as its .xlsx export. The
//   letter's cover gives the date. OSPB's pages on colorado.gov answer the workspace with HTTP 403
//   (CloudFront); the links to the letters and sheets (Google Drive and Google Sheets, which answer
//   curl) were read once in the user's Chrome.
// - Adopted: JBC staff's Appropriations Report for the fiscal year, its table of operating
//   appropriations by department and fund source (Total Funds, General Fund, Cash Funds,
//   Reappropriated Funds, Federal Funds, FTE) for the budget year, which counts every 2026-session
//   bill (the Long Bill and other bills) as of the end of the session. Dates come from the Long
//   Bill's page on leg.colorado.gov (bill history).
//
// Revenue (adopted, FY 2022-23 on): the Appropriations Report's chart "Sources of General Fund
// Revenue", the General Fund revenue by source for the budget year in the March revenue forecast
// the report's footnote says the budget was based on ("Projected General Fund Revenue FY 2026-27 (in
// Millions)", with its printed total), read by readRevenueChart in ./readers.ts. It is recorded as
// "Budgeted revenue estimate (...)" under the lead's revenue ruling (docs/budgets-requests.md); the
// edition (the Appropriations Report) gives the stage, through the alias in ./aliases.ts, since
// "Projected" is refused by the general "not a budget" words.
//
// Not used, and why:
// - Revenue for FY 2020-21 and FY 2021-22: the reports' chart prints each source's share in percent
//   and the total only, so there is no table of amounts that adds up.
// - Revenue in the Governor's requests: the letters describe OSPB's September forecast in prose and
//   charts, and the budget tables print no revenue; no proposed revenue is recorded.
// - The FY 2022-23 request (November 1, 2021): its budget tables (Attachment 7) are images. The FY
//   2021-22 and earlier requests were not read. Those cycles have the adopted budget only.
// - OSPB's "Placeholders & Obligations" rows (General Fund transfers, the TABOR refund, capital
//   construction transfers, legislative placeholders) printed under the department subtotal: they
//   are not operating appropriations, and the Appropriations Report's table has no counterpart.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, toPrecision } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  cellNumber,
  departmentName,
  figureNumber,
  readRevenueChart,
  readRows,
  readWorkbook,
  type ChartLabel,
  sheetColumn,
  type Row,
  type Sheet,
} from "./readers.ts";
import { isOneOf, itemAt } from "../../../shared/must.ts";
import { errorMessage } from "../../../shared/errors.ts";

const JBC = "Colorado Joint Budget Committee staff";
const OSPB = "Colorado Governor's Office of State Planning and Budgeting";
const CGA = "Colorado General Assembly";
const TERMS =
  "Public record of the State of Colorado, published by the General Assembly's Joint Budget Committee staff or the Governor's Office of State Planning and Budgeting; no license stated, reused as a public record with attribution";

const ADOPTED_YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027] as const;
const PROPOSED_YEARS = [2024, 2025, 2026, 2027, 2028] as const;
const CYCLE_YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028] as const;
type AdoptedYear = (typeof ADOPTED_YEARS)[number];
type ProposedYear = (typeof PROPOSED_YEARS)[number];
type CycleYear = (typeof CYCLE_YEARS)[number];

/** "2026-27" for fiscal year 2027. */
const fyLabel = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;

// ---- documents: JBC staff's Appropriations Reports ----

const AR_BASE = "https://content.leg.colorado.gov/sites/default/files";

interface ReportSpec {
  file: string;
  /** The budget year's table: its first page and the pages it continues on. */
  pages: { page: number; start: RegExp }[];
  end: RegExp;
  /** The table's title as printed. */
  title: string;
  /** The six column headers as printed (two-line headers joined). */
  headers: [string, string, string, string, string, string];
}

const UPPER_HEADERS = (gf: string): ReportSpec["headers"] => [
  "TOTAL FUNDS",
  gf,
  "CASH FUNDS",
  "REAPPROPRIATED FUNDS",
  "FEDERAL FUNDS",
  "FTE",
];
const upperTitle = (fy: number) =>
  `FY ${fyLabel(fy)} OPERATING APPROPRIATIONS BY DEPARTMENT AND FUND SOURCE`;
const OLD_SKIP = /^\s*(TOTAL\s+GENERAL\s+CASH|DEPARTMENT\s+FUNDS\s+FUND)/;
const NEW_SKIP =
  /^\s*(Total\s+General\s+Cash|General\s+Cash\s+Reapprop|Department\s+(Total\s+)?Funds\s+Fund)/;

const REPORT: Record<AdoptedYear, ReportSpec & { skip: RegExp }> = {
  2021: {
    file: "fy20-21apprept_0.pdf",
    pages: [{ page: 30, start: new RegExp(`^\\s*${upperTitle(2021)}\\s*$`) }],
    end: /^OPERATING TOTAL\d?$/,
    title: upperTitle(2021),
    headers: UPPER_HEADERS("GENERAL FUND1,2"),
    skip: OLD_SKIP,
  },
  2022: {
    file: "fy21-22apprept_0.pdf",
    pages: [{ page: 26, start: new RegExp(`^\\s*${upperTitle(2022)}\\s*$`) }],
    end: /^OPERATING TOTAL\d?$/,
    title: upperTitle(2022),
    headers: UPPER_HEADERS("GENERAL FUND1"),
    skip: OLD_SKIP,
  },
  2023: {
    file: "fy22-23apprept.pdf",
    pages: [{ page: 25, start: new RegExp(`^\\s*${upperTitle(2023)}\\s*$`) }],
    end: /^Operating Total$/,
    title: upperTitle(2023),
    headers: UPPER_HEADERS("GENERAL FUND"),
    skip: OLD_SKIP,
  },
  2024: {
    file: "fy23-24apprept.pdf",
    pages: [{ page: 25, start: new RegExp(`^\\s*${upperTitle(2024)}\\s*$`) }],
    end: /^Operating Total$/,
    title: upperTitle(2024),
    headers: UPPER_HEADERS("GENERAL FUND1"),
    skip: OLD_SKIP,
  },
  2025: {
    file: "fy24-25apprept_0.pdf",
    pages: [
      {
        page: 25,
        start: /^\s*FY 2024-25 Operating Appropriations by Department and Fund Source\s*$/,
      },
    ],
    end: /^Operating Total$/,
    title: "FY 2024-25 Operating Appropriations by Department and Fund Source",
    headers: [
      "Total Funds",
      "General Fund",
      "Cash Funds",
      "Reapprop. Funds",
      "Federal Funds",
      "FTE",
    ],
    skip: NEW_SKIP,
  },
  2026: {
    file: "FY25-26AppRept-accessible.pdf",
    pages: [
      { page: 17, start: /^\s*FY 2025-26 Operating Appropriations\s*$/ },
      { page: 18, start: /^\s*FY 2025-26 Operating Appropriations\s*$/ },
    ],
    end: /^Total$/,
    title: "FY 2025-26 Operating Appropriations",
    headers: [
      "Total Funds",
      "General Fund",
      "Cash Funds",
      "Reapprop. Funds",
      "Federal Funds",
      "FTE",
    ],
    skip: NEW_SKIP,
  },
  2027: {
    file: "FY26-27ApprReptA.pdf",
    pages: [
      { page: 15, start: /^\s*FY 2026-27 Operating Appropriations by Department\s*$/ },
      { page: 16, start: /^\s*Department\s+Total Funds\s+Fund \[1\]/ },
    ],
    end: /^Total$/,
    title: "FY 2026-27 Operating Appropriations by Department",
    headers: [
      "Total Funds",
      "General Fund [1]",
      "Cash Funds",
      "Reapprop. Funds",
      "Federal Funds",
      "FTE",
    ],
    skip: NEW_SKIP,
  },
};

const reportId = (fy: number) => `jbc-appropriations-report-fy${fy}`;

const reportDoc = (fy: AdoptedYear): DocumentSpec => ({
  id: reportId(fy),
  title: `Appropriations Report, Fiscal Year ${fyLabel(fy)}`,
  publisher: JBC,
  url: `${AR_BASE}/${REPORT[fy].file}`,
  format: "pdf",
  file: `jbc-appropriations-report-fy${fy}.pdf`,
  coversYear: fy,
  terms: TERMS,
});

// ---- documents: the Long Bills' pages (dates) ----

const LONG_BILL: Record<AdoptedYear, string> = {
  2021: "hb20-1360",
  2022: "sb21-205",
  2023: "hb22-1329",
  2024: "sb23-214",
  2025: "hb24-1430",
  2026: "sb25-206",
  2027: "hb26-1410",
};

/** "HB26-1410" for "hb26-1410". */
const billName = (slug: string) => slug.toUpperCase();

const billDoc = (fy: AdoptedYear): DocumentSpec => ({
  id: `long-bill-${LONG_BILL[fy]}`,
  title: `${billName(LONG_BILL[fy])} ${fyLabel(fy)} Long Bill`,
  publisher: CGA,
  url: `https://leg.colorado.gov/bills/${LONG_BILL[fy]}`,
  format: "html",
  file: `long-bill-${LONG_BILL[fy]}.html`,
  coversYear: fy,
  terms: TERMS,
});

// ---- documents: the Governor's November 1 budget requests ----

const DRIVE = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;
const SHEET = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;

/** Google Drive ids of the transmittal letters, as linked from OSPB's budget page. */
const LETTER: Record<ProposedYear, { drive: string; date: string; quote: string }> = {
  2024: {
    drive: "1kyKSfIJvA8E7j0qhpkYhhl2eQtCfuEgY",
    date: "2022-11-01",
    quote: "FY 2023-24 BUDGET REQUEST Governor Jared Polis November 1, 2022",
  },
  2025: {
    drive: "107s5Poa_QScaKEnYxbdKtZzIJw6CkBVw",
    date: "2023-11-01",
    quote: "FY 2024–25 BUDGET REQUEST November 1, 2023",
  },
  2026: {
    drive: "1Gzo70gGTmrAUzbrq5BTAVqIbhHhnS1sr",
    date: "2024-11-01",
    quote: "FY 2025–26 BUDGET REQUEST November 1, 2024",
  },
  2027: {
    drive: "1BDifqOqhaY9MkyOJl70mtgow92AWisN2",
    date: "2025-10-31",
    quote: "FY 2026-27 BUDGET REQUEST October 31, 2025",
  },
  2028: {
    drive: "1gUpBVO3zug3CGbHr9AmZPAbfDb3HWgau",
    date: "2026-11-01",
    quote: "FY 2027-28 BUDGET REQUEST November 1, 2026",
  },
};

const letterId = (fy: number) => `ospb-budget-request-letter-fy${fy}`;

const letterDoc = (fy: ProposedYear): DocumentSpec => ({
  id: letterId(fy),
  title: `FY ${fyLabel(fy)} Budget Request: the Governor's transmittal letter to the Joint Budget Committee and the General Assembly`,
  publisher: OSPB,
  url: DRIVE(LETTER[fy].drive),
  format: "pdf",
  file: `ospb-budget-request-letter-fy${fy}.pdf`,
  coversYear: fy,
  terms: TERMS,
});

/** The online budget tables (Google Sheets) the FY 2025-26 to FY 2027-28 letters link to. */
const TABLES_SHEET: Record<2026 | 2027 | 2028, string> = {
  2026: "1sxDama75eTJjU9Y9MxzgcaLEPB71ltrgDj1hIgAPpfs",
  2027: "1TbZHfGV7-X8xNG9S8ih5cxgyu7f4oi0aib35oT8B3Pg",
  2028: "1AxNIuCWwuR3jl5tFFU6fGVHRV1iFr0KaJ9KsTQP5jRg",
};

const tablesId = (fy: number) => `ospb-budget-request-tables-fy${fy}`;

const tablesDoc = (fy: 2026 | 2027 | 2028): DocumentSpec => ({
  id: tablesId(fy),
  title: `FY ${fyLabel(fy)} Budget Request: Budget Tables (November 1 Governor's Request, by department)`,
  publisher: OSPB,
  url: SHEET(TABLES_SHEET[fy]),
  format: "xlsx",
  file: `ospb-budget-request-tables-fy${fy}.xlsx`,
  coversYear: fy,
  terms: TERMS,
});

const DOCUMENTS: DocumentSpec[] = [
  ...ADOPTED_YEARS.flatMap((fy) => [reportDoc(fy), billDoc(fy)]),
  ...PROPOSED_YEARS.map(letterDoc),
  tablesDoc(2026),
  tablesDoc(2027),
  tablesDoc(2028),
];

// ---- building tables ----

interface Meta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: "department" | "fund" | "source";
  basisKey: string;
  precision: number;
  title: string;
}

const isPositions = (m: Meta) => m.measure === "positions";

/** Whole dollars, or FTE to the table's precision. */
const amountOf = (meta: Meta, value: number) =>
  isPositions(meta) ? toPrecision(value, meta.precision) : Math.round(value);

function line(meta: Meta, printed: string, name: string, amount: number, receipt: BudgetCite) {
  const { name: tidy, key } = normalizeLabel(name);
  return { key, name: tidy, original: printed, amount, receipt } satisfies BudgetLine;
}

const totalOf = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

interface PdfRow {
  doc: string;
  page: number;
  pageLabel: string;
  row: Row;
}

/** A table read from PDF rows: lines from `rows`, total from `total`, figures in column `col`. */
function pdfTable(
  meta: Meta,
  rows: PdfRow[],
  total: PdfRow,
  col: number,
  column: string,
): BudgetTable {
  const cite = (w: PdfRow): BudgetCite => ({
    doc: w.doc,
    page: w.page,
    pageLabel: w.pageLabel,
    table: meta.title,
    row: w.row.label,
    column,
  });
  const lines: BudgetLine[] = [];
  for (const w of rows) {
    const figure = w.row.figures[col];
    if (figure === undefined) throw new Error(`${meta.id}: "${w.row.label}" has no column ${col}`);
    const value = figureNumber(figure);
    if (value === null || value === 0) continue;
    lines.push(
      line(meta, w.row.label, departmentName(w.row.label), amountOf(meta, value), cite(w)),
    );
  }
  const totalFigure = total.row.figures[col];
  const totalValue = totalFigure === undefined ? null : figureNumber(totalFigure);
  if (totalValue === null) throw new Error(`${meta.id}: the total row prints no figure`);
  return { ...meta, total: { amount: amountOf(meta, totalValue), receipt: cite(total) }, lines };
}

/** Rows of a table printed over one or more pages; the total row is the last. */
function readPdfTable(
  ctx: PlaceContext,
  doc: string,
  pages: { page: number; pageLabel: string; start: RegExp }[],
  spec: { end: RegExp; columns: number; skip?: RegExp },
): { rows: PdfRow[]; total: PdfRow } {
  const out: PdfRow[] = [];
  for (const [i, p] of pages.entries()) {
    const last = i === pages.length - 1;
    let rows: Row[];
    try {
      rows = readRows(ctx.pageText(doc, p.page), { ...spec, start: p.start, continues: !last });
    } catch (e) {
      throw new Error(`${doc} p${p.page}: ${errorMessage(e)}`, { cause: e });
    }
    out.push(...rows.map((row) => ({ doc, page: p.page, pageLabel: p.pageLabel, row })));
  }
  const total = out.pop();
  if (!total || !spec.end.test(total.row.label)) throw new Error(`${doc}: no total row`);
  return { rows: out, total };
}

/** The printed folio of a page of an Appropriations Report. */
function reportFolio(text: string, page: number): string {
  const part = /PART I\s*[-–]\s*(\d+)/i.exec(text);
  if (part) return `printed page I-${part[1]}`;
  const staff = /Prepared by JBC Staff\s+(\d+)\s/.exec(text);
  if (staff) return `printed page ${staff[1]}`;
  const overview = /Part I – Overview\s+(\d+)\s/.exec(text);
  if (overview) return `printed page ${overview[1]}`;
  return `PDF page ${page}`;
}

// ---- adopted: the Appropriations Report ----

const ADOPTED_BASIS = {
  all: "Operating appropriations from all fund sources (General Fund, cash funds, reappropriated funds and federal funds) made by the session's bills for the fiscal year, as JBC staff total them at the end of the session; reappropriated funds (money one state agency receives from another's appropriation) are counted a second time; capital construction appropriations are not included",
  general:
    "General Fund operating appropriations, as the Appropriations Report's General Fund column prints them",
  generalExempt:
    "General Fund operating appropriations, including General Fund Exempt (the table's footnote), as the Appropriations Report prints them",
  fte: "Full-time equivalent positions funded by the fiscal year's operating appropriations, all fund sources",
};

function fundName(header: string): string {
  const s = header
    .replace(/\s*\[\d\]$/, "")
    .replace(/(?<=[A-Za-z])\d(,\d)*$/, "")
    .trim();
  return /^reapprop/i.test(s) ? "Reappropriated Funds" : s;
}

function adopted(ctx: PlaceContext, fy: AdoptedYear): BudgetSnapshot {
  const spec = REPORT[fy];
  const doc = reportId(fy);
  const pages = spec.pages.map((p) => ({
    ...p,
    pageLabel: reportFolio(ctx.pageText(doc, p.page), p.page),
  }));
  const { rows, total } = readPdfTable(ctx, doc, pages, {
    end: spec.end,
    columns: 6,
    skip: spec.skip,
  });
  const lastPage = ctx.pageText(doc, total.page);
  const exempt = /Includes (\$[\d.]+ billion )?General Fund Exempt/.test(lastPage);
  const meta = (
    id: string,
    measure: BudgetMeasure,
    scope: BudgetScope,
    dimension: Meta["dimension"],
  ): Meta => ({
    id,
    measure,
    scope,
    dimension,
    basisKey: measure === "positions" ? "operating-fte" : "operating",
    precision: measure === "positions" ? 0.1 : 1,
    title: spec.title,
  });
  const [tf, gf, , , , fteHead] = spec.headers;
  const all = pdfTable(
    meta("operating-by-department", "spending", "all_funds", "department"),
    rows,
    total,
    0,
    tf,
  );
  const general = pdfTable(
    meta("general-fund-by-department", "spending", "general_fund", "department"),
    rows,
    total,
    1,
    gf,
  );
  const fte = pdfTable(
    meta("fte-by-department", "positions", "all_funds", "department"),
    rows,
    total,
    5,
    fteHead,
  );
  // By fund source: the total row's General Fund, cash, reappropriated and federal funds columns.
  const fundMeta = meta("operating-by-fund-source", "spending", "all_funds", "fund");
  const fundCite = (column: string): BudgetCite => ({
    doc: total.doc,
    page: total.page,
    pageLabel: total.pageLabel,
    table: spec.title,
    row: total.row.label,
    column,
  });
  const fundLines = [1, 2, 3, 4].flatMap((c) => {
    const head = itemAt(spec.headers, c);
    const value = figureNumber(itemAt(total.row.figures, c));
    return value === null || value === 0
      ? []
      : [line(fundMeta, head, fundName(head), Math.round(value), fundCite(head))];
  });
  const byFund: BudgetTable = { ...fundMeta, total: all.total, lines: fundLines };

  const notes = [
    `From JBC staff's Appropriations Report for FY ${fyLabel(fy)}, which summarizes the appropriations for the fiscal year made by every bill of the session (the Long Bill, ${billName(LONG_BILL[fy])}, and other bills) as of the session's end. Supplemental appropriations made in the next session are not included.`,
    "Total Funds counts reappropriated funds, which one state agency receives from another agency's appropriation, a second time.",
  ];
  if (!exempt)
    notes.push(
      "The table does not say whether its General Fund column includes General Fund Exempt (Referendum C) appropriations.",
    );
  if (fy === 2021)
    notes.push(
      "The table's footnote: the General Fund column includes funds from the CARE subfund in the General Fund (federal coronavirus relief money).",
    );
  const totals = [
    totalOf(all, ADOPTED_BASIS.all),
    totalOf(general, exempt ? ADOPTED_BASIS.generalExempt : ADOPTED_BASIS.general),
    totalOf(fte, ADOPTED_BASIS.fte),
  ];
  const tables = [all, byFund, general, fte];
  if (isRevenueYear(fy)) {
    const revenue = adoptedRevenue(ctx, fy);
    totals.push(revenue.total);
    tables.push(revenue.table);
    notes.push(revenue.note);
  } else
    notes.push(
      "Revenue is not recorded: this report's chart of General Fund revenue sources prints each source's share in percent and the total only, not the amounts.",
    );
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel:
      "Appropriated (Long Bill and other bills, as JBC staff's Appropriations Report summarizes them)",
    role: "budget_year",
    columnLabel: spec.title,
    totals,
    tables,
    notes,
  };
}

// ---- adopted revenue: the report's chart of General Fund revenue sources ----

const REVENUE_YEARS = [2023, 2024, 2025, 2026, 2027] as const;
type RevenueYear = (typeof REVENUE_YEARS)[number];

const label = (...lines: string[]): ChartLabel => ({ lines });

const OLD_EXCISE = label("Taxes on Cigarettes, Tobacco,", "Retail Marijuana, & Liquor");

/** Each report's chart: its page, the forecast its footnote names, and its labels as printed. */
const REVENUE_CHART: Record<RevenueYear, { page: number; forecast: string; labels: ChartLabel[] }> =
  {
    2023: {
      page: 22,
      forecast: "Legislative Council Staff March 2022 Economic and Revenue Forecast",
      labels: [OLD_EXCISE],
    },
    2024: {
      page: 22,
      forecast: "Office of State Planning and Budgeting March 2023 Economic and Revenue Forecast",
      labels: [OLD_EXCISE],
    },
    2025: {
      page: 22,
      forecast: "Office of State Planning and Budgeting March 2024 Economic and Revenue Forecast",
      labels: [label("Taxes on Cigarettes,", "Tobacco,…")],
    },
    2026: {
      page: 17,
      forecast: "Office of State Planning and Budgeting March 2025 Economic and Revenue Forecast",
      labels: [
        label("Taxes on Cigarettes, Tobacco, Retail", "Marijuana, Liquor, Firearms,", "Ammunition"),
      ],
    },
    2027: {
      page: 15,
      forecast: "Office of State Planning and Budgeting March 2026 Economic and Revenue Forecast",
      labels: [
        label("Taxes on Cigarettes, Tobacco,", "Retail Marijuana, Liquor,", "Firearms, Ammunition"),
      ],
    },
  };

const COMMON_LABELS = [
  label("Individual Income Tax"),
  label("Sales & Use Tax"),
  label("Corporate Income Tax"),
  label("Insurance Premium Taxes"),
  label("All Other"),
];

const isRevenueYear = (fy: number): fy is RevenueYear => isOneOf(REVENUE_YEARS, fy);

const REVENUE_TITLE =
  "Budgeted revenue estimate (Sources of General Fund Revenue: Projected General Fund Revenue)";

const REVENUE_BASIS =
  "Budgeted revenue estimate: gross General Fund revenue for the fiscal year by source in the March revenue forecast on which the General Assembly based the budget, as the Appropriations Report's chart prints it (in millions to one decimal), before income tax credited to the State Education Fund and other diversions, and before the session's legislation. An estimate, not actual collections.";

const millions = (printed: string) => Math.round(Number(printed.replace(/,/g, "")) * 1_000_000);

function adoptedRevenue(
  ctx: PlaceContext,
  fy: RevenueYear,
): { table: BudgetTable; total: BudgetTotal; note: string } {
  const spec = REVENUE_CHART[fy];
  const doc = reportId(fy);
  const text = ctx.pageText(doc, spec.page);
  const chart = readRevenueChart(text, [...COMMON_LABELS, ...spec.labels]);
  if (!chart.title.includes(`FY ${fyLabel(fy)}`))
    throw new Error(`${doc} p${spec.page}: chart "${chart.title}" is not for FY ${fyLabel(fy)}`);
  const footnote = text.replace(/\s+/g, " ");
  if (
    !footnote.includes(spec.forecast) ||
    !footnote.includes(`used as the basis for the FY ${fyLabel(fy)} budget`)
  )
    throw new Error(`${doc} p${spec.page}: the footnote does not name the ${spec.forecast}`);
  const column = `Appropriations Report FY ${fyLabel(fy)}, Sources of General Fund Revenue: Projected General Fund Revenue FY ${fyLabel(fy)} (in Millions)`;
  const pageLabel = reportFolio(text, spec.page);
  const cite = (row: string): BudgetCite => ({
    doc,
    page: spec.page,
    pageLabel,
    table: REVENUE_TITLE,
    row,
    column,
  });
  const meta: Meta = {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "gf-revenue-forecast",
    precision: 100_000,
    title: REVENUE_TITLE,
  };
  const lines = chart.bars.map((b) =>
    line(meta, b.label, b.label, millions(b.amount), cite(b.label)),
  );
  const table: BudgetTable = {
    ...meta,
    total: { amount: millions(chart.total), receipt: cite(`Total of $${chart.total} million`) },
    lines,
  };
  return {
    table,
    total: totalOf(table, REVENUE_BASIS),
    note: `Revenue is the budgeted revenue estimate of the General Fund from the report's chart "Sources of General Fund Revenue": the ${spec.forecast}, which the report says was used as the basis for the FY ${fyLabel(fy)} budget. It does not reflect the session's legislation, and it is a plan, not what was collected.${chart.bars.some((b) => b.label.includes("…")) ? " The chart cuts one label short; it is recorded as printed." : ""}`,
  };
}

// ---- proposed: the Governor's November 1 request ----

const PROPOSED_BASIS = {
  all: "Department operating requests from all fund sources (General Fund, cash funds, reappropriated funds and federal funds), the subtotal OSPB prints above its General Fund placeholders and obligations; reappropriated funds are counted a second time; capital construction requests are not included",
  general:
    "Total General Fund (subject to and exempt from the statutory appropriations limit) requested for department operating budgets, OSPB's subtotal above its placeholders and obligations",
  fte: "Full-time equivalent positions requested for department operating budgets, all fund sources",
};

const proposedMeta = (
  id: string,
  measure: BudgetMeasure,
  scope: BudgetScope,
  title: string,
  precision: number,
): Meta => ({
  id,
  measure,
  scope,
  dimension: "department",
  basisKey: measure === "positions" ? "operating-fte" : "operating",
  precision,
  title,
});

/** The FY 2023-24 and FY 2024-25 requests: budget tables printed in the letter. */
const PDF_REQUEST: Record<
  2024 | 2025,
  {
    column: string;
    start: RegExp;
    tables: { tf: PdfTableAt; gf: PdfTableAt; fte: PdfTableAt };
  }
> = {
  2024: {
    column: "FY 2023-24 Nov 1 Governor's Request",
    start: /^\s*Appropriation\s+Request\s+Change\s+Change\s*$/,
    tables: {
      tf: {
        page: 71,
        label: "Attachment 10 - Page 1",
        title: "Total Funds by Department and Placeholder",
        end: /^Subtotal Department Operating Requests$/,
      },
      gf: {
        page: 72,
        label: "Attachment 10 - Page 2",
        title: "Total General Fund by Department and Placeholder",
        end: /^Subtotal Department Operating Requests$/,
      },
      fte: {
        page: 78,
        label: "Attachment 10 - Page 8",
        title: "FTE by Department",
        end: /^Subtotal Department Operating Requests$/,
      },
    },
  },
  2025: {
    column: "FY 2024-25 November 1 Governor's Request",
    start: /^\s+Request\s*$/,
    tables: {
      tf: {
        page: 108,
        label: "Attachment 11: Budget Tables - Page 1",
        title: "Total Funds by Department & Placeholder",
        end: /^Subtotal Department Operating Requests$/,
      },
      gf: {
        page: 110,
        label: "Attachment 11: Budget Tables - Page 3",
        title: "Total General Fund",
        end: /^Subtotal Department Operating Requests$/,
      },
      fte: {
        page: 118,
        label: "Attachment 11: Budget Tables - Page 11",
        title: "FTE by Department",
        end: /^Total$/,
      },
    },
  },
};

interface PdfTableAt {
  page: number;
  label: string;
  title: string;
  end: RegExp;
}

function proposedFromLetter(ctx: PlaceContext, fy: 2024 | 2025): BudgetSnapshot {
  const spec = PDF_REQUEST[fy];
  const doc = letterId(fy);
  const read = (at: PdfTableAt) =>
    readPdfTable(ctx, doc, [{ page: at.page, pageLabel: at.label, start: spec.start }], {
      end: at.end,
      columns: 4,
    });
  const table = (at: PdfTableAt, m: Meta) => {
    const { rows, total } = read(at);
    return pdfTable(m, rows, total, 1, spec.column);
  };
  const { tf, gf, fte } = spec.tables;
  const all = table(
    tf,
    proposedMeta("operating-by-department", "spending", "all_funds", tf.title, 1),
  );
  const general = table(
    gf,
    proposedMeta("general-fund-by-department", "spending", "general_fund", gf.title, 1),
  );
  const positions = table(
    fte,
    proposedMeta("fte-by-department", "positions", "all_funds", fte.title, 0.01),
  );
  return proposedSnapshot(
    fy,
    spec.column,
    [all, general, positions],
    [
      `From the budget tables printed in the Governor's FY ${fyLabel(fy)} budget request letter of ${LETTER[fy].date}.`,
    ],
  );
}

/** The FY 2025-26 to FY 2027-28 requests: the online budget tables (Google Sheet). */
const SHEET_REQUEST: Record<
  2026 | 2027 | 2028,
  { tf: string; gf: string; fte: string; headerRow: number }
> = {
  2026: { tf: "Nov 1 TF", gf: "Nov 1 Total GF", fte: "Nov 1 FTE by Department", headerRow: 2 },
  2027: {
    tf: "FY 2026-27 Total Funds",
    gf: "FY 2026-27 Total General Fund",
    fte: "FY 2026-27 FTE by Department",
    headerRow: 3,
  },
  2028: {
    tf: "FY 2027-28 Total Funds",
    gf: "FY 2027-28 Total General Fund",
    fte: "FY 2027-28 FTE by Department",
    headerRow: 3,
  },
};

const workbooks = new Map<string, Map<string, Sheet>>();

function sheetOf(ctx: PlaceContext, doc: string, name: string): Sheet {
  const path = ctx.doc(doc).absPath;
  if (!workbooks.has(path)) workbooks.set(path, readWorkbook(path));
  const sheet = workbooks.get(path)?.get(name);
  if (!sheet) throw new Error(`${doc}: no sheet "${name}"`);
  return sheet;
}

function sheetTable(
  ctx: PlaceContext,
  doc: string,
  sheetName: string,
  headerRow: number,
  m: Meta,
  end: RegExp,
) {
  const sheet = sheetOf(ctx, doc, sheetName);
  const { header, rows, total } = sheetColumn(sheet, {
    labelCol: "B",
    valueCol: "F",
    headerRow,
    end,
  });
  const cite = (row: number, label: string): BudgetCite => ({
    doc,
    page: null,
    pageLabel: `sheet "${sheetName}", row ${row}`,
    sheet: sheetName,
    range: `F${row}`,
    table: sheetName,
    row: label,
    column: header,
  });
  const lines: BudgetLine[] = [];
  for (const r of rows) {
    const value = cellNumber(r.value);
    if (value === null || value === 0) continue;
    lines.push(line(m, r.label, departmentName(r.label), amountOf(m, value), cite(r.row, r.label)));
  }
  const totalValue = cellNumber(total.value);
  if (totalValue === null) throw new Error(`${doc} ${sheetName}: the total row prints no figure`);
  const table: BudgetTable = {
    ...m,
    total: { amount: amountOf(m, totalValue), receipt: cite(total.row, total.label) },
    lines,
  };
  return { table, header };
}

function proposedFromSheet(ctx: PlaceContext, fy: 2026 | 2027 | 2028): BudgetSnapshot {
  const s = SHEET_REQUEST[fy];
  const doc = tablesId(fy);
  const subtotal = /^Subtotal Department Operating Requests$/;
  const all = sheetTable(
    ctx,
    doc,
    s.tf,
    s.headerRow,
    proposedMeta("operating-by-department", "spending", "all_funds", s.tf, 1),
    subtotal,
  );
  const general = sheetTable(
    ctx,
    doc,
    s.gf,
    s.headerRow,
    proposedMeta("general-fund-by-department", "spending", "general_fund", s.gf, 1),
    subtotal,
  );
  const fte = sheetTable(
    ctx,
    doc,
    s.fte,
    s.headerRow,
    proposedMeta("fte-by-department", "positions", "all_funds", s.fte, 0.01),
    /^Total$/,
  );
  const headers = new Set([all.header, general.header, fte.header]);
  if (headers.size !== 1) throw new Error(`${doc}: the sheets head the request column differently`);
  const notes = [
    `From the online budget tables (a Google Sheet, read as its .xlsx export) that the Governor's FY ${fyLabel(fy)} budget request letter of ${LETTER[fy].date} links to as an attachment; figures are the values the sheet stores.`,
    "Dollar figures the sheet stores with cents are rounded to whole dollars, as the sheet displays them.",
  ];
  if (fy === 2027)
    notes.push(
      'The "FY 2026-27 Total Funds" sheet is headed "Total General Fund Subject to the Limit" in cell B2, but its figures are total funds: its subtotal equals the four fund-source sheets added together, and the General Fund sheet prints its own subtotal.',
    );
  return proposedSnapshot(fy, all.header, [all.table, general.table, fte.table], notes);
}

function proposedSnapshot(
  fy: ProposedYear,
  column: string,
  [all, general, fte]: BudgetTable[],
  notes: string[],
): BudgetSnapshot {
  if (!all || !general || !fte) throw new Error(`fy${fy}: missing proposed tables`);
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: "Governor's November 1 budget request",
    role: "budget_year",
    columnLabel: column,
    totals: [
      totalOf(all, PROPOSED_BASIS.all),
      totalOf(general, PROPOSED_BASIS.general),
      totalOf(fte, PROPOSED_BASIS.fte),
    ],
    tables: [all, general, fte],
    notes: [
      ...notes,
      "OSPB carries the Legislative Department, the Judicial Department and the other independently elected offices at their own requests or current appropriation, as the Governor does not propose their budgets.",
    ],
  };
}

function proposed(ctx: PlaceContext, fy: ProposedYear): BudgetSnapshot {
  return fy === 2024 || fy === 2025 ? proposedFromLetter(ctx, fy) : proposedFromSheet(ctx, fy);
}

// ---- dates ----

const isoDate = (mdy: string) => {
  const [m, d, y] = mdy.split("/");
  return `${y}-${m}-${d}`;
};

/** Every place in the page text matching `pattern` (a bill history entry: date, location, action). */
function historyEntries(text: string, pattern: RegExp): RegExpExecArray[] {
  return [...text.matchAll(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`))];
}

function billEvents(ctx: PlaceContext, fy: AdoptedYear): BudgetEvent[] {
  const doc = billDoc(fy).id;
  const bill = billName(LONG_BILL[fy]);
  const text = ctx.htmlText(doc);
  const where = (quote: string) => ({
    doc,
    page: null,
    pageLabel: "bill history",
    table: "Bill history",
    row: null,
    column: null,
    quote,
  });
  const events: BudgetEvent[] = [];
  const one = (pattern: RegExp, what: string) => {
    const found = historyEntries(text, pattern);
    if (found.length !== 1)
      throw new Error(`${doc}: ${found.length} entries for ${what}, expected 1`);
    return itemAt(found, 0);
  };
  for (const chamber of ["House", "Senate"] as const) {
    const committee = one(
      new RegExp(
        `(\\d\\d/\\d\\d/\\d{4}) ${chamber} ${chamber} Committee on Appropriations Refer (Unamended|Amended) to ${chamber} Committee of the Whole`,
      ),
      `${chamber} Appropriations`,
    );
    events.push(
      quotedEvent(ctx, {
        kind: "committee_report",
        date: isoDate(itemAt(committee, 1)),
        label: `The ${chamber} Appropriations Committee reports the Long Bill (${bill}) to the ${chamber} Committee of the Whole`,
        status: "held",
        receipt: where(committee[0]),
      }),
    );
    const third = one(
      new RegExp(
        `(\\d\\d/\\d\\d/\\d{4}) ${chamber} ${chamber} Third Reading Passed - No Amendments`,
      ),
      `${chamber} third reading`,
    );
    events.push(
      quotedEvent(ctx, {
        kind: "floor_vote",
        date: isoDate(itemAt(third, 1)),
        label: `The ${chamber} passes the Long Bill (${bill}) on third reading`,
        status: "held",
        receipt: where(third[0]),
      }),
    );
    const conference = one(
      new RegExp(
        `(\\d\\d/\\d\\d/\\d{4}) ${chamber} ${chamber} Consideration of First Conference Committee Report result was to Adopt Committee Report - Repass`,
      ),
      `${chamber} conference report`,
    );
    events.push(
      quotedEvent(ctx, {
        kind: "floor_vote",
        date: isoDate(itemAt(conference, 1)),
        label: `The ${chamber} adopts the conference committee report and repasses the Long Bill (${bill})`,
        status: "held",
        receipt: where(conference[0]),
      }),
    );
  }
  const signed = one(/(\d\d\/\d\d\/\d{4}) Governor Governor Signed/, "Governor Signed");
  events.push(
    quotedEvent(ctx, {
      kind: "adopted",
      date: isoDate(itemAt(signed, 1)),
      label: `The Governor signs the FY ${fyLabel(fy)} Long Bill (${bill})`,
      status: "held",
      receipt: where(signed[0]),
    }),
  );
  // The bill's title names the fiscal year; the page prints it more than once.
  const start = historyEntries(text, new RegExp(`fiscal year beginning July 1, ${fy - 1}`, "i"))[0];
  if (!start)
    throw new Error(`${doc}: the page does not name the fiscal year beginning July 1, ${fy - 1}`);
  events.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${fy - 1}-07-01`,
      label: `Fiscal year ${fyLabel(fy)} begins`,
      status: "held",
      receipt: { ...where(start[0]), pageLabel: "bill title", table: "Bill summary" },
    }),
  );
  return events;
}

function requestEvent(ctx: PlaceContext, fy: ProposedYear): BudgetEvent {
  const l = LETTER[fy];
  return quotedEvent(ctx, {
    kind: "proposed_released",
    date: l.date,
    label: `The Governor submits the FY ${fyLabel(fy)} budget request to the Joint Budget Committee`,
    status: "held",
    receipt: {
      doc: letterId(fy),
      page: 1,
      pageLabel: "cover",
      table: "Budget request letter, cover",
      row: null,
      column: null,
      quote: l.quote,
    },
  });
}

// ---- cycles ----

const isAdopted = (fy: number): fy is AdoptedYear => isOneOf(ADOPTED_YEARS, fy);
const isProposed = (fy: number): fy is ProposedYear => isOneOf(PROPOSED_YEARS, fy);

function cycle(ctx: PlaceContext, fy: CycleYear): CycleDraft {
  const events: BudgetEvent[] = [];
  const snapshots: BudgetSnapshot[] = [];
  const notes = [
    "Proposed: the Governor's November 1 budget request (OSPB). Adopted: the session's appropriations as JBC staff's Appropriations Report summarizes them. Both count department operating budgets from all fund sources; department names are matched to the Appropriations Report's short names, and the printed labels are kept.",
  ];
  if (isProposed(fy)) {
    events.push(requestEvent(ctx, fy));
    snapshots.push(proposed(ctx, fy));
  } else
    notes.push(
      fy === 2023
        ? "No proposed snapshot: the budget tables of the Governor's FY 2022-23 request (November 1, 2021) are printed as images, which this pipeline does not read."
        : `No proposed snapshot: the Governor's FY ${fyLabel(fy)} request was not read.`,
    );
  if (isAdopted(fy)) {
    events.push(...billEvents(ctx, fy));
    snapshots.push(adopted(ctx, fy));
  } else
    notes.push(
      `Not yet adopted: the General Assembly acts on the FY ${fyLabel(fy)} budget in its ${fy - 1} session.`,
    );
  events.sort((a, b) => a.date.localeCompare(b.date));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fyLabel(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

export const COLORADO: PlaceBudgetSpec = {
  placeId: "08",
  placeName: "Colorado",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => CYCLE_YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is the FY 2023-24 operating appropriations as enacted in the 2023 session, a plan made before the year; Census counts what was spent, after mid-year supplementals.",
          "Total Funds counts reappropriated funds ($2,624,034,843 in FY 2023-24), money one state agency receives from another agency's appropriation, a second time; Census counts each dollar once.",
          "Capital construction and IT capital appropriations are outside the operating appropriations; Census counts capital outlay when it is spent, including projects funded in earlier years.",
          "General Fund transfers to other funds, the TABOR refund to taxpayers and other General Fund obligations outside appropriations are not in the operating total.",
          "Spending the General Assembly does not appropriate (continuously appropriated and custodial funds) is outside the report's totals; Census counts it where it is general expenditure.",
          "Census general expenditure leaves out insurance trust spending (pension and unemployment benefits), utilities and liquor stores.",
        ],
      },
    ],
    unavailable: null,
  },
};
