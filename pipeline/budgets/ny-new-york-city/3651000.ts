// New York City (city government, placeId 3651000). Fiscal year July 1 to June 30, named for the
// year it ends: FY 2027 is July 1, 2026 to June 30, 2027. Under the City Charter the Mayor submits a
// Preliminary Budget (January; February in a new Mayor's first year), the Council's committees hold
// hearings on it and the Council publishes its response, the Mayor submits the Executive Budget
// (late April; May in some years), the committees hold a second round of hearings, and the Council
// adopts the budget in June. The Preliminary and Executive Budgets are both the Mayor's proposals;
// the Adopted Budget is what the Council adopted.
//
// Figures come from the Office of Management and Budget's (OMB) datasets on NYC Open Data
// (data.cityofnewyork.us, Socrata), which OMB updates after each of the three editions: the
// Expense Budget (mwzb-yiwb, agency by object code, with positions), Expense Budget Funding - All
// Source (39g5-gbp3, by funding source) and Revenue Budget & Financial Plan (ugzk-a6x4). Each row
// carries its edition's publication date, so each snapshot reads one edition's rows, and its stage
// comes from the edition (editionStage in ./socrata.ts), never from a column header. The rows print
// no totals: each table is a grouped sum and each total a plain sum, both computed by NYC Open Data
// (./socrata.ts). OMB's own site (www.nyc.gov/site/omb) answers this workspace with HTTP 403, so
// its PDF books are not read; dates come from the Council's budget reports
// (council.nyc.gov/budget), the Council's press releases and the Comptroller's statements.
//
// Not recorded, and why:
// - Spending by object class: seven rows of the FY 2027 Adopted edition (Department of Education,
//   object code 737, "DUE PROCESS CASES", $1,405,741,419) carry no object class, so a table by
//   object class would need a label the data does not print. Spending is split by personal services
//   and other than personal services instead, which every row carries.
// - The Capital Budget (46m8-77gv) appropriates for projects over several years; it is a different
//   basis and is left for later.
// - Part-time and seasonal full-time equivalents: the Expense Budget dataset counts only full-time
//   positions (see POSITIONS_BASIS).
import type { BudgetEvent, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  editionStage,
  socrataColumns,
  socrataSum,
  socrataTable,
  socrataUrl,
  type ColumnLine,
  type Edition,
  type SocrataCite,
  type SocrataQuery,
} from "./socrata.ts";
import { recordEntry } from "../../../shared/must.ts";

const OMB = "New York City Office of Management and Budget (NYC Open Data)";
const COUNCIL = "New York City Council";
const COMPTROLLER = "Office of the New York City Comptroller";
const DATA_TERMS =
  "Open data published by the City of New York on NYC Open Data, under the NYC Open Data Terms of Use; reused with attribution";
const PAGE_TERMS = "Public record published by the City of New York; reused with attribution";

/** One OMB edition: the publication date its rows carry in each dataset. */
interface EditionSpec {
  fiscalYear: number;
  edition: Edition;
  /** publication_date in the Expense Budget datasets ("20260630"). */
  expenseDate: string;
  /** publication_date in the Revenue Budget dataset ("2026 06 30"; its own spelling). */
  revenueDate: string;
}

const ed = (
  fiscalYear: number,
  edition: Edition,
  expenseDate: string,
  revenueDate: string,
): EditionSpec => ({ fiscalYear, edition, expenseDate, revenueDate });

/**
 * The editions read, with the publication dates NYC Open Data gives them. Each date matches the
 * edition's release in the Council's or Comptroller's sources (the events below), apart from the
 * Revenue Budget dataset's FY 2025 Adopted edition, which it dates July 2, 2024.
 */
export const EDITION_SPECS: EditionSpec[] = [
  ed(2027, "Preliminary", "20260217", "2026 02 17"),
  ed(2027, "Executive", "20260512", "2026 05 12"),
  ed(2027, "Adopted", "20260630", "2026 06 30"),
  ed(2026, "Preliminary", "20250116", "2025 01 16"),
  ed(2026, "Executive", "20250501", "2025 05 01"),
  ed(2026, "Adopted", "20250630", "2025 06 30"),
  ed(2025, "Preliminary", "20240116", "2024 01 16"),
  ed(2025, "Executive", "20240424", "2024 04 24"),
  ed(2025, "Adopted", "20240630", "2024 07 02"),
  ed(2024, "Preliminary", "20230112", "2023 01 12"),
  ed(2024, "Executive", "20230426", "2023 04 26"),
  ed(2024, "Adopted", "20230630", "2023 06 30"),
  ed(2023, "Preliminary", "20220216", "2022 02 16"),
  ed(2023, "Executive", "20220426", "2022 04 26"),
  ed(2023, "Adopted", "20220614", "2022 06 14"),
  ed(2022, "Preliminary", "20210114", "2021 01 14"),
  ed(2022, "Executive", "20210426", "2021 04 26"),
  ed(2022, "Adopted", "20210630", "2021 06 30"),
];

