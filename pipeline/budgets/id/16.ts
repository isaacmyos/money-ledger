// Idaho (state government). Fiscal year July 1 to June 30, named for the year it ends. Idaho
// budgets one year at a time. The Governor transmits the Executive Budget to the Legislature at the
// start of the session in January (Idaho Code 67-3506); the Joint Finance-Appropriations Committee
// (JFAC) sets each agency's budget, and each budget becomes law as its own appropriation bill (about
// a hundred a session), so there is no single budget act. The Governor may veto items of an
// appropriation bill (Constitution of the State of Idaho, Article IV, Section 11).
//
// Adopted: the Legislative Services Office (LSO) Budget and Policy Analysis Division's Legislative
// Fiscal Report (LFR) for the year, "the only comprehensive historical resource that provides a
// record of the budget decisions" of the session: its statewide table "FY <year> Appropriation by
// Fund Source by Agency" (authorized FTP, General, Dedicated, Federal and Total by agency, with the
// statewide total). Columns are recorded as "<table title>: <header>"; the title says the figures
// are the year's appropriation. Revenue: the LFR's "General Fund Revenue Collections and
// Estimates", the forecast "With Law Changes" JFAC set the budget on, recorded as "Budgeted
// revenue estimate (...)" under the lead's ruling, once its column alias is approved (requested in
// docs/budgets-requests.md; until then it is not built, see LFR_REVENUE_READY).
//
// Vetoes (the lead's clarification from Nebraska): the LFR records each budget as it became law.
// An appropriation bill the Governor vetoed is not in it (2022: S 1400, the Office of Information
// Technology Services, replaced by H 825), and an item vetoed out of a bill prints as zero (2026:
// H 978's "Health Care Policy Reduction-Vetoed", whose veto kept $478,600 in the FY 2027
// appropriation). So nothing is subtracted; each adopted snapshot names the session's vetoes from
// LSO's Sine Die Report, and `vetoChecks` confirms the two cases above on the printed pages.
//
// Proposed: the Division of Financial Management's (DFM) Executive Budget for the year (the
// Governor's recommendation). Recorded now: the General Fund revenue the Governor's budget is
// built on, from Section A's "FY <year> General Fund Budget Summary" (headed "Governor's
// Recommendation"). Section C's "Agency Summary by Fund" (each agency's "FY <year> Gov Rec" by
// fund type, and the statewide totals) is read only once an alias for its "Gov Rec" column is
// approved (requested in docs/budgets-requests.md, see GOV_REC_READY): "Gov Rec" is DFM's
// shorthand for the Governor's recommendation, and the general stage words do not read it.
//
// Not used: LSO's Legislative Budget Book (JFAC's pre-session reference; it restates the
// Governor's recommendation but is not his document) and Idaho Fiscal Facts (a pocket summary of
// the same figures the LFR prints in full).
//
// Dates: the Governor's transmittal letter (FY 2025 to 2027; DFM posts none for earlier years),
// and LSO's Sine Die Report (the session's adjournment, after the year's appropriation bills
// passed, and "This budget begins July 1"). The 2021 session paused in May and adjourned sine die
// in November, after the FY 2022 budget was long law, so FY 2022 has no adoption date.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { layoutTable, printedFigure, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { aliasStage } from "../lib/stage-aliases.ts";
import {
  agencyName,
  amountOf,
  ebFolio,
  lfrFolio,
  readAgencySummaryByFund,
  readRevenueTable,
  type PrintedRow,
} from "./readers.ts";

const LSO = "Idaho Legislative Services Office, Budget and Policy Analysis Division";
const LSO_SD = "Idaho Legislative Services Office";
const DFM = "Idaho Division of Financial Management (Office of the Governor)";
const TERMS = "Public record of the State of Idaho.";
const LEG = "https://legislature.idaho.gov/wp-content/uploads";
const DFM_FILES =
  "https://files.dfm.idaho.gov/dfm-main-website/wp-content/uploads/publications/exec/budget";

// ---------------------------------------------------------------------------------------------
// Stage aliases requested from the lead (docs/budgets-requests.md, Idaho). Nothing below is built
// until the alias is approved and declared in pipeline/budgets/id/aliases.ts.

/** Section C's Governor's recommendation column, recorded with its table's title. */
export const govRecColumn = (fy: number) => `Agency Summary by Fund: FY ${fy} Gov Rec`;
const GOV_REC_READY = (fy: number) => aliasStage(govRecColumn(fy)) === "proposed";

/** The LFR revenue table's budget-year column, recorded with its table's title. */
export const lfrRevenueColumn = (fy: number) =>
  `General Fund Revenue Collections and Estimates: FY ${fy} With Law Changes`;
const LFR_REVENUE_READY = (fy: number) => aliasStage(lfrRevenueColumn(fy)) === "adopted";

