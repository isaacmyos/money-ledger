// Wisconsin (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is biennial: in February of an odd-numbered year the Governor delivers the budget message
// and the executive budget bill is introduced; the Joint Committee on Finance amends it, both
// houses pass it, and the Governor signs it, usually in July, with partial vetoes. Each fiscal year
// of the biennium is its own snapshot, from its own column; the two years are never added.
//
// Proposed: the Department of Administration's "Statewide Budget and Position Summaries" from the
// Governor's Executive Budget (doa.wi.gov; for 2017-19, the same summaries in two files), by
// agency: all funds and General Purpose Revenue (GPR) appropriations and FTE positions, column
// "FY26 Recommended" (whole dollars; FTE to hundredths), and Table 1, appropriations by funding
// source (thousands, one decimal).
//
// Adopted: the enacted budget act itself, as the Legislative Reference Bureau publishes it (copies
// on doa.wi.gov): s. 20.005 (1), the summary of appropriations by funding source, and s. 20.005 (3),
// the schedule of appropriations, read by ./act.ts (agency totals, all sources and GPR). The act
// prints the bill as passed, with the Governor's partial vetoes marked: struck amounts in red, the
// amounts he wrote in boxed. Its summary and totals are the Legislature's, before the vetoes. The
// adopted figures here subtract every partial veto of a schedule amount (declared in VETOES below
// and read from the page by readVeto); each changed figure is derived, citing the printed figure and
// each veto. tests/budgets/wi-act.test.ts confirms from the PDF's colours (./veto_scan.py) that the
// declared vetoes are every struck or written-in amount in the schedule. The results equal the
// Legislative Fiscal Bureau's appropriations under each act as enacted (its "Summary of Provisions"
// Table 1, read in a browser as a check, not cited: see the cycle notes). Vetoes of text that do not
// change a schedule amount do not change an appropriation and are not counted.
//
// Not recorded, and why:
// - Adopted figures for 2019-21 (2019 Wisconsin Act 9) and 2025-27 (2025 Wisconsin Act 15): the
//   acts are published only on docs.legis.wisconsin.gov, which resets every connection from the
//   workspace (TLS handshake reset after the proxy's CONNECT succeeds), as does legis.wisconsin.gov
//   (the Legislative Fiscal Bureau). The Department of Administration posts copies of Acts 19 and
//   58 only. The cycles' proposals, and the dates their sources give, are recorded.
// - Adopted positions: the act appropriates money; positions are authorized in the agencies'
//   budgets, and no statewide count is printed in the act.
// - Adopted revenue: the act's General Fund Summary (s. 20.005 (1)) prints the Legislature's
//   revenue estimates before the Governor's vetoes, some of which change taxes, and prints no
//   revenue total (its "Total Available" includes the opening balance).
// - Proposed revenue for 2017-19: the Budget in Brief's Table 25 prints the "Liquor and Wine" and
//   "Tobacco Products" labels swapped (its actual FY16 column gives Liquor and Wine 76.1 and Tobacco
//   Products 50.0, where Table 24 above it, current law, gives Tobacco Products 76.1 and Liquor and
//   Wine 50.0), so the table cannot be recorded as printed.
//
// Proposed revenue (2019-21 on): the Budget in Brief's table "General Purpose Revenue Estimates
// Under Governor's Recommendations" (read by ./revenue.ts), general purpose revenue taxes by tax
// for each budget year: the Legislative Fiscal Bureau's January estimates under current law with
// the Governor's tax changes. It is recorded as "Budgeted revenue estimate (...)" under the lead's
// revenue ruling (docs/budgets-requests.md); its columns are headed "Estimate FY26", so the column,
// named with its edition, needs the alias in ./aliases.ts.
// - Dates of the Legislature's votes: the bill history pages are on docs.legis.wisconsin.gov.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { millions, readRevenueTable } from "./revenue.ts";
import {
  amountOf,
  pageLabel as actPageLabel,
  readFundSummary,
  readSchedule,
  readVeto,
  summarySource,
  type ActRow,
  type ScheduleVeto,
  type VetoReading,
} from "./act.ts";
import { itemAt } from "../../../shared/must.ts";

const DOA = "Wisconsin Department of Administration, State Budget Office";
const LRB =
  "Wisconsin Legislative Reference Bureau (copy posted by the Department of Administration)";
const GOVERNOR = "Office of the Governor of Wisconsin";
const TERMS =
  "Public record of the State of Wisconsin; no license stated, reused as a public record with attribution";
const SBO = "https://doa.wi.gov/budget/SBO";

const doc = (
  id: string,
  title: string,
  publisher: string,
  path: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher,
  url: `${SBO}/${path}`,
  format: "pdf",
  file,
  coversYear,
  terms: TERMS,
});

// ---- documents ----