/** How a title or column label names the edition; proposals say so in words the checks read. */
const EDITION_NAME: Record<Edition, string> = {
  Preliminary: "Preliminary Budget (proposed)",
  Executive: "Executive Budget (proposed)",
  Adopted: "Adopted Budget",
};

const STAGE_LABEL: Record<Edition, string> = {
  Preliminary: "Preliminary Budget",
  Executive: "Executive Budget",
  Adopted: "Adopted Budget",
};

interface Dataset {
  id: string;
  /** The dataset's name on NYC Open Data. */
  name: string;
}

const EXPENSE: Dataset = { id: "mwzb-yiwb", name: "Expense Budget" };
const FUNDING: Dataset = { id: "39g5-gbp3", name: "Expense Budget Funding - All Source" };
const REVENUE: Dataset = {
  id: "ugzk-a6x4",
  name: "Revenue Budget & Financial Plan -- Exec\\Adpt\\Prel",
};

const FUNDING_LINES: readonly ColumnLine[] = [
  { alias: "city", label: "City Funds", column: "City Funds Financial Plan Amount" },
  { alias: "federal", label: "Federal Funds", column: "Federal Funds Financial Plan Amount" },
  // NYC Open Data names this column with two spaces.
  { alias: "state", label: "State Funds", column: "State  Funds Financial Plan Amount" },
  {
    alias: "other_categorical",
    label: "Other Categorical Funds",
    column: "Other Categorical Funds Financial Plan Amount",
  },
  {
    alias: "inter_fund",
    label: "Inter-Fund Agreement Funds",
    column: "Inter-Fund Agreement Funds Financial Plan Amount",
  },
  {
    alias: "intra_city",
    label: "Intra-City Sales Funds",
    column: "Intra-City Sales Funds Financial Plan Amount",
  },
  {
    alias: "community_development",
    label: "Community Development Funds",
    column: "Community Development Funds Financial Plan Amount",
  },
];

const FUNDING_FIELDS: Record<string, string> = {
  city: "city_funds_financial_plan_amount",
  federal: "federal_funds_financial_plan_amount",
  state: "state_funds_financial_plan_amount",
  other_categorical: "other_categorical_funds_financial_plan_amount",
  inter_fund: "inter_fund_agreement_funds_financial_plan_amount",
  intra_city: "intra_city_sales_funds_financial_plan_amount",
  community_development: "community_development_funds_financial_plan_amount",
};

/** One query document per edition. */
interface QuerySpec {
  dataset: Dataset;
  /** What the query reads, for titles and page labels. */
  label: string;
  /** The summed column's name on NYC Open Data (for a one-column query). */
  column: string;
  build: (e: EditionSpec) => SocrataQuery;
}

const expenseWhere = (e: EditionSpec) =>
  `publication_date='${e.expenseDate}' AND fiscal_year='${e.fiscalYear}'`;
// The revenue dataset's rows name the edition's current year (yr1_fy); the budget year is year 2.
const revenueWhere = (e: EditionSpec) =>
  `publication_date='${e.revenueDate}' AND yr1_fy='${e.fiscalYear - 1}'`;

const AMOUNT = [["amount", "financial_plan_amount"]] as const;
const POSITIONS = [["positions", "financial_plan_position"]] as const;
const REVENUE_Y2 = [["amount", "year_2_revenue_amount"]] as const;

const QUERIES = {
  expenseByAgency: {
    dataset: EXPENSE,
    label: "sum of Financial Plan Amount by Agency Name",
    column: "Financial Plan Amount",
    build: (e) => ({
      dataset: EXPENSE.id,
      sums: AMOUNT,
      group: "agency_name",
      where: expenseWhere(e),
    }),
  },
  expenseByPsOtps: {
    dataset: EXPENSE,
    label: "sum of Financial Plan Amount by Personal Service/Other Than Personal Service Indicator",
    column: "Financial Plan Amount",
    build: (e) => ({
      dataset: EXPENSE.id,
      sums: AMOUNT,
      group: "personal_service_other_than_personal_service_indicator",
      where: expenseWhere(e),
    }),
  },
  expenseTotal: {
    dataset: EXPENSE,
    label: "sum of Financial Plan Amount, all rows",
    column: "Financial Plan Amount",
    build: (e) => ({ dataset: EXPENSE.id, sums: AMOUNT, where: expenseWhere(e) }),
  },
  positionsByAgency: {
    dataset: EXPENSE,
    label: "sum of Financial Plan Position by Agency Name",
    column: "Financial Plan Position",
    build: (e) => ({
      dataset: EXPENSE.id,
      sums: POSITIONS,
      group: "agency_name",
      where: expenseWhere(e),
    }),
  },
  positionsTotal: {
    dataset: EXPENSE,
    label: "sum of Financial Plan Position, all rows",
    column: "Financial Plan Position",
    build: (e) => ({ dataset: EXPENSE.id, sums: POSITIONS, where: expenseWhere(e) }),
  },
  funding: {
    dataset: FUNDING,
    label: "sums of the Financial Plan Amount columns, all rows",
    column: "Total Financial Plan Amount",
    build: (e) => ({
      dataset: FUNDING.id,
      sums: [
        ["total", "total_financial_plan_amount"],
        ...FUNDING_LINES.map((l) => [l.alias, recordEntry(FUNDING_FIELDS, l.alias)] as const),
      ],
      where: expenseWhere(e),
    }),
  },
  revenueByGroup: {
    dataset: REVENUE,
    label: "sum of Year 2 Revenue Amount by FPS Group Name",
    column: "Year 2 Revenue Amount",
    build: (e) => ({
      dataset: REVENUE.id,
      sums: REVENUE_Y2,
      group: "fps_group_name",
      where: revenueWhere(e),
    }),
  },
  revenueBySource: {
    dataset: REVENUE,
    label: "sum of Year 2 Revenue Amount by Fundind Source Name",
    column: "Year 2 Revenue Amount",
    build: (e) => ({
      dataset: REVENUE.id,
      sums: REVENUE_Y2,
      group: "fundind_source_name",
      where: revenueWhere(e),
    }),
  },
  revenueTotal: {
    dataset: REVENUE,
    label: "sum of Year 2 Revenue Amount, all rows",
    column: "Year 2 Revenue Amount",
    build: (e) => ({ dataset: REVENUE.id, sums: REVENUE_Y2, where: revenueWhere(e) }),
  },
} satisfies Record<string, QuerySpec>;
type QueryKey = keyof typeof QUERIES;

