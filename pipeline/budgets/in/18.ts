// Indiana (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is biennial: in January of an odd-numbered year the Governor's recommended budget is presented
// to the State Budget Committee (the "As Submitted" budget report), the General Assembly passes the
// budget bill (House Bill 1001) by the end of April, and the State Budget Agency (SBA) publishes
// the list of appropriations the session made ("As Passed"). Each fiscal year of the biennium is
// its own snapshot.
//
// Figures come from SBA's "Agency Summary" (www.in.gov/sba, Budget Data), which SBA prints in both
// editions of each biennium's budget, read by ./summary.ts:
// - Proposed: the As Submitted budget report's Agency Summary, the Governor's "Recommended Budget"
//   column for each fiscal year (2017: "Recommended").
// - Adopted: the As Passed list of appropriations' Agency Summary, the "Passed Budget" column.
// A snapshot's stage comes from the edition (editionStage), never from a column header; the
// column it reads must carry the edition's own word ("Recommended", "Passed").
// The summary prints, for each agency, its General Fund, dedicated, federal and local funds and
// their total, and grand totals of each. Each snapshot records all funds and General Fund by
// agency, all funds by fund type, and the all-funds and General Fund totals.
//
// Revenue: the General Fund revenue each edition's budget is built on, from SBA's General Fund
// Surplus Statement printed with it (read by ./surplus.ts): the "Current Year Revenues" block, whose
// first row is the official revenue forecast (the forecast presented to the State Budget Committee
// before the edition) and whose other rows add the hospital and quality assessment fees,
// unforecasted revenue and the revenue effects of the budget bill and other acts. It is recorded as
// "Budgeted revenue estimate (...)" under the lead's revenue ruling (docs/budgets-requests.md): the
// statement heads the budget years "Estimated FY 2026", so the column, named with its edition,
// needs the aliases in ./aliases.ts. The As Passed statement for 2025 is the one printed in SBA's
// Introduction to the list of appropriations; the others are SBA's separate statement files.
//
// Not recorded, and why:
// - Revenue by tax. SBA's Summary of State Revenues by Source and its forecast summary print
//   General Fund revenue by source, but only the surplus statement prints the revenue each
//   edition's budget is built on, in both editions.
// - Positions. Neither edition prints a count of budgeted positions or FTE.
// - SBA's "Detailed Budget Data" workbook (the Excel file of the as-passed budget) lists line items
//   with no agency or grand totals; agency figures from it would have to be added up here, so the
//   Agency Summary, which prints them, is read instead.
// - Legislative steps (committee reports, floor votes, final passage, signing). They are on
//   iga.in.gov, which serves the workspace only the shell of a JavaScript app, and whose API
//   (api.iga.in.gov) requires a key. The timeline has the Governor's presentation and the start of
//   the biennium.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  agencyAllFunds,
  amountAt,
  editionStage,
  FUND_ROWS,
  plainText,
  readAgencySummary,
  type AgencySummary,
  type Edition,
  type SummaryRow,
} from "./summary.ts";
import { millions, readSurplusRevenues, type SurplusRow } from "./surplus.ts";
import { itemAt } from "../../../shared/must.ts";

const SBA = "Indiana State Budget Agency";
const TERMS =
  "Public record of the State of Indiana, published by the Indiana State Budget Agency; no license stated, reused as a public record with attribution";
const DA = "https://www.in.gov/dA";

/** Renames that are spacing only: SBA prints one agency's name without spaces. */
const ALIASES: Readonly<Record<string, string>> = {
  IndianaDestinationDevelopmentCorporation: "Indiana Destination Development Corporation",
};

/**
 * Revenue rows SBA prints two ways. In a budget year's column the "Actual (Forecasted)" row is the
 * forecast (the actual applies to the statement's actual years only); the fees are printed singular
 * in 2017 and 2019.
 */
const REVENUE_ALIASES: Readonly<Record<string, string>> = {
  "Actual (Forecasted) Revenue": "Forecasted Revenue",
  "Actual/Forecasted Revenue": "Forecasted Revenue",
  "Hospital Assessment Fee (HAF)": "Hospital Assessment Fees (HAF)",
  "Quality Assessment Fee (QAF)": "Quality Assessment Fees (QAF)",
};

type Stage = BudgetSnapshot["stage"];