const SUMMARIES_2527 = doc(
  "doa-statewide-summaries-2025-27",
  "2025-27 Executive Budget: Statewide Budget and Position Summaries (Governor's Recommendations)",
  DOA,
  "2025-27%20Statewide%20Budget%20and%20Position%20Summaries%20UEK.pdf",
  "2025-27-statewide-budget-and-position-summaries.pdf",
  2026,
);
const SUMMARIES_2325 = doc(
  "doa-statewide-summaries-2023-25",
  "2023-25 Executive Budget: Statewide Budget and Position Summaries (Governor's Recommendations)",
  DOA,
  "2023-25%20Statewide%20Budget%20and%20Position%20Summaries%20ASE.pdf",
  "2023-25-statewide-budget-and-position-summaries.pdf",
  2024,
);
const SUMMARIES_2123 = doc(
  "doa-statewide-summaries-2021-23",
  "2021-23 Executive Budget: Statewide Budget and Position Summaries (Governor's Recommendations)",
  DOA,
  "2021-23%20Statewide%20Budget%20and%20Position%20Summaries.pdf",
  "2021-23-statewide-budget-and-position-summaries.pdf",
  2022,
);
const SUMMARIES_1921 = doc(
  "doa-statewide-summaries-2019-21",
  "2019-21 Executive Budget: Statewide Budget and Position Summaries (Governor's Recommendations)",
  DOA,
  "2019-21%20Statewide%20Budget%20and%20Position%20Summaries.pdf",
  "2019-21-statewide-budget-and-position-summaries.pdf",
  2020,
);
const APPROPRIATIONS_1719 = doc(
  "doa-statewide-appropriations-2017-19",
  "2017-19 Executive Budget: Statewide Budget Appropriations by Agency (Governor's Recommendations)",
  DOA,
  "2017-19%20Statewide%20Budget%20Appropriations%20by%20Agency.pdf",
  "2017-19-statewide-budget-appropriations-by-agency.pdf",
  2018,
);
const POSITIONS_1719 = doc(
  "doa-statewide-positions-2017-19",
  "2017-19 Executive Budget: Statewide Budget Positions by Agency (Governor's Recommendations)",
  DOA,
  "2017-19%20Statewide%20Budget%20Positions%20by%20Agency.pdf",
  "2017-19-statewide-budget-positions-by-agency.pdf",
  2018,
);
const MESSAGE_2527 = doc(
  "governor-budget-message-2025-27",
  "Gov. Evers Delivers 2025-27 Biennial Budget Message (press release, February 18, 2025)",
  GOVERNOR,
  "2025-27%20Gov.%20Evers%202025-27%20Biennial%20Budget%20Message%20UEK.pdf",
  "2025-27-budget-message.pdf",
  2026,
);
const MESSAGE_2325 = doc(
  "governor-budget-message-2023-25",
  "Gov. Evers Delivers 2023-25 Biennial Budget Message (press release, February 15, 2023)",
  GOVERNOR,
  "2023-25%20Gov.%20Evers%202023-25%20Biennial%20Budget%20Message%20ASE.pdf",
  "2023-25-budget-message.pdf",
  2024,
);
const MESSAGE_2123 = doc(
  "governor-budget-message-2021-23",
  "Gov. Evers Delivers 2021-23 Biennial Budget Message (press release, February 16, 2021)",
  GOVERNOR,
  "2021-23%20Gov.%20Evers%202021-23%20Biennial%20Budget%20Message.pdf",
  "2021-23-budget-message.pdf",
  2022,
);
const BRIEF_2527 = doc(
  "doa-budget-in-brief-2025-27",
  "State of Wisconsin Budget in Brief, February 2025 (Governor's 2025-27 budget recommendations)",
  DOA,
  "2025-27%20Budget%20in%20Brief%20UEK.pdf",
  "2025-27-budget-in-brief.pdf",
  2026,
);
const BRIEF_2325 = doc(
  "doa-budget-in-brief-2023-25",
  "State of Wisconsin Budget in Brief (Governor's 2023-25 budget recommendations)",
  DOA,
  "2023-25%20Budget%20in%20Brief%20ASE.pdf",
  "2023-25-budget-in-brief.pdf",
  2024,
);
const BRIEF_2123 = doc(
  "doa-budget-in-brief-2021-23",
  "State of Wisconsin Budget in Brief (Governor's 2021-23 budget recommendations)",
  DOA,
  "2021-23%20Budget%20in%20Brief.pdf",
  "2021-23-budget-in-brief.pdf",
  2022,
);
const BRIEF_1921 = doc(
  "doa-budget-in-brief-2019-21",
  "State of Wisconsin Budget in Brief, February 2019 (Governor's 2019-21 budget recommendations)",
  DOA,
  "2019-21%20Budget%20in%20Brief.pdf",
  "2019-21-budget-in-brief.pdf",
  2020,
);
const BRIEF_1719 = doc(
  "doa-budget-in-brief-2017-19",
  "State of Wisconsin Budget in Brief, February 2017 (Governor's 2017-19 budget recommendations)",
  DOA,
  "2017-19%20Budget%20in%20Brief.pdf",
  "2017-19-budget-in-brief.pdf",
  2018,
);
const VETO_1921 = doc(
  "governor-veto-message-2019-21",
  "Governor's Veto Message on 2019 Assembly Bill 56 (2019 Wisconsin Act 9)",
  GOVERNOR,
  "2019-21%20Veto%20Message%20.pdf",
  "2019-21-veto-message.pdf",
  2020,
);
const ACT_19 = doc(
  "wisconsin-act-19-2023",
  "2023 Wisconsin Act 19 (2023 Senate Bill 70), the enacted 2023-25 budget act, as published with the Governor's partial vetoes",
  LRB,
  "2023%20Wisconsin%20Act%2019.pdf",
  "2023-wisconsin-act-19.pdf",
  2024,
);
const ACT_58 = doc(
  "wisconsin-act-58-2021",
  "2021 Wisconsin Act 58 (2021 Assembly Bill 68), the enacted 2021-23 budget act, as published with the Governor's partial vetoes",
  LRB,
  "2021%20Wisconsin%20Act%2058.pdf",
  "2021-wisconsin-act-58.pdf",
  2022,
);

// ---- names ----

/**
 * One agency is printed several ways: "Administration" (the 2025-27 summaries), "Administration,
 * Department of" (the 2021-23 summaries and the acts), truncated in narrow columns ("Wisconsin
 * Housing and Economic", "Board for People with Develop. Disabilities"), or with its board first.
 * Every form is mapped to the name the act's schedule uses, without ", Department of".
 */
const ALIASES: Readonly<Record<string, string>> = {
  "Board on Aging and Long-Term Care": "Aging and Long-Term Care, Board on",
  "Board for People with Develop. Disabilities":
    "People with Developmental Disabilities, Board for",
  "Board for People with Developmental": "People with Developmental Disabilities, Board for",
  "Board for People with Developmental Disabilities":
    "People with Developmental Disabilities, Board for",
  "Board of Commissioners of Public Lands": "Public Lands, Board of Commissioners of",
  "Governor's Office": "Governor, Office of the",
  "Lieutenant Governor's Office": "Lieutenant Governor, Office of the",
  Insurance: "Insurance, Office of the Commissioner of",
  Treasurer: "Treasurer, State",
  "Wisconsin Economic Development": "Wisconsin Economic Development Corporation",
  "Wisconsin Economic Development Corp.": "Wisconsin Economic Development Corporation",
  "Wisconsin Housing and Economic": "Wisconsin Housing and Economic Development Authority",
  "Wisconsin Housing and Economic Dev. Auth.":
    "Wisconsin Housing and Economic Development Authority",
  "Wisconsin Housing and Economic Development":
    "Wisconsin Housing and Economic Development Authority",
  "GENERAL PURPOSE REVENUE": "General Purpose Revenue",
  "FEDERAL REVENUE (1)": "Federal Revenue",
  "PROGRAM REVENUE (2)": "Program Revenue",
  "SEGREGATED REVENUE (3)": "Segregated Revenue",
};

