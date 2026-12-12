// Montana (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is biennial: by November 15 of an even-numbered year the Governor (Office of Budget and Program
// Planning, OBPP) submits the executive budget for the two fiscal years that start the next July;
// the Legislature, which meets in odd-numbered years, passes the general appropriations act, HB 2,
// with other appropriation bills; the Governor may veto line items. Each fiscal year of a biennium is
// its own snapshot, read from its own column; the two years are never added into one snapshot.
//
// Sources (all by curl from the Legislative Fiscal Division, LFD, and the Governor's site):
// - Adopted: the LFD's Legislative Fiscal Report for the biennium, "the ... biennium budget for the
//   State of Montana adopted by the ... Legislature". Each agency's "Agency Actuals and Budget
//   Comparison" prints its HB 2 budget for each fiscal year ("Legislative Fiscal 2026"): total funds,
//   general fund and positions (FTE; the 2027 biennium report prints positions budgeted, PB, only in
//   the agency's "Agency Base Budget Comparison", column "Adopted Budget FY 2026"). The report applies
//   the Governor's line-item vetoes as decision packages ("DP 2400 - Line Item Veto"), so its figures
//   already leave out the vetoes that stood (the lead's veto clarification, from Nebraska): nothing is
//   subtracted, and each adopted snapshot lists the veto packages with their pages. Revenue: Volume 1's
//   "HJ 2 Estimate Plus Legislation Impacts" (the Legislature's HJ 2 revenue estimate plus the
//   session's revenue bills), labeled "Budgeted revenue estimate (<table>)". The biennium's HB 2 by
//   fund comes from Volume 1's biennial comparison (17-7-151, MCA), as two-year figures.
// - Proposed: the LFD's Budget Analysis of the Governor's executive budget, the same agency table
//   with the Governor's request ("Request Fiscal 2026"), for the 2025 and 2027 biennia; for the 2029
//   biennium (not yet adopted) the Governor's own "HB2 All Funds Summary" ("28 Total Proposed") and
//   general fund budget (balance sheet, "Proposed FY 2028"), with OBPP's November 15 revenue estimate.
//
// The LFD prints no statewide HB 2 total for one fiscal year: the statewide totals are the sums of
// the agencies' printed figures (derived, citing every one), and the place file requires the two
// years of each adopted biennium to add up exactly to the HB 2 grand totals Volume 1 of the 2027
// biennium report prints for the biennium, all funds and general fund (any difference blocks).
//
// Not recorded, and why:
// - The 2023 biennium (fiscal 2022-23): the LFD's Fiscal Report for it prints the School for the Deaf
//   and Blind's agency table with "Request" columns whose figures match neither its own budget summary
//   nor the statewide HB 2 total in its Volume 1, so the fiscal years cannot be checked.
// - Statutory appropriations, other appropriation bills (HB 1, HB 3, HB 5 capital, HB 13 pay plan,
//   HB 4 budget amendments) and non-budgeted proprietary funds: outside HB 2 and printed by the LFD
//   only for the biennium.
// - Dates of the legislative steps and the Governor's signature: the Legislature's bill pages are an
//   application whose data host was not used; only the 2029 proposal's date (the Governor's letter)
//   and the 2027 biennium's first day (the LFD's budget calendar) are printed in the documents read.
// - HB 2 itself and the Governor's executive budget books for the 2025 and 2027 biennia: no longer
//   posted (archived copies only on web.archive.org, which resets the connection from the workspace).
import type {
  BudgetBiennium,
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { nameKey } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  agencyFigure,
  figureAmount,
  readAgencyTable,
  readBiennialComparison,
  readColumnByPosition,
  readHb2Summary,
  rowFigures,
  type AgencyTable,
} from "./readers.ts";

const LFD = "Montana Legislative Fiscal Division";
const OBPP = "Montana Governor's Office of Budget and Program Planning";
const TERMS =
  "Public record of the State of Montana; no license stated, reused as a public record with attribution";
const AR = "https://archive.legmt.gov/content/Publications/fiscal";
const GOV = "https://gov.mt.gov/_docs/budget_budget2029";

const pdf = (
  id: string,
  title: string,
  publisher: string,
  url: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher,
  url,
  format: "pdf",
  file: `${id}.pdf`,
  coversYear,
  terms: TERMS,
});

const SECTIONS = ["A", "B", "C", "D", "E"] as const;
type Section = (typeof SECTIONS)[number];
const SECTION_NAMES: Record<Section, string> = {
  A: "Section A (General Government)",
  B: "Section B (Public Health and Human Services)",
  C: "Section C (Natural Resources and Transportation)",
  D: "Section D (Judicial Branch, Law Enforcement, and Justice)",
  E: "Section E (Education)",
};

// ---- documents ----

const fr27 = (s: Section) =>
  pdf(
    `mt-fr27-${s.toLowerCase()}`,
    `Legislative Fiscal Report, 2027 Biennium, ${SECTION_NAMES[s]}: the 2027 biennium budget adopted by the 69th Legislature (2025 Session)`,
    LFD,
    `${AR}/2027-Biennium/Budget-and-Revenue/Fiscal-Reports/Section-${s}-FR-27Bi.pdf`,
    2026,
  );
const ba27 = (s: Section) =>
  pdf(
    `mt-ba27-${s.toLowerCase()}`,
    `LFD Budget Analysis, 2027 Biennium, ${SECTION_NAMES[s]}: the Governor's executive budget request`,
    LFD,
    `${AR}/2027-Biennium/Budget-and-Revenue/Budget-Analysis/Section-${s}/Section-${s}-BA-Full-Report-27Bi.pdf`,
    2026,
  );
const fr25 = (s: Section) =>
  pdf(
    `mt-fr25-${s.toLowerCase()}`,
    `Legislative Fiscal Report, 2025 Biennium, ${SECTION_NAMES[s]}: the 2025 biennium budget adopted by the 68th Legislature (2023 Session)`,
    LFD,
    `${AR}/2025-Biennium/Fiscal-Reports-July-2023/Section-${s}-Fiscal-Report${s === "A" ? "_" : "-"}July23.pdf`,
    2024,
  );

const FR27 = Object.fromEntries(SECTIONS.map((s) => [s, fr27(s)])) as Record<Section, DocumentSpec>;
const BA27 = Object.fromEntries(SECTIONS.map((s) => [s, ba27(s)])) as Record<Section, DocumentSpec>;
const FR25 = Object.fromEntries(SECTIONS.map((s) => [s, fr25(s)])) as Record<Section, DocumentSpec>;

const FR27_VOL1 = pdf(
  "mt-fr27-vol1",
  "Legislative Fiscal Report, 2027 Biennium, Volume 1: Statewide Perspectives (the 2027 biennium budget adopted by the 69th Legislature)",
  LFD,
  `${AR}/2027-Biennium/Budget-and-Revenue/Fiscal-Reports/Vol-1-FR-27Bi.pdf`,
  2026,
);
const FR25_VOL1 = pdf(
  "mt-fr25-vol1",
  "Legislative Fiscal Report, 2025 Biennium, Volume 1: Statewide Perspectives (the 2025 biennium budget adopted by the 68th Legislature)",
  LFD,
  `${AR}/2025-Biennium/Analyses-Reports/Vol-1-Statewide-Perspectives-2025Bi.pdf`,
  2024,
);
const COTW_CALENDAR = pdf(
  "mt-lfd-budget-calendar",
  "LFD Chart of the Week, October 2, 2026: Montana's State Budget Calendar",
  LFD,
  "https://static.legmt.gov/Divisions/LFD/COTW/COTW-MT-State-Budget-Calendar-Oct02-2026.pdf",
  2026,
);