const snapshotId = (e: EditionSpec) => `fy${e.fiscalYear}-${e.edition.toLowerCase()}`;

const docId = (e: EditionSpec, q: QueryKey) =>
  `${snapshotId(e)}-${q.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

const publication = (e: EditionSpec, q: QueryKey) =>
  QUERIES[q].dataset === REVENUE ? e.revenueDate : e.expenseDate;

/** "Expense Budget (NYC Open Data mwzb-yiwb), Fiscal 2027 Adopted Budget edition, publication date 20260630" */
function editionTitle(e: EditionSpec, q: QueryKey): string {
  const d = QUERIES[q].dataset;
  return `${d.name} (NYC Open Data ${d.id}), Fiscal ${e.fiscalYear} ${EDITION_NAME[e.edition]} edition, publication date ${publication(e, q)}`;
}

function editionDocuments(e: EditionSpec): DocumentSpec[] {
  return (Object.keys(QUERIES) as QueryKey[]).map((q) => ({
    id: docId(e, q),
    title: `${editionTitle(e, q)}: ${QUERIES[q].label} (NYC Open Data query)`,
    publisher: OMB,
    url: socrataUrl(QUERIES[q].build(e)),
    format: "json",
    file: `${docId(e, q)}.json`,
    coversYear: e.fiscalYear,
    terms: DATA_TERMS,
  }));
}

const council = (id: string, title: string, path: string, coversYear: number): DocumentSpec => ({
  id,
  title,
  publisher: COUNCIL,
  url: `https://council.nyc.gov/${path}`,
  format: path.endsWith(".pdf") ? "pdf" : "html",
  file: `${id}.${path.endsWith(".pdf") ? "pdf" : "html"}`,
  coversYear,
  terms: PAGE_TERMS,
});

const comptroller = (
  id: string,
  title: string,
  path: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher: COMPTROLLER,
  url: `https://comptroller.nyc.gov/newsroom/${path}/`,
  format: "html",
  file: `${id}.html`,
  coversYear,
  terms: PAGE_TERMS,
});

const UPLOADS = "budget/wp-content/uploads/sites/54";