/** The agency's name as the alias table and the ", Department of" rule give it. */
function canonical(original: string): string {
  const tidy = original
    .replace(/[−‐]/g, "-")
    .replace(/[’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/,$/, "");
  const aliased = ALIASES[tidy] ?? tidy;
  return aliased.replace(/, [Dd]epartment of$/, "");
}

function named(line: BudgetLine): BudgetLine {
  const { name, key } = normalizeLabel(canonical(line.original));
  return { ...line, name, key };
}

function renamed(table: BudgetTable): BudgetTable {
  return { ...table, lines: table.lines.map(named) };
}

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

// ---- proposed: the Statewide Budget and Position Summaries ----

/** "printed page 4" from the page's head ("Statewide    4", or the folio alone). */
function summaryPageLabel(text: string, page: number): string {
  const head = text.split("\n").find((l) => l.trim() !== "") ?? "";
  const m = /^\s*(?:Statewide)?\s*(\d{1,3})\s*$/.exec(head);
  return m?.[1] ? `printed page ${m[1]}` : `PDF page ${page} (no printed page number)`;
}

type SummaryKind = "all-appropriations" | "gpr-appropriations" | "all-positions" | "gpr-positions";

const SUMMARY_TITLE: Record<SummaryKind, string> = {
  "all-appropriations": "Summary of All Funds Appropriations",
  "gpr-appropriations": "Summary of GPR Appropriations",
  "all-positions": "Summary of All Funds Positions",
  "gpr-positions": "Summary of GPR Positions",
};

/** The page of `doc` printing summary `kind` for fiscal year `year`. */
function summaryPage(ctx: PlaceContext, docId: string, kind: SummaryKind, year: number): number {
  const pages = ctx.doc(docId).document.pages ?? 0;
  const yy = String(year).slice(2);
  const found: number[] = [];
  for (let p = 1; p <= pages; p++) {
    const text = ctx.pageText(docId, p);
    if (
      new RegExp(`^\\s*${SUMMARY_TITLE[kind]}\\s*$`, "m").test(text) &&
      new RegExp(`Governor's Recommendations - FY${yy}\\b`).test(text)
    )
      found.push(p);
  }
  if (found.length !== 1)
    throw new Error(`${docId}: ${found.length} pages print ${SUMMARY_TITLE[kind]} for FY${yy}`);
  return itemAt(found, 0);
}

const SUMMARY_HEADER = /Recommended\s+(Base|FY\d\d) \((Amt|FTE)\)/;

/** The budget year's column header, "FY26 Recommended", checked against the page. */
function recommendedColumn(text: string, year: number, docId: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => SUMMARY_HEADER.test(l));
  const upper = lines
    .slice(0, Math.max(0, at))
    .filter((l) => l.trim() !== "")
    .at(-1);
  const yy = String(year).slice(2);
  if (!upper || !new RegExp(`\\bFY${yy}\\b`).test(upper))
    throw new Error(`${docId}: no FY${yy} over the Recommended column`);
  return `FY${yy} Recommended`;
}

const BASIS_KEY = {
  all: "wi-appropriations-all-funds",
  gpr: "wi-gpr-appropriations",
  positions: "wi-positions-all-funds",
  gprPositions: "wi-gpr-positions",
};

const BASIS = {
  proposedAll:
    "Appropriations of all funding sources (general purpose revenue, federal revenue, program revenue and segregated revenue) as the Department of Administration's statewide summaries of the Governor's recommendations total them by agency. Money one fund or agency pays another (program revenue-service, segregated revenue-service) is appropriated again where it is spent.",
  adoptedAll:
    "Appropriations of all funding sources (general purpose revenue, federal revenue, program revenue and segregated revenue) in the act's schedule (s. 20.005 (3)), as its summary (s. 20.005 (1)) and STATE TOTALS total them, less the amounts the Governor struck or reduced by partial veto. Compensation reserves, which s. 20.005 (1) summarizes separately, are not included. Money one fund or agency pays another (program revenue-service, segregated revenue-service) is appropriated again where it is spent.",
  gpr: "General purpose revenue (GPR) appropriations: the part of the general fund's appropriations paid from general taxes and other unrestricted revenue. Federal and program revenue deposited in the general fund and appropriated from it are not included.",
  positions:
    "Full-time equivalent positions funded from all sources, as the Department of Administration's statewide summaries total them by agency.",
  gprPositions: "Full-time equivalent positions funded from general purpose revenue.",
};

function summaryTable(
  ctx: PlaceContext,
  docId: string,
  kind: SummaryKind,
  year: number,
): { table: BudgetTable; columnLabel: string } {
  const page = summaryPage(ctx, docId, kind, year);
  const text = ctx.pageText(docId, page);
  const columnLabel = recommendedColumn(text, year, docId);
  const positions = kind.endsWith("positions");
  const gpr = kind.startsWith("gpr");
  const table = layoutTable(ctx, {
    id: `${positions ? "positions" : "spending"}-${gpr ? "gpr" : "all-funds"}-by-agency`,
    measure: positions ? "positions" : "spending",
    scope: gpr ? "general_fund" : "all_funds",
    dimension: "department",
    basisKey: positions
      ? gpr
        ? BASIS_KEY.gprPositions
        : BASIS_KEY.positions
      : gpr
        ? BASIS_KEY.gpr
        : BASIS_KEY.all,
    precision: positions ? 0.01 : 1,
    doc: docId,
    page,
    pageLabel: summaryPageLabel(text, page),
    title: `${SUMMARY_TITLE[kind]}, Governor's Recommendations - FY${String(year).slice(2)}`,
    layout: { start: SUMMARY_HEADER, end: /^TOTALS$/, columns: positions ? 3 : 4 },
    column: 1,
    columnLabel,
  });
  return { table: renamed(table), columnLabel };
}

const FUND_ROWS = [
  "GENERAL PURPOSE REVENUE",
  "FEDERAL REVENUE (1)",
  "PROGRAM REVENUE (2)",
  "SEGREGATED REVENUE (3)",
];