/** The 2025 biennium Budget Analysis is one file per agency (section B: one file). */
const BA25_FILES: [Section, string, number, string][] = [
  ["A", "LEG-Budget-Analysis-25Bien.pdf", 2, "11040"],
  ["A", "MCC-Budget-Analysis-25Bien.pdf", 2, "11120"],
  ["A", "GOV-Budget-Analysis-25Bien.pdf", 2, "31010"],
  ["A", "CPP-Budget-Analysis-25Bien.pdf", 2, "32020"],
  ["A", "SAO-Budget-Analysis-25Bien.pdf", 2, "34010"],
  ["A", "DOR-Budget-Analysis-25Bien.pdf", 3, "58010"],
  ["A", "DOA-Budget-Analysis-25Bien.pdf", 3, "61010"],
  ["A", "Commerce-Budget-Analysis-25Bien.pdf", 3, "65010"],
  ["A", "DLI-Budget-Analysis-25Bien.pdf", 2, "66020"],
  ["A", "DMA-Budget-Analysis-25Bien.pdf", 2, "67010"],
  ["B", "Section-B-All.pdf", 2, "69010"],
  ["C", "DFWP-Budget-Analysis-25Bien.pdf", 2, "52010"],
  ["C", "DEQ-Budget-Analysis-25Bien.pdf", 2, "53010"],
  ["C", "DOT-Budget-Analysis-25Bien.pdf", 3, "54010"],
  ["C", "DOL-Budget-Analysis-25Bien.pdf", 2, "56030"],
  ["C", "DNRC-Budget-Analysis-25Bien.pdf", 2, "57060"],
  ["C", "DOAg-Budget-Analysis-25Bien.pdf", 2, "62010"],
  ["D", "JUD-Budget-Analysis-25Bien.pdf", 2, "21100"],
  ["D", "DOJ-Budget-Analysis-25Bien.pdf", 2, "41100"],
  ["D", "PSC-Budget-Analysis-25Bien.pdf", 2, "42010"],
  ["D", "OPD-Budget-Analysis-25Bien.pdf", 2, "61080"],
  ["D", "DOC-Budget-Analysis-25Bien.pdf", 2, "64010"],
  ["E", "OPI-Budget-Analysis-25Bien.pdf", 3, "35010"],
  ["E", "BPE-Budget-Analysis-25Bien.pdf", 2, "51010"],
  ["E", "CHE-Budget-Analysis-25Bien.pdf", 3, "51020"],
  ["E", "MSDB-Budget-Analysis-25Bien.pdf", 2, "51130"],
  ["E", "MAC-Budget-Analysis-25Bien.pdf", 2, "51140"],
  ["E", "MSL-Budget-Analysis-25Bien.pdf", 3, "51150"],
  ["E", "MTHS-Budget-Analysis-25Bien.pdf", 3, "51170"],
];
const BA25: Record<string, DocumentSpec> = Object.fromEntries(
  BA25_FILES.map(([s, file, , code]) => [
    code,
    pdf(
      `mt-ba25-${code}`,
      `LFD Budget Analysis, 2025 Biennium, ${SECTION_NAMES[s]}: ${file.replace(/-Budget-Analysis-25Bien\.pdf|\.pdf/, "")}, the Governor's executive budget request`,
      LFD,
      `${AR}/2025-Biennium/2025-Biennium-Budget-Analysis/Section-${s}/${file}`,
      2024,
    ),
  ]),
);

const GOV29_HB2 = pdf(
  "mt-gov29-hb2-all-funds",
  "2029 Biennial Executive Budget - HB2 All Funds Summary (the Governor's proposed budget, November 15, 2026)",
  OBPP,
  `${GOV}/AllFundsHB2BudgetSummary.pdf`,
  2028,
);
const GOV29_BALANCE = pdf(
  "mt-gov29-balance-sheet",
  "State of Montana 2029 Biennium Governor's General Fund Budget (the Governor's proposed budget, November 15, 2026)",
  OBPP,
  `${GOV}/BiennialBalanceSheet.pdf`,
  2028,
);
const GOV29_LETTER = pdf(
  "mt-gov29-letter",
  "Governor's letter presenting the 2029 Biennium Executive Budget (November 15, 2026)",
  "Office of the Governor of Montana",
  `${GOV}/GovernorsLetter2029BExecutiveBudget.pdf`,
  2028,
);

// ---- agencies ----

/** Each HB 2 agency by its five-digit code, named as the 2027 biennium Fiscal Report prints it. */
const AGENCIES: Record<string, string> = {
  "11040": "Legislative Branch",
  "11120": "Consumer Counsel",
  "21100": "Judicial Branch",
  "31010": "Governor's Office",
  "32020": "Commissioner of Political Practices",
  "34010": "State Auditor's Office",
  "35010": "Office of Public Instruction",
  "41100": "Department of Justice",
  "42010": "Public Service Commission",
  "51010": "Board of Public Education",
  "51020": "Commissioner of Higher Education",
  "51130": "School for the Deaf and Blind",
  "51140": "Montana Arts Council",
  "51150": "Montana State Library",
  "51170": "Montana Historical Society",
  "52010": "Department of Fish, Wildlife, and Parks",
  "53010": "Department of Environmental Quality",
  "54010": "Department of Transportation",
  "56030": "Department of Livestock",
  "57060": "Department of Natural Resources and Conservation",
  "58010": "Department of Revenue",
  "61010": "Department of Administration",
  "61080": "Office of State Public Defender",
  "62010": "Department of Agriculture",
  "64010": "Department of Corrections",
  "65010": "Department of Commerce",
  "66020": "Department of Labor and Industry",
  "67010": "Department of Military Affairs",
  "69010": "Department of Public Health and Human Services",
};

/** The Governor's HB2 All Funds Summary names agencies its own way; each maps to one code. */
const GOV_SUMMARY_AGENCIES: Record<string, string> = {
  "Board of Public Education": "51010",
  "Commissioner of Higher Education": "51020",
  "Commissioner of Political Practice": "32020",
  "Consumer Counsel": "11120",
  "Department of Justice": "41100",
  "Dept of Administration": "61010",
  "Dept of Agriculture": "62010",
  "Dept of Commerce": "65010",
  "Dept of Corrections": "64010",
  "Dept of Environmental Quality": "53010",
  "Dept of Fish, Wildlife and Parks": "52010",
  "Dept of Labor and Industry": "66020",
  "Dept of Livestock": "56030",
  "Dept of Military Affairs": "67010",
  "Dept of Nat. Resources and Cons.": "57060",
  "Dept of Revenue": "58010",
  "Dept of Transporation": "54010",
  DPHHS: "69010",
  "Governor's Office": "31010",
  "Judicial Branch": "21100",
  "Legislative Branch": "11040",
  "Montana Arts Council": "51140",
  "Montana Historical Society": "51170",
  "Office of the Public Defender": "61080",
  OPI: "35010",
  // The Public Service Commission is "Public Service Regulation" in the executive budget's program names.
  "Public Service Regulation": "42010",
  "School for the Deaf and Blind": "51130",
  "State Auditor's Office": "34010",
  "State Library Commission": "51150",
};

