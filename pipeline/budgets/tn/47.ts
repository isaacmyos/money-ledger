// State of Tennessee. Fiscal year July 1 to June 30, named for the year it ends. The budget is
// annual: each winter the Governor presents a recommended budget, the Department of Finance and
// Administration (F&A) publishes it as "The Budget, Fiscal Year <yyyy-yyyy>" (Budget Document,
// Volume 1), the Governor amends it in the spring (the Administration Amendment), and the General
// Assembly enacts it as the General Appropriations Act at the end of the session. Supplemental
// appropriations for the year under way are enacted the next spring, in the next act.
//
// Proposed: the budget year's "Recommended" columns of Volume 1 (books for FY 2021 to FY 2027):
// - Comparison of Programs: all funds by department, Transportation, debt service, capital
//   outlay, the Facilities Revolving Fund and the cities' and counties' shared taxes, adding up to
//   the Total State Budget;
// - Total State Budget, Comparison of Programs and Revenue Sources: the same total by program and
//   by source of funds (state appropriation, bonds, federal, current services and other);
// - General Fund and Education Fund, Comparison of Appropriation Requirements: the General Fund
//   programs' appropriation requirements from state revenues, recurring and non-recurring;
// - Departmental Comparison of Appropriations from State Revenues: state appropriations by
//   department ("Total Recommended");
// - Distribution of Estimated Revenue by Fund: the budget year's state revenue by source, all funds
//   and the General Fund, labeled as a budgeted revenue estimate (the lead's ruling);
// - Comparison of Authorized Positions: authorized positions (a ceiling, not FTE).
//
// Adopted: the General Appropriations Act is published by the General Assembly (capitol.tn.gov,
// whose robots.txt disallows every agent but a few named search engines) and by the Secretary of
// State (publications.tnsosfiles.com, which answers HTTP 403 to the workspace). F&A publishes no
// book of the enacted budget. Its next Budget Document restates the year's enacted General Fund
// appropriation in the statement "General Fund and Education Fund, Comparison of Appropriation
// Requirements and State Revenues" for the year under way: the row "<yyyy> Appropriation Act -
// Work Program" (the act as Finance and Administration reconciled it into the year's allotments),
// apart from the row of supplemental appropriations recommended for that year and the row
// adjusting the dedicated funds. That row is the adopted snapshot (prior_year_restated, labeled as
// a restatement): General Fund programs only. Other columns of the next book are not used: its
// "Estimated" columns and its Departmental Comparison's "Appropriation" columns include the
// supplemental appropriations recommended in that book. So adopted all-funds figures, departments
// and positions are not recorded, and the Census cross-check is unavailable.
//
// Vetoes: the Governor may reduce or disapprove items of the act before signing it, subject to
// override (Budget Document, "The Budget Process"); the work program is built from the act as
// approved, so a sustained veto is already out of the restated figure and nothing is subtracted.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { layoutTable, lineOf, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  folioOf,
  readAppropriations,
  readPositions,
  readPrograms,
  readRequirements,
  readStateBudget,
  value,
  type RequirementsRow,
} from "./books.ts";
import { EVENTS, RELEASES } from "./events.ts";

const FA = "Tennessee Department of Finance and Administration";
const TERMS =
  "Public record published by the State of Tennessee; no license stated, reused as a public record with attribution";

const ALL_FUNDS_BASIS =
  "Total State Budget: every program and funding source the Budget Document recommends (the General Fund and Education Fund programs, including lottery-funded education, Transportation, debt service, the capital outlay program, the Facilities Revolving Fund, and the state-shared taxes paid to cities and counties), from state appropriations, bonds, federal funds, and current services and other revenue (departmental revenue and higher education tuition and fees). Higher education's tuition and fees and agencies' own revenues are counted, and so are payments between state agencies that the paying agency budgets";
const GF_BASIS =
  "General Fund and Education Fund programs: appropriations from state revenues (state taxes, lottery proceeds and dedicated revenues), recurring and non-recurring, before the statement subtracts the expected overappropriation (reversions). Federal funds, departmental revenue and tuition are not in it, nor the capital outlay program, the Facilities Revolving Fund, debt service or the highway fund";