/** Table 1, State Budget Summary by Funding Source (thousands): the Governor's column for `year`. */
function fundingSourceTable(ctx: PlaceContext, docId: string, year: number): BudgetTable {
  const pages = ctx.doc(docId).document.pages ?? 0;
  let page = 0;
  for (let p = 1; p <= pages && page === 0; p++)
    if (
      ctx
        .pageText(docId, p)
        .includes("State Budget Summary by Funding Source (in thousands of dollars)")
    )
      page = p;
  if (page === 0) throw new Error(`${docId}: no Table 1`);
  const text = ctx.pageText(docId, page);
  const lines = text.split("\n");
  const yearsLine = lines.find((l) =>
    /^\s*FY\d\d\s+FY\d\d\s+FY\d\d\s+FY\d\d\s+FY\d\d\s+FY\d\d\s*$/.test(l),
  );
  const years = yearsLine?.trim().split(/\s+/) ?? [];
  const yy = `FY${String(year).slice(2)}`;
  // The six columns: actual, adjusted base, agency request (two years), Governor's (two years).
  const column = years.lastIndexOf(yy);
  if (
    column < 4 ||
    !lines.some((l) => l.includes("GOVERNOR'S")) ||
    !lines.some((l) => l.includes("RECOMMENDATION"))
  )
    throw new Error(`${docId}: no Governor's Recommendation column for ${yy}`);
  const columnLabel = `GOVERNOR'S RECOMMENDATION ${yy}`;
  const title = "Table 1: State Budget Summary by Funding Source (in thousands of dollars)";
  const cite = (row: string): BudgetCite => ({
    doc: docId,
    page,
    pageLabel: summaryPageLabel(text, page),
    table: title,
    row,
    column: columnLabel,
  });
  const valueOf = (label: string): number => {
    const line = lines.find((l) => l.trim().startsWith(label));
    if (!line) throw new Error(`${docId}: no ${label} row in Table 1`);
    const figures = line
      .slice(line.indexOf(label) + label.length)
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/\$/g, ""))
      .filter((w) => /^\d{1,3}(,\d{3})*\.\d$/.test(w));
    if (figures.length !== 6) throw new Error(`${docId}: ${label} has ${figures.length} figures`);
    return Math.round(Number(itemAt(figures, column).replace(/,/g, "")) * 1000);
  };
  const out: BudgetLine[] = FUND_ROWS.map((label) =>
    named({ key: "", name: "", original: label, amount: valueOf(label), receipt: cite(label) }),
  );
  return {
    id: "spending-all-funds-by-funding-source",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.all,
    precision: 100,
    title,
    total: { amount: valueOf("TOTALS - ANNUAL"), receipt: cite("TOTALS - ANNUAL") },
    lines: out,
  };
}

interface Proposal {
  biennium: string;
  appropriations: DocumentSpec;
  positions: DocumentSpec;
  fundingSource: boolean;
  /** The Budget in Brief's GPR revenue estimates under the Governor's recommendations, or why not. */
  revenue: { brief: DocumentSpec; page: number } | { none: string };
}

// ---- proposed revenue: the Budget in Brief ----

const REVENUE_BASIS_KEY = "gpr-tax-revenue";

const REVENUE_BASIS =
  "Budgeted revenue estimate: general purpose revenue (GPR) taxes for the fiscal year under the Governor's recommendations, as the Budget in Brief's table prints them (in millions to one decimal): the Legislative Fiscal Bureau's January estimates under current law with the Governor's tax changes. Departmental revenues and tribal gaming revenue, which the general fund also receives, are not included. An estimate, not actual collections.";

/** The printed folio at the foot of a Budget in Brief page. */
function briefFolio(text: string, page: number): string {
  const folio = /\n\s*(\d{1,3})\s*$/.exec(text.trimEnd())?.[1];
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

function proposedRevenue(
  ctx: PlaceContext,
  p: Proposal,
  year: number,
): { table: BudgetTable; total: BudgetTotal } | null {
  if ("none" in p.revenue) return null;
  const { brief, page } = p.revenue;
  const text = ctx.pageText(brief.id, page);
  const read = readRevenueTable(text);
  const header = `Estimate FY${String(year).slice(2)}`;
  const col = read.columns.indexOf(header);
  if (col < 0 || read.columns.lastIndexOf(header) !== col)
    throw new Error(
      `${brief.id} p${page}: no single column "${header}" (${read.columns.join("; ")})`,
    );
  const printedTable = `Table ${read.number}: General Purpose Revenue Estimates Under Governor's Recommendations`;
  const title = `Budgeted revenue estimate (${printedTable})`;
  const column = `${p.biennium} Executive Budget (Budget in Brief), ${printedTable}: ${header}`;
  const pageLabel = briefFolio(text, page);
  const cite = (row: string): BudgetCite => ({
    doc: brief.id,
    page,
    pageLabel,
    table: title,
    row,
    column,
  });
  const lines: BudgetLine[] = [];
  for (const r of read.rows) {
    const amount = millions(r.figures[col] ?? null);
    if (amount === 0) continue;
    const { name, key } = normalizeLabel(r.label);
    lines.push({ key, name, original: r.label, amount, receipt: cite(r.label) });
  }
  const table: BudgetTable = {
    id: "gpr-tax-revenue-by-tax",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: REVENUE_BASIS_KEY,
    precision: 100_000,
    title,
    total: {
      amount: millions(read.total.figures[col] ?? null),
      receipt: cite(read.total.label),
    },
    lines,
  };
  return {
    table,
    total: {
      measure: "revenue",
      scope: "general_fund",
      basisKey: REVENUE_BASIS_KEY,
      basis: REVENUE_BASIS,
      value: table.total,
    },
  };
}

function proposedSnapshot(ctx: PlaceContext, p: Proposal, year: number): BudgetSnapshot {
  const all = summaryTable(ctx, p.appropriations.id, "all-appropriations", year);
  const gpr = summaryTable(ctx, p.appropriations.id, "gpr-appropriations", year);
  const pos = summaryTable(ctx, p.positions.id, "all-positions", year);
  const gprPos = summaryTable(ctx, p.positions.id, "gpr-positions", year);
  const tables = [all.table, gpr.table, pos.table, gprPos.table];
  if (p.fundingSource) tables.push(fundingSourceTable(ctx, p.appropriations.id, year));
  const notes = [
    `The Governor's recommendations for ${p.biennium}, from the Department of Administration's statewide summaries in the Executive Budget: each agency's appropriations and positions in the budget year's "Recommended" column.`,
    "General purpose revenue (GPR) is shown as the general fund: it is the general fund's appropriations from general taxes; federal and program revenue appropriated from the general fund are counted with all funds only.",
  ];
  if (!p.fundingSource)
    notes.push("This year's summaries print no table by funding source, so none is recorded.");
  const revenue = proposedRevenue(ctx, p, year);
  if (revenue) {
    tables.push(revenue.table);
    notes.push(
      'Revenue is the budgeted revenue estimate of general purpose revenue taxes under the Governor\'s recommendations, from the Budget in Brief (the table heads the year "Estimate"). It is a plan, not what was collected.',
    );
  } else if ("none" in p.revenue) notes.push(p.revenue.none);
  return {
    id: `fy${year}-proposed`,
    fiscalYear: year,
    stage: "proposed",
    stageLabel: `Governor's recommended budget (${p.biennium} Executive Budget)`,
    role: "biennium_year",
    columnLabel: all.columnLabel,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: BASIS_KEY.all,
        basis: BASIS.proposedAll,
        value: all.table.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_KEY.gpr,
        basis: BASIS.gpr,
        value: gpr.table.total,
      },
      {
        measure: "positions",
        scope: "all_funds",
        basisKey: BASIS_KEY.positions,
        basis: BASIS.positions,
        value: pos.table.total,
      },
      {
        measure: "positions",
        scope: "general_fund",
        basisKey: BASIS_KEY.gprPositions,
        basis: BASIS.gprPositions,
        value: gprPos.table.total,
      },
      ...(revenue ? [revenue.total] : []),
    ],
    tables,
    notes,
  };
}