function agencyLine(
  code: string,
  original: string,
  amount: number,
  receipt: BudgetCite,
): BudgetLine {
  const name = AGENCIES[code];
  if (!name) throw new Error(`Montana: unknown agency code ${code} (${original})`);
  return { key: nameKey(name), name, original, amount, receipt };
}

/** A total the book does not print: the sum of the cited figures. */
function derivedTotal(
  lines: BudgetLine[],
  at: Omit<BudgetCite, "row"> & { row: string | null },
  method: string,
  precision: number,
): BudgetValue {
  const sum = lines.reduce((acc, l) => acc + l.amount, 0);
  const amount = precision < 1 ? Math.round(sum * 100) / 100 : sum;
  const inputs: BudgetCite[] = lines.map(({ receipt: r }) => ({
    doc: r.doc,
    page: r.page,
    pageLabel: r.pageLabel,
    table: r.table,
    row: r.row,
    column: r.column,
  }));
  const first = inputs[0] as BudgetCite;
  return {
    amount,
    receipt: {
      ...at,
      doc: first.doc,
      page: first.page,
      derived: { method, inputs },
    },
  };
}

function table(
  meta: Omit<BudgetTable, "total" | "lines">,
  lines: BudgetLine[],
  total: BudgetValue,
): BudgetTable {
  if (lines.length === 0) throw new Error(`${meta.id}: no lines`);
  return { ...meta, lines, total };
}

const total = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

// ---- the agency tables ----

interface AgencyReading {
  /** Where each agency's table is: document, PDF page and the agency's code. */
  pages: { doc: DocumentSpec; page: number; code: string }[];
  title: "Agency Actuals and Budget Comparison" | "Agency Base Budget Comparison";
  /** The column (0-based, of five) and what its two header lines must print. */
  index: number;
  group: string;
  year: string;
  /** The column header as printed, for receipts ("Legislative Fiscal 2026"). */
  column: string;
}

function readAgencies(ctx: PlaceContext, r: AgencyReading) {
  const seen = new Set<string>();
  return r.pages.map(({ doc, page, code }) => {
    const t: AgencyTable = readAgencyTable(ctx.pageText(doc.id, page), r.title);
    if (t.code !== code) throw new Error(`${doc.id} p${page}: agency ${t.code}, expected ${code}`);
    if (seen.has(code)) throw new Error(`${doc.id}: agency ${code} read twice`);
    seen.add(code);
    if (t.groups.length < 3 || t.columns.length !== 5)
      throw new Error(`${doc.id} p${page}: header ${t.groups.join("|")} / ${t.columns.join("|")}`);
    const group = r.title === "Agency Base Budget Comparison" ? t.groups[1] : t.groups[r.index];
    if (group !== r.group || t.columns[r.index] !== r.year)
      throw new Error(
        `${doc.id} p${page}: column ${r.index} is "${group} ${t.columns[r.index]}", expected "${r.group} ${r.year}"`,
      );
    const cite = (row: string): BudgetCite => ({
      doc: doc.id,
      page,
      pageLabel: t.folio ? `printed page ${t.folio}` : `PDF page ${page}`,
      table: `${r.title} (${t.code} - ${t.agency})`,
      row,
      column: r.column,
    });
    return { t, cite };
  });
}

interface AgencyTables {
  all: BudgetTable;
  general: BudgetTable;
  totals: BudgetTotal[];
}

function spendingByAgency(
  ctx: PlaceContext,
  r: AgencyReading,
  o: { id: string; stage: "proposed" | "adopted"; year: number; what: string; sections: string },
): AgencyTables {
  const read = readAgencies(ctx, r);
  if (read.length !== 29) throw new Error(`${o.id}: ${read.length} agencies, expected 29`);
  const all: BudgetLine[] = [];
  const general: BudgetLine[] = [];
  for (const { t, cite } of read) {
    const tf = agencyFigure(t, "Total Funds", r.index, 5);
    if (tf === null) throw new Error(`${t.code} ${t.agency}: no Total Funds row`);
    const tfAmount = figureAmount(tf);
    if (tfAmount !== null && tfAmount !== 0)
      all.push(agencyLine(t.code, t.agency, tfAmount, cite("Total Funds")));
    const gf = agencyFigure(t, "General Fund", r.index, 5);
    const gfAmount = gf === null ? null : figureAmount(gf);
    if (gfAmount !== null && gfAmount !== 0)
      general.push(agencyLine(t.code, t.agency, gfAmount, cite("General Fund")));
  }
  const tableTitle = (row: string) =>
    `${r.title}, ${row}, each agency (one table per agency, ${o.sections})`;
  const at = (row: string) => ({
    pageLabel: `sum of the agencies' figures printed in ${o.sections}`,
    table: tableTitle(row),
    row,
    column: r.column,
  });
  const method = (row: string, n: number) =>
    `${o.stage} HB 2 ${row === "Total Funds" ? "appropriations of all funds" : "general fund appropriations"} for fiscal year ${o.year} = the sum of the ${n} agencies' "${row}" figures in their ${r.title} (${r.column}), ${o.what}; the LFD prints no statewide total for one fiscal year`;
  const allTable = table(
    {
      id: "spending-all-funds-by-agency",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "hb2",
      precision: 1,
      title: tableTitle("Total Funds"),
    },
    all,
    derivedTotal(
      all,
      { doc: "", page: null, ...at("Total Funds") },
      method("Total Funds", all.length),
      1,
    ),
  );
  const generalTable = table(
    {
      id: "spending-general-fund-by-agency",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "hb2",
      precision: 1,
      title: tableTitle("General Fund"),
    },
    general,
    derivedTotal(
      general,
      { doc: "", page: null, ...at("General Fund") },
      method("General Fund", general.length),
      1,
    ),
  );
  return {
    all: allTable,
    general: generalTable,
    totals: [
      total(
        allTable,
        "HB 2 (the general appropriations act) appropriations of all funds (general fund, state special revenue, federal special revenue, budgeted proprietary), ongoing and one-time-only, summed over the 29 agencies HB 2 funds; statutory appropriations, other appropriation bills (HB 1, HB 3, HB 5, HB 13...), non-budgeted proprietary funds and transfers made by language are outside it",
      ),
      total(
        generalTable,
        "HB 2 general fund appropriations, ongoing and one-time-only, summed over the agencies HB 2 funds from the general fund",
      ),
    ],
  };
}

function positionsByAgency(
  ctx: PlaceContext,
  r: AgencyReading,
  o: { stage: "proposed" | "adopted"; year: number; row: "FTE" | "PB"; sections: string },
): { table: BudgetTable; total: BudgetTotal } {
  const lines: BudgetLine[] = [];
  for (const { t, cite } of readAgencies(ctx, r)) {
    const v = agencyFigure(t, o.row, r.index, 5);
    const amount = v === null ? null : figureAmount(v);
    if (amount !== null && amount !== 0)
      lines.push(agencyLine(t.code, t.agency, amount, cite(o.row)));
  }
  const title = `${r.title}, ${o.row}, each agency (one table per agency, ${o.sections})`;
  const t = table(
    {
      id: "positions-by-agency",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "hb2-positions",
      precision: 0.01,
      title,
    },
    lines,
    derivedTotal(
      lines,
      {
        doc: "",
        page: null,
        pageLabel: `sum of the agencies' figures printed in ${o.sections}`,
        table: title,
        row: o.row,
        column: r.column,
      },
      `${o.stage} HB 2 ${o.row === "PB" ? "positions budgeted (PB)" : "FTE"} for fiscal year ${o.year} = the sum of the ${lines.length} agencies' "${o.row}" figures in their ${r.title} (${r.column}); the LFD prints no statewide total`,
      0.01,
    ),
  );
  return {
    table: t,
    total: total(
      t,
      `HB 2 ${o.row === "PB" ? "positions budgeted (PB)" : "FTE"}, all funds, summed over the agencies HB 2 funds; positions funded outside HB 2 (non-budgeted proprietary, statutory) are not counted`,
    ),
  };
}

