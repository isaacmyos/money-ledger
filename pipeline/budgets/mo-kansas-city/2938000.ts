// Kansas City, Missouri (2938000). The fiscal year runs May 1 to April 30: FY 2023-24 (fiscal
// 2024) is May 1, 2023 to April 30, 2024. The City Manager submits the budget to the City Council
// in February (the Submitted Budget) and the Council adopts it in March.
//
// What is read: the Office of Management and Budget's line-item datasets on data.kcmo.org
// (Socrata) whose own metadata names a single edition: "FY 2021-2022 Line Item Budget" ("Line
// item submitted budget for FY 2021-2022.") and "FY 2023-2024 Line Item Budget" ("Line item
// Submitted Budget for Fiscal Year 2023-2024"). Both are the Submitted Budget (proposed); in both
// the adopted column is empty or zero on every row, which the place file confirms from a count of
// the rows by year and adopted figure. The datasets print no totals, so each table is a grouped
// sum and each total an ungrouped sum, both computed by data.kcmo.org (./socrata.ts).
//
// Not read, and why (see also docs/budgets-requests.md, "Kansas City"):
// - www.kcmo.gov (the budget books, the Budget Office and Finance pages) answers the workspace's
//   request for robots.txt with an Akamai 403 ("Access Denied", errors.edgesuite.net), a bot
//   block; nothing else was requested there. kansascity.legistar.com (the budget ordinances and
//   Council dates) answers robots.txt the same way. So there is no adopted book, no current cycle
//   (FY 2027 adopted, FY 2028 submitted), and no dated event.
// - data.kcmo.org datasets that hold two editions side by side or name none: the FY 2012-2022
//   compilations (hqpu-fehi expenditures, egma-42sk revenue, ga97-he6g revenue to FY 2020), the
//   FY 2019-20 "Adopted and Submitted" datasets (y2h3-scv9, ed7j-5yv9, kvqe-6z4p) and the FY
//   2017-18 Line Item Budget (4k9c-9uxr, "Recommended Amount" and "Approved Amount", no
//   description). Their stage would come only from a column heading. The FY 2023-24 Expenditures
//   and Revenue datasets (ygzn-3xmu, rv2u-bdnp) are described as the Submitted Budget but carry an
//   "Adopted" column filled in after adoption; their adopted figures are not read for the same
//   reason, and their proposed figures are not read either (rgpj-fr97 is the edition as submitted).
// - FY 2021-22 revenue: the FY 2021-2022 dataset holds expenditure rows only.
// - Positions: the line-item datasets carry no FTE.
import type { BudgetSnapshot, BudgetTable, BudgetTotal } from "../../../schema/budgets.ts";
import { totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  assertSingleEdition,
  countUrl,
  datasetMetadata,
  editionStage,
  metadataUrl,
  rowsOf,
  socrataSum,
  socrataTable,
  socrataUrl,
  sumValue,
  type SocrataCite,
} from "./socrata.ts";

const OMB = "City of Kansas City, Missouri, Office of Management and Budget (data.kcmo.org)";
const DATA_TERMS =
  "Open data published by the City of Kansas City, Missouri on data.kcmo.org (Socrata) under the portal's terms of use; reused with attribution";

type Part = "spending" | "revenue";

/** One Submitted Budget line-item dataset. */
interface Edition {
  fiscalYear: number;
  /** "2021-22", as the cycle label writes the years. */
  years: string;
  dataset: string;
  /** The dataset's name and description as data.kcmo.org gives them; confirmed on every run. */
  name: string;
  description: string;
  /** The header of the figures' column as data.kcmo.org shows it, and its own description. */
  header: string;
  /** Which rows are spending and which revenue (the FY 2023-24 dataset holds both). */
  spendingWhere: string | undefined;
  revenueWhere: string | null;
  /** The column holding the spending category's name. */
  categoryField: string;
  /** The column holding the revenue source's name. */
  sourceField: string | null;
}

/** Expense categories of the FY 2023-24 dataset: A Personal Services ... X Transfer Out. */
const SPENDING_CODES = ["A", "B", "C", "E", "F", "G", "X"] as const;
const inList = SPENDING_CODES.map((c) => `'${c}'`).join(",");