const PAGES: DocumentSpec[] = [
  // Council budget reports (Finance Division)
  council(
    "council-fy2027-preliminary-response",
    "New York City Council, Fiscal Year 2027 Preliminary Budget Response (April 1, 2026)",
    `${UPLOADS}/2026/04/Fiscal-Year-2027-Preliminary-Budget-Response-2.pdf`,
    2027,
  ),
  council(
    "council-fy2026-preliminary-response",
    "New York City Council, Fiscal 2026 Preliminary Budget Response",
    `${UPLOADS}/2025/04/Fiscal-2026-Preliminary-Budget-Response-8.pdf`,
    2026,
  ),
  council(
    "council-fy2025-preliminary-response",
    "New York City Council, Fiscal 2025 Preliminary Budget Response",
    `${UPLOADS}/2024/06/Fiscal-2025-Preliminary-Budget-Response.pdf`,
    2025,
  ),
  council(
    "council-fy2024-preliminary-response",
    "New York City Council, Fiscal Year 2024 Preliminary Budget Response",
    `${UPLOADS}/2023/04/Fiscal-2024-Preliminary-Budget-Response-Final-1.pdf`,
    2024,
  ),
  council(
    "council-fy2024-executive-overview",
    "New York City Council Finance Division, Fiscal 2024 Executive Financial Plan Overview",
    `${UPLOADS}/2023/05/FY24-Executive-Financial-Plan-Overview-1.pdf`,
    2024,
  ),
  council(
    "council-fy2023-preliminary-response",
    "New York City Council, Fiscal 2023 Preliminary Budget Response",
    `${UPLOADS}/2022/04/Fiscal-2023-Preliminary-Budget-Response-1-3.pdf`,
    2023,
  ),
  council(
    "council-fy2023-executive-report",
    "New York City Council Finance Division, Fiscal 2023 Executive Plan Report",
    `${UPLOADS}/2022/05/FY23-Exec-Plan-Report.pdf`,
    2023,
  ),
  council(
    "council-fy2022-preliminary-response",
    "New York City Council, Fiscal 2022 Preliminary Budget Response",
    `${UPLOADS}/2021/04/Fiscal-2022-Preliminary-Budget-Response-1.pdf`,
    2022,
  ),
  // Council press releases
  council(
    "council-press-2026-06-30-adopted",
    "New York City Council Adopts Fiscal Year 2027 Budget (press release, June 30, 2026)",
    "press/2026/06/30/3166/",
    2027,
  ),
  council(
    "council-press-2025-06-30-adopted",
    "New York City Council Votes to Adopt the Fiscal Year 2026 Budget (press release, June 30, 2025)",
    "press/2025/06/30/2916/",
    2026,
  ),
  council(
    "council-press-2025-05-30-hearing",
    "Speaker Adrienne Adams Delivers Opening Remarks at the Council's Final Fiscal Year 2026 Executive Budget Hearing (press release, May 30, 2025)",
    "press/2025/05/30/2891/",
    2026,
  ),
  council(
    "council-press-2025-05-01-executive",
    "Joint Statement from Speaker Adrienne Adams and Finance Chair Justin Brannan on the Mayor's Fiscal Year 2026 Executive Budget (May 1, 2025)",
    "press/2025/05/01/2858/",
    2026,
  ),
  council(
    "council-press-2024-06-30-adopted",
    "New York City Council Adopts the Fiscal Year 2025 Budget (press release, June 30, 2024)",
    "press/2024/06/30/2639/",
    2025,
  ),
  council(
    "council-press-2024-05-22-hearing",
    "NYC Council Calls for Budget Restorations and Investments ... at Final Executive Budget Hearing (press release, May 22, 2024)",
    "press/2024/05/22/2620/",
    2025,
  ),
  council(
    "council-press-2024-04-24-executive",
    "Joint Statement from Speaker Adrienne Adams and Finance Chair Justin Brannan on the Mayor's Fiscal Year 2025 Executive Budget (April 24, 2024)",
    "press/2024/04/24/2596/",
    2025,
  ),
  council(
    "council-press-2023-06-30-adopted",
    "New York City Council Votes to Adopt the Fiscal Year 2024 Budget (press release, June 30, 2023)",
    "press/2023/06/30/2440/",
    2024,
  ),
  council(
    "council-press-2022-06-14-adopted",
    "New York City Council Votes to Adopt the FY 2023 Budget (press release, June 14, 2022)",
    "press/2022/06/14/2197/",
    2023,
  ),
  council(
    "council-press-2021-06-30-agreement",
    "Speaker Corey Johnson ... and Mayor Bill de Blasio Announce Agreement on FY 2022 Budget (press release, June 30, 2021)",
    "press/2021/06/30/2096/",
    2022,
  ),
  // Comptroller's statements
  comptroller(
    "comptroller-2026-05-12-executive",
    "New York City Comptroller Mark Levine Statement on FY2027 Executive Budget Proposal (May 12, 2026)",
    "press-releases/new-york-city-comptroller-mark-levine-statement-on-fy2027-executive-budget-proposal",
    2027,
  ),
  comptroller(
    "comptroller-2021-04-26-executive",
    "Statement from New York City Comptroller Scott M. Stringer on the FY 2022 Executive Budget (April 26, 2021)",
    "statement-from-new-york-city-comptroller-scott-m-stringer-on-the-fy-2022-executive-budget",
    2022,
  ),
];

const DOCUMENTS: DocumentSpec[] = [...EDITION_SPECS.flatMap(editionDocuments), ...PAGES];

const SPENDING_KEY = "nyc-expense-budget";
const REVENUE_KEY = "nyc-revenue-budget";
const POSITIONS_KEY = "nyc-full-time-positions";

const ALL_FUNDS_BASIS =
  "The City's Expense Budget as OMB publishes it on NYC Open Data (Expense Budget dataset, the Financial Plan Amount of the budget year's rows in this edition): every agency and every funding source (City funds; State, federal and other categorical grants; inter-fund agreements; intra-City sales). Intra-City purchases, one agency's payment to another, count once in the buying agency and again in the selling one. The Capital Budget is separate and not included. A budget is a plan, not spending.";
const GENERAL_FUND_BASIS =
  'The General Fund. The City adopts its annual expense budget for the General Fund ("Annual expense budget appropriations ... are adopted for the General Fund", Comptroller\'s Annual Comprehensive Financial Report, Notes to the Financial Statements, "Budgets and Financial Plans"), so this is the same figure as all funds: the whole Expense Budget, every funding source, intra-City purchases included. City funds, the part paid from the City\'s own revenue, are one line of the funding-source table.';