// ---------------------------------------------------------------------------------------------
// Documents

interface YearSpec {
  fy: number;
  /** The LFR's edition year (the session year, fy - 1). */
  lfrYear: number;
  /** PDF page of "FY <fy> Appropriation by Fund Source by Agency". */
  fundSourcePage: number;
  /** PDF page of "General Fund Revenue Collections and Estimates". */
  revenuePage: number;
  /** Executive Budget, Section A (or its "Governor's Recommendation" part). */
  ebA: { path: string; page: number; revenueRow: RegExp };
  /** Executive Budget, Section C: Agency Summary by Fund, pages first to last. */
  ebC: {
    path: string;
    first: number;
    last: number;
    /** Why the report is not read, where it cannot be. */
    unreadable?: string;
  };
  letter?: { path: string; date: string; quote: string };
  sineDie?: {
    page: number;
    adopted?: { date: string; quote: string };
    fyStart?: string;
  };
}

const YEARS: YearSpec[] = [
  {
    fy: 2027,
    lfrYear: 2026,
    fundSourcePage: 45,
    revenuePage: 35,
    ebA: {
      path: "fy2027/summary/section-a/Section-a.pdf",
      page: 14,
      revenueRow: /^\s*FY 2027 General Fund Revenue\s+\$/,
    },
    ebC: { path: "fy2027/summary/section-c/section-c.pdf", first: 1, last: 11 },
    letter: {
      path: "fy2027/summary/section-a/Governors-Transmittal-Letter.pdf",
      date: "2026-01-12",
      quote: "January 12, 2026",
    },
    sineDie: {
      page: 5,
      adopted: { date: "2026-04-02", quote: "adjourned Sine Die on April 02, 2026" },
      fyStart: "This budget begins July 1, 2026",
    },
  },
  {
    fy: 2026,
    lfrYear: 2025,
    fundSourcePage: 39,
    revenuePage: 29,
    ebA: {
      path: "fy2026/summary/section-a/Section-A.pdf",
      page: 17,
      revenueRow: /^\s*FY26 Budgeted Revenue \(5\.6% growth\)/,
    },
    ebC: { path: "fy2026/summary/section-c/Agency-Summary-By-Fund.pdf", first: 1, last: 11 },
    letter: {
      path: "fy2026/summary/section-a/Governors-Transmittal-Letter.pdf",
      date: "2025-01-06",
      quote: "January 6, 2025",
    },
    sineDie: {
      page: 5,
      adopted: { date: "2025-04-04", quote: "adjourned Sine Die on April 4, 2025" },
      fyStart: "This budget begins July 1, 2025",
    },
  },
  {
    fy: 2025,
    lfrYear: 2024,
    fundSourcePage: 38,
    revenuePage: 24,
    ebA: {
      path: "fy2025/summary/section-a/Governors-recommendation.pdf",
      page: 5,
      revenueRow: /^\s*FY 2025 General Fund Revenue \(Baseline\)/,
    },
    ebC: { path: "fy2025/summary/section-c/Agency-Summary-By-Fund.pdf", first: 1, last: 13 },
    letter: {
      path: "fy2025/summary/section-a/Governors-Transmittal-letter.pdf",
      date: "2024-01-08",
      quote: "January 8, 2024",
    },
    sineDie: {
      page: 5,
      adopted: { date: "2024-04-10", quote: "adjourned Sine Die on April 10, 2024" },
      fyStart: "This budget begins July 1, 2024",
    },
  },
  {
    fy: 2024,
    lfrYear: 2023,
    fundSourcePage: 38,
    revenuePage: 24,
    ebA: {
      path: "fy2024/summary/section-a/Governors_Recommendation.pdf",
      page: 10,
      revenueRow: /^\s*FY 2024 General Fund Revenue \(Baseline\)/,
    },
    ebC: { path: "fy2024/summary/section-c/Agency-Summary-By-Fund.pdf", first: 1, last: 9 },
    sineDie: {
      page: 6,
      adopted: { date: "2023-04-06", quote: "Sine Die on April 6, 2023" },
    },
  },
  {
    fy: 2023,
    lfrYear: 2022,
    fundSourcePage: 36,
    revenuePage: 30,
    ebA: {
      path: "fy2023/summary/section-a/Governors-recommendation.pdf",
      page: 1,
      revenueRow: /^\s*FY 2023 General Fund Revenue \(2\.9% Pessimistic\)/,
    },
    ebC: {
      path: "fy2023/summary/section-c/agency-summary-by-fund.pdf.pdf",
      first: 1,
      last: 8,
      unreadable:
        'The FY 2023 edition\'s Agency Summary by Fund prints the widest figures over two lines (the Department of Health and Welfare\'s General Fund recommendation is "1,014,309,61" over "2"), so its figures are not read.',
    },
    sineDie: {
      page: 6,
      adopted: { date: "2022-03-31", quote: "adjourned Sine Die on March 31, 2022" },
    },
  },
  {
    fy: 2022,
    lfrYear: 2021,
    fundSourcePage: 42,
    revenuePage: 36,
    ebA: {
      path: "fy2022/summary/section-a/FY-2022-Governors-Recommendation.pdf",
      page: 1,
      revenueRow: /^\s*FY 2022 General Fund Revenue \(3\.5% Weighted Avg\.\)/,
    },
    ebC: { path: "fy2022/summary/section-c/Agency-Summaries-by-Fund.pdf", first: 1, last: 7 },
  },
];