// ---- adopted: the enacted act, less the Governor's partial vetoes ----

/**
 * The partial vetoes of schedule amounts in each act, found from the act's colours (veto_scan.py)
 * and read from its pages. Each names the line printing the struck amounts and, where the Governor
 * wrote in a smaller amount, the line printing it.
 */
export const VETOES: Record<string, ScheduleVeto[]> = {
  [ACT_19.id]: [
    {
      page: 34,
      agency: "20.255",
      appropriation: "(2) (ag) Grants to Lakeland STAR Academy",
      source: "GPR",
      struck: { line: /^\s+Academy\s+GPR\s+A\s+[\d,]+\s+[\d,]+\s+In Part\s*$/, years: [0, 1] },
    },
    {
      page: 36,
      agency: "20.255",
      appropriation: "(3) (df) Online early learning program; grant",
      source: "GPR",
      struck: { line: /^\s+grant\s+GPR\s+A\s+[\d,]+\s+[\d,]+\s+In Part\s*$/, years: [0, 1] },
    },
    {
      page: 47,
      agency: "20.370",
      appropriation: "(4) (jc) Echo Lake dam grant",
      source: "GPR",
      struck: { line: /\(jc\) Echo Lake dam grant\s+GPR/, years: [0, 1] },
    },
    {
      page: 114,
      agency: "20.680",
      appropriation: "(2) (j) Court information systems",
      source: "PR",
      struck: { line: /^\s+[\d,]+\s+[\d,]+\s+Vetoed\s*$/, years: [0, 1] },
      written: { line: /\(j\) Court information systems\s+PR/, positions: [0, 1] },
    },
    {
      page: 124,
      agency: "20.865",
      appropriation: "(4) (a) General purpose revenue funds general program supplementation",
      source: "GPR",
      struck: { line: /\(a\) General purpose revenue funds\s+[\d,]+\s+Vetoed/, years: [0] },
      written: { line: /general program supplementation\s+GPR\s+B/, positions: [0] },
    },
  ],
  [ACT_58.id]: [
    {
      page: 31,
      agency: "20.255",
      appropriation: "(2) (ai) Grants to Lakeland STAR Academy",
      source: "GPR",
      struck: { line: /^\s+Academy\s+GPR\s+A\s+[\d,]+\s+[\d,]+\s+In Part\s*$/, years: [0, 1] },
    },
    {
      page: 43,
      agency: "20.370",
      appropriation: "(4) (jv) New Berlin road reconstruction",
      source: "SEG",
      struck: { line: /\(jv\) New Berlin road reconstruction\s+SEG/, years: [0, 1] },
    },
    {
      page: 118,
      agency: "20.865",
      appropriation: "(4) (a) General purpose revenue funds general program supplementation",
      source: "GPR",
      struck: { line: /\(a\) General purpose revenue funds\s+[\d,]+\s+Vetoed/, years: [0] },
      written: { line: /general program supplementation\s+GPR\s+B/, positions: [0] },
    },
    {
      page: 121,
      agency: "20.867",
      appropriation:
        "(3) (ct) Principal repayment, interest, and rebates; grants for local projects",
      source: "GPR",
      struck: { line: /rebates; grants for local projects\s+GPR\s+S/, years: [0, 1] },
    },
  ],
};

interface Enacted {
  act: DocumentSpec;
  /** "2023 Wisconsin Act 19" */
  name: string;
  /** The fiscal years as the schedule's columns print them: "2023−2024". */
  scheduleYears: [string, string];
  /** As s. 20.005 (1) prints them: "2023−24". */
  summaryYears: [string, string];
  summaryPage: number;
  schedulePages: [number, number];
}

interface Cut {
  reading: VetoReading;
  amount: number;
  cites: BudgetCite[];
}

function vetoCuts(ctx: PlaceContext, e: Enacted, year: 0 | 1): Cut[] {
  const pageText = (p: number) => ctx.pageText(e.act.id, p);
  const table =
    "s. 20.005 (3) schedule of appropriations: amounts struck (printed in red) and written in (boxed) by the Governor's partial veto";
  return (VETOES[e.act.id] ?? [])
    .map((v) => readVeto(pageText, v))
    .filter((r) => r.cut[year] > 0)
    .map((r) => {
      const label = actPageLabel(pageText(r.veto.page), r.veto.page);
      const row = `${r.veto.agency} ${r.veto.appropriation} (${r.veto.source})`;
      const cites: BudgetCite[] = [
        ...r.struck
          .filter((s) => s.year === year)
          .map((s) => ({
            doc: e.act.id,
            page: r.veto.page,
            pageLabel: label,
            table,
            row: `${row}: struck ${s.figure}`,
            column: `${e.scheduleYears[year]}, struck by partial veto`,
          })),
        ...r.written
          .filter((w) => w.year === year)
          .map((w) => ({
            doc: e.act.id,
            page: r.veto.page,
            pageLabel: label,
            table,
            row: `${row}: written in ${w.figure}`,
            column: `${e.scheduleYears[year]}, written in by partial veto`,
          })),
      ];
      return { reading: r, amount: r.cut[year], cites };
    });
}