interface Edn {
  edition: Edition;
  doc: DocumentSpec;
  /** The printed column header of fiscal year `fy`. */
  header: (fy: number) => string;
}

interface Biennium {
  cycle: string;
  /** The General Assembly's session year, the first year of the biennium. */
  session: number;
  years: [number, number];
  submitted: Edn;
  passed: Edn;
  /**
   * Whether the agency rows add up to the grand totals. When false, the place file checks that
   * they still do not, records the fund-type table and totals only, and says why.
   */
  agencyTablesFoot: boolean;
  presentation: { doc: DocumentSpec; date: string; quote: string } | null;
  start: { doc: DocumentSpec; page: number; pageLabel: string; table: string };
  /** Each edition's General Fund Surplus Statement (the revenue block is read). */
  revenue: { submitted: Statement; passed: Statement };
  notes: { cycle: string[]; proposed: string[]; adopted: string[] };
}

interface Statement {
  doc: DocumentSpec;
  page: number;
  pageLabel: string;
}

// ---- documents ----

const range = (s: number) => `July 1, ${s} to June 30, ${s + 2}`;

function passedSummary(session: number, path: string): DocumentSpec {
  return {
    id: `sba-agency-summary-as-passed-${session}`,
    title: `List of Appropriations Made by the Regular Session of the ${session} Indiana General Assembly for the Biennium ${range(session)}: Agency Summary (As Passed)`,
    publisher: SBA,
    url: `${DA}/${path}?language_id=1`,
    format: "pdf",
    file: `agency-summary-as-passed-${session}.pdf`,
    coversYear: session + 1,
    terms: TERMS,
  };
}

function submittedSummary(session: number, path: string): DocumentSpec {
  return {
    id: `sba-agency-summary-as-submitted-${session}`,
    title: `State of Indiana Budget Report for the Biennium ${range(session)}: Agency Summary (As Submitted, the Governor's Recommended Budget)`,
    publisher: SBA,
    url: `${DA}/${path}?language_id=1`,
    format: "pdf",
    file: `agency-summary-as-submitted-${session}.pdf`,
    coversYear: session + 1,
    terms: TERMS,
  };
}

function presentationDoc(session: number, path: string, title: string): DocumentSpec {
  return {
    id: `sba-governor-budget-presentation-${session}`,
    title,
    publisher: SBA,
    url: `${DA}/${path}?language_id=1`,
    format: "pdf",
    file: `governor-budget-presentation-${session}.pdf`,
    coversYear: session + 1,
    terms: TERMS,
  };
}

function titlePage(session: number, path: string, what: string): DocumentSpec {
  return {
    id: `sba-list-of-appropriations-${what}-${session}`,
    title: `List of Appropriations Made by the Regular Session of the ${session} Indiana General Assembly for the Biennium ${range(session)}: ${what === "title" ? "Title Page" : "Introduction"}`,
    publisher: SBA,
    url: `${DA}/${path}?language_id=1`,
    format: "pdf",
    file: `list-of-appropriations-${what}-${session}.pdf`,
    coversYear: session + 1,
    terms: TERMS,
  };
}

function submittedSurplus(session: number, path: string): Statement {
  return {
    doc: {
      id: `sba-general-fund-surplus-statement-as-submitted-${session}`,
      title: `State of Indiana Budget Report for the Biennium ${range(session)}: General Fund Surplus Statement (As Submitted, the Governor's Recommended Budget)`,
      publisher: SBA,
      url: `${DA}/${path}?language_id=1`,
      format: "pdf",
      file: `general-fund-surplus-statement-as-submitted-${session}.pdf`,
      coversYear: session + 1,
      terms: TERMS,
    },
    page: 1,
    pageLabel: "the statement's one page",
  };
}

function passedSurplus(session: number, path: string): Statement {
  return {
    doc: {
      id: `sba-general-fund-surplus-statement-as-passed-${session}`,
      title: `List of Appropriations Made by the Regular Session of the ${session} Indiana General Assembly for the Biennium ${range(session)}: General Fund Surplus Statement (As Passed)`,
      publisher: SBA,
      url: `${DA}/${path}?language_id=1`,
      format: "pdf",
      file: `general-fund-surplus-statement-as-passed-${session}.pdf`,
      coversYear: session + 1,
      terms: TERMS,
    },
    page: 1,
    pageLabel: "the statement's one page",
  };
}

