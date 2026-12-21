// Arizona (state government). Fiscal year July 1 to June 30, named for the year it ends (FY 2027
// is July 1, 2026 to June 30, 2027). The budget is annual: in January the Governor's Office of
// Strategic Planning and Budgeting (OSPB) publishes the Executive Budget; the Legislature passes a
// General Appropriations Act and budget reconciliation bills, and the Governor signs them (May or
// June). Supplemental appropriations in the next session amend the adopted budget and are not
// recorded.
//
// Figures come from two publishers, read by ./readers.ts:
// - Proposed: OSPB's "Executive Budget Summary" for the fiscal year, its table "FY <yyyy> Executive
//   Budget (Dollars in Thousands)": General Fund, Other Appropriated, Non-Appropriated and All
//   Funds Total by agency, for agency operating budgets (the table's note: capital projects and
//   selected statewide items are not included). The proposal's date is the cover date of OSPB's
//   Executive Budget briefing presentation (FY 2027: the month on the Summary's cover; no FY 2027
//   briefing deck prints a date).
// - Adopted: the Joint Legislative Budget Committee's (JLBC) Appropriations Report for the fiscal
//   year, "based on the General Appropriations Act", read from its section files (the single-file
//   reports are scanned pages; the section files are the same pages as text):
//   Summary of Appropriated Funds by Agency (General Fund, Other Funds, Total), Summary of Total
//   Spending Authority by Agency (appropriated plus non-appropriated funds: JLBC's "all funds"
//   budget), State Personnel Summary (FTE position ceilings) and the Statement of General Fund
//   Revenues and Expenditures (its "FY <yyyy> Enacted" column). The Governor's signing and the
//   start of the fiscal year come from the report's budget summary.
// A snapshot's stage comes from the document: OSPB's Executive Budget is the proposal, JLBC's
// Appropriations Report of the enacted act is the adopted budget. OSPB heads every column
// "Executive Budget", which the general stage words do not read; ./aliases.ts names it.
//
// Not used, and why:
// - OSPB's revenue tables ("General Fund Revenue Summary") head the budget year "FY 2027
//   Estimated", which the stage check refuses; proposed revenue is not recorded.
// - JLBC's Table 4 of General Fund revenue by tax heads the budget year "FORECAST FY 2027"; the
//   Statement of General Fund Revenues and Expenditures ("FY 2027 Enacted") is used instead.
// - The JLBC Baseline and its comparison with the Executive Budget: JLBC's documents, not the
//   Governor's proposal.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetDimension,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  figure,
  jlbcFolio,
  readColumnTable,
  type ColumnRow,
  type ColumnTableSpec,
} from "./readers.ts";
import { itemAt, recordEntry } from "../../../shared/must.ts";
import { errorMessage } from "../../../shared/errors.ts";

const JLBC = "Arizona Joint Legislative Budget Committee";
const OSPB = "Arizona Governor's Office of Strategic Planning and Budgeting";
const TERMS =
  "Public record of the State of Arizona, published by the Joint Legislative Budget Committee or the Governor's Office of Strategic Planning and Budgeting; no license stated, reused as a public record with attribution";

const YEARS = [2022, 2023, 2024, 2025, 2026, 2027] as const;
type Year = (typeof YEARS)[number];

// ---- documents ----

/** The Appropriations Report's section files for one fiscal year. */
interface ReportFiles {
  /** Summary of Total Spending Authority by Agency. */
  tsa: string;
  /** State Personnel Summary by Agency. */
  fte: string;
  /** The file and page of the Statement of General Fund Revenues and Expenditures. */
  statement: { file: "bh2"; page: number };
  /** The file holding the budget summary's first page (the Governor's signature). */
  summary: "bh2" | "bh3";
}