const DEPARTMENTAL_BASIS =
  "Appropriations from state revenues by department, recurring and non-recurring, as the Departmental Comparison totals them: the General Fund and Education Fund programs plus the capital outlay program's recurring appropriation and, in the books that list it, the Facilities Revolving Fund (the place file checks that the table's total equals Total General Fund Requirements plus those)";
const REVENUE_BASIS =
  "Budgeted revenue estimate of state revenue: the taxes the Department of Revenue collects and the other state revenue (fees, assessments, interest) the budget year is estimated to bring in, in every fund it is distributed to (General Fund, Education Fund, Highway Fund, Debt Service Fund, and the cities' and counties' shares). Federal funds, departmental revenue and tuition are not in it. An estimate, not collections";
const GF_REVENUE_BASIS =
  "Budgeted revenue estimate of the state revenue distributed to the General Fund (the Education Fund, which receives most of the sales tax, is separate). An estimate, not collections";
const POSITIONS_BASIS =
  "Authorized positions (a count of full-time, part-time and seasonal positions the budget authorizes, not FTE): state agencies funded through the General Fund, the Department of Transportation, and higher education (the University of Tennessee and Board of Regents institutions, counted as full-time equivalents)";

/** Names printed two ways in the books, keyed by the tidied name. */
const ALIASES: Readonly<Record<string, string>> = {
  "Sales and Use Tax *": "Sales and Use Tax",
  "Total Positions": "Higher Education",
  "Finance and Administration (F and A)": "Finance and Administration",
  "F and A, TennCare": "Finance and Administration, TennCare",
  "F and A - TennCare": "Finance and Administration, TennCare",
  "F and A, Strategic Health-Care Programs":
    "Finance and Administration, Strategic Health-Care Programs",
  "F and A - Strategic Health-Care Programs":
    "Finance and Administration, Strategic Health-Care Programs",
  "Cities and Counties - State Shared Taxes": "Cities and Counties - State-Shared Taxes",
};

// ---- the books ----

interface Book {
  /** The fiscal year the book recommends (the year it ends). */
  fy: number;
  /** The page of Budget Highlights that names the book "Recommended Budget, Fiscal Year ...". */
  highlights: number;
  stateBudget: number;
  /** The statements of appropriation requirements for the year under way and the budget year. */
  currentRequirements: number;
  budgetRequirements: number;
  programs: number[];
  appropriations: number[];
  revenue: number;
  positions: number;
}

export const BOOKS: Book[] = [
  {
    fy: 2027,
    highlights: 19,
    stateBudget: 34,
    currentRequirements: 36,
    budgetRequirements: 37,
    programs: [43, 44, 45, 46, 47, 48],
    appropriations: [50, 51],
    revenue: 91,
    positions: 70,
  },
  {
    fy: 2026,
    highlights: 19,
    stateBudget: 36,
    currentRequirements: 38,
    budgetRequirements: 39,
    programs: [45, 46, 47, 48, 49, 50],
    appropriations: [52, 53],
    revenue: 95,
    positions: 70,
  },
  {
    fy: 2025,
    highlights: 19,
    stateBudget: 36,
    currentRequirements: 38,
    budgetRequirements: 39,
    programs: [45, 46, 47, 48, 49, 50],
    appropriations: [52, 53],
    revenue: 91,
    positions: 66,
  },
  {
    fy: 2024,
    highlights: 19,
    stateBudget: 38,
    currentRequirements: 40,
    budgetRequirements: 41,
    programs: [47, 48, 49, 50, 51, 52],
    appropriations: [54, 55],
    revenue: 95,
    positions: 66,
  },
  {
    fy: 2023,
    highlights: 19,
    stateBudget: 38,
    currentRequirements: 40,
    budgetRequirements: 41,
    programs: [47, 48, 49, 50, 51, 52],
    appropriations: [54, 55],
    revenue: 95,
    positions: 68,
  },
  {
    fy: 2022,
    highlights: 19,
    stateBudget: 38,
    currentRequirements: 40,
    budgetRequirements: 41,
    programs: [47, 48, 49, 50, 51, 52],
    appropriations: [54, 55],
    revenue: 95,
    positions: 70,
  },
  {
    fy: 2021,
    highlights: 19,
    stateBudget: 40,
    currentRequirements: 42,
    budgetRequirements: 43,
    programs: [49, 50, 51, 52, 53, 54],
    appropriations: [56, 57],
    revenue: 95,
    positions: 74,
  },
];