const EDITIONS: Edition[] = [
  {
    fiscalYear: 2024,
    years: "2023-24",
    dataset: "rgpj-fr97",
    name: "FY 2023-2024 Line Item Budget",
    description: "Line item Submitted Budget for Fiscal Year 2023-2024",
    header: "Proposed (Submitted Budget Line Item Data)",
    spendingWhere: `expense_category IN (${inList})`,
    revenueWhere: `expense_category NOT IN (${inList}) AND expense_category != '0'`,
    categoryField: "expenditure_type",
    sourceField: "expenditure_type",
  },
  {
    fiscalYear: 2022,
    years: "2021-22",
    dataset: "yv26-kkua",
    name: "FY 2021-2022 Line Item Budget",
    description: "Line item submitted budget for FY 2021-2022.",
    header: "proposed",
    spendingWhere: undefined,
    revenueWhere: null,
    categoryField: "expense_category",
    sourceField: null,
  },
];

/** The expense category names the FY 2021-22 dataset uses (all its rows are spending). */
const FY2022_CATEGORIES = new Set([
  "Personal Services",
  "Contractual Services",
  "Commodities",
  "Capital Outlay",
  "Debt Service",
  "Pass Through Payments",
]);

const GENERAL = "posted_at_fund_code='1000'";
const OTHER = "posted_at_fund_code!='1000'";

/** The column label recorded on every figure: the dataset's name, then the column's header. */
const columnOf = (e: Edition) => `${e.name}: ${e.header}`;

interface QuerySpec {
  part: Part;
  group?: "department" | "fund_name" | "category" | "source";
  /** The group's column name as data.kcmo.org shows it, for labels. */
  groupLabel?: string;
  filter?: "general" | "other";
}

const QUERIES = {
  spDepartment: { part: "spending", group: "department", groupLabel: "Department" },
  spFund: { part: "spending", group: "fund_name", groupLabel: "Fund Name" },
  spCategory: { part: "spending", group: "category", groupLabel: "Expense Category" },
  spTotal: { part: "spending" },
  spGeneralDepartment: {
    part: "spending",
    group: "department",
    groupLabel: "Department",
    filter: "general",
  },
  spGeneralTotal: { part: "spending", filter: "general" },
  spOtherTotal: { part: "spending", filter: "other" },
  revSource: { part: "revenue", group: "source", groupLabel: "Revenue Type" },
  revFund: { part: "revenue", group: "fund_name", groupLabel: "Fund Name" },
  revTotal: { part: "revenue" },
  revGeneralSource: {
    part: "revenue",
    group: "source",
    groupLabel: "Revenue Type",
    filter: "general",
  },
  revGeneralTotal: { part: "revenue", filter: "general" },
  revOtherTotal: { part: "revenue", filter: "other" },
} as const satisfies Record<string, QuerySpec>;
type QueryKey = keyof typeof QUERIES;

const queriesFor = (e: Edition): QueryKey[] =>
  (Object.keys(QUERIES) as QueryKey[]).filter(
    (q) => QUERIES[q].part !== "revenue" || e.revenueWhere !== null,
  );