// ---- revenue ----

function revenueTable(
  ctx: PlaceContext,
  o: {
    doc: DocumentSpec;
    page: number;
    pageLabel: string;
    title: string;
    column: string;
    edition: string;
    subtotals: RegExp;
    end: RegExp;
    aliases: Record<string, string>;
    basisKey: string;
    basis: string;
  },
): { table: BudgetTable; total: BudgetTotal } {
  const { group, rows } = readColumnByPosition(ctx.pageText(o.doc.id, o.page), {
    title: o.title,
    headerStart: "Source of Revenue",
    column: o.column,
    end: o.end,
  });
  if (group !== "Estimated") throw new Error(`${o.title}: column ${o.column} is headed "${group}"`);
  const column = `${o.edition}: ${o.title}: ${group} ${o.column}`;
  const tableTitle = `Budgeted revenue estimate (${o.title})`;
  const cite = (row: string): BudgetCite => ({
    doc: o.doc.id,
    page: o.page,
    pageLabel: o.pageLabel,
    table: o.title,
    row,
    column,
  });
  const dollars = (figure: string) => Math.round((figureAmount(figure) as number) * 1e6);
  const lines: BudgetLine[] = [];
  let totalValue: BudgetValue | null = null;
  for (const r of rows) {
    if (r.figure === null) continue;
    if (o.end.test(r.label)) {
      totalValue = { amount: dollars(r.figure), receipt: cite(r.label) };
      continue;
    }
    if (o.subtotals.test(r.label)) continue;
    const name = o.aliases[r.label] ?? r.label.replace(/&/g, "and");
    const amount = dollars(r.figure);
    if (amount !== 0)
      lines.push({ key: nameKey(name), name, original: r.label, amount, receipt: cite(r.label) });
  }
  if (!totalValue) throw new Error(`${o.title}: no total under ${o.column}`);
  const t = table(
    {
      id: "revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: o.basisKey,
      precision: 1000,
      title: tableTitle,
    },
    lines,
    totalValue,
  );
  return { table: t, total: total(t, `${tableTitle}: ${o.basis}`) };
}

// ---- vetoes ----

interface Veto {
  doc: DocumentSpec;
  page: number;
  agency: string;
  /** The decision package's heading, as printed on the page. */
  quote: string;
}

const VETOES_2027: Veto[] = [
  {
    doc: FR27.A,
    page: 13,
    agency: "Legislative Branch",
    quote: "DP 2400 - Line Item Veto - SB 311",
  },
  { doc: FR27.A, page: 113, agency: "Department of Revenue", quote: "DP 2400 - Line Item Veto" },
  { doc: FR27.A, page: 203, agency: "Department of Commerce", quote: "DP 2400 - Line Item Veto" },
  {
    doc: FR27.B,
    page: 21,
    agency: "Department of Public Health and Human Services",
    quote: "DP 2400 - Line Item Veto - Child Mentorship Programs",
  },
  {
    doc: FR27.B,
    page: 21,
    agency: "Department of Public Health and Human Services",
    quote: "DP 2401 - Line Item Veto - Food Banks",
  },
  {
    doc: FR27.B,
    page: 21,
    agency: "Department of Public Health and Human Services",
    quote: "DP 2402 - Line Item Veto - Adv. for Child. In Legal Set.",
  },
  {
    doc: FR27.B,
    page: 21,
    agency: "Department of Public Health and Human Services",
    quote: "DP 2403 - Line Item Veto - After School Programs",
  },
  {
    doc: FR27.B,
    page: 71,
    agency: "Department of Public Health and Human Services",
    quote: "DP 2404 - Line Item Veto - Air Ambulance Provider Rate Increase",
  },
  {
    doc: FR27.B,
    page: 101,
    agency: "Department of Public Health and Human Services",
    quote: "DP 2405 - Line Item Veto - Student Loan Repayment Program",
  },
  {
    doc: FR27.D,
    page: 121,
    agency: "Department of Corrections",
    quote: "DP 2400 - Line Item Veto",
  },
  {
    doc: FR27.D,
    page: 127,
    agency: "Department of Corrections",
    quote: "DP 2401 - Line Item Veto",
  },
  {
    doc: FR27.E,
    page: 24,
    agency: "Office of Public Instruction",
    quote: "DP 2400 - Line Item Veto",
  },
  {
    doc: FR27.E,
    page: 24,
    agency: "Office of Public Instruction",
    quote: "DP 2401 - Line Item Veto",
  },
  {
    doc: FR27.E,
    page: 38,
    agency: "Office of Public Instruction",
    quote: "DP 2402 - Line Item Veto",
  },
  {
    doc: FR27.E,
    page: 89,
    agency: "Commissioner of Higher Education",
    quote: "DP 2400 - Line Item Veto",
  },
];

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Each veto package must be printed on its page, or the year blocks. */
function vetoNote(ctx: PlaceContext, vetoes: Veto[]): string {
  for (const v of vetoes)
    if (!collapse(ctx.pageText(v.doc.id, v.page)).includes(collapse(v.quote)))
      throw new Error(`veto "${v.quote}" not printed on ${v.doc.id} p${v.page}`);
  const list = vetoes
    .map((v) => `${v.agency}, "${v.quote}" (${v.doc.id}, PDF page ${v.page})`)
    .join("; ");
  return `Line-item vetoes: the Fiscal Report applies the Governor's ${vetoes.length} line-item vetoes of HB 2 as decision packages that remove the vetoed authority, and records no override, so its figures already leave the vetoed amounts out and nothing is subtracted again (the lead's veto clarification): ${list}.`;
}

// ---- the statewide totals the years must add up to ----

/**
 * Volume 1 of the 2027 biennium Fiscal Report prints HB 2 by agency for the 2025 biennium (as
 * appropriated), the Governor's 2027 budget and the 2027 legislative budget, all funds (page 32) and
 * general fund (page 37). The adopted years of each biennium must add up to its Grand Total exactly.
 */