function lessVetoes(value: BudgetValue, cuts: Cut[], what: string): BudgetValue {
  if (cuts.length === 0) return value;
  const cut = cuts.reduce((s, c) => s + c.amount, 0);
  const list = cuts
    .map((c) => `${c.reading.veto.agency} ${c.reading.veto.appropriation}, ${dollars(c.amount)}`)
    .join("; ");
  return {
    amount: value.amount - cut,
    receipt: {
      ...value.receipt,
      derived: {
        method: `adopted ${what} = the act's printed figure (as the Legislature passed it) less ${dollars(cut)} the Governor struck or reduced by ${cuts.length} partial veto${cuts.length === 1 ? "" : "es"} of the schedule: ${list}`,
        inputs: [value.receipt, ...cuts.flatMap((c) => c.cites)],
      },
    },
  };
}

function adoptedSnapshot(ctx: PlaceContext, e: Enacted, i: 0 | 1, year: number): BudgetSnapshot {
  const id = e.act.id;
  const pageText = (p: number) => ctx.pageText(id, p);
  const summary = readFundSummary(pageText, [e.summaryPage]);
  const schedule = readSchedule(pageText, e.schedulePages[0], e.schedulePages[1]);
  const scheduleColumn = `${e.name}, s. 20.005 (3) schedule of appropriations: ${e.scheduleYears[i]}`;
  const summaryColumn = `${e.name}, s. 20.005 (1) summary of appropriations: ${e.summaryYears[i]}`;
  if (!pageText(e.summaryPage).includes(e.summaryYears[i]))
    throw new Error(`${id}: the summary prints no ${e.summaryYears[i]} column`);
  if (!pageText(schedule.pages[1]).includes(e.scheduleYears[i]))
    throw new Error(`${id}: the schedule prints no ${e.scheduleYears[i]} column`);

  const cuts = vetoCuts(ctx, e, i);
  for (const c of cuts) {
    const d = schedule.departments.find((x) => x.number === c.reading.veto.agency);
    if (!d || c.reading.veto.page < d.page || c.reading.veto.page > d.total.page)
      throw new Error(
        `${id}: the veto on p${c.reading.veto.page} is not in ${c.reading.veto.agency}'s schedule`,
      );
  }
  const gprCuts = cuts.filter((c) => c.reading.veto.source === "GPR");

  const cite = (row: ActRow, table: string, rowLabel: string, column: string): BudgetCite => ({
    doc: id,
    page: row.page,
    pageLabel: actPageLabel(pageText(row.page), row.page),
    table,
    row: rowLabel,
    column,
  });
  const printed = (row: ActRow, table: string, rowLabel: string, column: string): BudgetValue => ({
    amount: amountOf(row.figures[i]),
    receipt: cite(row, table, rowLabel, column),
  });

  const deptTable = (gpr: boolean): BudgetTable => {
    const title = `s. 20.005 (3) schedule of appropriations: DEPARTMENT TOTALS, ${gpr ? "GENERAL PURPOSE REVENUE" : "TOTAL−ALL SOURCES"}`;
    const lines: BudgetLine[] = [];
    for (const d of schedule.departments) {
      const row = gpr ? d.gpr : d.total;
      if (!row) continue;
      const own = (gpr ? gprCuts : cuts).filter((c) => c.reading.veto.agency === d.number);
      const value = lessVetoes(
        printed(row, title, `${d.number} DEPARTMENT TOTALS: ${row.label}`, scheduleColumn),
        own,
        `${d.name} ${gpr ? "GPR" : "all-sources"} appropriation`,
      );
      if (value.amount === 0) continue;
      lines.push(
        named({
          key: "",
          name: "",
          original: d.name,
          amount: value.amount,
          receipt: value.receipt,
        }),
      );
    }
    const stateRow = gpr ? schedule.stateGpr : schedule.stateTotal;
    return {
      id: gpr ? "spending-gpr-by-agency" : "spending-all-funds-by-agency",
      measure: "spending",
      scope: gpr ? "general_fund" : "all_funds",
      dimension: "department",
      basisKey: gpr ? BASIS_KEY.gpr : BASIS_KEY.all,
      precision: 1,
      title,
      total: lessVetoes(
        printed(stateRow, title, `STATE TOTALS: ${stateRow.label}`, scheduleColumn),
        gpr ? gprCuts : cuts,
        `${gpr ? "GPR" : "all-sources"} state total`,
      ),
      lines,
    };
  };

  const summaryTitle = "s. 20.005 (1) SUMMARY OF APPROPRIATIONS — ALL FUNDS";
  const fundLines = summary.sources.map((row) => {
    const own = cuts.filter((c) => summarySource(c.reading.veto.source) === row.label);
    const value = lessVetoes(
      printed(row, summaryTitle, row.label, summaryColumn),
      own,
      `${row.label} appropriation`,
    );
    return named({
      key: "",
      name: "",
      original: row.label,
      amount: value.amount,
      receipt: value.receipt,
    });
  });
  const grand = lessVetoes(
    printed(summary.total, summaryTitle, "GRAND TOTAL", summaryColumn),
    cuts,
    "all-funds appropriation",
  );
  const gprTotal = fundLines.find((l) => l.original === "General Purpose Revenue");
  if (!gprTotal) throw new Error(`${id}: no General Purpose Revenue in the summary`);
  const fundTable: BudgetTable = {
    id: "spending-all-funds-by-funding-source",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.all,
    precision: 1,
    title: summaryTitle,
    total: grand,
    lines: fundLines,
  };

  const vetoed = cuts.reduce((s, c) => s + c.amount, 0);
  const notes = [
    `The enacted budget: ${e.name}, read from its summary of appropriations (s. 20.005 (1)) and its schedule of appropriations (s. 20.005 (3)), the ${e.scheduleYears[i]} column.`,
    vetoed > 0
      ? `Reflects ${dollars(vetoed)} of partial vetoes: the act's printed figures are the bill as the Legislature passed it, and the ${cuts.length} schedule amount${cuts.length === 1 ? "" : "s"} the Governor struck or reduced in this year (printed in red in the act, with any amount he wrote in boxed) are subtracted from the agency, funding source and state totals they are in. Vetoes of text that leave the schedule's amounts unchanged are not counted.`
      : "Reflects no partial veto of a schedule amount in this year.",
    "General purpose revenue (GPR) is shown as the general fund: it is the general fund's appropriations from general taxes; federal and program revenue appropriated from the general fund are counted with all funds only.",
    "Positions are not recorded for the enacted budget: the act appropriates money, and prints no statewide count of positions.",
  ];
  return {
    id: `fy${year}-adopted`,
    fiscalYear: year,
    stage: "adopted",
    stageLabel: `Enacted budget (${e.name}, after the Governor's partial vetoes)`,
    role: "biennium_year",
    columnLabel: scheduleColumn,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: BASIS_KEY.all,
        basis: BASIS.adoptedAll,
        value: grand,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_KEY.gpr,
        basis: BASIS.gpr,
        value: { amount: gprTotal.amount, receipt: gprTotal.receipt },
      },
    ],
    tables: [deptTable(false), deptTable(true), fundTable],
    notes,
  };
}