const REPORT: Record<Year, ReportFiles> = {
  2022: { tsa: "bd11", fte: "bd15", statement: { file: "bh2", page: 3 }, summary: "bh2" },
  2023: { tsa: "bd13", fte: "bd17", statement: { file: "bh2", page: 9 }, summary: "bh2" },
  2024: { tsa: "bd13", fte: "bd17", statement: { file: "bh2", page: 1 }, summary: "bh3" },
  2025: { tsa: "bd9", fte: "bd11", statement: { file: "bh2", page: 1 }, summary: "bh3" },
  2026: { tsa: "bd10", fte: "bd12", statement: { file: "bh2", page: 1 }, summary: "bh3" },
  2027: { tsa: "bd9", fte: "bd13", statement: { file: "bh2", page: 1 }, summary: "bh3" },
};

const SECTION_TITLES: Record<string, string> = {
  bd2: "Summary of Appropriated Funds by Agency",
  tsa: "Summary of Total Spending Authority by Agency (Appropriated and Non-Appropriated Funds)",
  fte: "State Personnel Summary by Agency",
  bh2: "Budget Highlights",
  bh3: "State General Fund Budget Summary",
};

const reportDocId = (fy: number, section: string) => `jlbc-ar-fy${fy}-${section}`;

function reportDoc(fy: Year, section: "bd2" | "tsa" | "fte" | "bh2" | "bh3"): DocumentSpec {
  const r = REPORT[fy];
  const file = section === "tsa" ? r.tsa : section === "fte" ? r.fte : section;
  const yy = String(fy).slice(2);
  return {
    id: reportDocId(fy, section),
    title: `FY ${fy} Appropriations Report: ${SECTION_TITLES[section]}`,
    publisher: JLBC,
    url: `https://www.azjlbc.gov/${yy}AR/${file}.pdf`,
    format: "pdf",
    file: `jlbc-ar-fy${fy}-${file}.pdf`,
    coversYear: fy,
    terms: TERMS,
  };
}

/** OSPB's file names: FY 2022 to 2026 as re-posted in 2026; FY 2027 as published. */
const SUMMARY_URL: Record<Year, string> = {
  2022: "https://ospb.az.gov/sites/default/files/2026-01/FY%202022%20Budget%20Summary.pdf",
  2023: "https://ospb.az.gov/sites/default/files/2026-01/FY%202023%20Budget%20Summary.pdf",
  2024: "https://ospb.az.gov/sites/default/files/2026-01/FY%202024%20Budget%20Summary.pdf",
  2025: "https://ospb.az.gov/sites/default/files/2026-01/FY%202025%20Budget%20Summary.pdf",
  2026: "https://ospb.az.gov/sites/default/files/2026-01/FY%202026%20Budget%20Summary.pdf",
  2027: "https://ospb.az.gov/sites/default/files/2026-01/executive-budget-summary-fy-2027.pdf",
};

const BRIEFING_URL: Partial<Record<Year, string>> = {
  2022: "https://ospb.az.gov/sites/default/files/2026-01/FY%202022%20Budget%20Briefing%20Presentation.pdf",
  2023: "https://ospb.az.gov/sites/default/files/2026-01/FY%202023%20Budget%20Briefing%20Presentation.pdf",
  2024: "https://ospb.az.gov/sites/default/files/2026-01/FY%202024%20Budget%20Briefing%20Presentation.pdf",
  2025: "https://ospb.az.gov/sites/default/files/2026-01/FY%202025%20Budget%20Briefing%20Presentation.pdf",
  2026: "https://ospb.az.gov/sites/default/files/2025-12/fy-2026-budget-briefing-presentation.pdf",
};

const summaryDoc = (fy: Year): DocumentSpec => ({
  id: `ospb-executive-budget-summary-fy${fy}`,
  title: `State of Arizona Executive Budget Summary, Fiscal Year ${fy}`,
  publisher: OSPB,
  url: SUMMARY_URL[fy],
  format: "pdf",
  file: `ospb-executive-budget-summary-fy${fy}.pdf`,
  coversYear: fy,
  terms: TERMS,
});