const yearLabel = (fy: number) => `${fy - 1}-${fy}`;
const docId = (fy: number) => `budget-fy${fy}`;

function bookDoc(fy: number): DocumentSpec {
  return {
    id: docId(fy),
    title: `The Budget, Fiscal Year ${yearLabel(fy)}: Recommended Budget (Budget Document, Volume 1)`,
    publisher: FA,
    url: `https://www.tn.gov/content/dam/tn/finance/budget/documents/budget-archive/budget-documents/${fy}BudgetDocumentVol1.pdf`,
    format: "pdf",
    file: `tn-vol1-fy${fy}.pdf`,
    coversYear: fy,
    terms: TERMS,
  };
}

// ---- small helpers ----

function page(ctx: PlaceContext, doc: string, n: number): { text: string; label: string } {
  const text = ctx.pageText(doc, n);
  return { text, label: folioOf(text, n) };
}

/** Throws unless every phrase is on the page (whitespace collapsed). */
function expectOnPage(ctx: PlaceContext, doc: string, n: number, phrases: string[]): void {
  const text = ctx.pageText(doc, n).replace(/\s+/g, " ");
  for (const p of phrases)
    if (!text.includes(p)) throw new Error(`${doc} p${n}: "${p}" is not on the page`);
}

function amount(figure: string | undefined, what: string): number {
  const v = figure === undefined ? null : value(figure);
  if (v === null) throw new Error(`${what}: no figure`);
  return v;
}

function cite(meta: TableMeta, row: string, column: string): BudgetCite {
  return {
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row,
    column,
  };
}

/** A table from rows already read: one figure per row, the total from its own row. */
function tableOf(
  meta: TableMeta,
  rows: { name: string; figure: string; page?: number; pageLabel?: string }[],
  total: { row: string; figure: string },
  column: string,
): BudgetTable {
  const lines: BudgetLine[] = [];
  for (const r of rows) {
    const v = amount(r.figure, `${meta.id} ${r.name}`);
    if (v === 0) continue;
    const at = { ...meta, page: r.page ?? meta.page, pageLabel: r.pageLabel ?? meta.pageLabel };
    lines.push(lineOf(at, r.name, v, column));
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount: amount(total.figure, `${meta.id} total`),
      receipt: cite(meta, total.row, column),
    },
    lines,
  };
}

/** A two-line table of a requirements row: its recurring and non-recurring figures. */
function recurringTable(
  meta: TableMeta,
  row: RequirementsRow,
  columnOf: (header: string) => string,
): BudgetTable {
  const [total, recurring, nonRecurring] = row.figures;
  const line = (header: string, figure: string | undefined): BudgetLine => {
    const column = columnOf(header);
    const name = header === "RECURRING" ? "Recurring" : "Non-recurring";
    return {
      key: name.toLowerCase(),
      name,
      original: header,
      amount: amount(figure, `${meta.id} ${header}`),
      receipt: cite(meta, row.label, column),
    };
  };
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount: amount(total, `${meta.id} TOTAL`),
      receipt: cite(meta, row.label, columnOf("TOTAL")),
    },
    lines: [line("RECURRING", recurring), line("NON-RECURRING", nonRecurring)].filter(
      (l) => l.amount !== 0,
    ),
  };
}

const fmt = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US")}`;

/**
 * "Departmental Comparison of Appropriations from State Revenues": the budget year's "Total
 * Recommended" by department. Its total must equal Total General Fund Requirements plus the
 * capital outlay program's recurring appropriation and the Facilities Revolving Fund (where the
 * table lists it), as the basis says.
 */