// ---- events ----

const quoted = (
  ctx: PlaceContext,
  kind: BudgetEvent["kind"],
  date: string,
  label: string,
  d: DocumentSpec,
  page: number,
  pageLabel: string,
  quote: string,
): BudgetEvent =>
  quotedEvent(ctx, {
    kind,
    date,
    label,
    status: "held",
    receipt: { doc: d.id, page, pageLabel, table: d.title, row: null, column: null, quote },
  });

// ---- cycles ----

interface Biennium {
  cycle: string;
  label: string;
  years: [number, number];
  proposal: Proposal;
  enacted: Enacted | null;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

const NOT_READ = (act: string, url: string) =>
  `The enacted budget (${act}) is not recorded: the act is published on docs.legis.wisconsin.gov (${url}), which resets the connection from this pipeline's workspace (the TLS handshake is reset after the proxy's tunnel is established), as does the Legislative Fiscal Bureau's site, legis.wisconsin.gov/lfb. The Department of Administration posts no copy of it.`;

const LFB_CHECK = (act: string, y1: string, y2: string) =>
  `Check (not a receipt): the Legislative Fiscal Bureau's Summary of Provisions of ${act}, Table 1, prints the same appropriations after the vetoes (${y1}; ${y2}); it was read in a browser because legis.wisconsin.gov refuses this pipeline's connections, so it is not cited.`;

const BIENNIA: Biennium[] = [
  {
    cycle: "fy2026-2027",
    label: "2025-27",
    years: [2026, 2027],
    proposal: {
      biennium: "2025-27",
      appropriations: SUMMARIES_2527,
      positions: SUMMARIES_2527,
      fundingSource: true,
      revenue: { brief: BRIEF_2527, page: 152 },
    },
    enacted: null,
    events: (ctx) => [
      quoted(
        ctx,
        "proposed_released",
        "2025-02-18",
        "Governor Evers delivers his 2025-27 biennial budget message",
        MESSAGE_2527,
        1,
        "page 1",
        "FOR IMMEDIATE RELEASE: February 18, 2025 Contact: GovPress@wisconsin.gov Gov. Evers Delivers 2025-27 Biennial Budget Message",
      ),
    ],
    notes: [
      NOT_READ(
        "2025 Wisconsin Act 15, 2025 Senate Bill 45",
        "https://docs.legis.wisconsin.gov/2025/related/acts/15.pdf",
      ),
    ],
  },
  {
    cycle: "fy2024-2025",
    label: "2023-25",
    years: [2024, 2025],
    proposal: {
      biennium: "2023-25",
      appropriations: SUMMARIES_2325,
      positions: SUMMARIES_2325,
      fundingSource: true,
      revenue: { brief: BRIEF_2325, page: 143 },
    },
    enacted: {
      act: ACT_19,
      name: "2023 Wisconsin Act 19",
      scheduleYears: ["2023−2024", "2024−2025"],
      summaryYears: ["2023−24", "2024−25"],
      summaryPage: 9,
      schedulePages: [17, 129],
    },
    events: (ctx) => [
      quoted(
        ctx,
        "proposed_released",
        "2023-02-15",
        "Governor Evers delivers his 2023-25 biennial budget message",
        MESSAGE_2325,
        1,
        "page 1",
        "FOR IMMEDIATE RELEASE: February 15, 2023 Contact: GovPress@wisconsin.gov Gov. Evers Delivers 2023-25 Biennial Budget Message",
      ),
      quoted(
        ctx,
        "adopted",
        "2023-07-05",
        "The Governor approves 2023 Senate Bill 70, with partial vetoes, as 2023 Wisconsin Act 19 (date of enactment)",
        ACT_19,
        1,
        "page 1",
        "Date of enactment: July 5, 2023",
      ),
      quoted(
        ctx,
        "fiscal_year_start",
        "2023-07-01",
        "The 2023-25 biennium begins on July 1, 2023 (fiscal year 2024)",
        ACT_19,
        8,
        "printed page 8",
        "for all funds beginning on July 1, 2023, and ending on June 30, 2025",
      ),
    ],
    notes: [
      "The Governor signed the act on July 5, 2023, after fiscal year 2024 began on July 1 (the act's date of enactment).",
      LFB_CHECK(
        "2023 Wisconsin Act 19",
        "2023-24 $49,169,236,300, GPR $22,651,152,700",
        "2024-25 $48,235,564,900, GPR $21,040,881,400",
      ),
    ],
  },
  {
    cycle: "fy2022-2023",
    label: "2021-23",
    years: [2022, 2023],
    proposal: {
      biennium: "2021-23",
      appropriations: SUMMARIES_2123,
      positions: SUMMARIES_2123,
      fundingSource: true,
      revenue: { brief: BRIEF_2123, page: 139 },
    },
    enacted: {
      act: ACT_58,
      name: "2021 Wisconsin Act 58",
      scheduleYears: ["2021−2022", "2022−2023"],
      summaryYears: ["2021–22", "2022–23"],
      summaryPage: 5,
      schedulePages: [14, 123],
    },
    events: (ctx) => [
      quoted(
        ctx,
        "proposed_released",
        "2021-02-16",
        "Governor Evers delivers his 2021-23 biennial budget message",
        MESSAGE_2123,
        1,
        "page 1",
        "FOR IMMEDIATE RELEASE: February 16, 2021 Contact: GovPress@wisconsin.gov Gov. Evers Delivers 2021-23 Biennial Budget Message",
      ),
      quoted(
        ctx,
        "adopted",
        "2021-07-08",
        "The Governor approves 2021 Assembly Bill 68, with partial vetoes, as 2021 Wisconsin Act 58 (date of enactment)",
        ACT_58,
        1,
        "page 1",
        "Date of enactment: July 8, 2021",
      ),
      quoted(
        ctx,
        "fiscal_year_start",
        "2021-07-01",
        "The 2021-23 biennium begins on July 1, 2021 (fiscal year 2022)",
        ACT_58,
        4,
        "printed page 4",
        "for all funds beginning on July 1, 2021, and ending on June 30, 2023",
      ),
    ],
    notes: [
      "The Governor signed the act on July 8, 2021, after fiscal year 2022 began on July 1 (the act's date of enactment).",
      LFB_CHECK(
        "2021 Wisconsin Act 58",
        "2021-22 $43,454,914,000, GPR $19,302,516,200",
        "2022-23 $43,855,813,700, GPR $19,752,699,400",
      ),
    ],
  },
  {
    cycle: "fy2020-2021",
    label: "2019-21",
    years: [2020, 2021],
    proposal: {
      biennium: "2019-21",
      appropriations: SUMMARIES_1921,
      positions: SUMMARIES_1921,
      fundingSource: true,
      revenue: { brief: BRIEF_1921, page: 106 },
    },
    enacted: null,
    events: (ctx) => [
      quoted(
        ctx,
        "proposed_released",
        "2019-02",
        "The Department of Administration publishes the Governor's 2019-21 Budget in Brief (cover dated February 2019)",
        BRIEF_1921,
        1,
        "cover",
        "BUDGET IN BRIEF TONY EVERS, GOVERNOR FEBRUARY 2019",
      ),
      quoted(
        ctx,
        "adopted",
        "2019-07-03",
        "The Governor approves 2019 Assembly Bill 56, with partial vetoes, as 2019 Wisconsin Act 9 (date of his veto message)",
        VETO_1921,
        29,
        "page xxix",
        "Respectfully submitted, Tony Evers Governor Date: July 3, 2019",
      ),
    ],
    notes: [
      NOT_READ(
        "2019 Wisconsin Act 9, 2019 Assembly Bill 56",
        "https://docs.legis.wisconsin.gov/2019/related/acts/9.pdf",
      ),
      "The Governor's budget message for 2019-21 is not posted with the Executive Budget; the proposal's date is the month on the Budget in Brief's cover.",
    ],
  },
  {
    cycle: "fy2018-2019",
    label: "2017-19",
    years: [2018, 2019],
    proposal: {
      biennium: "2017-19",
      appropriations: APPROPRIATIONS_1719,
      positions: POSITIONS_1719,
      fundingSource: false,
      revenue: {
        none: 'Revenue is not recorded: the Budget in Brief\'s Table 25 (General Purpose Revenue Estimates Under Governor\'s Recommendations) prints the "Liquor and Wine" and "Tobacco Products" labels swapped (its actual FY16 column gives Liquor and Wine $76.1 million and Tobacco Products $50.0 million, where Table 24, current law, gives Tobacco Products $76.1 million and Liquor and Wine $50.0 million), so it cannot be recorded as printed.',
      },
    },
    enacted: null,
    events: (ctx) => [
      quoted(
        ctx,
        "proposed_released",
        "2017-02",
        "The Department of Administration publishes the Governor's 2017-19 Budget in Brief (cover dated February 2017)",
        BRIEF_1719,
        1,
        "cover",
        "BUDGET IN BRIEF SCOTT WALKER, GOVERNOR FEBRUARY 2017",
      ),
    ],
    notes: [
      NOT_READ(
        "2017 Wisconsin Act 59, 2017 Assembly Bill 64",
        "https://docs.legis.wisconsin.gov/2017/related/acts/59.pdf",
      ),
      "The Governor's veto message on 2017 Wisconsin Act 59 (doa.wi.gov) prints no date, so the act's approval is not recorded as an event.",
    ],
  },
];

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const [first, second] = b.years;
  const snapshots: BudgetSnapshot[] = [];
  for (const [i, year] of b.years.entries()) {
    snapshots.push(proposedSnapshot(ctx, b.proposal, year));
    if (b.enacted) snapshots.push(adoptedSnapshot(ctx, b.enacted, i as 0 | 1, year));
  }
  return {
    cycle: b.cycle,
    cycleLabel: `The ${b.label} biennium: fiscal years ${first} and ${second} (July 1, ${first - 1} to June 30, ${second})`,
    cadence: "biennial",
    events: b.events(ctx),
    snapshots,
    notes: [
      "Each fiscal year of the biennium is its own snapshot, read from its own column; the two years are never added together.",
      "Revenue is recorded for the Governor's proposal only, as the Budget in Brief's general purpose revenue tax estimates under his recommendations. The enacted act's General Fund Summary prints the Legislature's revenue estimates before the Governor's vetoes, some of which change taxes, and no revenue total (its \"Total Available\" includes the opening balance), so no adopted revenue is recorded.",
      "The dates of the Joint Committee on Finance's action and of the two houses' votes are not recorded: the Legislature's bill history pages (docs.legis.wisconsin.gov) refuse this pipeline's connections.",
      ...b.notes,
    ],
  };
}