const INTRODUCTION_2025 = titlePage(2025, "d94ede5ed9/Introduction-2025.pdf", "introduction");

const recommended = (fy: number) => `Recommended Budget FY${String(fy).slice(2)}`;
const passed = (fy: number) => `Passed Budget FY${String(fy).slice(2)}`;

const BIENNIA: Biennium[] = [
  {
    cycle: "fy2026-2027",
    session: 2025,
    years: [2026, 2027],
    submitted: {
      edition: "As Submitted",
      doc: submittedSummary(2025, "8968954feb/Agency-Summary-FY26-FY27.pdf"),
      header: recommended,
    },
    passed: {
      edition: "As Passed",
      doc: passedSummary(2025, "c9e17ab0d2/23-Summary-By-Agency-As-Passed-2-2025.pdf"),
      header: passed,
    },
    agencyTablesFoot: true,
    presentation: {
      doc: presentationDoc(
        2025,
        "bc6211f63d/AS_2025_Budget-Presentation.pdf",
        "2025-2027 Biennial Budget: Governor's Proposed Budget, Fiscal Years 2026 and 2027, Presented to the State Budget Committee",
      ),
      date: "2025-01-16",
      quote: "Presented to the State Budget Committee January 16, 2025",
    },
    start: {
      doc: INTRODUCTION_2025,
      page: 2,
      pageLabel: "title page (PDF page 2)",
      table: "Title page",
    },
    revenue: {
      submitted: submittedSurplus(2025, "8c067df0ce/AS_2025_Surplus-Statement_FY26-27.pdf"),
      passed: {
        doc: INTRODUCTION_2025,
        page: 13,
        pageLabel: "PDF page 13 of the Introduction (General Fund Surplus Statement)",
      },
    },
    notes: {
      cycle: [
        'The figures are the appropriations as passed. The act lets the Governor and the Budget Agency add to some appropriations from the revenue of the fund they are made from ("augmentation allowed"), and SBA\'s letter on the 2025 appropriations says agencies face an additional 5% reserve on operating funds; neither is reflected here.',
      ],
      proposed: [],
      adopted: [],
    },
  },
  {
    cycle: "fy2024-2025",
    session: 2023,
    years: [2024, 2025],
    submitted: {
      edition: "As Submitted",
      doc: submittedSummary(2023, "fc201018e0/AS_2023_Summary-by-Agency-1-5-2023.pdf"),
      header: recommended,
    },
    passed: {
      edition: "As Passed",
      doc: passedSummary(2023, "8578eabefc/23-Summary-by-Agency-As-Passed-4.pdf"),
      header: passed,
    },
    agencyTablesFoot: false,
    presentation: {
      doc: presentationDoc(
        2023,
        "0996358398/AS_2023_FY24-25-Governor-Budget-Presentation.pdf",
        "2023-2025 Biennial Budget: Governor's Proposed Budget for Fiscal Years 2024 and 2025, State Budget Committee",
      ),
      date: "2023-01-05",
      quote: "Fiscal Years 2024 and 2025 January 5, 2023 State Budget Committee",
    },
    start: {
      doc: titlePage(2023, "b4fa41d0f8/0-TITLE_PAGE-1.pdf", "title"),
      page: 1,
      pageLabel: "title page",
      table: "Title page",
    },
    revenue: {
      submitted: submittedSurplus(2023, "6f9aa3a078/AS_2023_FY24-25-Surplus-Statement.pdf"),
      passed: passedSurplus(2023, "889435269a/3.1-General-Fund-Surplus-Statement.pdf"),
    },
    notes: { cycle: [], proposed: [], adopted: [] },
  },
  {
    cycle: "fy2022-2023",
    session: 2021,
    years: [2022, 2023],
    submitted: {
      edition: "As Submitted",
      doc: submittedSummary(2021, "da271a82ab/AS_2021_Summary-by-Agency.pdf"),
      header: recommended,
    },
    passed: {
      edition: "As Passed",
      doc: passedSummary(2021, "3f3ffb7dff/23-Summary-by-Agency-As-Passed.pdf"),
      header: passed,
    },
    agencyTablesFoot: true,
    presentation: {
      doc: presentationDoc(
        2021,
        "dfb8d5b91a/2021-23-Biennial-Budget-Presentation-FINAL-SBC-01.13.2021.pdf",
        "2021-23 Biennial Budget: Governor's Proposed Budget, Fiscal Years 2022 and 2023, State Budget Committee",
      ),
      date: "2021-01-13",
      quote: "Fiscal Years 2022 and 2023 January 13, 2021 State Budget Committee",
    },
    start: {
      doc: titlePage(2021, "75be9dface/0-TITLE_PAGE.pdf", "title"),
      page: 1,
      pageLabel: "title page",
      table: "Title page",
    },
    revenue: {
      submitted: submittedSurplus(
        2021,
        "f1d95740f2/AS_2021_FY22-23-General-Fund-Surplus-Statement.pdf",
      ),
      passed: passedSurplus(2021, "fbf10c6c8b/3-General-Fund-Surplus-Statement.pdf"),
    },
    notes: { cycle: [], proposed: [], adopted: [] },
  },
  {
    cycle: "fy2020-2021",
    session: 2019,
    years: [2020, 2021],
    submitted: {
      edition: "As Submitted",
      doc: submittedSummary(2019, "9319a489fe/AS_2019_Summary-by-Agency.pdf"),
      header: recommended,
    },
    passed: {
      edition: "As Passed",
      doc: passedSummary(2019, "5e687a66ee/AP_2019_B_1_2_1_Agency_Summary.pdf"),
      header: passed,
    },
    agencyTablesFoot: true,
    presentation: {
      doc: presentationDoc(
        2019,
        "58062d6120/AS_2019_FY2019-21-Biennial-Budget-Presentation-to-the-SBC.pdf",
        "2019-21 Biennial Budget: Governor's Proposed Budget, Fiscal Year 2020 and 2021, State Budget Committee",
      ),
      date: "2019-01-10",
      quote: "Fiscal Year 2020 and 2021 January 10, 2019 State Budget Committee",
    },
    start: {
      doc: titlePage(2019, "d53b6b423a/AP_2019_0_0_1_2_Title.pdf", "title"),
      page: 1,
      pageLabel: "title page",
      table: "Title page",
    },
    revenue: {
      submitted: submittedSurplus(
        2019,
        "c339aa8ce9/AS_2019_FY20-21-General-Fund-Surplus-Statement.pdf",
      ),
      passed: passedSurplus(2019, "db795b478b/AP_2019_1_1_1_4_Surplus_Statement.pdf"),
    },
    notes: { cycle: [], proposed: [], adopted: [] },
  },
  {
    cycle: "fy2018-2019",
    session: 2017,
    years: [2018, 2019],
    submitted: {
      edition: "As Submitted",
      doc: submittedSummary(2017, "d5ed298dd5/AS_2017_Budget_Summaries_Agency.pdf"),
      header: (fy) => `Recommended FY ${fy - 1}-${fy}`,
    },
    passed: {
      edition: "As Passed",
      doc: passedSummary(2017, "5c1d277336/AP_2017_B_1_2_1_Agency_Summary.pdf"),
      header: (fy) => `Passed Budget FY ${fy - 1}-${fy}`,
    },
    agencyTablesFoot: true,
    presentation: null,
    start: {
      doc: titlePage(2017, "f944de720e/AP_2017_0_0_1_2_Title.pdf", "title"),
      page: 1,
      pageLabel: "title page",
      table: "Title page",
    },
    revenue: {
      submitted: submittedSurplus(2017, "48ebebcc83/AS_2017_Annual_Surplus_Statement.pdf"),
      passed: passedSurplus(2017, "35510f9859/AP_2017_1_1_1_4_Surplus_Statement.pdf"),
    },
    notes: {
      cycle: [
        "The Governor's 2017 budget presentation to the State Budget Committee, as SBA posts it, prints no date, and the budget report's title page gives none, so the proposal's date is not recorded.",
      ],
      proposed: [
        'The 2017 budget report heads the agencies\' own requests "Requested" and the Governor\'s figures "Recommended"; the figures are the Recommended columns.',
      ],
      adopted: [],
    },
  },
];