const briefingDoc = (fy: Year, url: string): DocumentSpec => ({
  id: `ospb-executive-budget-briefing-fy${fy}`,
  title: `FY ${fy} Executive Budget Briefing (presentation)`,
  publisher: OSPB,
  url,
  format: "pdf",
  file: `ospb-executive-budget-briefing-fy${fy}.pdf`,
  coversYear: fy,
  terms: TERMS,
});

const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((fy) => [
  summaryDoc(fy),
  ...(BRIEFING_URL[fy] ? [briefingDoc(fy, BRIEFING_URL[fy])] : []),
  reportDoc(fy, "bd2"),
  reportDoc(fy, "tsa"),
  reportDoc(fy, "fte"),
  reportDoc(fy, "bh2"),
  ...(REPORT[fy].summary === "bh3" ? [reportDoc(fy, "bh3")] : []),
]);

// ---- names ----

/** Renames that need judgment, keyed by the tidied printed name (with its heading, if any). */
const ALIASES: Readonly<Record<string, string>> = {
  // OSPB prints the agency's acronym in capitals, which tidying would title-case.
  Ahcccs: "AHCCCS",
  "Emergency and Military Affairs, Department. of": "Emergency and Military Affairs, Department of",
  "Homeland Security, AZ Department of": "Homeland Security, Arizona Department of",
  "One-time Financing Sources: Balance Forward": "One-Time Revenues: Balance Forward",
};

// ---- reading ----

interface PageRows {
  page: number;
  pageLabel: string;
  rows: ColumnRow[];
}

/** A table that starts on `first` and runs over the following pages until its end row. */
function readTable(
  ctx: PlaceContext,
  doc: string,
  first: number,
  last: number,
  spec: ColumnTableSpec,
  folio: (text: string, page: number) => string,
): PageRows[] {
  const out: PageRows[] = [];
  let heading: string | null = null;
  for (let page = first; page <= last; page++) {
    const text = ctx.pageText(doc, page);
    let read: ReturnType<typeof readColumnTable>;
    try {
      read = readColumnTable(text, spec, heading);
    } catch (e) {
      throw new Error(`${doc} p${page}: ${errorMessage(e)}`, { cause: e });
    }
    heading = read.heading;
    out.push({ page, pageLabel: folio(text, page), rows: read.rows });
    if (read.ended) return out;
  }
  if (spec.end) throw new Error(`${doc}: total row ${spec.end} not found by page ${last}`);
  return out;
}

const jlbcPageLabel = (text: string, page: number) => {
  const f = jlbcFolio(text);
  return f ? `printed page ${f}` : `PDF page ${page}`;
};

const ospbPageLabel = (text: string, page: number) => {
  const m = /Executive Budget\s+(\d+)\s*(Budget Summary)?\s*$/m.exec(text);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
};

interface Where {
  doc: string;
  page: number;
  pageLabel: string;
  row: ColumnRow;
}

interface TableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  precision: number;
  title: string;
}

function cite(meta: TableMeta, w: Where, column: string): BudgetCite {
  return {
    doc: w.doc,
    page: w.page,
    pageLabel: w.pageLabel,
    table: meta.title,
    row: w.row.printed,
    column,
  };
}

/** A figure as whole dollars (scale 1000 for thousands) or FTE to the tenth. */
function amountOf(text: string, scale: number, positions: boolean): number | null {
  const v = figure(text);
  if (v === null) return null;
  return positions ? Number(v.toFixed(2)) : Math.round(v * scale);
}

/**
 * A table from read rows: the lines are `lines` (column `col`), the total is `total`. A blank,
 * dash or zero cell is left out (the agency has no money there that year).
 */