function requireBienniumTotals(
  ctx: PlaceContext,
  index: 0 | 2,
  years: { all: BudgetTotal; general: BudgetTotal }[],
): string {
  const grand = (page: number) => {
    const f = rowFigures(ctx.pageText(FR27_VOL1.id, page), "Grand Total");
    if (f.length !== 5)
      throw new Error(`Volume 1 p${page}: Grand Total prints ${f.length} figures`);
    return figureAmount(f[index] as string) as number;
  };
  const all = grand(32);
  const general = grand(37);
  const sum = (k: "all" | "general") => years.reduce((acc, y) => acc + y[k].value.amount, 0);
  if (sum("all") !== all || sum("general") !== general)
    throw new Error(
      `Montana: the fiscal years add up to ${sum("all")} all funds and ${sum("general")} general fund; Volume 1's Grand Totals are ${all} and ${general}`,
    );
  const column = index === 0 ? "2025 Biennium Approp" : "2027 Biennium Legislative Budget";
  return `The two fiscal years add up exactly to the HB 2 Grand Totals the 2027 biennium Fiscal Report's Volume 1 prints for the biennium (column "${column}"): $${all.toLocaleString("en-US")} all funds (All Fund Types HB 2 Only, PDF page 32) and $${general.toLocaleString("en-US")} general fund (General Fund HB 2 Only, PDF page 37).`;
}

function bienniumByFund(
  ctx: PlaceContext,
  o: {
    doc: DocumentSpec;
    page: number;
    pageLabel: string;
    biennium: string;
    label: string;
    legislature: string;
  },
): BudgetBiennium {
  const { header, rows } = readBiennialComparison(ctx.pageText(o.doc.id, o.page), o.biennium);
  const titleLine = ctx
    .pageText(o.doc.id, o.page)
    .split("\n")
    .map((l) => l.trim())
    .find((l) => /^Biennial Comparison/.test(l));
  if (!titleLine) throw new Error("Biennial Comparison: no title line");
  const cite = (row: string): BudgetCite => ({
    doc: o.doc.id,
    page: o.page,
    pageLabel: o.pageLabel,
    table: `${titleLine} ($ Millions)`,
    row,
    column: header,
  });
  const dollars = (f: string) => Math.round((figureAmount(f) as number) * 1e6);
  const want = [
    "General Fund",
    "State Special Revenue",
    "Federal Special Revenue",
    "Appropriated Proprietary",
  ];
  const lines: BudgetLine[] = [];
  let sub: BudgetValue | null = null;
  let general: BudgetValue | null = null;
  for (const r of rows) {
    if (r.label === "Subtotal HB 2") sub = { amount: dollars(r.figure), receipt: cite(r.label) };
    else if (want.includes(r.label)) {
      lines.push({
        key: nameKey(r.label),
        name: r.label,
        original: r.label,
        amount: dollars(r.figure),
        receipt: cite(r.label),
      });
      if (r.label === "General Fund")
        general = { amount: dollars(r.figure), receipt: cite(r.label) };
    } else throw new Error(`Biennial Comparison: unexpected HB 2 row "${r.label}"`);
  }
  if (!sub || !general || lines.length !== 4)
    throw new Error("Biennial Comparison: HB 2 rows incomplete");
  const t = table(
    {
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "hb2-biennium",
      precision: 100000,
      title: `${titleLine}: HB 2 by fund ($ Millions)`,
    },
    lines,
    sub,
  );
  return {
    label: o.label,
    snapshots: [
      {
        id: `biennium-${o.label}-adopted`,
        stage: "adopted",
        stageLabel: `HB 2 as adopted by the ${o.legislature}, two-year figures (the Fiscal Report's biennial comparison under 17-7-151, MCA)`,
        columnLabel: header,
        totals: [
          total(
            t,
            "HB 2 appropriations for the biennium by fund ($ millions to one decimal): general fund, state special revenue, federal special revenue and appropriated proprietary funds; statutory appropriations and other appropriation bills are outside it",
          ),
          {
            measure: "spending",
            scope: "general_fund",
            basisKey: "hb2-biennium",
            basis: "HB 2 general fund appropriations for the biennium ($ millions to one decimal)",
            value: general,
          },
        ],
        tables: [t],
        notes: [
          "Two-year figures as the Fiscal Report prints them for the biennium; they are not split into fiscal years. The fiscal years' own figures are in the year snapshots.",
        ],
      },
    ],
  };
}

// ---- cycles ----

type AgencyPage = [Section, number, string];
const PAGES_FR27: AgencyPage[] = [
  ["A", 2, "11040"],
  ["A", 36, "11120"],
  ["A", 41, "31010"],
  ["A", 65, "32020"],
  ["A", 71, "34010"],
  ["A", 90, "58010"],
  ["A", 130, "61010"],
  ["A", 170, "65010"],
  ["A", 206, "66020"],
  ["A", 245, "67010"],
  ["B", 3, "69010"],
  ["C", 2, "52010"],
  ["C", 45, "53010"],
  ["C", 75, "54010"],
  ["C", 109, "56030"],
  ["C", 127, "57060"],
  ["C", 157, "62010"],
  ["D", 2, "21100"],
  ["D", 26, "41100"],
  ["D", 78, "42010"],
  ["D", 84, "61080"],
  ["D", 106, "64010"],
  ["E", 3, "35010"],
  ["E", 40, "51010"],
  ["E", 46, "51020"],
  ["E", 100, "51130"],
  ["E", 121, "51140"],
  ["E", 127, "51150"],
  ["E", 146, "51170"],
];
const PAGES_FR27_BASE: AgencyPage[] = [
  ["A", 1, "11040"],
  ["A", 35, "11120"],
  ["A", 40, "31010"],
  ["A", 64, "32020"],
  ["A", 70, "34010"],
  ["A", 89, "58010"],
  ["A", 128, "61010"],
  ["A", 169, "65010"],
  ["A", 204, "66020"],
  ["A", 244, "67010"],
  ["B", 1, "69010"],
  ["C", 1, "52010"],
  ["C", 44, "53010"],
  ["C", 73, "54010"],
  ["C", 108, "56030"],
  ["C", 126, "57060"],
  ["C", 156, "62010"],
  ["D", 1, "21100"],
  ["D", 25, "41100"],
  ["D", 77, "42010"],
  ["D", 83, "61080"],
  ["D", 105, "64010"],
  ["E", 1, "35010"],
  ["E", 39, "51010"],
  ["E", 44, "51020"],
  ["E", 99, "51130"],
  ["E", 120, "51140"],
  ["E", 126, "51150"],
  ["E", 144, "51170"],
];
const PAGES_BA27: AgencyPage[] = [
  ["A", 5, "11040"],
  ["A", 34, "11120"],
  ["A", 42, "31010"],
  ["A", 70, "32020"],
  ["A", 78, "34010"],
  ["A", 102, "58010"],
  ["A", 149, "61010"],
  ["A", 197, "65010"],
  ["A", 241, "66020"],
  ["A", 284, "67010"],
  ["B", 8, "69010"],
  ["C", 7, "52010"],
  ["C", 51, "53010"],
  ["C", 88, "54010"],
  ["C", 131, "56030"],
  ["C", 149, "57060"],
  ["C", 183, "62010"],
  ["D", 5, "21100"],
  ["D", 37, "41100"],
  ["D", 100, "42010"],
  ["D", 108, "61080"],
  ["D", 138, "64010"],
  ["E", 6, "35010"],
  ["E", 43, "51010"],
  ["E", 51, "51020"],
  ["E", 114, "51130"],
  ["E", 136, "51140"],
  ["E", 147, "51150"],
  ["E", 159, "51170"],
];
const PAGES_FR25: AgencyPage[] = [
  ["A", 2, "11040"],
  ["A", 30, "11120"],
  ["A", 35, "31010"],
  ["A", 60, "32020"],
  ["A", 67, "34010"],
  ["A", 88, "58010"],
  ["A", 135, "61010"],
  ["A", 244, "65010"],
  ["A", 313, "66020"],
  ["A", 372, "67010"],
  ["B", 3, "69010"],
  ["C", 2, "52010"],
  ["C", 42, "53010"],
  ["C", 71, "54010"],
  ["C", 119, "56030"],
  ["C", 136, "57060"],
  ["C", 173, "62010"],
  ["D", 2, "21100"],
  ["D", 27, "41100"],
  ["D", 84, "42010"],
  ["D", 90, "61080"],
  ["D", 112, "64010"],
  ["E", 3, "35010"],
  ["E", 30, "51010"],
  ["E", 38, "51020"],
  ["E", 102, "51130"],
  ["E", 123, "51140"],
  ["E", 130, "51150"],
  ["E", 143, "51170"],
];