// ---- tables ----

const BASIS_KEY = "in-sba-agency-summary";

const BASIS = {
  all: "Appropriations in the biennial budget as SBA's Agency Summary totals them: General Fund, dedicated funds, federal funds and local funds, operating and construction (capital) together. Appropriations made by other acts of the session, and later augmentations, are outside it.",
  general:
    "General Fund appropriations in the biennial budget as SBA's Agency Summary totals them, operating and construction together.",
};

const TITLE = {
  all: "Agency Summary: all funds by agency (agency totals)",
  general: "Agency Summary: General Fund by agency",
  fund: "Agency Summary: grand totals by fund type",
};

/** How a reader finds the page: the folio ("B-5"), the footer ("Page 3 of 20") or the PDF page. */
function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const text = plainText(ctx.pageText(doc, page));
  const folio = /^\s*(B-\d+)\s*$/m.exec(text);
  if (folio?.[1]) return `printed page ${folio[1]}`;
  const footer = /Page (\d+) of (\d+)\s*$/m.exec(text);
  if (footer?.[1] && footer[2]) return `Agency Summary page ${footer[1]} of ${footer[2]}`;
  return `PDF page ${page} of the Agency Summary`;
}

function cite(
  ctx: PlaceContext,
  doc: string,
  table: string,
  row: SummaryRow,
  rowLabel: string,
  column: string,
): BudgetCite {
  return {
    doc,
    page: row.page,
    pageLabel: pageLabel(ctx, doc, row.page),
    table,
    row: rowLabel,
    column,
  };
}