const ids = (y: YearSpec) => ({
  lfr: `lfr-${y.lfrYear}`,
  sineDie: `sine-die-${y.lfrYear}`,
  ebA: `eb-${y.fy}-a`,
  ebC: `eb-${y.fy}-c`,
  letter: `eb-${y.fy}-letter`,
});

function documentsOf(y: YearSpec): DocumentSpec[] {
  const id = ids(y);
  const base = (path: string) => `${DFM_FILES}/${path}`;
  const docs: DocumentSpec[] = [
    {
      id: id.lfr,
      title: `${y.lfrYear} Idaho Legislative Fiscal Report, Fiscal Year ${y.fy}`,
      publisher: LSO,
      url: `${LEG}/budget/publications/Legislative-Fiscal-Report/${y.lfrYear}/Legislative%20Fiscal%20Report.pdf`,
      format: "pdf",
      file: `lfr-${y.lfrYear}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    },
    {
      id: id.ebA,
      title: `FY ${y.fy} Executive Budget, Section A: Budget Summary (Governor's Recommendation)`,
      publisher: DFM,
      url: base(y.ebA.path),
      format: "pdf",
      file: `eb-${y.fy}-section-a.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    },
    {
      id: id.ebC,
      title: `FY ${y.fy} Executive Budget, Section C: Statewide Summary Reports`,
      publisher: DFM,
      url: base(y.ebC.path),
      format: "pdf",
      file: `eb-${y.fy}-section-c.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    },
  ];
  if (y.letter)
    docs.push({
      id: id.letter,
      title: `Governor's Transmittal Letter, FY ${y.fy} Executive Budget`,
      publisher: DFM,
      url: base(y.letter.path),
      format: "pdf",
      file: `eb-${y.fy}-transmittal-letter.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    });
  if (y.sineDie || y.lfrYear === 2021)
    docs.push({
      id: id.sineDie,
      title: `The ${y.lfrYear} Sine Die Report, Idaho State Legislature`,
      publisher: LSO_SD,
      url: `${LEG}/sessioninfo/${y.lfrYear}/sinedie.pdf`,
      format: "pdf",
      file: `sine-die-${y.lfrYear}.pdf`,
      coversYear: y.fy,
      terms: TERMS,
    });
  return docs;
}

// ---------------------------------------------------------------------------------------------
// Vetoes: what LSO's Sine Die Report lists for each session, and how the LFR's figures hold them.

interface VetoRecord {
  /** The snapshot note. */
  note: string;
  /** Printed text that must be on the cited pages, or the year is blocked. */
  confirm: { doc: "lfr" | "sineDie"; page: number; text: string }[];
}

const VETOES: Record<number, VetoRecord> = {
  2027: {
    note: 'Vetoes: LSO\'s 2026 Sine Die Report (page 26) lists four bills the Governor vetoed (H 674, H 758a, H 975, S 1359a) and line-item vetoes in H 968 and H 978. Of these only H 978 changed an FY 2027 appropriation: the Governor vetoed its $478,600 reduction to the Health Care Policy Initiatives Program, "effectively retaining $478,600". The Legislative Fiscal Report prints that decision unit as "Health Care Policy Reduction-Vetoed" with zeros (PDF page 177), so its FY 2027 appropriation is already after the veto and nothing is subtracted. H 968\'s line-item vetoes struck a cash transfer from the Permanent Building Fund to the Legislative Account and the words "sufficient funds" (transfers, not appropriations), and H 975 was a transfer from the Budget Stabilization Fund.',
    confirm: [
      { doc: "sineDie", page: 26, text: "effectively retaining $478,600" },
      { doc: "lfr", page: 177, text: "Health Care Policy Reduction-Vetoed 0.00 0 0 0 0" },
    ],
  },
  2026: {
    note: "Vetoes: LSO's 2025 Sine Die Report lists S 1023a (vetoed) and a line-item veto in H 482, which struck a fiscal year 2025 transfer to the Governor's Emergency Fund; neither changed an FY 2026 appropriation, so nothing is subtracted.",
    confirm: [{ doc: "sineDie", page: 20, text: "Governor's Line-Item Veto Letter" }],
  },
  2025: {
    note: "Vetoes: LSO's 2024 Sine Die Report lists two vetoed bills (S 1314a, S 1323), neither an appropriation bill; nothing is subtracted.",
    confirm: [{ doc: "sineDie", page: 17, text: "S 1323 PUBLIC UTILITIES" }],
  },
  2024: {
    note: "Vetoes: LSO's 2023 Sine Die Report lists three vetoed bills (H 133, H 314aaS, S 1194aaH), none an appropriation bill, and H 292, whose veto the Legislature overrode; nothing is subtracted.",
    confirm: [{ doc: "sineDie", page: 19, text: "Vetoed by the Governor and Overridden by the" }],
  },
  2023: {
    note: "Vetoes: LSO's 2022 Sine Die Report lists six vetoed bills. One was an appropriation bill, S 1400 (Office of Information Technology Services, fiscal years 2022 and 2023); the Legislative Fiscal Report records the Office's FY 2023 appropriation from H 825, which replaced it (PDF page 417), so the vetoed bill is not in these figures and nothing is subtracted. H 723aaS and H 782 were policy bills: the appropriations made for their fiscal impact (H 798, H 800) became law and stay in the figures, as the report says.",
    confirm: [
      { doc: "sineDie", page: 17, text: "S1400 – APPROPRIATIONS – OITS" },
      { doc: "lfr", page: 417, text: "The bill was vetoed by the Governor" },
    ],
  },
  2022: {
    note: "Vetoes: LSO's 2021 Sine Die Report lists four vetoed bills (H 135aaS, H 214, S 1136aa,aaH, S 1150aaH), none an appropriation bill; nothing is subtracted.",
    confirm: [{ doc: "sineDie", page: 18, text: "2021 Legislation Vetoed by the Governor" }],
  },
};

const collapse = (s: string) => s.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

function vetoChecks(ctx: PlaceContext, y: YearSpec): string {
  const record = VETOES[y.fy];
  if (!record) throw new Error(`FY ${y.fy}: no veto record`);
  for (const c of record.confirm) {
    const doc = c.doc === "lfr" ? ids(y).lfr : ids(y).sineDie;
    if (!collapse(ctx.pageText(doc, c.page)).includes(collapse(c.text)))
      throw new Error(`FY ${y.fy} vetoes: "${c.text}" not found in ${doc} p${c.page}`);
  }
  return record.note;
}

// ---------------------------------------------------------------------------------------------
// Adopted: the Legislative Fiscal Report

const LFR_BASIS =
  "The year's original appropriations as the Legislative Fiscal Report records them after the session: every appropriation bill's amounts for the year, by agency, from the General Fund, dedicated funds and federal funds, after the Governor's vetoes. Supplemental appropriations and rescissions made in a later session, and continuous appropriations outside the appropriation bills, are not included.";
const LFR_GF_BASIS =
  "The year's original General Fund appropriations as the Legislative Fiscal Report records them after the session, after the Governor's vetoes.";
const LFR_FTP_BASIS =
  "Full-time equivalent positions (FTP) the year's appropriation bills authorize, by agency: a cap on positions, not a count of filled positions.";
const LFR_REVENUE_BASIS =
  'Budgeted revenue estimate: General Fund revenue for the year as the Joint Finance-Appropriations Committee set the budget, the January executive forecast the Economic Outlook and Revenue Assessment Committee recommended, adjusted for the session\'s legislation affecting General Fund revenue ("With Law Changes"). An estimate, not actual collections; beginning balances and transfers are not included.';

function lfrSnapshot(ctx: PlaceContext, y: YearSpec): BudgetSnapshot {
  const doc = ids(y).lfr;
  const page = y.fundSourcePage;
  const pageLabel = lfrFolio(ctx, doc, page);
  const title = `FY ${y.fy} Appropriation by Fund Source by Agency`;
  if (!ctx.pageText(doc, page).includes(title)) throw new Error(`${doc} p${page}: no "${title}"`);
  const col = (header: string) => `${title}: ${header}`;
  const layout = {
    start: /^\s*FTP\s+General\s+Dedicated\s+Federal\s+Total\s*$/,
    end: /^Statewide Total:?$/,
    columns: 5,
    // Functional area headings ("1 Education") and their subtotals ("Total Education").
    skip: /^\s*\d\s+[A-Z][A-Za-z ,&]+$|^\s*Total\s/,
  };
  const meta = (
    id: string,
    measure: TableMeta["measure"],
    scope: TableMeta["scope"],
    basisKey: string,
    precision: number,
  ): TableMeta => ({
    id,
    measure,
    scope,
    dimension: "department",
    basisKey,
    precision,
    doc,
    page,
    pageLabel,
    title,
  });
  const all = layoutTable(ctx, {
    ...meta("all-funds-by-agency", "spending", "all_funds", "lfr-appropriations", 1),
    layout,
    column: 4,
    columnLabel: col("Total"),
  });
  const general = layoutTable(ctx, {
    ...meta("general-fund-by-agency", "spending", "general_fund", "lfr-appropriations", 1),
    layout,
    column: 1,
    columnLabel: col("General"),
  });
  const positions = layoutTable(ctx, {
    ...meta("ftp-by-agency", "authorized_positions", "all_funds", "lfr-ftp", 0.01),
    layout,
    column: 0,
    columnLabel: col("FTP"),
  });
  // By fund source: the statewide total row's General, Dedicated and Federal figures.
  const totalRow = all.total.receipt.row ?? "Statewide Total";
  const statewide = ctx
    .pageText(doc, page)
    .split("\n")
    .find((l) => /^Statewide Total:?\s/.test(l.trim()));
  const figures = statewide?.trim().split(/\s+/).slice(totalRow.split(" ").length) ?? [];
  if (figures.length !== 5)
    throw new Error(`${doc} p${page}: statewide row has ${figures.length} figures`);
  const fundLines: BudgetLine[] = (["General", "Dedicated", "Federal"] as const).map((fund, i) => {
    const amount = amountOf(figures[i + 1] ?? "");
    if (amount === null) throw new Error(`${doc} p${page}: no statewide ${fund} figure`);
    const { name, key } = normalizeLabel(fund);
    const receipt: BudgetCite = {
      doc,
      page,
      pageLabel,
      table: title,
      row: totalRow,
      column: col(fund),
    };
    return { key, name, original: fund, amount, receipt };
  });
  const byFund: BudgetTable = {
    id: "all-funds-by-fund-source",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "lfr-appropriations",
    precision: 1,
    title,
    total: all.total,
    lines: fundLines,
  };
  if (Math.abs(general.total.amount - (fundLines[0]?.amount ?? NaN)) > 0)
    throw new Error(`${doc} p${page}: General column total disagrees with the statewide row`);

  const tables: BudgetTable[] = [all, general, byFund, positions];
  const totals: BudgetTotal[] = [
    totalOf(all, LFR_BASIS),
    totalOf(general, LFR_GF_BASIS),
    totalOf(positions, LFR_FTP_BASIS),
  ];
  const notes: string[] = [
    `The Legislative Services Office's record of the budget as enacted: the ${y.lfrYear} Legislative Fiscal Report's "${title}" (PDF page ${page}). Idaho enacts its budget as about a hundred appropriation bills, one or more per agency; this table adds each agency's bills for the year.`,
    vetoChecks(ctx, y),
    'Authorized FTP are the position caps the appropriation bills set ("Authorized positions (cap)"), not filled positions.',
  ];

  if (LFR_REVENUE_READY(y.fy)) {
    const rev = revenueTable(ctx, y);
    const sum = rev.lines.reduce((s, l) => s + l.amount, 0);
    totals.push(totalOf(rev, LFR_REVENUE_BASIS));
    notes.push(
      `${rev.title}: the column "FY ${y.fy} With Law Changes" under "Revenue Estimates"; the report notes that its "Revenue forecast numbers have been adjusted for rounding".`,
    );
    // Half a dollar per printed figure is the most rounding can explain.
    if (Math.abs(sum - rev.total.amount) <= (rev.lines.length + 1) / 2) tables.push(rev);
    else
      notes.push(
        `The revenue sources the report prints for FY ${y.fy} add up to $${sum.toLocaleString("en-US")}, not its printed total of $${rev.total.amount.toLocaleString("en-US")}, so only the printed total is recorded, not the table by source.`,
      );
  } else {
    notes.push(
      `Budgeted revenue is printed in the report's "General Fund Revenue Collections and Estimates" (PDF page ${y.revenuePage}, column "FY ${y.fy} With Law Changes") and is recorded once the column's stage alias is approved (docs/budgets-requests.md).`,
    );
  }

  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "Enacted (original appropriations, Legislative Fiscal Report)",
    role: "budget_year",
    columnLabel: col("Total"),
    totals,
    tables,
    notes,
  };
}

function revenueTable(ctx: PlaceContext, y: YearSpec): BudgetTable {
  const doc = ids(y).lfr;
  const page = y.revenuePage;
  const pageLabel = lfrFolio(ctx, doc, page);
  const printed = "General Fund Revenue Collections and Estimates";
  const { rows, total } = readRevenueTable(ctx, doc, page);
  const column = lfrRevenueColumn(y.fy);
  const value = (r: PrintedRow) => {
    const v = amountOf(r.figures[4] ?? "");
    if (v === null) throw new Error(`${doc} p${page}: ${r.label} prints a dash`);
    return v;
  };
  const cite = (row: string): BudgetCite => ({ doc, page, pageLabel, table: printed, row, column });
  const lines: BudgetLine[] = rows
    .filter((r) => value(r) !== 0)
    .map((r) => {
      const { name, key } = normalizeLabel(r.label);
      return { key, name, original: r.label, amount: value(r), receipt: cite(r.label) };
    });
  return {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "lfr-gf-revenue-with-law-changes",
    precision: 1,
    title: `Budgeted revenue estimate (${printed})`,
    total: { amount: value(total), receipt: cite(total.label) },
    lines,
  };
}

// ---------------------------------------------------------------------------------------------
// Proposed: the Executive Budget

const DFM_REVENUE_BASIS =
  "Budgeted revenue estimate: the Division of Financial Management's General Fund revenue forecast for the year, on which the Governor's recommendation is built, before the revenue changes he proposed. An estimate, not actual collections; the beginning balance and transfers are not included.";
const GOV_REC_BASIS =
  'The Governor\'s recommended appropriation for the year of all funds (General, dedicated and federal; in FY 2022 also "Other"), by agency, as the Executive Budget\'s Agency Summary by Fund prints it ("Gov Rec").';
const GOV_REC_GF_BASIS =
  "The Governor's recommended General Fund appropriation for the year, as the Executive Budget's Agency Summary by Fund prints it (\"Gov Rec\").";

function proposedSnapshot(
  ctx: PlaceContext,
  y: YearSpec,
): { snapshot: BudgetSnapshot | null; note: string | null } {
  const id = ids(y);
  const aPage = y.ebA.page;
  const summaryTitle = `FY ${y.fy} General Fund Budget Summary`;
  const aText = ctx.pageText(id.ebA, aPage);
  if (!aText.includes(summaryTitle) || !/Governor.s Recommendation/.test(aText))
    throw new Error(`${id.ebA} p${aPage}: not the "${summaryTitle}" (Governor's Recommendation)`);
  const summaryColumn = "Governor's Recommendation: Total";
  const rowLine = aText.split("\n").find((l) => y.ebA.revenueRow.test(l)) ?? "";
  const rowLabel = collapse(rowLine.replace(/[\s$]+[\d,()$\s-]+$/, ""));
  const revenue = printedFigure(ctx, {
    doc: id.ebA,
    page: aPage,
    pageLabel: ebFolio(ctx, id.ebA, aPage),
    table: `${summaryTitle}, Governor's Recommendation`,
    row: rowLabel,
    column: summaryColumn,
    match: y.ebA.revenueRow,
  });
  const totals: BudgetTotal[] = [
    {
      measure: "revenue",
      scope: "general_fund",
      basisKey: "dfm-gf-revenue-forecast",
      basis: DFM_REVENUE_BASIS,
      value: revenue,
    },
  ];
  const notes: string[] = [
    `Budgeted revenue estimate (${summaryTitle}): the row "${rowLabel}" of the Governor's General Fund budget summary (Executive Budget, Section A, PDF page ${aPage}).`,
  ];
  // A snapshot needs the Governor's spending, which only Section C prints as a statewide total.
  if (y.ebC.unreadable)
    return { snapshot: null, note: `No proposed snapshot: ${y.ebC.unreadable}` };
  if (!GOV_REC_READY(y.fy))
    return {
      snapshot: null,
      note: `No proposed snapshot yet: the Governor's recommended spending is printed in the Executive Budget's Section C, "Agency Summary by Fund" (column "FY ${y.fy} Gov Rec"), and is recorded, with the General Fund revenue estimate in Section A's ${summaryTitle} ($${revenue.amount.toLocaleString("en-US")}), once the column's stage alias is approved (docs/budgets-requests.md, Idaho).`,
    };
  const read = govRecTables(ctx, y);
  if (read.tables.length === 0)
    return { snapshot: null, note: `No proposed snapshot: ${read.notes.join(" ")}` };
  return {
    snapshot: {
      id: `fy${y.fy}-proposed`,
      fiscalYear: y.fy,
      stage: "proposed",
      stageLabel: "Governor's recommendation (Executive Budget)",
      role: "budget_year",
      columnLabel: govRecColumn(y.fy),
      totals: [...read.totals, ...totals],
      tables: read.tables,
      notes: [...read.notes, ...notes],
    },
    note: null,
  };
}

function govRecTables(
  ctx: PlaceContext,
  y: YearSpec,
): { tables: BudgetTable[]; totals: BudgetTotal[]; notes: string[] } {
  const doc = ids(y).ebC;
  const title = "Agency Summary by Fund";
  const column = govRecColumn(y.fy);
  const blocks = readAgencySummaryByFund(ctx, doc, y.ebC.first, y.ebC.last);
  const statewide = blocks.filter((b) => /^statewide totals$/i.test(b.name));
  const agencies = blocks.filter((b) => !/^statewide totals$/i.test(b.name));
  if (statewide.length !== 1 || !statewide[0])
    throw new Error(`${doc}: ${statewide.length} statewide blocks`);
  const sw = statewide[0];
  const header = ctx.pageText(doc, y.ebC.first);
  if (!new RegExp(`FY ${y.fy}[\\s\\S]*Gov Rec`).test(header))
    throw new Error(`${doc}: the last column is not "FY ${y.fy} Gov Rec"`);
  const cite = (r: PrintedRow, row: string): BudgetCite => ({
    doc,
    page: r.page,
    pageLabel: ebFolio(ctx, doc, r.page),
    table: title,
    row,
    column,
  });
  const at = (r: PrintedRow) => amountOf(r.figures[5] ?? "");
  const line = (printed: string, r: PrintedRow, rowLabel: string): BudgetLine | null => {
    const amount = at(r);
    if (amount === null || amount === 0) return null;
    const { name, key } = normalizeLabel(printed);
    return { key, name, original: printed, amount, receipt: cite(r, rowLabel) };
  };
  const allLines: BudgetLine[] = [];
  const gfLines: BudgetLine[] = [];
  /** Agencies whose fund lines do not add up to their Total line (a fund line not printed). */
  const incomplete: string[] = [];
  for (const b of agencies) {
    if (!b.total) throw new Error(`${doc}: ${b.name} has no Total line`);
    const fundsSum = b.funds.reduce((s, f) => s + (at(f) ?? 0), 0);
    const blockTotal = at(b.total) ?? 0;
    if (fundsSum !== blockTotal)
      incomplete.push(
        `${agencyName(b.name)} (fund lines ${fundsSum.toLocaleString("en-US")}, Total ${blockTotal.toLocaleString("en-US")})`,
      );
    const printed = agencyName(b.name);
    const t = line(printed, b.total, `${b.name}: Total`);
    if (t) allLines.push(t);
    const g = b.funds.find((f) => f.label === "General");
    const gl = g ? line(printed, g, `${b.name}: General`) : null;
    if (gl) gfLines.push(gl);
  }
  const fundLines: BudgetLine[] = [];
  for (const f of sw.funds) {
    const l = line(f.label, f, `${sw.name}: ${f.label}`);
    if (l) fundLines.push(l);
  }
  const swGeneral = sw.funds.find((f) => f.label === "General");
  if (!swGeneral) throw new Error(`${doc}: no statewide General line`);
  const gfAmount = at(swGeneral);
  if (gfAmount === null) throw new Error(`${doc}: statewide General prints a dash`);
  const gfTotal = { amount: gfAmount, receipt: cite(swGeneral, `${sw.name}: General`) };

  // The statewide Total line. FY 2022's is cut off where the PDF's column ends ("10,468,298,"),
  // so its all-funds total is the sum of the fund lines the report prints, with each one cited.
  let allTotal: BudgetTable["total"];
  const notes: string[] = [];
  let swTotal: number | null;
  try {
    swTotal = sw.total ? at(sw.total) : null;
  } catch (error) {
    if (!/cut off/.test(String(error))) throw error;
    swTotal = null;
  }
  if (sw.total && swTotal !== null) {
    allTotal = { amount: swTotal, receipt: cite(sw.total, `${sw.name}: Total`) };
  } else {
    const amount = fundLines.reduce((s, l) => s + l.amount, 0);
    allTotal = {
      amount,
      receipt: {
        doc,
        page: sw.funds[0]?.page ?? y.ebC.last,
        pageLabel: ebFolio(ctx, doc, sw.funds[0]?.page ?? y.ebC.last),
        table: title,
        row: `${sw.name}: Total`,
        column,
        derived: {
          method: `Governor's proposed all-funds total = the sum of the ${fundLines.length} statewide fund-type lines the report prints (${sw.funds.map((f) => f.label).join(", ")}); the statewide Total line is cut off in the PDF`,
          inputs: fundLines.map((l) => l.receipt),
        },
      },
    };
    notes.push(
      "The report's statewide Total line is cut off where the PDF's column ends, so the all-funds total is the sum of the statewide fund-type lines it prints.",
    );
  }
  const base = { scope: "all_funds" as const, basisKey: "dfm-gov-rec", precision: 1, title };
  const all: BudgetTable = {
    id: "all-funds-by-agency",
    measure: "spending",
    dimension: "department",
    total: allTotal,
    lines: allLines,
    ...base,
  };
  const byFund: BudgetTable = {
    id: "all-funds-by-fund-type",
    measure: "spending",
    dimension: "fund",
    total: allTotal,
    lines: fundLines,
    ...base,
  };
  const general: BudgetTable = {
    id: "general-fund-by-agency",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "dfm-gov-rec",
    precision: 1,
    title,
    total: gfTotal,
    lines: gfLines,
  };
  notes.push(
    `Spending: the Executive Budget's Section C, "${title}", column "FY ${y.fy} Gov Rec" (the Governor's recommendation), ${agencies.length} agencies.`,
  );
  // Every agency's fund lines must add up to its Total line. Where they do not (the FY 2025
  // edition: College and Universities prints no General line, and the Department of Agriculture's
  // lines add up to less than a third of its Total), the report cannot be trusted line by line,
  // and nothing from it is recorded.
  if (incomplete.length > 0)
    return {
      tables: [],
      totals: [],
      notes: [
        `The Executive Budget's Section C, "${title}", is not read for FY ${y.fy}: its fund lines do not add up to the agency's Total line for ${incomplete.length} agencies (${incomplete.join("; ")}).`,
      ],
    };
  return {
    tables: [all, general, byFund],
    totals: [totalOf(all, GOV_REC_BASIS), totalOf(general, GOV_REC_GF_BASIS)],
    notes,
  };
}

// ---------------------------------------------------------------------------------------------
// Cycles

function events(ctx: PlaceContext, y: YearSpec): BudgetEvent[] {
  const id = ids(y);
  const out: BudgetEvent[] = [];
  if (y.letter)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: y.letter.date,
        label: `Governor transmits the FY ${y.fy} Executive Budget to the Legislature`,
        status: "held",
        receipt: {
          doc: id.letter,
          page: 1,
          pageLabel: "page 1",
          table: "Governor's transmittal letter",
          row: null,
          column: null,
          quote: y.letter.quote,
        },
      }),
    );
  const sd = y.sineDie;
  if (sd?.adopted)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: sd.adopted.date,
        label: `Legislature adjourns sine die, having passed the FY ${y.fy} appropriation bills`,
        status: "held",
        receipt: {
          doc: id.sineDie,
          page: sd.page,
          pageLabel: `PDF page ${sd.page} (Introduction)`,
          table: "Introduction",
          row: null,
          column: null,
          quote: sd.adopted.quote,
        },
      }),
    );
  if (sd?.fyStart)
    out.push(
      quotedEvent(ctx, {
        kind: "fiscal_year_start",
        date: `${y.fy - 1}-07-01`,
        label: `Fiscal year ${y.fy} begins`,
        status: "held",
        receipt: {
          doc: id.sineDie,
          page: sd.page,
          pageLabel: `PDF page ${sd.page} (Introduction)`,
          table: "Introduction",
          row: null,
          column: null,
          quote: sd.fyStart,
        },
      }),
    );
  return out;
}