function buildTable(
  meta: TableMeta,
  lines: Where[],
  total: Where,
  col: number,
  column: string,
  scale = 1,
): BudgetTable {
  const positions = meta.measure === "authorized_positions" || meta.measure === "positions";
  const out: BudgetLine[] = [];
  for (const w of lines) {
    const text = w.row.cells[col];
    if (text === null || text === undefined) continue;
    const amount = amountOf(text, scale, positions);
    if (amount === null || amount === 0) continue;
    const { name, key } = normalizeLabel(w.row.name, ALIASES);
    out.push({ key, name, original: w.row.printed, amount, receipt: cite(meta, w, column) });
  }
  const totalText = total.row.cells[col];
  const totalAmount = totalText ? amountOf(totalText, scale, positions) : null;
  if (totalAmount === null) throw new Error(`${meta.id}: the total row prints no figure`);
  return {
    ...meta,
    total: { amount: totalAmount, receipt: cite(meta, total, column) },
    lines: out,
  };
}

const totalOf = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

/** Rows of every page, each with where it is printed. */
const flatten = (doc: string, pages: PageRows[]): Where[] =>
  pages.flatMap((p) => p.rows.map((row) => ({ doc, page: p.page, pageLabel: p.pageLabel, row })));

function rowNamed(rows: Where[], name: RegExp, what: string): { at: number; where: Where } {
  const at = rows.findIndex((w) => name.test(w.row.name));
  if (at < 0) throw new Error(`${what}: no row ${name}`);
  return { at, where: itemAt(rows, at) };
}

// ---- adopted: the Appropriations Report ----

const BASIS = {
  allSources:
    "JLBC's total spending authority: appropriated General Fund and other funds as enacted, plus JLBC staff's estimates of non-appropriated federal and other fund spending; includes capital outlay, unallocated statewide adjustments, administrative adjustments and estimated revertments",
  allSourcesOperating:
    "Agency operating budgets from all sources: appropriated funds as enacted plus non-appropriated federal and other funds (in the adopted budget, JLBC staff's estimates); excludes capital outlay and statewide adjustments",
  appropriated:
    "All appropriated funds (General Fund and other appropriated funds), including capital outlay, unallocated statewide adjustments, administrative adjustments and estimated revertments; excludes non-appropriated and federal funds",
  appropriatedOperating:
    "Agency operating budgets from appropriated funds; excludes capital outlay, statewide adjustments, administrative adjustments, revertments, and non-appropriated and federal funds",
  revenue:
    "Budgeted revenue estimate (Statement of General Fund Revenues and Expenditures): General Fund ongoing revenue net of urban revenue sharing, plus one-time revenues and the balance carried forward from the prior year",
  fte: "Full-time equivalent position ceilings funded by appropriated funds (not the number of employees)",
};