const REVENUE_BASIS =
  "Revenue budgeted for the budget year in this edition (Revenue Budget & Financial Plan dataset, Year 2 Revenue Amount: the year after the edition's current year): taxes, miscellaneous revenue, State, federal and other categorical grants, inter-fund agreements and intra-City revenue, as OMB lists them.";
const POSITIONS_BASIS =
  "Budgeted full-time positions (Expense Budget dataset, the Financial Plan Position of the budget year's rows in this edition), each one full-time equivalent. The dataset counts only full-time positions: part-time and seasonal full-time equivalents are not in it, so the count is below OMB's full headcount (for the Fiscal 2027 Executive Budget, the Council's Executive Plan fact sheet gives 332,983 budgeted headcount, 25,812 of them full-time equivalents; this dataset's count is 307,171).";

const PS_OTPS: Readonly<Record<string, string>> = {
  P: "Personal Services",
  O: "Other Than Personal Services",
};

const COMMON_NOTES = [
  "Read from OMB's budget datasets on NYC Open Data. The datasets print no totals: each table's lines are a grouped sum and its total a plain sum over the same rows, both computed by NYC Open Data; each query's URL is the receipt.",
  "Each snapshot reads one edition's rows, chosen by the publication date NYC Open Data gives them; the stage comes from the edition (Preliminary and Executive are the Mayor's proposals, Adopted is the Council's adoption), not from a column header.",
  'Agency names are as OMB prints them in capitals ("POLICE DEPARTMENT"), title-cased; "Personal Service/Other Than Personal Service Indicator" values P and O are spelled out as Personal Services and Other Than Personal Services.',
  "Negative lines are OMB's: citywide savings, the prior-year payables offset and the reserve for disallowance of categorical grants are budgeted below zero.",
];

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2027-adopted": [
    "In this edition the Revenue Budget's total ($128,025,895,111) is $400,000,000 below the Expense Budget's ($128,425,895,111); in every other edition read here the two are equal. The Council's announcement of the adopted budget gives $125.8 billion, which leaves out intra-City purchases ($2,184,299,067 in this edition) and matches the revenue total less them.",
  ],
  "fy2027-executive": [
    'This edition budgets "PRIOR YEAR PAYABLES" at -$400,000,000 as an agency line.',
  ],
  "fy2024-adopted": [
    "Against Census: this all-funds total is 0.80 times Census general expenditure of the City for fiscal 2024 (census-crosscheck.json). Census counts spending, including capital outlay and the public hospitals, which the expense budget holds only as the City's payments; the budget counts intra-City purchases twice.",
  ],
};

function snapshot(ctx: PlaceContext, e: EditionSpec): BudgetSnapshot {
  const sid = snapshotId(e);
  const stage = editionStage(e.edition);
  const cite = (q: QueryKey, alias: string, row: string | null = null): SocrataCite => ({
    doc: docId(e, q),
    pageLabel: `NYC Open Data query: ${QUERIES[q].label}, where ${recordEntry(QUERIES, q).build(e).where}`,
    table: `${editionTitle(e, q)}: ${QUERIES[q].label}`,
    column: QUERIES[q].column,
    alias,
    row,
  });
  const meta = (
    id: string,
    q: QueryKey,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
  ): TableMeta => {
    const c = cite(q, "");
    return {
      id,
      doc: c.doc,
      page: null,
      pageLabel: c.pageLabel,
      title: c.table,
      ...fields,
    };
  };
  const grouped = (
    id: string,
    q: QueryKey,
    total: QueryKey,
    alias: string,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
    aliases: Readonly<Record<string, string>> = {},
  ): BudgetTable => {
    const spec: QuerySpec = recordEntry(QUERIES, q);
    const group = spec.build(e).group;
    if (!group) throw new Error(`${q} is not a grouped query`);
    return socrataTable(ctx, {
      ...meta(id, q, fields),
      aliases,
      group,
      column: QUERIES[q].column,
      alias,
      total: cite(total, alias, "Total of all rows"),
    });
  };
  const money = { measure: "spending", precision: 1, basisKey: SPENDING_KEY } as const;
  const revenue = { measure: "revenue", precision: 1, basisKey: REVENUE_KEY } as const;
  const byAgency = grouped(
    "spending-all-funds-by-agency",
    "expenseByAgency",
    "expenseTotal",
    "amount",
    {
      ...money,
      scope: "all_funds",
      dimension: "department",
    },
  );
  const byPsOtps = grouped(
    "spending-all-funds-by-ps-otps",
    "expenseByPsOtps",
    "expenseTotal",
    "amount",
    { ...money, scope: "all_funds", dimension: "category" },
    PS_OTPS,
  );
  const byFunding = socrataColumns(ctx, {
    ...meta("spending-all-funds-by-funding-source", "funding", {
      ...money,
      scope: "all_funds",
      dimension: "fund",
    }),
    columns: FUNDING_LINES,
    total: cite("funding", "total", "Total of all rows"),
  });
  const revenueByGroup = grouped(
    "revenue-all-funds-by-source",
    "revenueByGroup",
    "revenueTotal",
    "amount",
    { ...revenue, scope: "all_funds", dimension: "source" },
  );
  const revenueBySource = grouped(
    "revenue-all-funds-by-funding-source",
    "revenueBySource",
    "revenueTotal",
    "amount",
    { ...revenue, scope: "all_funds", dimension: "fund" },
  );
  const positions = grouped(
    "positions-by-agency",
    "positionsByAgency",
    "positionsTotal",
    "positions",
    {
      measure: "positions",
      precision: 0.01,
      basisKey: POSITIONS_KEY,
      scope: "all_funds",
      dimension: "department",
    },
  );
  return {
    id: sid,
    fiscalYear: e.fiscalYear,
    stage,
    stageLabel: STAGE_LABEL[e.edition],
    role: "budget_year",
    columnLabel: `Financial Plan Amount, Fiscal ${e.fiscalYear} ${EDITION_NAME[e.edition]} edition, publication date ${e.expenseDate}`,
    totals: [
      totalOf(byAgency, ALL_FUNDS_BASIS),
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: SPENDING_KEY,
        basis: GENERAL_FUND_BASIS,
        value: socrataSum(ctx, cite("expenseTotal", "amount", "Total of all rows")),
      },
      totalOf(revenueByGroup, REVENUE_BASIS),
      totalOf(positions, POSITIONS_BASIS),
    ],
    tables: [byAgency, byPsOtps, byFunding, revenueByGroup, revenueBySource, positions],
    notes: [...(SNAPSHOT_NOTES[sid] ?? []), ...COMMON_NOTES],
  };
}