function grandRow(summary: AgencySummary, label: string): SummaryRow {
  const row = summary.grand.funds.find((f) => f.label === label);
  if (!row) throw new Error(`grand totals: no "${label}" row`);
  return row;
}

function agencyTables(
  ctx: PlaceContext,
  doc: string,
  summary: AgencySummary,
  column: number,
  header: string,
): { all: BudgetTable; general: BudgetTable } {
  const all: BudgetLine[] = [];
  const general: BudgetLine[] = [];
  for (const a of summary.agencies) {
    const { name, key } = normalizeLabel(a.name, ALIASES);
    const total = agencyAllFunds(a, column);
    if (total.amount !== 0)
      all.push({
        key,
        name,
        original: a.header,
        amount: total.amount,
        receipt: cite(ctx, doc, TITLE.all, total.row, `${a.header}: ${total.row.label}`, header),
      });
    const gf = a.funds.find((f) => f.label === "General Fund");
    const gfAmount = gf ? amountAt(gf, column) : 0;
    if (gf && gfAmount !== 0)
      general.push({
        key,
        name,
        original: a.header,
        amount: gfAmount,
        receipt: cite(ctx, doc, TITLE.general, gf, `${a.header}: ${gf.label}`, header),
      });
  }
  const grandTotal = summary.grand.total;
  const grandGeneral = grandRow(summary, "General Fund");
  const table = (
    id: string,
    scope: "all_funds" | "general_fund",
    title: string,
    lines: BudgetLine[],
    row: SummaryRow,
  ): BudgetTable => ({
    id,
    measure: "spending",
    scope,
    dimension: "department",
    basisKey: BASIS_KEY,
    precision: 1,
    title,
    total: {
      amount: amountAt(row, column),
      receipt: cite(ctx, doc, title, row, `${summary.grand.header}: ${row.label}`, header),
    },
    lines,
  });
  return {
    all: table("spending-all-funds-by-agency", "all_funds", TITLE.all, all, grandTotal),
    general: table(
      "spending-general-fund-by-agency",
      "general_fund",
      TITLE.general,
      general,
      grandGeneral,
    ),
  };
}

function fundTable(
  ctx: PlaceContext,
  doc: string,
  summary: AgencySummary,
  column: number,
  header: string,
): BudgetTable {
  const lines: BudgetLine[] = [];
  for (const label of FUND_ROWS) {
    const row = summary.grand.funds.find((f) => f.label === label);
    if (!row) continue;
    const amount = amountAt(row, column);
    if (amount === 0) continue;
    const { name, key } = normalizeLabel(label);
    lines.push({
      key,
      name,
      original: label,
      amount,
      receipt: cite(ctx, doc, TITLE.fund, row, `${summary.grand.header}: ${label}`, header),
    });
  }
  const total = summary.grand.total;
  return {
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY,
    precision: 1,
    title: TITLE.fund,
    total: {
      amount: amountAt(total, column),
      receipt: cite(ctx, doc, TITLE.fund, total, `${summary.grand.header}: ${total.label}`, header),
    },
    lines,
  };
}