function departmental(
  ctx: PlaceContext,
  b: Book,
  pages: number[],
  gfRow: RequirementsRow,
  reqRow: (re: RegExp) => RequirementsRow,
): BudgetTable {
  const doc = docId(b.fy);
  const yr = yearLabel(b.fy);
  const apPages = pages.map((n) => ({ page: n, ...page(ctx, doc, n) }));
  for (const p of apPages)
    expectOnPage(ctx, doc, p.page, [
      "Departmental Comparison of Appropriations from State Revenues",
      `${yr} Total Recommended`,
    ]);
  const approp = readAppropriations(apPages.map((p) => ({ page: p.page, text: p.text })));
  const apLabel = new Map(apPages.map((p) => [p.page, p.label]));
  const apColumn = `${yr} Total Recommended: Total`;
  const byDeptState = tableOf(
    {
      id: "spending-general-fund-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "departmental-state-appropriations",
      precision: 1,
      doc,
      page: approp.total.page,
      pageLabel: apLabel.get(approp.total.page) as string,
      title: `Departmental Comparison of Appropriations from State Revenues, Recurring and Non-Recurring, for Fiscal Years ${yearLabel(b.fy - 1)} and ${yr}`,
      aliases: ALIASES,
    },
    approp.rows.map((r) => ({
      name: r.name,
      figure: r.figures[10] as string,
      page: r.page,
      pageLabel: apLabel.get(r.page) as string,
    })),
    { row: approp.total.name, figure: approp.total.figures[10] as string },
    apColumn,
  );
  // The Departmental Comparison's total is Total General Fund Requirements plus the Facilities
  // Revolving Fund and the capital outlay program's recurring appropriation (the basis says so).
  const frf = approp.rows.find((r) => r.name === "Facilities Revolving Fund");
  const capital = reqRow(/^Capital Outlay Program$/);
  const reconciled =
    amount(gfRow.figures[0], "requirements") +
    (frf ? amount(frf.figures[10], "Facilities Revolving Fund") : 0) +
    amount(capital.figures[1], "capital outlay recurring");
  if (Math.abs(reconciled - byDeptState.total.amount) > 0.5)
    throw new Error(
      `${doc}: Departmental Comparison total ${byDeptState.total.amount} is not Total General Fund Requirements plus the Facilities Revolving Fund and recurring capital outlay (${reconciled})`,
    );

  return byDeptState;
}

// ---- proposed ----