const prefix = (e: Edition) => `fy${e.fiscalYear}-submitted`;
const docId = (e: Edition, q: QueryKey) =>
  `${prefix(e)}-${q.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
const metaDocId = (e: Edition) => `${prefix(e)}-metadata`;
const editionDocId = (e: Edition) => `${prefix(e)}-rows-by-year`;
const categoryDocId = (e: Edition) => `${prefix(e)}-rows-by-category`;

function groupField(e: Edition, spec: QuerySpec): string | undefined {
  if (!spec.group) return undefined;
  if (spec.group === "category") return e.categoryField;
  if (spec.group === "source") {
    if (!e.sourceField) throw new Error(`FY ${e.fiscalYear} has no revenue source column`);
    return e.sourceField;
  }
  return spec.group;
}

function whereOf(e: Edition, spec: QuerySpec): string | undefined {
  const filters: string[] = [`year='${e.fiscalYear}'`];
  const part = spec.part === "spending" ? e.spendingWhere : e.revenueWhere;
  if (part === null) throw new Error(`FY ${e.fiscalYear} has no ${spec.part} rows`);
  if (part) filters.push(part);
  if (spec.filter === "general") filters.push(GENERAL);
  if (spec.filter === "other") filters.push(OTHER);
  return filters.join(" AND ");
}

const PART_ROWS: Record<Part, (e: Edition) => string> = {
  spending: (e) =>
    e.spendingWhere
      ? "expenditure rows (Expense Category A to X: personal services to transfers out)"
      : "all rows (expenditures)",
  revenue: () => "revenue rows (numbered Revenue Categories, 500 to 920)",
};

/** How the query reads, for the document title and the receipts' page label. */
function queryLabel(e: Edition, q: QueryKey): string {
  const spec: QuerySpec = QUERIES[q];
  const rows = [
    `fiscal year ${e.fiscalYear}`,
    PART_ROWS[spec.part](e),
    spec.filter === "general" ? "Fund Code 1000 (General Fund)" : null,
    spec.filter === "other" ? "every Fund Code but 1000 (every fund but the General Fund)" : null,
  ].filter((x) => x !== null);
  const filter = rows.join(", ");
  return spec.groupLabel ? `sum by ${spec.groupLabel}, ${filter}` : `sum of ${filter}`;
}

function editionDocuments(e: Edition): DocumentSpec[] {
  const base = {
    publisher: OMB,
    format: "json" as const,
    coversYear: e.fiscalYear,
    terms: DATA_TERMS,
  };
  const checks: DocumentSpec[] = [
    {
      ...base,
      id: metaDocId(e),
      title: `${e.name} (dataset metadata, data.kcmo.org)`,
      url: metadataUrl(e.dataset),
      file: `${metaDocId(e)}.json`,
    },
    {
      ...base,
      id: editionDocId(e),
      title: `${e.name}: rows by fiscal year and adopted figure (data.kcmo.org query)`,
      url: countUrl(e.dataset, ["year", "adopted"]),
      file: `${editionDocId(e)}.json`,
    },
    {
      ...base,
      id: categoryDocId(e),
      title: `${e.name}: rows and ${e.header} by expense or revenue category (data.kcmo.org query)`,
      url: countUrl(e.dataset, ["expense_category"], "proposed"),
      file: `${categoryDocId(e)}.json`,
    },
  ];
  const queries = queriesFor(e).map((q) => {
    const spec: QuerySpec = QUERIES[q];
    return {
      ...base,
      id: docId(e, q),
      title: `${columnOf(e)}, ${queryLabel(e, q)} (data.kcmo.org query)`,
      url: socrataUrl({
        dataset: e.dataset,
        field: "proposed",
        group: groupField(e, spec),
        where: whereOf(e, spec),
      }),
      file: `${docId(e, q)}.json`,
    };
  });
  return [...checks, ...queries];
}

export const DOCUMENTS: DocumentSpec[] = EDITIONS.flatMap(editionDocuments);

const EDITION_NAME = "Submitted Budget (the City Manager's proposal to the City Council)";

function basis(e: Edition, which: string): string {
  const where = `${e.name} on data.kcmo.org`;
  switch (which) {
    case "spending-all":
      return e.spendingWhere
        ? `Expenditures in the ${EDITION_NAME}, all funds, as the line items of the ${where} add up (its expenditure rows): governmental funds and the business-type funds (Water, Sewer, Stormwater, Aviation), debt service and capital improvements funds, including transfers out to other funds (the "Transfers" department), so money moved between funds is counted where it is sent and again where it is spent. A budget figure, not spending.`
        : `Expenditures in the ${EDITION_NAME}, all funds, as the line items of the ${where} add up: governmental funds and the business-type funds (Water, Sewer, Stormwater, Aviation), debt service and capital improvements funds. This dataset lists no transfers out between funds. A budget figure, not spending.`;
    case "spending-general":
      return `Expenditures in the ${EDITION_NAME} from the General Fund (Fund Code 1000), the City's general operating fund${e.spendingWhere ? ", including its transfers out" : ""}.`;
    case "spending-other":
      return `Expenditures in the ${EDITION_NAME} from every fund other than the General Fund (Fund Code 1000).`;
    case "revenue-all":
      return `Budgeted revenue estimate in the ${EDITION_NAME}, all funds, as the revenue line items of the ${where} add up: taxes (net of the contra and redirection lines the dataset lists as negative), licenses and permits, charges for services, grants, interest, special assessments, other revenue and transfers in from other funds. An estimate, not actual collections.`;
    case "revenue-general":
      return `Budgeted revenue estimate of the General Fund (Fund Code 1000) in the ${EDITION_NAME}, including transfers in. An estimate, not actual collections.`;
    case "revenue-other":
      return `Budgeted revenue estimate of every fund other than the General Fund (Fund Code 1000) in the ${EDITION_NAME}. An estimate, not actual collections.`;
    default:
      throw new Error(`no basis ${which}`);
  }
}

const BASIS = {
  spending: (e: Edition) =>
    e.spendingWhere ? "line-items-incl-transfers-out" : "line-items-no-transfers",
  revenue: "line-items-revenue-incl-transfers-in",
} as const;