// ---- revenue: the General Fund Surplus Statement ----

const REVENUE_BASIS_KEY = "in-sba-surplus-current-year-revenues";

const REVENUE_TITLE =
  "Budgeted revenue estimate (General Fund Surplus Statement: Current Year Revenues)";

const REVENUE_BASIS = (stage: Stage) =>
  `Budgeted revenue estimate: the General Fund's current-year revenue on which the ${stage === "proposed" ? "Governor's recommended budget" : "budget as passed"} is built, as SBA's General Fund Surplus Statement prints it ("Total Current Year Revenues", in millions to one decimal): the official revenue forecast plus the hospital and quality assessment fees, unforecasted revenue and the revenue effects of ${stage === "proposed" ? "the Governor's recommendations" : "the budget bill and other acts of the session"}. The beginning balance, reversions and transfers from reserves are not included. An estimate, not actual collections.`;

/** The edition's name in a revenue column, which decides its stage (see ./aliases.ts). */
const REVENUE_EDITION: Record<Edition, string> = {
  "As Submitted": "Governor's budget report, As Submitted",
  "As Passed": "List of Appropriations, As Passed",
};

function revenueTable(
  ctx: PlaceContext,
  e: Edn,
  statement: Statement,
  fy: number,
): { table: BudgetTable; total: BudgetTotal } {
  const doc = statement.doc.id;
  const text = ctx.pageText(doc, statement.page);
  // The page must be the edition's own statement: the Governor's says it is his recommended budget.
  if (/recommended budget/i.test(text) !== (e.edition === "As Submitted"))
    throw new Error(`${doc} p${statement.page}: not the ${e.edition} surplus statement`);
  const read = readSurplusRevenues(text);
  const found = read.columns.flatMap((c, i) => (c === `Estimated FY ${fy}` ? [i] : []));
  const col = found[0];
  if (found.length !== 1 || col === undefined)
    throw new Error(`${doc}: ${found.length} columns headed "Estimated FY ${fy}"`);
  const column = `${REVENUE_EDITION[e.edition]}: General Fund Surplus Statement, ${read.columns[col]}`;
  const cite = (r: SurplusRow): BudgetCite => ({
    doc,
    page: statement.page,
    pageLabel: statement.pageLabel,
    table: REVENUE_TITLE,
    row: r.printed,
    column,
  });
  const lines: BudgetLine[] = [];
  for (const r of read.rows) {
    const amount = millions(itemAt(r.figures, col));
    if (amount === 0) continue;
    const { name, key } = normalizeLabel(r.label, REVENUE_ALIASES);
    lines.push({ key, name, original: r.printed, amount, receipt: cite(r) });
  }
  const table: BudgetTable = {
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: REVENUE_BASIS_KEY,
    precision: 100_000,
    title: REVENUE_TITLE,
    total: { amount: millions(itemAt(read.total.figures, col)), receipt: cite(read.total) },
    lines,
  };
  const stage = editionStage(e.edition);
  return {
    table,
    total: {
      measure: "revenue",
      scope: "general_fund",
      basisKey: REVENUE_BASIS_KEY,
      basis: REVENUE_BASIS(stage),
      value: table.total,
    },
  };
}

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/**
 * For a biennium whose agency rows do not add up to the grand totals: confirm they still do not
 * (so the tables come back if SBA corrects the summary) and say by how much.
 */
function unfootedNote(summary: AgencySummary, column: number, header: string): string {
  const general = summary.agencies.reduce((acc, a) => {
    const gf = a.funds.find((f) => f.label === "General Fund");
    return acc + (gf ? amountAt(gf, column) : 0);
  }, 0);
  const all = summary.agencies.reduce((acc, a) => acc + agencyAllFunds(a, column).amount, 0);
  const printedGeneral = amountAt(grandRow(summary, "General Fund"), column);
  const printedAll = amountAt(summary.grand.total, column);
  if (general === printedGeneral && all === printedAll)
    throw new Error(`${header}: the agency rows now add up to the grand totals; record the tables`);
  return `Agencies are not recorded for this year: in the "${header}" column the summary's agency rows do not add up to its grand totals (General Fund rows ${dollars(general)} against a printed ${dollars(printedGeneral)}; agency totals ${dollars(all)} against ${dollars(printedAll)}), so the snapshot holds the grand totals by fund type only. The same gap is in both editions of this biennium's summary.`;
}