// ---- Events -------------------------------------------------------------------------------------

const pdfCite = (doc: string, page: number, printed: number, table: string, quote: string) => ({
  doc,
  page,
  pageLabel: `PDF page ${page} (printed page ${printed})`,
  table,
  row: null,
  column: null,
  quote,
});

const htmlCite = (doc: string, pageLabel: string, quote: string) => ({
  doc,
  page: null,
  pageLabel,
  table: pageLabel,
  row: null,
  column: null,
  quote,
});

const PRESS = "Council press release";
const STATEMENT = "Statement";

interface CycleSpec {
  fiscalYear: number;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

const preliminary = (
  ctx: PlaceContext,
  fy: number,
  date: string,
  receipt: ReturnType<typeof pdfCite>,
): BudgetEvent =>
  quotedEvent(ctx, {
    kind: "proposed_released",
    date,
    label: `The Mayor submits the Fiscal ${fy} Preliminary Budget (proposed)`,
    status: "held",
    receipt,
  });

const executive = (
  ctx: PlaceContext,
  fy: number,
  date: string,
  receipt: ReturnType<typeof pdfCite> | ReturnType<typeof htmlCite>,
): BudgetEvent =>
  quotedEvent(ctx, {
    kind: "proposed_released",
    date,
    label: `The Mayor releases the Fiscal ${fy} Executive Budget (proposed)`,
    status: "held",
    receipt,
  });

const adopted = (
  ctx: PlaceContext,
  fy: number,
  date: string,
  receipt: ReturnType<typeof htmlCite>,
): BudgetEvent =>
  quotedEvent(ctx, {
    kind: "adopted",
    date,
    label: `The Council adopts the Fiscal ${fy} budget`,
    status: "held",
    receipt,
  });

const RESPONSE = "Preliminary Budget Response, Executive Summary";

const prelimHearing = (
  ctx: PlaceContext,
  fy: number,
  date: string,
  doc: string,
  page: number,
  quote: string,
): BudgetEvent =>
  quotedEvent(ctx, {
    kind: "hearing",
    date,
    label: `The Committee on Finance holds the Council's first hearing on the Fiscal ${fy} Preliminary Budget`,
    status: "held",
    receipt: pdfCite(doc, page, 1, RESPONSE, quote),
  });

const SAME_DAY_NOTE =
  "The Executive Budget's release is dated by a statement on it published the same day, which matches the publication date of OMB's Executive Budget edition on NYC Open Data.";

const CYCLES: CycleSpec[] = [
  {
    fiscalYear: 2027,
    events: (ctx) => [
      preliminary(
        ctx,
        2027,
        "2026-02-17",
        pdfCite(
          "council-fy2027-preliminary-response",
          5,
          1,
          RESPONSE,
          "released by the Mamdani Administration and submitted to the City Council on February 17, 2026",
        ),
      ),
      prelimHearing(
        ctx,
        2027,
        "2026-03-11",
        "council-fy2027-preliminary-response",
        5,
        "On March 11, 2026, the City Council’s Finance Committee held the first of 32 Council hearings on the budgets of 51 agencies as presented in the Preliminary Plan.",
      ),
      executive(
        ctx,
        2027,
        "2026-05-12",
        htmlCite(
          "comptroller-2026-05-12-executive",
          `Comptroller's ${STATEMENT}`,
          "May 12, 2026 New York, NY – New York City Comptroller Mark Levine issued the following statement on the Fiscal Year 2027 Executive Budget proposed today by Mayor Mamdani",
        ),
      ),
      adopted(
        ctx,
        2027,
        "2026-06-30",
        htmlCite(
          "council-press-2026-06-30-adopted",
          PRESS,
          "New York City Council Adopts Fiscal Year 2027 Budget June 30, 2026",
        ),
      ),
    ],
    notes: [],
  },
  {
    fiscalYear: 2026,
    events: (ctx) => [
      preliminary(
        ctx,
        2026,
        "2025-01-16",
        pdfCite(
          "council-fy2026-preliminary-response",
          4,
          1,
          RESPONSE,
          "On January 16, 2025, the Mayor submitted his Preliminary Plan for Fiscals 2025 to 2029.",
        ),
      ),
      prelimHearing(
        ctx,
        2026,
        "2025-03-05",
        "council-fy2026-preliminary-response",
        4,
        "On March 5, 2025, the City Council’s Committee on Finance held the first oversight hearing on the Preliminary Plan",
      ),
      executive(
        ctx,
        2026,
        "2025-05-01",
        htmlCite(
          "council-press-2025-05-01-executive",
          `Council ${STATEMENT}`,
          "Joint Statement from Speaker Adrienne Adams and Finance Chair Justin Brannan on the Mayor’s Fiscal Year 2026 Executive Budget May 1, 2025",
        ),
      ),
      quotedEvent(ctx, {
        kind: "hearing",
        date: "2025-05-30",
        label:
          "The Committee on Finance holds the Council's last hearing on the Fiscal 2026 Executive Budget",
        status: "held",
        receipt: htmlCite(
          "council-press-2025-05-30-hearing",
          PRESS,
          "Final Fiscal Year 2026 Executive Budget Hearing May 30, 2025 City Hall, NY – Today, Speaker Adrienne Adams delivered opening remarks at the Council’s Committee on Finance hearing",
        ),
      }),
      adopted(
        ctx,
        2026,
        "2025-06-30",
        htmlCite(
          "council-press-2025-06-30-adopted",
          PRESS,
          "New York City Council Votes to Adopt the Fiscal Year 2026 Budget June 30, 2025",
        ),
      ),
    ],
    notes: [SAME_DAY_NOTE],
  },
  {
    fiscalYear: 2025,
    events: (ctx) => [
      preliminary(
        ctx,
        2025,
        "2024-01-16",
        pdfCite(
          "council-fy2025-preliminary-response",
          4,
          1,
          RESPONSE,
          "On January 16, 2024, the Mayor submitted his Preliminary Financial Plan for Fiscals 2024 to 2028 (Preliminary Plan) including $109.44 billion in Fiscal 2025.",
        ),
      ),
      prelimHearing(
        ctx,
        2025,
        "2024-03-04",
        "council-fy2025-preliminary-response",
        5,
        "On March 4, 2024, the City Council’s Committee on Finance held the first oversight hearing on the Preliminary Plan",
      ),
      executive(
        ctx,
        2025,
        "2024-04-24",
        htmlCite(
          "council-press-2024-04-24-executive",
          `Council ${STATEMENT}`,
          "Joint Statement from Speaker Adrienne Adams and Finance Chair Justin Brannan on the Mayor’s Fiscal Year 2025 Executive Budget April 24, 2024",
        ),
      ),
      quotedEvent(ctx, {
        kind: "hearing",
        date: "2024-05-22",
        label:
          "The Committee on Finance holds the Council's last hearing on the Fiscal 2025 Executive Budget",
        status: "held",
        receipt: htmlCite(
          "council-press-2024-05-22-hearing",
          PRESS,
          "at Final Executive Budget Hearing May 22, 2024",
        ),
      }),
      adopted(
        ctx,
        2025,
        "2024-06-30",
        htmlCite(
          "council-press-2024-06-30-adopted",
          PRESS,
          "New York City Council Adopts the Fiscal Year 2025 Budget June 30, 2024",
        ),
      ),
    ],
    notes: [
      SAME_DAY_NOTE,
      "The Revenue Budget dataset dates this cycle's Adopted edition July 2, 2024; the Expense Budget datasets date it June 30, 2024.",
    ],
  },
  {
    fiscalYear: 2024,
    events: (ctx) => [
      preliminary(
        ctx,
        2024,
        "2023-01-12",
        pdfCite(
          "council-fy2024-preliminary-response",
          4,
          1,
          RESPONSE,
          "On January 12, 2023, Mayor Eric Adams submitted his proposal for a $102.7 billion Preliminary Budget.",
        ),
      ),
      prelimHearing(
        ctx,
        2024,
        "2023-03-06",
        "council-fy2024-preliminary-response",
        4,
        "On March 6, 2023, the City Council’s Committee on Finance held the Council’s first oversight hearing on the Preliminary Budget",
      ),
      executive(
        ctx,
        2024,
        "2023-04-26",
        pdfCite(
          "council-fy2024-executive-overview",
          3,
          1,
          "Introduction",
          "On April 26, 2023, the Administration released the Executive Financial Plan for Fiscal 2023-2027 (Executive Plan) with a proposed budget for the City of $106.7 billion in Fiscal 2024.",
        ),
      ),
      adopted(
        ctx,
        2024,
        "2023-06-30",
        htmlCite(
          "council-press-2023-06-30-adopted",
          PRESS,
          "New York City Council Votes to Adopt the Fiscal Year 2024 Budget June 30, 2023",
        ),
      ),
    ],
    notes: [],
  },
  {
    fiscalYear: 2023,
    events: (ctx) => [
      preliminary(
        ctx,
        2023,
        "2022-02-16",
        pdfCite(
          "council-fy2023-preliminary-response",
          4,
          1,
          RESPONSE,
          "On February 16, 2022, Mayor Eric Adams presented a $98.5 billion Fiscal 2023 Preliminary Budget.",
        ),
      ),
      prelimHearing(
        ctx,
        2023,
        "2022-03-02",
        "council-fy2023-preliminary-response",
        4,
        "On March 2, 2022, the Committee on Finance held the Council’s first oversight hearing on the Preliminary Budget",
      ),
      executive(
        ctx,
        2023,
        "2022-04-26",
        pdfCite(
          "council-fy2023-executive-report",
          4,
          1,
          "Introduction",
          "On April 26, 2022, the Administration released the Fiscal 2023 Executive Budget and the Executive Financial Plan (Executive Plan)",
        ),
      ),
      // The Council's press release is dated June 14, 2022 and says the Council voted "today"; the
      // Council's Schedule C for the adopted budget is dated June 13, 2022. Only the month is
      // certain, so only the month is recorded.
      adopted(
        ctx,
        2023,
        "2022-06",
        htmlCite(
          "council-press-2022-06-14-adopted",
          PRESS,
          "today voted to adopt the Fiscal Year (FY) 2023 budget",
        ),
      ),
    ],
    notes: [
      "Adoption is dated to the month only: the Council's press release saying it voted to adopt the budget \"today\" is dated June 14, 2022, while the Council's Schedule C (Fiscal Year 2023 Adopted Expense Budget Adjustment Summary) is dated June 13, 2022. OMB's Adopted edition on NYC Open Data is dated June 14, 2022.",
    ],
  },
  {
    fiscalYear: 2022,
    events: (ctx) => [
      preliminary(
        ctx,
        2022,
        "2021-01-14",
        pdfCite(
          "council-fy2022-preliminary-response",
          7,
          1,
          "Preliminary Budget Response, Introduction",
          "On January 14, 2021, Mayor de Blasio released a $92.3 billion proposed budget",
        ),
      ),
      executive(
        ctx,
        2022,
        "2021-04-26",
        htmlCite(
          "comptroller-2021-04-26-executive",
          `Comptroller's ${STATEMENT}`,
          "Statement from New York City Comptroller Scott M. Stringer on the FY 2022 Executive Budget April 26, 2021",
        ),
      ),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2021-06-30",
        label: "The Council votes on the Fiscal 2022 budget at its stated meeting",
        status: "scheduled",
        receipt: htmlCite(
          "council-press-2021-06-30-agreement",
          PRESS,
          "It will be voted on at the Council’s stated meeting on June 30.",
        ),
      }),
    ],
    notes: [
      SAME_DAY_NOTE,
      "Adoption is recorded as scheduled: the source read, the Council's June 30, 2021 announcement of the budget agreement, says the budget \"will be voted on at the Council's stated meeting on June 30\"; OMB's Adopted edition on NYC Open Data is dated June 30, 2021.",
    ],
  },
];