function adopted(ctx: PlaceContext, fy: Year): BudgetSnapshot {
  const id = `fy${fy}-adopted`;
  const col = `Fiscal Year ${fy}`;
  const notes: string[] = [
    "From JLBC's Appropriations Report for the fiscal year, which is based on the General Appropriations Act and other enacted bills; supplemental appropriations made in the next session are not included.",
    "The all-sources totals add JLBC staff's estimates of non-appropriated federal and other fund spending (the report's footnote: generally based on the January JLBC Baseline) to the appropriated funds the Legislature enacts.",
    "Appropriated totals include JLBC's estimates of administrative adjustments and revertments, as the report prints them.",
  ];

  // Summary of Appropriated Funds by Agency: GF, Other Funds, Total for the prior year and the year.
  const bd2 = reportDocId(fy, "bd2");
  const bd2Rows = flatten(
    bd2,
    readTable(
      ctx,
      bd2,
      1,
      ctx.doc(bd2).document.pages ?? 1,
      {
        start: /General Fund\s+Other Funds\s+Total\s*$/,
        end: /^GRAND TOTAL$/,
        columns: 6,
        bare: "heading",
        skip: /^\s*BUDGET UNITS\s*$/,
      },
      jlbcPageLabel,
    ),
  );
  const sub = rowNamed(bd2Rows, /^OPERATING BUDGET SUBTOTAL$/, bd2);
  const grand = rowNamed(bd2Rows, /^GRAND TOTAL$/, bd2);
  const agencies = bd2Rows.slice(0, sub.at);
  const below = bd2Rows.slice(sub.at, grand.at); // the subtotal and the rows under it
  const bd2Title = "Summary of Appropriated Funds by Agency";
  const appr = (
    tid: string,
    scope: BudgetScope,
    c: number,
    head: string,
    dimension: BudgetDimension,
  ) =>
    buildTable(
      {
        id: tid,
        measure: "spending",
        scope,
        dimension,
        basisKey: dimension === "department" ? "appropriated-operating" : "appropriated",
        precision: 1,
        title: bd2Title,
      },
      dimension === "department" ? agencies : below,
      dimension === "department" ? sub.where : grand.where,
      c,
      `${col} / ${head}`,
    );
  const apprAll = appr("appropriated-by-agency", "all_funds", 5, "Total", "department");
  const apprGeneral = appr(
    "general-fund-by-agency",
    "general_fund",
    3,
    "General Fund",
    "department",
  );
  const apprOther = appr(
    "other-funds-by-agency",
    "non_general_fund",
    4,
    "Other Funds",
    "department",
  );
  const apprAllCat = appr("appropriated-total", "all_funds", 5, "Total", "category");
  const apprGeneralCat = appr("general-fund-total", "general_fund", 3, "General Fund", "category");
  const apprOtherCat = appr("other-funds-total", "non_general_fund", 4, "Other Funds", "category");

  // Summary of Total Spending Authority: appropriated, non-appropriated, total, for both years.
  const tsa = reportDocId(fy, "tsa");
  const tsaRows = flatten(
    tsa,
    readTable(
      ctx,
      tsa,
      1,
      ctx.doc(tsa).document.pages ?? 1,
      {
        start: /Other Funds\s+Other Funds( \d\/)?\s+Total\s*$/,
        end: /^GRAND TOTAL$/,
        columns: 6,
        bare: "heading",
        skip: /^\s*BUDGET UNITS\s*$/,
      },
      jlbcPageLabel,
    ),
  );
  const tsaSub = rowNamed(tsaRows, /^OPERATING BUDGET SUBTOTAL$/, tsa);
  const tsaGrand = rowNamed(tsaRows, /^GRAND TOTAL$/, tsa);
  const tsaTitle =
    "Summary of Total Spending Authority by Agency (Appropriated and Non-Appropriated Funds)";
  const allSourcesByAgency = buildTable(
    {
      id: "all-sources-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "all-sources-operating",
      precision: 1,
      title: tsaTitle,
    },
    tsaRows.slice(0, tsaSub.at),
    tsaSub.where,
    5,
    `${col} / Total`,
  );
  const allSources = buildTable(
    {
      id: "all-sources-total",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: "all-sources",
      precision: 1,
      title: tsaTitle,
    },
    tsaRows.slice(tsaSub.at, tsaGrand.at),
    tsaGrand.where,
    5,
    `${col} / Total`,
  );

  // Statement of General Fund Revenues and Expenditures: the year's "Enacted" column (the second).
  const bh2 = reportDocId(fy, "bh2");
  const { page: stPage } = REPORT[fy].statement;
  const stRows = flatten(
    bh2,
    readTable(
      ctx,
      bh2,
      stPage,
      stPage,
      {
        start: /Enacted\s+Enacted\s+Estimate\s+Estimate\s*$/,
        end: /^Total Revenues$/,
        columns: 4,
        bare: "heading",
        skip: /^\s*REVENUES\s*$/,
      },
      jlbcPageLabel,
    ),
  );
  const stTotal = rowNamed(stRows, /^Total Revenues$/, bh2);
  const revenue = buildTable(
    {
      id: "general-fund-revenue",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "gf-statement",
      precision: 1,
      title: "Statement of General Fund Revenues and Expenditures",
    },
    stRows.slice(0, stTotal.at).filter((w) => !/^Net Ongoing Revenues$/.test(w.row.name)),
    stTotal.where,
    1,
    `FY ${fy} Enacted`,
  );

  // State Personnel Summary: FTE position ceilings by agency.
  const fte = reportDocId(fy, "fte");
  const fy2027 = fy === 2027;
  const fteRows = flatten(
    fte,
    readTable(
      ctx,
      fte,
      1,
      ctx.doc(fte).document.pages ?? 1,
      fy2027
        ? {
            start: /FY 2026\s+Reduction\s+Changes\s+FY 2027\s*$/,
            end: /^TOTAL APPROPRIATED FUNDS$/,
            columns: 4,
            bare: "heading",
            skip: /^\s*BUDGET UNITS\s*$/,
          }
        : {
            start: /^BUDGET UNITS\s+Fund\s+Fund\s+Total\s+Fund\s+Fund\s+Total\s*$/,
            end: /^TOTAL APPROPRIATED FUNDS$/,
            columns: 6,
            bare: "heading",
          },
      jlbcPageLabel,
    ),
  );
  const fteTotal = rowNamed(fteRows, /^TOTAL APPROPRIATED FUNDS$/, fte);
  const fteTitle = "State Personnel Summary: Full-Time Equivalent Positions by Agency";
  const fteTable = (tid: string, scope: BudgetScope, c: number, head: string) =>
    buildTable(
      {
        id: tid,
        measure: "authorized_positions",
        scope,
        dimension: "department",
        basisKey: "appropriated-fte",
        precision: 0.1,
        title: fteTitle,
      },
      fteRows.slice(0, fteTotal.at),
      fteTotal.where,
      c,
      head,
    );
  const fteTables = fy2027
    ? [fteTable("fte-by-agency", "all_funds", 3, "FY 2027")]
    : [
        fteTable("fte-by-agency", "all_funds", 5, `${col} / Total`),
        fteTable("fte-general-fund-by-agency", "general_fund", 3, `${col} / General Fund`),
        fteTable("fte-other-funds-by-agency", "non_general_fund", 4, `${col} / Other Fund`),
      ];
  if (fy2027)
    notes.push(
      "FY 2027 positions: the report prints each agency's FTE ceiling without a General Fund split; the total reflects the budget's (1,056.0) FTE reduction of vacant positions across 12 agencies.",
    );

  const tables = [
    allSources,
    allSourcesByAgency,
    apprAllCat,
    apprGeneralCat,
    apprOtherCat,
    apprAll,
    apprGeneral,
    apprOther,
    revenue,
    ...fteTables,
  ];
  const basisFor: Record<string, string> = {
    "all-sources": BASIS.allSources,
    "all-sources-operating": BASIS.allSourcesOperating,
    appropriated: BASIS.appropriated,
    "appropriated-operating": BASIS.appropriatedOperating,
    "gf-statement": BASIS.revenue,
    "appropriated-fte": BASIS.fte,
  };
  return {
    id,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: "Enacted (General Appropriations Act, as summarized by JLBC)",
    role: "budget_year",
    columnLabel: `FY ${fy} Appropriations Report: ${col}`,
    totals: tables.map((t) => totalOf(t, recordEntry(basisFor, t.basisKey))),
    tables,
    notes,
  };
}