function proposed(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const doc = docId(b.fy);
  const yr = yearLabel(b.fy);
  const column = `Recommended ${yr}`;
  expectOnPage(ctx, doc, b.highlights, [`Recommended Budget, Fiscal Year ${yr}`]);

  // Comparison of Programs: all funds by department and program.
  const progPages = b.programs.map((n) => ({ page: n, ...page(ctx, doc, n) }));
  for (const p of progPages)
    expectOnPage(ctx, doc, p.page, [
      "Comparison of Programs",
      "Actual",
      "Estimated",
      "Recommended",
      yr,
    ]);
  const programs = readPrograms(progPages.map((p) => ({ page: p.page, text: p.text })));
  const labelOf = new Map(progPages.map((p) => [p.page, p.label]));
  const last = progPages.at(-1) as (typeof progPages)[number];
  const byDepartment = tableOf(
    {
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "total-state-budget",
      precision: 1,
      doc,
      page: last.page,
      pageLabel: last.label,
      title: "Comparison of Programs (by department)",
      aliases: ALIASES,
    },
    programs.rows.map((r) => ({
      name: r.name,
      figure: r.figures[2] as string,
      page: r.page,
      pageLabel: labelOf.get(r.page) as string,
    })),
    { row: programs.total.name, figure: programs.total.figures[2] as string },
    column,
  );

  // Total State Budget by program and by source of funds.
  const sb = page(ctx, doc, b.stateBudget);
  expectOnPage(ctx, doc, b.stateBudget, [
    "Total State Budget",
    "Comparison of Programs and Revenue Sources",
    "Recommended",
    yr,
  ]);
  const state = readStateBudget(sb.text);
  const sbMeta = {
    measure: "spending" as const,
    scope: "all_funds" as const,
    basisKey: "total-state-budget",
    precision: 1,
    doc,
    page: b.stateBudget,
    pageLabel: sb.label,
    aliases: ALIASES,
  };
  const byProgram = tableOf(
    {
      ...sbMeta,
      id: "spending-all-funds-by-program",
      dimension: "category",
      title: "Total State Budget, Comparison of Programs and Revenue Sources: I. Programs",
    },
    state.programs.map((r) => ({ name: r.name, figure: r.figures[2] as string })),
    { row: state.programsTotal.name, figure: state.programsTotal.figures[2] as string },
    column,
  );
  const bySource = tableOf(
    {
      ...sbMeta,
      id: "spending-all-funds-by-funding-source",
      dimension: "source",
      title: "Total State Budget, Comparison of Programs and Revenue Sources: II. Revenue Sources",
    },
    state.sources.map((r) => ({ name: r.name, figure: r.figures[2] as string })),
    { row: state.total.name, figure: state.total.figures[2] as string },
    column,
  );

  // General Fund requirements for the budget year.
  const req = page(ctx, doc, b.budgetRequirements);
  const reqRows = readRequirements(req.text, b.fy);
  const reqRow = (re: RegExp) => {
    const found = reqRows.filter((r) => re.test(r.label));
    if (found.length !== 1)
      throw new Error(`${doc} p${b.budgetRequirements}: ${found.length} rows match ${re}`);
    return found[0] as RequirementsRow;
  };
  const gfRow = reqRow(/^Total General Fund Requirements$/);
  const reqTitle = `General Fund and Education Fund, Comparison of Appropriation Requirements and State Revenues, Fiscal Year ${yr}`;
  const gfTable = recurringTable(
    {
      id: "spending-general-fund-by-recurrence",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "general-fund-requirements",
      precision: 1,
      doc,
      page: b.budgetRequirements,
      pageLabel: req.label,
      title: reqTitle,
    },
    gfRow,
    (h) => h,
  );

  // State appropriations by department (not readable in every book).
  const byDeptState = departmental(ctx, b, b.appropriations, gfRow, reqRow);

  // Budgeted revenue estimate.
  const rv = page(ctx, doc, b.revenue);
  expectOnPage(ctx, doc, b.revenue, [
    `Distribution of Estimated Revenue by Fund`,
    `Fiscal Year ${yr}`,
  ]);
  const revTitle = `Budgeted revenue estimate (Distribution of Estimated Revenue by Fund, Fiscal Year ${yr})`;
  const revLayout = {
    start: /^\s*Department of Revenue\s+Revenue\s+Fund\s+Fund\s+Fund\s+Fund\s+Counties/,
    end: /^Total State Revenue$/,
    columns: 6,
    skip: /^\s*(Sub-?[Tt]otal (Department of Revenue|Other State Revenue)\b.*|Other State Revenue\s*)$/,
  };
  const revenueAll = layoutTable(ctx, {
    id: "revenue-all-funds-by-source",
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: "state-revenue-estimate",
    precision: 1,
    doc,
    page: b.revenue,
    pageLabel: rv.label,
    title: revTitle,
    aliases: ALIASES,
    layout: revLayout,
    column: 0,
    columnLabel: "Total Revenue",
  });
  const revenueGf = layoutTable(ctx, {
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "state-revenue-estimate-general-fund",
    precision: 1,
    doc,
    page: b.revenue,
    pageLabel: rv.label,
    title: revTitle,
    aliases: ALIASES,
    layout: revLayout,
    column: 1,
    columnLabel: "General Fund",
  });

  // Authorized positions.
  const ps = page(ctx, doc, b.positions);
  expectOnPage(ctx, doc, b.positions, [
    "Comparison of Authorized Positions",
    `${yearLabel(b.fy - 2)} ${yearLabel(b.fy - 1)} ${yr}`,
  ]);
  // The FY 2022 book heads these columns with the years alone; later books add "Actual",
  // "Estimated" and "Recommended" above them. Where no stage is printed, the book's title names it.
  const positionsColumn = ps.text.includes("Recommended") ? column : yr;
  const pos = readPositions(ps.text);
  const positions = tableOf(
    {
      id: "authorized-positions-by-category",
      measure: "authorized_positions",
      scope: "all_funds",
      dimension: "category",
      basisKey: "authorized-positions",
      precision: 1,
      doc,
      page: b.positions,
      pageLabel: ps.label,
      title: "Comparison of Authorized Positions, State Agencies and Higher Education",
      aliases: ALIASES,
    },
    pos.rows.map((r) => ({ name: r.name, figure: r.figures[2] as string })),
    { row: pos.total.name, figure: pos.total.figures[2] as string },
    positionsColumn,
  );

  const totals: BudgetTotal[] = [
    totalOf(byDepartment, ALL_FUNDS_BASIS),
    totalOf(gfTable, GF_BASIS),
    totalOf(byDeptState, DEPARTMENTAL_BASIS),
    totalOf(revenueAll, REVENUE_BASIS),
    totalOf(revenueGf, GF_REVENUE_BASIS),
    totalOf(positions, POSITIONS_BASIS),
  ];
  return {
    id: `fy${b.fy}-proposed`,
    fiscalYear: b.fy,
    stage: "proposed",
    stageLabel: `Governor's recommended budget (The Budget, Fiscal Year ${yr})`,
    role: "budget_year",
    columnLabel: column,
    totals,
    tables: [
      byDepartment,
      byProgram,
      bySource,
      gfTable,
      byDeptState,
      revenueAll,
      revenueGf,
      positions,
    ],
    notes: [
      `The budget year's "Recommended ${yr}" columns of the Budget Document (Volume 1), as the Governor presented it to the General Assembly. The book's Actual and Estimated columns are not read, nor the Administration Amendment the Governor later filed to revise the recommendation.`,
      `All funds is the Total State Budget (${fmt(byDepartment.total.amount)}). Tennessee's own "General Fund" in that table also holds federal funds, departmental revenue and tuition; the general fund figures here are appropriations from state revenues instead: the General Fund and Education Fund programs' requirements (${fmt(gfTable.total.amount)}), and the Departmental Comparison by department (${fmt(byDeptState.total.amount)}), which adds the capital outlay program's recurring appropriation and, where listed, the Facilities Revolving Fund.`,
      `Revenue is the budget's revenue estimate for ${yr} (Distribution of Estimated Revenue by Fund): state taxes and other state revenue, by source, in all funds and in the General Fund. It is an estimate, not collections, and leaves out federal funds and departmental revenue.`,
      "Positions are authorized positions, a ceiling the budget sets (full-time, part-time and seasonal positions of state agencies, and higher education's full-time equivalents), not a count of FTE.",
    ],
  };
}