/** The enacted acts read, with their schedules' pages (for tests/budgets/wi-act.test.ts). */
export const ENACTED_ACTS = BIENNIA.flatMap((b) =>
  b.enacted ? [{ doc: b.enacted.act, schedulePages: b.enacted.schedulePages }] : [],
);

export const WISCONSIN: PlaceBudgetSpec = {
  placeId: "55",
  placeName: "Wisconsin",
  fiscalYearStartMonth: 7,
  documents: [
    SUMMARIES_2527,
    SUMMARIES_2325,
    SUMMARIES_2123,
    SUMMARIES_1921,
    APPROPRIATIONS_1719,
    POSITIONS_1719,
    MESSAGE_2527,
    MESSAGE_2325,
    MESSAGE_2123,
    BRIEF_2527,
    BRIEF_2325,
    BRIEF_2123,
    BRIEF_1921,
    BRIEF_1719,
    VETO_1921,
    ACT_19,
    ACT_58,
  ],
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were set in July 2023; Census counts what was spent in fiscal 2024.",
          "Sum sufficient and continuing appropriations: many of the schedule's amounts (federal funds, program revenue, debt service) are estimates of what those appropriations will pay, and the State may spend more or less than the schedule shows; Census counts what was spent.",
          "Transfers and internal payments: program revenue-service and segregated revenue-service appropriations spend money one agency or fund pays another, so it is appropriated twice; Census counts each dollar once.",
          "Compensation reserves (s. 20.005 (1) summarizes them separately: $559,532,000 in 2023-24) and appropriations carried from earlier years are outside the year's schedule.",
          "Insurance trusts: Census general expenditure leaves out insurance trust benefits (the Wisconsin Retirement System's pensions, unemployment benefits), which the State pays outside these appropriations; capital spending from bond proceeds authorized in earlier years is in Census's spending and not in the year's appropriations.",
          "The University of Wisconsin System's own revenue is appropriated (program revenue) and counted by Census, so it appears in both.",
        ],
      },
    ],
    unavailable: null,
  },
};