// ---- proposed: the Executive Budget Summary ----

/** The pages of the "FY <yyyy> Executive Budget" all-funds table in each year's Summary. */
const EXEC_TABLE_PAGES: Record<Year, [number, number]> = {
  2022: [54, 56],
  2023: [59, 61],
  2024: [37, 39],
  2025: [43, 45],
  2026: [56, 58],
  2027: [69, 71],
};

function proposed(ctx: PlaceContext, fy: Year): BudgetSnapshot {
  const doc = summaryDoc(fy).id;
  const [first, last] = EXEC_TABLE_PAGES[fy];
  const rows = flatten(
    doc,
    readTable(
      ctx,
      doc,
      first,
      last,
      {
        start: /Appropriated\s+Appropriated\s+(All Funds )?Total\s*$/,
        end: /^Total$/,
        columns: 4,
        bare: "continuation",
        stop: /^\s*(FY 20\d\d Executive Budget\s+\d+|The total amount listed)/,
        unlabeledTotal: "Total",
      },
      ospbPageLabel,
    ),
  );
  const total = rowNamed(rows, /^Total$/, doc);
  const head = `FY ${fy} Executive Budget`;
  const title = `FY ${fy} Executive Budget (Dollars in Thousands)`;
  const table = (tid: string, scope: BudgetScope, c: number, column: string, basisKey: string) =>
    buildTable(
      {
        id: tid,
        measure: "spending",
        scope,
        dimension: "department",
        basisKey,
        precision: 100,
        title,
      },
      rows.slice(0, total.at),
      total.where,
      c,
      `${head}: ${column}`,
      1000,
    );
  const all = table(
    "all-sources-by-agency",
    "all_funds",
    3,
    "All Funds Total",
    "all-sources-operating",
  );
  const general = table(
    "general-fund-by-agency",
    "general_fund",
    0,
    "General Fund",
    "appropriated-operating",
  );
  const notes = [
    "OSPB prints the table in thousands of dollars to one decimal; figures are converted to dollars.",
    'The table\'s note: "The total amount listed reflects agency operating expenditures and appropriations, but does not include expenditures and appropriations for capital projects or other selected statewide items, such as retirement contribution adjustments."',
    "Non-appropriated amounts are OSPB's figures for funds the Legislature does not appropriate (federal and other funds).",
  ];
  const capital = (t: BudgetTable) => t.lines.find((l) => l.name === "Capital Projects")?.amount;
  const capitalAll = capital(all);
  if (capitalAll !== undefined)
    notes.push(
      `The table nonetheless prints a "Capital Projects" line, inside its total: $${capitalAll.toLocaleString("en-US")} of all funds, $${(capital(general) ?? 0).toLocaleString("en-US")} of it General Fund.`,
    );
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: "Executive Budget (Governor's recommendation)",
    role: "budget_year",
    columnLabel: head,
    totals: [
      totalOf(all, BASIS.allSourcesOperating),
      totalOf(general, BASIS.appropriatedOperating),
    ],
    tables: [all, general],
    notes,
  };
}