// ---- adopted (restated in the next book) ----

function adopted(ctx: PlaceContext, next: Book): BudgetSnapshot {
  const fy = next.fy - 1;
  const doc = docId(next.fy);
  const yr = yearLabel(fy);
  const req = page(ctx, doc, next.currentRequirements);
  const rows = readRequirements(req.text, fy);
  const actRows = rows.filter((r) =>
    /^\d{4} Appropriations? Acts?( \([^)]*\))? - Work Program$/.test(r.label),
  );
  if (actRows.length !== 1)
    throw new Error(`${doc} p${next.currentRequirements}: no Appropriation Act work program row`);
  const act = actRows[0] as RequirementsRow;
  const actYear = Number(act.label.slice(0, 4));
  if (actYear !== fy - 1)
    throw new Error(
      `${doc}: "${act.label}" is not the act of the ${fy - 1} session for fiscal year ${yr}`,
    );
  const others = rows.filter(
    (r) =>
      rows.indexOf(r) > rows.indexOf(act) &&
      rows.indexOf(r) < rows.findIndex((x) => x.label === "Total General Fund Requirements"),
  );
  const title = `General Fund and Education Fund, Comparison of Appropriation Requirements and State Revenues, Fiscal Year ${yr}`;
  const table = recurringTable(
    {
      id: "spending-general-fund-by-recurrence",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "general-fund-requirements",
      precision: 1,
      doc,
      page: next.currentRequirements,
      pageLabel: req.label,
      title,
    },
    act,
    (h) => `${act.label}: ${h}`,
  );
  const restatedIn = yearLabel(next.fy);
  // "2020 Appropriation Acts (PC 651,760,ES 3) - Work Program": the row combines several acts,
  // among them an extraordinary session's (ES).
  const acts = /\(([^)]*)\)/.exec(act.label)?.[1] ?? null;
  const special = acts
    ?.split(",")
    .map((a) => a.trim())
    .filter((a) => /^ES\b/.test(a));
  const actsNote: string[] = acts
    ? [
        `The row combines the acts its label names ("${acts}": Public Chapters and Extraordinary Session chapters).${
          special && special.length > 0
            ? ` Includes appropriations made in later special sessions (Extraordinary Session chapter ${special.map((a) => a.replace(/^ES\s*/, "")).join(", ")}).`
            : ""
        }`,
      ]
    : [];
  const adjustments = others
    .map((r) => `"${r.label}" ${fmt(amount(r.figures[0], r.label))}`)
    .join(" and ");
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `Enacted budget as restated in the ${restatedIn} Budget Document (${act.label})`,
    role: "prior_year_restated",
    columnLabel: act.label,
    totals: [totalOf(table, GF_BASIS)],
    tables: [table],
    notes: [
      `Enacted budget as restated in the ${restatedIn} Budget Document: the General Appropriations Act for ${yr} as the Department of Finance and Administration's work program records it, in the next Budget Document's statement for the year under way (row "${act.label}"). The act itself is published by the General Assembly (capitol.tn.gov, whose robots.txt disallows all but a few named crawlers) and the Secretary of State (publications.tnsosfiles.com, HTTP 403 to this pipeline), so it is not read; F&A publishes no separate book of the enacted budget.`,
      `General Fund and Education Fund programs only, on the same basis as the proposal's Total General Fund Requirements. F&A's Division of Budget prepares the work program "by adjusting the proposed Budget to reflect final legislative action on the appropriations act" (Budget Document, Finance and Administration program statement). The statement's next rows, which bring the year to its Total General Fund Requirements, are left out (supplemental appropriations and adjustments of dedicated funds): ${adjustments}.`,
      'Vetoes: "Before signing the Appropriations Act, the Governor may veto or reduce any specific appropriation, subject to legislative override" (Budget Document, "The Budget Process"). The work program reflects final action on the act, so a sustained veto is already out of this figure and nothing is subtracted.',
      ...actsNote,
      'No adopted all-funds, department, revenue or position figures are recorded: the next book\'s columns for the year under way ("Estimated", and the Departmental Comparison\'s "Appropriation") include the supplemental appropriations it recommends.',
    ],
  };
}