const pagesIn = (docs: Record<Section, DocumentSpec>, list: AgencyPage[]) =>
  list.map(([s, page, code]) => ({ doc: docs[s], page, code }));

const ALL_SECTIONS = "Sections A to E";

interface LfdBiennium {
  /** The cycle's years, first and second. */
  y1: number;
  y2: number;
  /** "2027 Biennium" */
  name: string;
  legislature: string;
  adopted: {
    pages: { doc: DocumentSpec; page: number; code: string }[];
    positions: AgencyReading[] | null;
    positionsRow: "FTE" | "PB";
  };
  proposed: {
    pages: { doc: DocumentSpec; page: number; code: string }[];
    positionsRow: "FTE" | "PB";
  };
  revenue: Omit<Parameters<typeof revenueTable>[1], "column">;
  biennium: Parameters<typeof bienniumByFund>[1];
  grandTotalIndex: 0 | 2;
  vetoes: Veto[];
  vetoNoneNote: string | null;
  proposedNote: string;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

function lfdCycle(ctx: PlaceContext, b: LfdBiennium): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const adoptedYears: { all: BudgetTotal; general: BudgetTotal }[] = [];
  const vetoText = b.vetoes.length > 0 ? vetoNote(ctx, b.vetoes) : (b.vetoNoneNote as string);
  for (const [i, year] of [b.y1, b.y2].entries()) {
    // Proposed: the Governor's request as the Budget Analysis prints it.
    const pColumn = `Request Fiscal ${year}`;
    const pReading: AgencyReading = {
      pages: b.proposed.pages,
      title: "Agency Actuals and Budget Comparison",
      index: 3 + i,
      group: "Request",
      year: `Fiscal ${year}`,
      column: pColumn,
    };
    const p = spendingByAgency(ctx, pReading, {
      id: `fy${year}-proposed`,
      stage: "proposed",
      year,
      what: "the Governor's executive budget request as the LFD Budget Analysis prints it",
      sections: ALL_SECTIONS,
    });
    const pPos = positionsByAgency(ctx, pReading, {
      stage: "proposed",
      year,
      row: b.proposed.positionsRow,
      sections: ALL_SECTIONS,
    });
    snapshots.push({
      id: `fy${year}-proposed`,
      fiscalYear: year,
      stage: "proposed",
      stageLabel: `Governor's executive budget request for the ${b.name}, as the LFD Budget Analysis prints it`,
      role: "biennium_year",
      columnLabel: `LFD Budget Analysis, ${b.name}: ${pColumn}`,
      totals: [...p.totals, pPos.total],
      tables: [p.all, p.general, pPos.table],
      notes: [b.proposedNote],
    });

    // Adopted: HB 2 as the Legislative Fiscal Report prints it.
    const aColumn = `Legislative Fiscal ${year}`;
    const aReading: AgencyReading = {
      pages: b.adopted.pages,
      title: "Agency Actuals and Budget Comparison",
      index: 3 + i,
      group: "Legislative",
      year: `Fiscal ${year}`,
      column: aColumn,
    };
    const a = spendingByAgency(ctx, aReading, {
      id: `fy${year}-adopted`,
      stage: "adopted",
      year,
      what: "HB 2 as the Legislature adopted it, as the Legislative Fiscal Report prints it",
      sections: ALL_SECTIONS,
    });
    adoptedYears.push({ all: a.totals[0] as BudgetTotal, general: a.totals[1] as BudgetTotal });
    const posReading = b.adopted.positions ? (b.adopted.positions[i] as AgencyReading) : aReading;
    const aPos = positionsByAgency(ctx, posReading, {
      stage: "adopted",
      year,
      row: b.adopted.positionsRow,
      sections: ALL_SECTIONS,
    });
    const rev = revenueTable(ctx, { ...b.revenue, column: `FY ${year}` });
    snapshots.push({
      id: `fy${year}-adopted`,
      fiscalYear: year,
      stage: "adopted",
      stageLabel: `HB 2 as adopted by the ${b.legislature}, after the Governor's line-item vetoes, as the Legislative Fiscal Report prints it`,
      role: "biennium_year",
      columnLabel: `Legislative Fiscal Report, ${b.name}: ${aColumn}`,
      totals: [...a.totals, aPos.total, rev.total],
      tables: [a.all, a.general, aPos.table, rev.table],
      notes: [vetoText],
    });
  }
  const check = requireBienniumTotals(ctx, b.grandTotalIndex, adoptedYears);
  return {
    cycle: `fy${b.y1}-${b.y2}`,
    cycleLabel: `The ${b.name}: fiscal years ${b.y1} and ${b.y2} (July 1, ${b.y1 - 1} to June 30, ${b.y2})`,
    cadence: "biennial",
    events: b.events(ctx),
    snapshots,
    biennium: bienniumByFund(ctx, b.biennium),
    notes: [...b.notes, check],
  };
}

const LFD_NOTES = (name: string) => [
  `Every figure is HB 2, the general appropriations act, for the ${name}: the agencies' appropriations of all funds and of the general fund, and their positions. Statutory appropriations, the session's other appropriation bills and non-budgeted proprietary funds are outside it; the LFD prints them only for the biennium.`,
  "The Legislative Fiscal Division prints each agency's HB 2 budget for each fiscal year on the agency's own summary page and no statewide total for one fiscal year, so each statewide figure is the sum of the agencies' printed figures (a derived figure citing every one).",
];