function cycle(ctx: PlaceContext, y: YearSpec): CycleDraft {
  const notes = [
    "Idaho budgets one fiscal year at a time; each agency's budget is its own appropriation bill. The adopted figures are the Legislative Services Office's Legislative Fiscal Report; the proposed figures are the Division of Financial Management's Executive Budget (the Governor's recommendation).",
  ];
  if (!y.letter)
    notes.push(
      `The Division of Financial Management posts no transmittal letter for the FY ${y.fy} Executive Budget, so the date the Governor presented it is not recorded.`,
    );
  if (!y.sineDie?.adopted)
    notes.push(
      "The 2021 session paused on May 12, 2021 and adjourned sine die on November 17, 2021 (LSO's 2021 Sine Die Report), long after the FY 2022 appropriation bills became law, so no adoption date is recorded.",
    );
  const proposed = proposedSnapshot(ctx, y);
  if (proposed.note) notes.push(proposed.note);
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [...(proposed.snapshot ? [proposed.snapshot] : []), lfrSnapshot(ctx, y)],
    notes,
  };
}

export const IDAHO: PlaceBudgetSpec = {
  placeId: "16",
  placeName: "Idaho",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(documentsOf),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The appropriations are the year's original appropriations; supplemental appropriations and rescissions made in the 2024 session for FY 2024 are not in them, and Census counts what was spent.",
          "Continuous appropriations outside the appropriation bills (for example the sales tax and other revenue the State distributes to local governments by statute, and dedicated funds limited only by their revenue) are in Census's spending and not in the appropriation table.",
          "Appropriated funds include transfers between the State's own funds and charges between agencies, which Census does not count again.",
          "Capital spent from bonds or from appropriations of earlier years is in Census's spending and not in the year's appropriations.",
          "Census general expenditure leaves out utilities, liquor stores and insurance trusts (the Public Employee Retirement System's benefits), whose appropriations or spending may be in the State's budget.",
          "Public school, college and university spending from local or own revenue the State does not appropriate is outside the table; Census counts higher education's own spending.",
        ],
      },
    ],
    unavailable: null,
  },
};