// ---- cycles ----

function cycle(ctx: PlaceContext, fy: number): CycleDraft | null {
  const book = BOOKS.find((b) => b.fy === fy);
  const next = BOOKS.find((b) => b.fy === fy + 1);
  if (!book && !next) return null;
  const snapshots: BudgetSnapshot[] = [];
  if (book) snapshots.push(proposed(ctx, book));
  if (next) snapshots.push(adopted(ctx, next));
  const events: BudgetEvent[] = (EVENTS[fy] ?? []).map((e) => e(ctx));
  const notes = [
    "Tennessee budgets one year at a time. The Governor's recommendation is the Budget Document (Volume 1) published by the Department of Finance and Administration; the General Assembly enacts the General Appropriations Act at the end of its spring session.",
  ];
  if (!next)
    notes.push(
      `The adopted budget for ${yearLabel(fy)} is not recorded yet: its restatement appears in the ${yearLabel(fy + 1)} Budget Document, which is not published yet, and the act itself cannot be read here (see the adopted snapshots' notes in other years).`,
    );
  if (!book)
    notes.push(
      `The ${yearLabel(fy)} recommended budget is not read; only its adoption, as restated in the next book.`,
    );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

const YEARS = [...new Set(BOOKS.flatMap((b) => [b.fy, b.fy - 1]))].sort((a, b) => b - a);

export const TENNESSEE: PlaceBudgetSpec = {
  placeId: "47",
  placeName: "Tennessee",
  fiscalYearStartMonth: 7,
  documents: [...BOOKS.map((b) => bookDoc(b.fy)), ...RELEASES],
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)).filter((c): c is CycleDraft => c !== null),
  census: {
    comparisons: [],
    unavailable:
      "No adopted all-funds budget can be read for Tennessee. The General Appropriations Act is published on capitol.tn.gov, whose robots.txt disallows all but a few named crawlers, and by the Secretary of State on publications.tnsosfiles.com, which answers HTTP 403 to this pipeline. The Department of Finance and Administration restates only the act's General Fund programs total in the next Budget Document; its all-funds columns for the year under way are estimates that include recommended supplemental appropriations.",
  },
};