// ---- dates ----

/** OSPB's briefing presentation's cover date, as printed. */
const BRIEFING_DATE: Partial<Record<Year, { date: string; quote: string }>> = {
  2022: { date: "2021-01-15", quote: "Executive Budget Briefing January 15, 2021" },
  2023: { date: "2022-01-18", quote: "Executive Budget Briefing January 18, 2022" },
  2024: { date: "2023-01-13", quote: "FY 2024 Executive Budget January 13, 2023" },
  2025: { date: "2024-01-12", quote: "FY 2025 Executive Budget January 12th, 2024" },
  2026: { date: "2025-01-17", quote: "FY 2026 Executive Budget January 17, 2025" },
};

/** The Governor's signature of the General Appropriation(s) Act, as the report's summary states it. */
const SIGNED: Record<Year, { date: string; quote: string; start: string }> = {
  2022: {
    date: "2021-06-30",
    // The page sets this sentence in two columns; its date ("On June 30,") ends the line above.
    quote: "2021, the Governor signed into law the FY 2022 General",
    start: "Appropriation Act for the year beginning July 1, 2021.",
  },
  2023: {
    date: "2022-06-28",
    quote: "On June 28, 2022, the Governor signed into law the FY 2023 General Appropriation Act",
    start: "for the year beginning July 1, 2022.",
  },
  2024: {
    date: "2023-05-11",
    quote: "On May 11, 2023, the Governor signed into law the FY 2024 General Appropriation Act",
    start: "for the fiscal year beginning July 1, 2023",
  },
  2025: {
    date: "2024-06-18",
    quote: "On June 18, 2024, the Governor signed into law the FY 2025 General Appropriation Act",
    start: "for the fiscal year beginning July 1, 2024",
  },
  2026: {
    date: "2025-06-27",
    quote: "On June 27, 2025, the Governor signed into law the FY 2026 General Appropriations Act",
    start: "for the fiscal year beginning July 1, 2025",
  },
  2027: {
    date: "2026-06-13",
    quote:
      "On June 13, 2026, the Governor signed into law the FY 2027 General Appropriations Act (Laws 2026, Chapter 126)",
    start: "for the fiscal year beginning July 1, 2026.",
  },
};