const COMMON_NOTES = (edition: Edition): string[] => [
  edition === "As Submitted"
    ? "Read from the Agency Summary of the Governor's budget report as submitted to the State Budget Committee (SBA's As Submitted budget): the Governor's recommended budget for the fiscal year, not the agencies' own submitted requests printed beside it."
    : "Read from the Agency Summary of SBA's list of appropriations made by the General Assembly (SBA's As Passed budget), the fiscal year's Passed Budget column.",
  "An agency's all-funds figure is its printed total row, or, where it has one fund type (or its other fund rows print 0), its one fund row.",
  `Revenue is the budgeted revenue estimate of the General Fund in SBA's General Fund Surplus Statement ${edition === "As Submitted" ? "of the Governor's recommended budget" : "of the budget as passed"} (the statement heads the year "Estimated"): the revenue forecast the budget is built on, with the fees, unforecasted revenue and law changes the statement adds. It is a plan, not what was collected.`,
  "Not recorded: positions (no count of budgeted positions or FTE is printed).",
];

function column(summary: AgencySummary, header: string, doc: string): number {
  const found = summary.columns.flatMap((h, i) => (h === header ? [i] : []));
  if (found.length !== 1 || found[0] === undefined)
    throw new Error(
      `${doc}: ${found.length} columns headed "${header}" (${summary.columns.join("; ")})`,
    );
  return found[0];
}

function snapshot(ctx: PlaceContext, b: Biennium, e: Edn, i: 0 | 1): BudgetSnapshot {
  const doc = e.doc.id;
  const stage: Stage = editionStage(e.edition);
  const word = stage === "proposed" ? "Recommended" : "Passed";
  const fy = b.years[i];
  const header = e.header(fy);
  if (!header.startsWith(word))
    throw new Error(`${doc}: column "${header}" does not carry the ${e.edition} edition's word`);
  const pages = ctx.doc(doc).document.pages ?? 0;
  const summary = readAgencySummary(
    (p) => ctx.pageText(doc, p),
    [1, pages],
    stage === "proposed" ? 7 : 2,
  );
  const col = column(summary, header, doc);
  const fund = fundTable(ctx, doc, summary, col, header);
  const generalRow = grandRow(summary, "General Fund");
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS_KEY,
      basis: BASIS.all,
      value: fund.total,
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS_KEY,
      basis: BASIS.general,
      value: {
        amount: amountAt(generalRow, col),
        receipt: cite(
          ctx,
          doc,
          TITLE.general,
          generalRow,
          `${summary.grand.header}: ${generalRow.label}`,
          header,
        ),
      },
    },
  ];
  const notes = [
    ...COMMON_NOTES(e.edition),
    ...(stage === "proposed" ? b.notes.proposed : b.notes.adopted),
  ];
  const tables: BudgetTable[] = [];
  if (b.agencyTablesFoot) {
    const { all, general } = agencyTables(ctx, doc, summary, col, header);
    tables.push(all, general);
  } else notes.push(unfootedNote(summary, col, header));
  tables.push(fund);
  const revenue = revenueTable(
    ctx,
    e,
    stage === "proposed" ? b.revenue.submitted : b.revenue.passed,
    fy,
  );
  tables.push(revenue.table);
  totals.push(revenue.total);
  const session = `the ${b.session} session`;
  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel:
      stage === "proposed"
        ? `Governor's recommended budget (As Submitted, ${b.session})`
        : `Appropriations as passed by ${session} (As Passed)`,
    role: "biennium_year",
    // The column as printed, with the edition it is read from, which decides the stage.
    columnLabel:
      stage === "proposed"
        ? `Governor's budget report, As Submitted: ${header}`
        : `List of Appropriations, As Passed: ${header}`,
    totals,
    tables,
    notes,
  };
}