const CYCLE_2027: LfdBiennium = {
  y1: 2026,
  y2: 2027,
  name: "2027 Biennium",
  legislature: "69th Legislature (2025 Session)",
  adopted: {
    pages: pagesIn(FR27, PAGES_FR27),
    // The 2027 biennium report's actuals table prints no PB row; the base table does ("Adopted Budget").
    positions: [1, 2].map((index) => ({
      pages: pagesIn(FR27, PAGES_FR27_BASE),
      title: "Agency Base Budget Comparison" as const,
      index,
      group: "Adopted Budget",
      year: `FY ${2025 + index}`,
      column: `Adopted Budget FY ${2025 + index}`,
    })),
    positionsRow: "PB",
  },
  proposed: { pages: pagesIn(BA27, PAGES_BA27), positionsRow: "PB" },
  revenue: {
    doc: FR27_VOL1,
    page: 21,
    pageLabel: "printed page 20",
    title: "General Revenue: HJ 2 Estimate Plus Legislation Impacts",
    edition: "Legislative Fiscal Report, 2027 Biennium",
    // The sources add up to the Total General Fund; the OTO row and the ongoing total split the same
    // revenue into one-time-only and ongoing parts and are not further sources.
    subtotals: /^(Ongoing General Fund Total|General Fund OTO and Transfers)$/,
    end: /^Total General Fund$/,
    aliases: {
      "Property Tax (See SEPTR Below for FY 2026/2027)": "Property Tax",
      "Treasury Cash Account Interest (SSR until 2026)": "Treasury Cash Account Interest",
    },
    basisKey: "hj2-general-fund",
    basis:
      "general fund revenue the adopted budget rests on, in $ millions to three decimals: the Legislature's HJ 2 revenue estimate plus the 2025 Session's revenue legislation, one-time-only revenue and transfers included (the table also splits the total into ongoing and one-time-only parts, not recorded as sources); the statewide 95 mills for schools (SEPTR, a state special revenue account from FY 2026) are printed below the total and not in it",
  },
  biennium: {
    doc: FR27_VOL1,
    page: 16,
    pageLabel: "printed page 15",
    biennium: "2027 Biennium",
    label: "2025-27",
    legislature: "69th Legislature (2025 Session)",
  },
  grandTotalIndex: 2,
  vetoes: VETOES_2027,
  vetoNoneNote: null,
  proposedNote:
    "The Governor's request as submitted on November 15, 2024 and analyzed by the LFD (Budget Analysis, December 2024); the executive's changes of December 15 are printed in separate addenda and are not in these figures. The Governor's budget as Volume 1 of the Fiscal Report states it for the biennium ($16,293,090,388, including those changes) is therefore not this figure.",
  events: (ctx) => [
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: "2025-07-01",
      label: "The 2027 biennium begins (fiscal year 2026)",
      status: "held",
      receipt: {
        doc: COTW_CALENDAR.id,
        page: 1,
        pageLabel: "page 1",
        table: "Montana's State Budget Calendar",
        row: null,
        column: null,
        quote: "runs from July 1, 2025 to June 30, 2027",
      },
    }),
  ],
  notes: LFD_NOTES("2027 biennium (fiscal 2026 and 2027)"),
};

const CYCLE_2025: LfdBiennium = {
  y1: 2024,
  y2: 2025,
  name: "2025 Biennium",
  legislature: "68th Legislature (2023 Session)",
  adopted: { pages: pagesIn(FR25, PAGES_FR25), positions: null, positionsRow: "FTE" },
  proposed: {
    pages: BA25_FILES.map(([, , page, code]) => ({ doc: BA25[code] as DocumentSpec, page, code })),
    positionsRow: "FTE",
  },
  revenue: {
    doc: FR25_VOL1,
    page: 24,
    pageLabel: "printed page 23",
    title: "General Fund/School Equalization Revenue: HJ 2 Estimate Plus Legislation Impacts",
    edition: "Legislative Fiscal Report, 2025 Biennium",
    subtotals: /^$/,
    end: /^Total General Fund & School Equalization$/,
    aliases: {
      "Property Tax (School Equalization)1": "Property Tax (School Equalization)",
    },
    basisKey: "hj2-general-fund-school-equalization",
    basis:
      "general fund revenue the adopted budget rests on, with the statewide 95 mills for schools that HB 587 moved to the school equalization account from FY 2024, in $ millions to three decimals: the Legislature's HJ 2 revenue estimate plus the 2023 Session's revenue legislation",
  },
  biennium: {
    doc: FR25_VOL1,
    page: 20,
    pageLabel: "printed page 19",
    biennium: "2025 Biennium",
    label: "2023-25",
    legislature: "68th Legislature (2023 Session)",
  },
  grandTotalIndex: 0,
  vetoes: [],
  vetoNoneNote:
    "Line-item vetoes: the 2025 biennium Fiscal Report prints no line-item veto of HB 2 (no veto decision package on any agency's pages), so nothing is subtracted (the lead's veto clarification).",
  proposedNote:
    "The Governor's request as submitted on November 15, 2022 and analyzed by the LFD (Budget Analysis, December 2022, one book per agency); the executive's later changes are not in these figures. The Secretary of State's book requests no HB 2 appropriation for the biennium (the office is funded by non-budgeted proprietary funds), so it adds no line.",
  events: () => [],
  notes: [
    ...LFD_NOTES("2025 biennium (fiscal 2024 and 2025)"),
    "No dates are recorded: the documents read print neither the Governor's submission date nor the session's votes or the Governor's signature with a year.",
  ],
};

// ---- the 2029 biennium: the Governor's proposal ----