/** The stage the dataset's own metadata names; refuses a dataset that is not the one expected. */
function stageOf(ctx: PlaceContext, e: Edition): BudgetSnapshot["stage"] {
  const md = datasetMetadata(ctx, metaDocId(e));
  if (md.id !== e.dataset || md.name !== e.name || md.description !== e.description)
    throw new Error(
      `${metaDocId(e)}: dataset ${md.id} is "${md.name}" ("${md.description}"), expected ${e.dataset} "${e.name}" ("${e.description}")`,
    );
  const found = editionStage(md.description);
  if (found.fiscalYear !== e.fiscalYear)
    throw new Error(`${metaDocId(e)}: "${md.description}" is not fiscal ${e.fiscalYear}`);
  assertSingleEdition(ctx, editionDocId(e), e.fiscalYear);
  assertCategories(ctx, e);
  return found.stage;
}

/**
 * Every row of the dataset is spending or revenue as the place file splits them: in FY 2023-24 an
 * expense category is a letter A to X and a revenue category a number (500 to 920, some with a
 * letter); the only other category, "0", holds no figure. In FY 2021-22 every row is one of six
 * named expense categories.
 */
function assertCategories(ctx: PlaceContext, e: Edition): void {
  for (const row of rowsOf(ctx, categoryDocId(e))) {
    const cat = row.expense_category;
    if (typeof cat !== "string") throw new Error(`${categoryDocId(e)}: a row has no category`);
    const amount = sumValue(row.amount, `${categoryDocId(e)} ${cat}`);
    const known = e.spendingWhere
      ? (SPENDING_CODES as readonly string[]).includes(cat) ||
        /^\d{3}[A-Z]?$/.test(cat) ||
        (cat === "0" && amount === 0)
      : FY2022_CATEGORIES.has(cat);
    if (!known) throw new Error(`${categoryDocId(e)}: unexpected category "${cat}" (${amount})`);
  }
}

const NO_REVENUE =
  "Revenue is not recorded for this year: the FY 2021-2022 Line Item Budget dataset holds expenditure rows only.";

const COMMON_NOTES = [
  "Figures are sums of the line items in the Office of Management and Budget's dataset, computed by data.kcmo.org; the dataset prints no totals of its own, and the budget books on www.kcmo.gov could not be read (an Akamai 403 to robots.txt), so the totals are not checked against a printed book.",
  "Positions are not recorded: the line-item datasets carry no FTE.",
];

const SNAPSHOT_NOTES: Record<number, string[]> = {
  2024: [
    "The dataset holds revenue and expenditure rows; expenditures are the rows whose Expense Category is a letter (A Personal Services, B Contractual Services, C Commodities, E Capital Outlay, F Pass Through Payments, G Debt Service, X Transfer Out) and revenue the rows whose category is a number (500 Property Taxes to 920 Transfers IN). The rows whose category is 0 hold no figure (the place file checks this).",
  ],
};