function events(ctx: PlaceContext, b: Biennium): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  if (b.presentation)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: b.presentation.date,
        label: "The Governor's proposed budget is presented to the State Budget Committee",
        status: "held",
        receipt: {
          doc: b.presentation.doc.id,
          page: 1,
          pageLabel: "slide 1",
          table: "Title slide",
          row: null,
          column: null,
          quote: b.presentation.quote,
        },
      }),
    );
  const [first] = b.years;
  out.push(
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${b.session}-07-01`,
      label: `The biennium's appropriations begin: fiscal year ${first} starts July 1, ${b.session}`,
      status: "held",
      receipt: {
        doc: b.start.doc.id,
        page: b.start.page,
        pageLabel: b.start.pageLabel,
        table: b.start.table,
        row: null,
        column: null,
        quote: `FOR THE BIENNIUM JULY 1, ${b.session} TO JUNE 30, ${b.session + 2}`,
      },
    }),
  );
  return out;
}

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const [first, second] = b.years;
  return {
    cycle: b.cycle,
    cycleLabel: `Fiscal years ${first} and ${second} (July 1, ${first - 1} to June 30, ${second})`,
    cadence: "biennial",
    events: events(ctx, b),
    snapshots: [
      snapshot(ctx, b, b.submitted, 0),
      snapshot(ctx, b, b.passed, 0),
      snapshot(ctx, b, b.submitted, 1),
      snapshot(ctx, b, b.passed, 1),
    ],
    notes: [
      "Each fiscal year of the biennium is its own snapshot, read from its own column of the Agency Summary; the two years are never added together.",
      "The dates of the General Assembly's votes and the Governor's signature are not recorded: they are published on iga.in.gov, which the pipeline cannot read (it serves only a JavaScript application, and its data API requires a key).",
      ...b.notes.cycle,
    ],
  };
}

export const INDIANA: PlaceBudgetSpec = {
  placeId: "18",
  placeName: "Indiana",
  fiscalYearStartMonth: 7,
  documents: [
    ...new Map(
      BIENNIA.flatMap((b) => [
        b.submitted.doc,
        b.passed.doc,
        ...(b.presentation ? [b.presentation.doc] : []),
        b.start.doc,
        b.revenue.submitted.doc,
        b.revenue.passed.doc,
      ]).map((d) => [d.id, d]),
    ).values(),
  ],
  // pdfplumber reads some rows of three statements with each figure's first digit set apart
  // ("Hospital Assessment Fees (HAF) 295.2 297.0 3 01.5 3 06.0"); pdftotext -raw prints them whole.
  secondReadingAlternates: [
    {
      doc: "sba-general-fund-surplus-statement-as-submitted-2025",
      table: REVENUE_TITLE,
      method: "pdftotext-raw",
      reason:
        'pdfplumber sets the first digit of two figures of the 2025 Governor\'s statement\'s "Hospital Assessment Fees (HAF)" row apart ("3 01.5", "3 06.0"); the pdftotext -raw re-read of the row prints them whole.',
    },
    {
      doc: "sba-general-fund-surplus-statement-as-submitted-2017",
      table: REVENUE_TITLE,
      method: "pdftotext-raw",
      reason:
        'pdfplumber sets the first digit of each figure of the 2017 Governor\'s statement\'s "Hospital Assessment Fee (HAF)" row apart ("1 60.0"); the pdftotext -raw re-read of the row prints them whole.',
    },
    {
      doc: "sba-general-fund-surplus-statement-as-submitted-2021",
      table: REVENUE_TITLE,
      method: "pdftotext-raw",
      reason:
        'pdfplumber sets the first digit of each figure of the 2021 Governor\'s statement\'s "Hospital Assessment Fees (HAF)" row apart ("2 20.0"); the pdftotext -raw re-read of the row prints them whole.',
    },
    {
      doc: "sba-general-fund-surplus-statement-as-passed-2021",
      table: REVENUE_TITLE,
      method: "pdftotext-raw",
      reason:
        'pdfplumber sets the first digit of each figure of the 2021 As Passed statement\'s "Quality Assessment Fees (QAF)" and "Miscellaneous Unforecasted Revenue" rows apart ("4 3.9", "1 5.4"); the pdftotext -raw re-read of the rows prints them whole.',
    },
  ],
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were passed in the 2023 session; Census counts what was spent in fiscal 2024.",
          "The state universities: the budget appropriates the State's operating support to them; Census counts the universities' own spending, from tuition and their other income, as state government spending.",
          'Appropriations made outside the biennial budget (by other acts of the session and later sessions) and additions under "augmentation allowed" are not in the Agency Summary; Census counts what was actually spent, and not every appropriation is spent.',
          "Money one fund pays another can be appropriated in both funds; Census counts each dollar once.",
        ],
      },
    ],
    unavailable: null,
  },
};