function cycle2029(ctx: PlaceContext): CycleDraft {
  const pages = Array.from({ length: ctx.doc(GOV29_HB2.id).document.pages ?? 0 }, (_, i) =>
    ctx.pageText(GOV29_HB2.id, i + 1),
  );
  const summary = readHb2Summary(pages);
  if (summary.agencies.length !== 29)
    throw new Error(`HB2 All Funds Summary: ${summary.agencies.length} agencies, expected 29`);
  for (const a of summary.agencies)
    for (let c = 0; c < 4; c++) {
      const funds = a.funds.reduce(
        (acc, f) => acc + (figureAmount(f.figures[c] as string) ?? 0),
        0,
      );
      if (funds !== (figureAmount(a.figures[c] as string) ?? 0))
        throw new Error(
          `HB2 All Funds Summary: ${a.label}'s fund rows do not add up in column ${c}`,
        );
    }
  const balanceText = ctx.pageText(GOV29_BALANCE.id, 1);
  const balanceTitle = "State of Montana 2029 Biennium Governor's General Fund Budget (Millions $)";
  const snapshots: BudgetSnapshot[] = [];
  for (const [i, year] of [2028, 2029].entries()) {
    const column = summary.header[2 + i] as string;
    if (column !== `${String(year).slice(2)} Total Proposed`)
      throw new Error(`HB2 All Funds Summary: column ${2 + i} is "${column}"`);
    const lines: BudgetLine[] = summary.agencies.map((a) => {
      const code = GOV_SUMMARY_AGENCIES[a.label];
      if (!code) throw new Error(`HB2 All Funds Summary: unknown agency "${a.label}"`);
      return agencyLine(code, a.label, figureAmount(a.figures[2 + i] as string) as number, {
        doc: GOV29_HB2.id,
        page: a.page,
        pageLabel: `page ${a.page}`,
        table: "HB2 All Funds Summary",
        row: a.label,
        column,
      });
    });
    const all = table(
      {
        id: "spending-all-funds-by-agency",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "hb2",
        precision: 1,
        title: "HB2 All Funds Summary",
      },
      lines.filter((l) => l.amount !== 0),
      {
        amount: figureAmount(summary.grandTotal.figures[2 + i] as string) as number,
        receipt: {
          doc: GOV29_HB2.id,
          page: summary.grandTotal.page,
          pageLabel: `page ${summary.grandTotal.page}`,
          table: "HB2 All Funds Summary",
          row: "Grand Total",
          column,
        },
      },
    );

    // General fund: the balance sheet's five HB 2 rows ($ millions), and its revenue rows.
    const bColumn = `FY ${year}`;
    const { groupLine, rows } = readColumnByPosition(balanceText, {
      title: balanceTitle,
      headerStart: "Description",
      column: bColumn,
      end: /^Ending General Fund Balance$/,
    });
    // "Actual" heads FY 2026; one "Proposed" heads FY 2027 and one is centered over FY 2028 and 2029.
    if (!/Actual\s+Proposed\s+Proposed\s*$/.test(groupLine))
      throw new Error(`balance sheet: the column groups read "${groupLine.trim()}"`);
    const cite = (row: string): BudgetCite => ({
      doc: GOV29_BALANCE.id,
      page: 1,
      pageLabel: "page 1",
      table: balanceTitle,
      row,
      column: `Proposed ${bColumn}`,
    });
    const millions = (label: string) => {
      const r = rows.filter((x) => x.label === label);
      if (r.length !== 1 || r[0]?.figure == null)
        throw new Error(`balance sheet: row "${label}" under ${bColumn}`);
      return {
        amount: Math.round((figureAmount(r[0].figure) as number) * 1e6),
        receipt: cite(label),
      };
    };
    const hb2Rows = [
      "HB 2 Base Budget",
      "HB 2 Statewide Present Law",
      "HB 2 Present Law",
      "HB 2 New Proposals",
      "HB 2 One-Time-Only",
    ];
    const gfParts = hb2Rows.map(millions);
    const gfAmount = gfParts.reduce((acc, v) => acc + v.amount, 0);
    const general: BudgetTotal = {
      measure: "spending",
      scope: "general_fund",
      basisKey: "hb2",
      basis:
        "HB 2 general fund appropriations the Governor proposes (base budget, statewide present law, present law, new proposals and one-time-only), in $ millions to three decimals",
      value: {
        amount: gfAmount,
        receipt: {
          ...cite("HB 2"),
          row: null,
          derived: {
            method: `proposed HB 2 general fund for fiscal year ${year} = the sum of the balance sheet's five HB 2 rows (${hb2Rows.join(", ")}) under "Proposed FY ${year}"; the sheet prints no HB 2 total`,
            inputs: gfParts.map((v) => v.receipt),
          },
        },
      },
    };
    const revRows = ["OBPP November 15 Revenue Estimate", "Governor's Tax and Revenue Proposals"];
    const revLines: BudgetLine[] = revRows.map((label) => {
      const v = millions(label);
      return {
        key: nameKey(label),
        name: label,
        original: label,
        amount: v.amount,
        receipt: v.receipt,
      };
    });
    const revTitle = `Budgeted revenue estimate (${balanceTitle}: Revenues and Assets)`;
    const rev = table(
      {
        id: "revenue-by-source",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: "obpp-general-fund-revenue",
        precision: 1000,
        title: revTitle,
      },
      revLines,
      derivedTotal(
        revLines,
        {
          doc: "",
          page: null,
          pageLabel: "page 1",
          table: balanceTitle,
          row: null,
          column: `Proposed ${bColumn}`,
        },
        `proposed general fund revenue for fiscal year ${year} = OBPP's November 15 revenue estimate plus the Governor's tax and revenue proposals, both printed under "Proposed FY ${year}"; the sheet's Total Funds Available adds the beginning fund balance and is not revenue of the year`,
        1000,
      ),
    );
    snapshots.push({
      id: `fy${year}-proposed`,
      fiscalYear: year,
      stage: "proposed",
      stageLabel:
        "Governor's proposed budget for the 2029 biennium (Executive Budget, November 15, 2026)",
      role: "biennium_year",
      columnLabel: column,
      totals: [
        total(
          all,
          "HB 2 appropriations of all funds the Governor proposes (general fund, state special revenue, federal special revenue and proprietary funds), by agency, as OBPP's HB2 All Funds Summary prints them",
        ),
        general,
        total(
          rev,
          `${revTitle}: OBPP's November 15 general fund revenue estimate and the Governor's tax and revenue proposals, in $ millions to three decimals`,
        ),
      ],
      tables: [all, rev],
      notes: [
        "General fund spending is recorded as a total only: the HB2 All Funds Summary prints the general fund by program, not by agency, and no agency figures are added up from programs.",
        "The Revenue Interim Committee adopted its HJ 2 revenue estimates for the 2029 biennium in November 2026; the Legislature acts on them in the 2027 Session, so they are not yet the estimate of an adopted budget and are not recorded here.",
      ],
    });
  }
  return {
    cycle: "fy2028-2029",
    cycleLabel: "The 2029 Biennium: fiscal years 2028 and 2029 (July 1, 2027 to June 30, 2029)",
    cadence: "biennial",
    events: [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2026-11-15",
        label:
          "The Governor presents the 2029 biennium executive budget to the Seventieth Legislature",
        status: "held",
        receipt: {
          doc: GOV29_LETTER.id,
          page: 1,
          pageLabel: "page 1",
          table: "Governor's letter",
          row: null,
          column: null,
          quote: "November 15, 2026",
        },
      }),
    ],
    snapshots,
    notes: [
      "The Governor's proposal only: the 70th Legislature convenes in January 2027 and has not yet acted on it.",
      "Every figure is HB 2, the general appropriations act, as the Governor proposes it; statutory appropriations and other bills are outside it.",
    ],
  };
}

export const MONTANA: PlaceBudgetSpec = {
  placeId: "30",
  placeName: "Montana",
  fiscalYearStartMonth: 7,
  // pdfplumber spaces the first digit of some figures in the Fiscal Reports' revenue tables ("7 3.229"
  // for 73.229); those are confirmed by the exact pdftotext -raw re-read of their row instead.
  secondReadingAlternates: [
    {
      doc: "mt-fr27-vol1",
      table: "General Revenue: HJ 2 Estimate Plus Legislation Impacts",
      method: "pdftotext-raw",
      reason:
        "pdfplumber spaces the first digit of some figures in the 2027 biennium Fiscal Report's revenue table apart from the rest",
    },
    {
      doc: "mt-fr25-vol1",
      table: "General Fund/School Equalization Revenue: HJ 2 Estimate Plus Legislation Impacts",
      method: "pdftotext-raw",
      reason:
        'pdfplumber spaces the first digit of some figures in the 2025 biennium Fiscal Report\'s revenue table apart from the rest ("7 3.229" for 73.229)',
    },
  ],
  documents: [
    ...SECTIONS.map((s) => FR27[s]),
    FR27_VOL1,
    ...SECTIONS.map((s) => BA27[s]),
    ...SECTIONS.map((s) => FR25[s]),
    FR25_VOL1,
    ...Object.values(BA25),
    GOV29_HB2,
    GOV29_BALANCE,
    GOV29_LETTER,
    COTW_CALENDAR,
  ],
  cycles: (ctx) => [lfdCycle(ctx, CYCLE_2025), lfdCycle(ctx, CYCLE_2027), cycle2029(ctx)],
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is HB 2 only. Statutory appropriations (about $1.4 billion a year in the 2025 biennium, the LFD estimates: local assistance, retirement contributions, debt service, entitlement share) and the session's other appropriation bills (HB 3 supplementals, HB 5 capital, HB 13 pay plan, one-time spending bills) are in Census's spending and not in it.",
          "Non-budgeted proprietary funds and the university system's own revenue spent outside HB 2 are outside the budget figure.",
          "Census counts spending, including federal pandemic-relief money spent from earlier appropriations; HB 2 counts appropriations for the year.",
          "Census leaves out liquor store, utility and insurance trust spending; HB 2 includes some proprietary (enterprise and internal service) appropriations, which count some dollars twice.",
        ],
      },
    ],
    unavailable: null,
  },
};