function events(ctx: PlaceContext, fy: Year): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  const briefing = BRIEFING_DATE[fy];
  if (briefing)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: briefing.date,
        label: `OSPB presents the Governor's FY ${fy} Executive Budget (briefing presentation dated ${briefing.date})`,
        status: "held",
        receipt: {
          doc: `ospb-executive-budget-briefing-fy${fy}`,
          page: 1,
          pageLabel: "cover slide",
          table: `FY ${fy} Executive Budget briefing`,
          row: null,
          column: null,
          quote: briefing.quote,
        },
      }),
    );
  else
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: `${fy - 1}-01`,
        label: `The Governor's FY ${fy} Executive Budget is published (the Summary's cover is dated January ${fy - 1})`,
        status: "held",
        receipt: {
          doc: summaryDoc(fy).id,
          page: 1,
          pageLabel: "cover",
          table: "Executive Budget Summary, cover",
          row: null,
          column: null,
          quote: `Fiscal Year ${fy} Katie Hobbs GOVERNOR January ${fy - 1}`,
        },
      }),
    );
  const s = SIGNED[fy];
  const doc = reportDocId(fy, REPORT[fy].summary);
  const where = {
    doc,
    page: 1,
    pageLabel: jlbcPageLabel(ctx.pageText(doc, 1), 1),
    table:
      REPORT[fy].summary === "bh2"
        ? "Highlights of the Budget"
        : `FY ${fy} State General Fund Budget Summary`,
    row: null,
    column: null,
  };
  out.push(
    quotedEvent(ctx, {
      kind: "adopted",
      date: s.date,
      label: `The Governor signs the FY ${fy} General Appropriations Act`,
      status: "held",
      receipt: { ...where, quote: s.quote },
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${fy - 1}-07-01`,
      label: `Fiscal year ${fy} begins`,
      status: "held",
      receipt: { ...where, quote: s.start },
    }),
  );
  return out;
}

// ---- cycles ----

function cycle(ctx: PlaceContext, fy: Year): CycleDraft {
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots: [proposed(ctx, fy), adopted(ctx, fy)],
    notes: [
      "Proposed: the Governor's Executive Budget (OSPB). Adopted: the enacted budget as JLBC's Appropriations Report summarizes it. Agency names are printed differently by the two publishers and are kept as printed.",
    ],
  };
}

export const ARIZONA: PlaceBudgetSpec = {
  placeId: "04",
  placeName: "Arizona",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is JLBC's total spending authority: appropriated funds as enacted plus JLBC staff's estimates of non-appropriated federal and other fund spending, a plan made before the year; Census counts what was spent.",
          "Money moved between state funds (General Fund deposits into other funds, interagency charges) is counted in each fund that budgets it; Census counts each dollar once.",
          "Capital outlay is in the budget as appropriated for the year; Census counts capital spending when it is paid, including projects funded in earlier years or from bonds.",
          "Census general expenditure leaves out insurance trust spending (pension and unemployment benefits), utilities and liquor stores; the report does not say which of these JLBC's non-appropriated estimates include (the Arizona State Retirement System and the Public Safety Personnel Retirement System appear with non-appropriated amounts).",
          "The budget's all-sources figure for FY 2024 includes $40,043,308,600 of non-appropriated federal and other funds by agency (JLBC estimates) on top of $21,643,890,400 of appropriated agency operating budgets.",
        ],
      },
    ],
    unavailable: null,
  },
};