function snapshot(ctx: PlaceContext, e: Edition): BudgetSnapshot {
  const stage = stageOf(ctx, e);
  const cite = (q: QueryKey): SocrataCite => ({
    doc: docId(e, q),
    pageLabel: `data.kcmo.org query: ${queryLabel(e, q)}`,
    table: `${e.name}, ${queryLabel(e, q)}`,
    column: columnOf(e),
  });
  const table = (
    id: string,
    q: QueryKey,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey">,
    total: QueryKey,
    titleOf: (printed: string) => string = (printed) => printed,
  ): BudgetTable => {
    const c = cite(q);
    const group = groupField(e, QUERIES[q]);
    if (!group) throw new Error(`${q} is not a grouped query`);
    return socrataTable(ctx, {
      id,
      doc: c.doc,
      page: null,
      pageLabel: c.pageLabel,
      title: titleOf(c.table),
      group,
      column: c.column,
      total: cite(total),
      precision: 1,
      ...fields,
    });
  };
  const sp = { measure: "spending", basisKey: BASIS.spending(e) } as const;
  const tables: BudgetTable[] = [
    table(
      "spending-all-funds-by-department",
      "spDepartment",
      { ...sp, scope: "all_funds", dimension: "department" },
      "spTotal",
    ),
    table(
      "spending-all-funds-by-fund",
      "spFund",
      { ...sp, scope: "all_funds", dimension: "fund" },
      "spTotal",
    ),
    table(
      "spending-all-funds-by-category",
      "spCategory",
      { ...sp, scope: "all_funds", dimension: "category" },
      "spTotal",
    ),
    table(
      "spending-general-fund-by-department",
      "spGeneralDepartment",
      { ...sp, scope: "general_fund", dimension: "department" },
      "spGeneralTotal",
    ),
  ];
  const [all, , , general] = tables as [BudgetTable, BudgetTable, BudgetTable, BudgetTable];
  const totals: BudgetTotal[] = [
    totalOf(all, basis(e, "spending-all")),
    totalOf(general, basis(e, "spending-general")),
    {
      measure: "spending",
      scope: "non_general_fund",
      basisKey: BASIS.spending(e),
      basis: basis(e, "spending-other"),
      value: socrataSum(ctx, cite("spOtherTotal")),
    },
  ];
  if (e.revenueWhere !== null) {
    const est = (printed: string) => `Budgeted revenue estimate (${printed})`;
    const rev = { measure: "revenue", basisKey: BASIS.revenue } as const;
    const revenue = [
      table(
        "revenue-all-funds-by-source",
        "revSource",
        { ...rev, scope: "all_funds", dimension: "source" },
        "revTotal",
        est,
      ),
      table(
        "revenue-all-funds-by-fund",
        "revFund",
        { ...rev, scope: "all_funds", dimension: "fund" },
        "revTotal",
        est,
      ),
      table(
        "revenue-general-fund-by-source",
        "revGeneralSource",
        { ...rev, scope: "general_fund", dimension: "source" },
        "revGeneralTotal",
        est,
      ),
    ];
    tables.push(...revenue);
    totals.push(
      totalOf(revenue[0] as BudgetTable, basis(e, "revenue-all")),
      totalOf(revenue[2] as BudgetTable, basis(e, "revenue-general")),
      {
        measure: "revenue",
        scope: "non_general_fund",
        basisKey: BASIS.revenue,
        basis: basis(e, "revenue-other"),
        value: socrataSum(ctx, cite("revOtherTotal")),
      },
    );
  }
  return {
    id: `fy${e.fiscalYear}-${stage}`,
    fiscalYear: e.fiscalYear,
    stage,
    stageLabel: "Submitted Budget",
    role: "budget_year",
    columnLabel: columnOf(e),
    totals,
    tables,
    notes: [
      ...COMMON_NOTES,
      ...(e.revenueWhere === null ? [NO_REVENUE] : []),
      ...(SNAPSHOT_NOTES[e.fiscalYear] ?? []),
    ],
  };
}

const BLOCKED_NOTE =
  "No adopted budget is recorded: the City Council's Adopted Budget books are on www.kcmo.gov, which answered the workspace's request for robots.txt with an Akamai 403 (a bot block), and the budget ordinances are on kansascity.legistar.com, which answered the same way; nothing more was requested from either. No data.kcmo.org dataset names the adopted edition alone. No dates are recorded for the same reason.";

/** On the latest cycle: why nothing after it is recorded (rechecked December 21, 2026). */
const LATER_YEARS_NOTE =
  "Later budgets are not recorded. The Office of Management and Budget has posted no line-item budget dataset on data.kcmo.org since the FY 2023-2024 Submitted Budget (April 2023), and the City's budget books are on www.kcmo.gov, which doesn't allow automated collection (checked December 21, 2026).";

function cycle(ctx: PlaceContext, e: Edition): CycleDraft {
  const start = e.fiscalYear - 1;
  return {
    cycle: `fy${e.fiscalYear}`,
    cycleLabel: `FY ${e.years} (May 1, ${start} to April 30, ${e.fiscalYear})`,
    cadence: "annual",
    events: [],
    snapshots: [snapshot(ctx, e)],
    notes:
      e.fiscalYear === Math.max(...EDITIONS.map((x) => x.fiscalYear))
        ? [BLOCKED_NOTE, LATER_YEARS_NOTE]
        : [BLOCKED_NOTE],
  };
}

export const KANSAS_CITY: PlaceBudgetSpec = {
  placeId: "2938000",
  placeName: "Kansas City",
  fiscalYearStartMonth: 5,
  documents: DOCUMENTS,
  cycles: (ctx) => EDITIONS.map((e) => cycle(ctx, e)),
  census: {
    comparisons: [],
    unavailable:
      "No adopted budget could be read. Census's latest year for Kansas City is fiscal 2024 (May 2023 to April 2024); the City's adopted books are on www.kcmo.gov, which answers the workspace with an Akamai 403 (to robots.txt itself), and data.kcmo.org's FY 2023-24 datasets either hold the Submitted Budget alone (rgpj-fr97) or are described as the Submitted Budget while carrying an adopted column (ygzn-3xmu), which names no adopted edition.",
  },
};