function cycle(ctx: PlaceContext, c: CycleSpec): CycleDraft {
  const fy = c.fiscalYear;
  const order: Edition[] = ["Preliminary", "Executive", "Adopted"];
  const editions = EDITION_SPECS.filter((e) => e.fiscalYear === fy).sort(
    (a, b) => order.indexOf(a.edition) - order.indexOf(b.edition),
  );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: c.events(ctx),
    snapshots: editions.map((e) => snapshot(ctx, e)),
    notes: c.notes,
  };
}

export const NEW_YORK_CITY: PlaceBudgetSpec = {
  placeId: "3651000",
  placeName: "New York City",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => CYCLES.map((c) => cycle(ctx, c)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the Adopted Budget is OMB's plan for the year, set before it starts; Census counts what the City spent.",
          "Intra-City purchases: the expense budget counts $1,990,253,503 of intra-City sales (one agency's purchases from another) in both agencies (Expense Budget Funding - All Source, Intra-City Sales Funds, Fiscal 2024 Adopted edition); Census counts each dollar once.",
          "Capital: the Capital Budget is adopted separately and is not in this total, while Census general expenditure includes the City's capital outlay.",
          "Public hospitals: Census's figure for the City includes $10,801,476,000 of hospital spending for fiscal 2024; the City's public hospitals (NYC Health + Hospitals) budget outside the expense budget, which holds only the City's payments to them.",
        ],
      },
    ],
    unavailable: null,
  },
};
