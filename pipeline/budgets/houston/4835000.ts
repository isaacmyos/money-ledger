// City of Houston (4835000). The fiscal year runs July 1 to June 30 and is named for the year it
// ends: FY 2027 is July 1, 2026 to June 30, 2027. Each May the Mayor files the Proposed Budget with
// the City Secretary; City Council holds a public hearing on it after published notice, amends it
// by motions and adopts the budget ordinance in late May or June, before the year begins. The
// ordinance adopts the General, Enterprise and Special Revenue Funds; the Internal Service and
// Service Chargeback Funds, the Capital Improvement Plan and the FTE tables are printed in the book
// for reference only (FY 2027 ordinance, section 2).
//
// Two sources, both the Finance Department's:
//
// 1. The budget books (FY 2026 and FY 2027, proposed and adopted), published on houstontx.gov one
//    section per PDF (www.houstontx.gov/budget/<yy>budprop and <yy>budadopt). Read with
//    ./books.ts: the Citywide Expenditure Summary (all funds by category, in millions), the
//    Citywide Revenue Summary (all funds by source, in millions), the General Fund Summary (General
//    Fund by department and by revenue source, whole dollars) and the Citywide Personnel Summary
//    (FTEs). Dates come from each year's budget ordinance, printed in the adopted book.
// 2. The Budget dataset on data.houstontx.gov (CKAN), FY 2018 to FY 2025: one resource a year, one
//    row per fund, department and GL account, with the Adopted budget in its own column. Read with
//    ./ckan.ts as grouped sums computed by the portal's datastore. The FY 2025 resource's General
//    Fund adopted figures equal the FY 2026 book's "FY2025 Adopted" column (expenditures
//    $3,046,427,769; revenue and other resources $2,854,141,996).
//
// Not recorded, and why:
// - Proposed budgets before FY 2026, and the books' figures for FY 2020 to FY 2025: the section PDFs
//   of those books on houstontx.gov are scanned pages with no text (made on office scanners), and
//   the single-file FY 2023 and FY 2024 books are scans with an OCR text layer (Adobe Paper
//   Capture) that misreads figures ("2,916;622,547", "352, 153,276" in the FY 2024 General Fund
//   Summary). The FY 2021 adopted book's Tables I to IV are text but its General Fund Summary is
//   a scan; that year is read from the Budget dataset like the others.
// - FY 2026 and FY 2027 from the Budget dataset: data.houstontx.gov has no Budget 2026 or 2027
//   resource. The "Raw Data" workbooks for FY 2026 (proposed and adopted) and FY 2027 (adopted)
//   on houstontx.gov have rows and no totals, so their sums would be this pipeline's own; the books
//   are read instead.
// - Positions before FY 2026: the Budget dataset has no FTEs.
// - The Budget Summary by Fund (one column per fund, in thousands) and the Budget Summary by
//   Mayor's Priority: the first is not a table of rows, the second splits departments by priority.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { bookStage, bookTable, pageLabelOf, readBook, tableRows } from "./books.ts";
import {
  BUDGET_PACKAGE,
  adoptedDefinition,
  ckanFieldsUrl,
  ckanPackageUrl,
  ckanSqlUrl,
  ckanTable,
  editionStage,
  resourceName,
  type CkanQuery,
} from "./ckan.ts";

const FINANCE = "City of Houston Finance Department";
const BOOK_TERMS =
  "Public record published by the City of Houston on houstontx.gov; no license stated, reused as a public record with attribution";
const DATA_TERMS =
  "Open data published by the City of Houston Finance Department on data.houstontx.gov under the Open Data Commons Attribution License (ODC-By); reused with attribution";

type Stage = BudgetSnapshot["stage"];

// ---- the books (FY 2026 and FY 2027) ----

type Section = "crs" | "ces" | "cps" | "gfs";

const SECTIONS: Record<Section, { file: string; name: string }> = {
  crs: { file: "I_CRS.pdf", name: "Citywide Revenue Summary" },
  ces: { file: "I_CES.pdf", name: "Citywide Expenditure Summary" },
  cps: { file: "I_CPS.pdf", name: "Citywide Personnel Summary" },
  gfs: { file: "II_GFS.pdf", name: "General Fund Summary" },
};

interface Book {
  fiscalYear: number;
  /** The book's name on the City's budget page, which names its edition. */
  title: string;
  /** The folder its sections are published in. */
  base: string;
}

const BOOKS: Book[] = [
  {
    fiscalYear: 2027,
    title: "FY2027 Proposed Budget",
    base: "https://www.houstontx.gov/sites/default/files/migrated/budget/27budprop/",
  },
  {
    // The adopted book's page (www.houstontx.gov/budget/27budadopt) links these sections on the
    // City's hosting server (cohmainwebprod.prod.acquia-sites.com/sites/default/files/finance/2026/);
    // www.houstontx.gov serves the same bytes at the same path. The copies under
    // migrated/budget/27budadopt/ are the proposed book's pages and are not used.
    fiscalYear: 2027,
    title: "FY2027 Adopted Budget",
    base: "https://www.houstontx.gov/sites/default/files/finance/2026/",
  },
  {
    fiscalYear: 2026,
    title: "FY2026 Proposed Budget",
    base: "https://www.houstontx.gov/sites/default/files/migrated/budget/26budprop/",
  },
  {
    fiscalYear: 2026,
    title: "FY2026 Adopted Budget",
    base: "https://www.houstontx.gov/sites/default/files/migrated/budget/26budadopt/",
  },
];

const stageOfBook = (b: Book): Stage => {
  const found = bookStage(b.title);
  if (found.fiscalYear !== b.fiscalYear) throw new Error(`${b.title} is not FY ${b.fiscalYear}`);
  return found.stage;
};

const bookDocId = (b: Book, s: Section) => `fy${b.fiscalYear}-${stageOfBook(b)}-${s}`;

const bookDocuments = (b: Book): DocumentSpec[] =>
  (Object.keys(SECTIONS) as Section[]).map((s) => ({
    id: bookDocId(b, s),
    title: `${b.title}: ${SECTIONS[s].name}`,
    publisher: FINANCE,
    url: `${b.base}${SECTIONS[s].file}`,
    format: "pdf" as const,
    file: `${bookDocId(b, s)}.pdf`,
    coversYear: b.fiscalYear,
    terms: BOOK_TERMS,
  }));

const BASIS_KEY = {
  citywide: "citywide-net-of-eliminations",
  generalSpending: "general-fund-expenditures-and-other-uses",
  generalRevenueBook: "general-fund-revenue-and-other-sources",
  positionsAll: "fte-all-funds",
  positionsGeneral: "fte-general-fund",
  budgetFundsSpending: "budget-funds-adopted-gross",
  budgetFundsRevenue: "budget-funds-revenues-gross",
  generalRevenueData: "general-fund-revenues-and-other-resources",
} as const;

const BASIS = {
  citywideSpending:
    "All City funds as the Citywide Expenditure Summary counts them: the General, Special Revenue and Enterprise Funds (water and sewer, the airport system, convention and entertainment facilities), with interfund eliminations, so a transfer between these funds is counted once; Service Chargeback and Internal Service Funds are not included. Printed in millions of dollars, so each figure is rounded to $1 million.",
  citywideRevenue:
    "All City funds as the Citywide Revenue Summary counts them: revenue of the General, Special Revenue and Enterprise Funds, with interfund eliminations; Service Chargeback and Internal Service Funds are not included. Printed in millions of dollars, so each figure is rounded to $1 million. Budgeted revenue, not collections.",
  generalSpending:
    "General Fund (fund 1000) Total Expenditures and Other Uses: department budgets, General Government, and the General Fund's transfers for debt service and pay-as-you-go capital (the transfer of captured revenue to the Dedicated Drainage and Street Renewal Fund and the transfer to the Public Improvement Bond debt service fund). The Budget dataset's Adopted expenditures of fund 1000 are the same total.",
  generalRevenueBook:
    "General Fund (fund 1000) Total Revenue and Other Sources in the General Fund Summary: taxes, franchise fees, licenses, intergovernmental revenue, charges, interfund services, fines, interest and other revenue. Other Resources (sale of capital assets, transfers from other funds) and the beginning fund balance are not included. Budgeted revenue, not collections.",
  positionsAll:
    "Full-time equivalents (FTEs) budgeted in every City fund, including Internal Service and Service Chargeback Funds (the Citywide Personnel Summary's Total FTEs). Overtime FTEs are not included. The budget ordinance treats FTE tables as reference, not as part of the adopted budget.",
  positionsGeneral:
    "Full-time equivalents (FTEs) budgeted in the General Fund (Total GENERAL FUND in the Citywide Personnel Summary). Overtime FTEs are not included.",
  budgetFundsSpending:
    "Adopted expenditures of the General, Enterprise and Special Revenue Funds (the funds the budget ordinance adopts) in the Finance Department's Budget dataset, counted gross: a transfer between these funds is counted in the fund that budgets it and again in the fund that spends it (no interfund eliminations, so the total is larger than the budget book's citywide total). Internal Service and Service Chargeback Funds are not included.",
  budgetFundsRevenue:
    "Adopted revenues of the General, Enterprise and Special Revenue Funds in the Finance Department's Budget dataset, counted gross (no interfund eliminations), including the GL category Other Resources (transfers from other funds, sale of capital assets). Internal Service and Service Chargeback Funds are not included. Budgeted revenue, not collections.",
  generalRevenueData:
    "General Fund (fund 1000) adopted revenues in the Finance Department's Budget dataset, including the GL category Other Resources (sale of capital assets, transfers from other funds): the General Fund Summary's Total Revenue and Other Sources plus its Total Other Resources. Budgeted revenue, not collections.",
} as const;

/** The column header the books print over the budget year: "FY2027" above "Budget". */
const budgetColumn = (fy: number) => `FY${fy} Budget`;

function bookSnapshot(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const stage = stageOfBook(b);
  const fy = b.fiscalYear;
  const column = budgetColumn(fy);
  const doc = (s: Section) => bookDocId(b, s);
  const title = (s: Section, table: string) => `${b.title}, ${SECTIONS[s].name}: ${table}`;
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];

  // Citywide Expenditure Summary: Actual, Current Budget, Estimate, Budget, change, % of total.
  const ces = readBook(
    ctx,
    doc("ces"),
    [{ page: 1, start: /^\s*Category\s+Actual\s+Current Budget/, stop: /^Total Expenditure$/ }],
    6,
  );
  const spendingAll = bookTable(
    ctx,
    {
      id: "spending-all-funds-by-category",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: BASIS_KEY.citywide,
      precision: 1_000_000,
      scale: 1_000_000,
      doc: doc("ces"),
      title: title("ces", "Citywide Expenditure by Category ($ in Millions)"),
      column,
      index: 3,
    },
    tableRows(ces, { end: /^Total Expenditure$/ }, doc("ces")),
  );

  const crs = readBook(
    ctx,
    doc("crs"),
    [{ page: 1, start: /^\s*Category\s+Actual\s+Current Budget/, stop: /^Total Revenue$/ }],
    6,
  );
  const revenueAll = bookTable(
    ctx,
    {
      id: "revenue-all-funds-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: BASIS_KEY.citywide,
      precision: 1_000_000,
      scale: 1_000_000,
      doc: doc("crs"),
      title: title("crs", "Citywide Revenue by Summary ($ in Millions)"),
      column,
      index: 3,
    },
    tableRows(crs, { end: /^Total Revenue$/ }, doc("crs")),
  );

  // General Fund Summary: Actual, Adopted, Current Budget, Estimate (all of the prior year), Budget.
  const gfsStart = /^\s*Actual\s+Adopted\s+Current Budget\s+Estimate\s+Budget\s*$/;
  const gfs = readBook(
    ctx,
    doc("gfs"),
    [
      { page: 1, start: gfsStart },
      { page: 2, start: gfsStart, stop: /^Total Expenditures and Other Uses$/ },
    ],
    5,
  );
  const gfMeta = {
    measure: "spending" as const,
    scope: "general_fund" as const,
    precision: 1,
    doc: doc("gfs"),
    column,
    index: 4,
  };
  const spendingGeneral = bookTable(
    ctx,
    {
      ...gfMeta,
      id: "spending-general-fund-by-department",
      dimension: "department",
      basisKey: BASIS_KEY.generalSpending,
      title: title("gfs", "Expenditures and Other Uses"),
    },
    tableRows(
      gfs,
      {
        after: /^Expenditures and Other Uses$/,
        end: /^Total Expenditures and Other Uses$/,
        subtotal:
          /^(Total Expenditures Other than Debt ?\/ ?PAYGO|Debt Service and PAYGO Capital Projects)$/,
      },
      doc("gfs"),
    ),
  );
  const revenueGeneral = bookTable(
    ctx,
    {
      ...gfMeta,
      measure: "revenue",
      id: "revenue-general-fund-by-source",
      dimension: "source",
      basisKey: BASIS_KEY.generalRevenueBook,
      title: title("gfs", "Revenue and Other Sources"),
    },
    tableRows(
      gfs,
      { after: /^Revenue and Other Sources$/, end: /^Total Revenue and Other Sources$/ },
      doc("gfs"),
    ),
  );

  // Citywide Personnel Summary: FTEs (Actual, Current Budget, Estimate, Budget) and overtime FTEs.
  const cpsStart = /^\s*Fund \/ Business Area\s+Actual/;
  const cps = readBook(
    ctx,
    doc("cps"),
    [
      { page: 1, start: cpsStart },
      { page: 2, start: cpsStart },
      { page: 3, start: cpsStart, stop: /^Total FTEs$/ },
    ],
    7,
  );
  const fteMeta = {
    measure: "positions" as const,
    dimension: "department" as const,
    precision: 0.1,
    doc: doc("cps"),
    column,
    index: 3,
  };
  const positionsAll = bookTable(
    ctx,
    {
      ...fteMeta,
      id: "positions-all-funds",
      scope: "all_funds",
      basisKey: BASIS_KEY.positionsAll,
      title: title("cps", "Full-Time Equivalents (FTEs) by Fund / Business Area"),
    },
    tableRows(
      cps,
      { after: /^GENERAL FUND$/, end: /^Total FTEs$/, subtotal: /^Total / },
      doc("cps"),
    ),
  );
  const positionsGeneral = bookTable(
    ctx,
    {
      ...fteMeta,
      id: "positions-general-fund",
      scope: "general_fund",
      basisKey: BASIS_KEY.positionsGeneral,
      title: title("cps", "Full-Time Equivalents (FTEs), General Fund"),
    },
    tableRows(
      cps,
      { after: /^GENERAL FUND$/, end: /^Total GENERAL FUND$/, subtotal: /^Total / },
      doc("cps"),
    ),
  );

  tables.push(
    spendingAll,
    spendingGeneral,
    revenueAll,
    revenueGeneral,
    positionsAll,
    positionsGeneral,
  );
  totals.push(
    totalOf(spendingAll, BASIS.citywideSpending),
    totalOf(spendingGeneral, BASIS.generalSpending),
    totalOf(revenueAll, BASIS.citywideRevenue),
    totalOf(revenueGeneral, BASIS.generalRevenueBook),
    totalOf(positionsAll, BASIS.positionsAll),
    totalOf(positionsGeneral, BASIS.positionsGeneral),
  );

  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: stage === "proposed" ? "Mayor's Proposed Budget" : "Adopted Budget",
    role: "budget_year",
    columnLabel: `${b.title}: ${column}`,
    totals,
    tables,
    notes: [
      `Read from the ${b.title} as the Finance Department publishes it, one section per PDF. The column is "${column}" in each table; it names no stage, and the book's title does (${stage}).`,
      "The citywide tables are printed in millions of dollars; the General Fund Summary in whole dollars. The citywide all-funds totals are net of interfund eliminations and leave out Service Chargeback and Internal Service Funds, while the FTE totals include them.",
      "The General Fund departments' lines include General Government (citywide costs budgeted outside the departments) and the General Fund's debt service and pay-as-you-go capital transfers; the book's group subtotals (Public Safety and the like) are not lines.",
      'FTE lines are the Citywide Personnel Summary\'s Fund / Business Area rows: General Fund departments (Fire and Police by cadets, civilians and classified staff) and, for the other funds, the department and fund ("HPW - Combined Utility System").',
    ],
  };
}

// ---- the budget ordinances (dates) ----

interface Ordinance {
  fiscalYear: number;
  /** The ordinance's name on the adopted book's page. */
  name: string;
  url: string;
  /** Page 1 is the Summary of City Council Actions. */
  adopted: { date: string; quote: string };
  /** The fiscal year's first day, from the same summary line. */
  start: { date: string; quote: string };
  filed?: { date: string; page: number; quote: string };
  hearing?: { date: string; page: number; quote: string };
}

const ORDINANCES: Ordinance[] = [
  {
    fiscalYear: 2027,
    name: "FY27 Budget Ordinance",
    url: "https://www.houstontx.gov/sites/default/files/finance/2026/XII_BO_0.pdf",
    adopted: {
      date: "2026-06-10",
      quote:
        "Ord. #2026-0516 Jun 10, 2026 Ordinance approving annual Budget for Fiscal Year 2027 (July 1, 2026",
    },
    start: { date: "2026-07-01", quote: "Fiscal Year 2027 (July 1, 2026" },
    filed: {
      date: "2026-05-04",
      page: 7,
      quote:
        "on May 4, 2026, the Mayor filed with the City Secretary's Office the City's Proposed Budget for Fiscal Year 2027",
    },
    hearing: {
      date: "2026-06-03",
      page: 11,
      quote: "a public hearing on the Proposed Budget was held on Wednesday, June 3, 2026",
    },
  },
  {
    fiscalYear: 2026,
    name: "FY2026 Budget Ordinance",
    url: "https://www.houstontx.gov/sites/default/files/migrated/budget/26budadopt/XII_BO.pdf",
    adopted: {
      date: "2025-06-04",
      quote:
        "Ord. #2025-0478 Jun 4, 2025 Ordinance approving annual Budget for Fiscal Year 2026 (July 1, 2025",
    },
    start: { date: "2025-07-01", quote: "Fiscal Year 2026 (July 1, 2025" },
    filed: {
      date: "2025-05-05",
      page: 7,
      quote:
        "on May 5, 2025, the Mayor of the City of Houston, Texas, filed with the City Secretary a proposed budget",
    },
    hearing: {
      date: "2025-05-21",
      page: 7,
      quote: "a public hearing on the Proposed Budget was held on Wednesday, May 21, 2025",
    },
  },
  {
    fiscalYear: 2025,
    name: "FY2025 Budget Ordinance",
    url: "https://www.houstontx.gov/sites/default/files/migrated/budget/25budadopt/XII_BO.pdf",
    adopted: {
      date: "2024-06-12",
      quote:
        "Ord. #2024-0449 June 12, 2024 Ordinance approving Annual Budget for Fiscal Year 2025 (July 1, 2024",
    },
    start: { date: "2024-07-01", quote: "Fiscal Year 2025 (July 1, 2024" },
  },
  {
    fiscalYear: 2024,
    name: "FY2024 Budget Ordinance",
    url: "https://www.houstontx.gov/sites/default/files/migrated/budget/24budadopt/XII_BO.pdf",
    adopted: {
      date: "2023-06-07",
      quote:
        "Ord. #2023-0422 June 7, 2023 Ordinance approving Annual Budget for Fiscal Year 2024 (July 1, 2023",
    },
    start: { date: "2023-07-01", quote: "Fiscal Year 2024 (July 1, 2023" },
  },
  {
    fiscalYear: 2022,
    name: "FY2022 Budget Ordinance",
    url: "https://www.houstontx.gov/sites/default/files/migrated/budget/22budadopt/XV_BO.pdf",
    adopted: {
      date: "2021-06-02",
      quote:
        "Ord. #2021-436 June 2, 2021 Ordinance approving Annual Budget for Fiscal Year 2022 (July 1,",
    },
    start: { date: "2021-07-01", quote: "Fiscal Year 2022 (July 1, 2021" },
  },
];

const ordinanceDocId = (o: Ordinance) => `fy${o.fiscalYear}-budget-ordinance`;

const ordinanceDocument = (o: Ordinance): DocumentSpec => ({
  id: ordinanceDocId(o),
  title: `FY${o.fiscalYear} Adopted Budget: ${o.name}`,
  publisher: FINANCE,
  url: o.url,
  format: "pdf",
  file: `${ordinanceDocId(o)}.pdf`,
  coversYear: o.fiscalYear,
  terms: BOOK_TERMS,
});

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const o = ORDINANCES.find((x) => x.fiscalYear === fy);
  if (!o) return [];
  const doc = ordinanceDocId(o);
  const at = (page: number, table: string, quote: string) => ({
    doc,
    page,
    pageLabel: pageLabelOf(ctx, doc, page),
    table,
    row: null,
    column: null,
    quote,
  });
  const summary = `Summary of FY${fy} City Council Actions`;
  const ordinance = `Ordinance approving the annual budget for Fiscal Year ${fy}`;
  const out: BudgetEvent[] = [];
  if (o.filed)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_filed",
        date: o.filed.date,
        label: `The Mayor filed the Proposed Budget for Fiscal Year ${fy} with the City Secretary`,
        status: "held",
        receipt: at(o.filed.page, ordinance, o.filed.quote),
      }),
    );
  if (o.hearing)
    out.push(
      quotedEvent(ctx, {
        kind: "hearing",
        date: o.hearing.date,
        label: "City Council's public hearing on the Proposed Budget",
        status: "held",
        receipt: at(o.hearing.page, ordinance, o.hearing.quote),
      }),
    );
  out.push(
    quotedEvent(ctx, {
      kind: "adopted",
      date: o.adopted.date,
      label: `City Council adopted the Fiscal Year ${fy} budget ordinance`,
      status: "held",
      receipt: at(1, summary, o.adopted.quote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: o.start.date,
      label: `Fiscal Year ${fy} begins`,
      status: "held",
      receipt: at(1, summary, o.start.quote),
    }),
  );
  return out;
}

// ---- the Budget dataset (FY 2018 to FY 2025) ----

/** The Budget dataset's resource for each year ("Budget 2024"). */
const RESOURCES: Record<number, string> = {
  2025: "ca555c64-5d76-4099-842f-0b31c59358a9",
  2024: "4d2ef99b-b1fa-4779-8b08-2aa4b4f89189",
  2023: "cf7498c0-efcc-47fc-a943-71433cb7b650",
  2022: "3bd45adf-c390-4f12-94af-61ae0db7d04b",
  2021: "395b6c04-69ec-4eb2-95a7-26b092ea42e9",
  2020: "4902d954-dd7a-466b-af6c-e35ea88ee5cd",
  2019: "64bfb56c-cfb5-4c96-bebd-d317f08f809e",
  2018: "fff32f0e-69eb-4f65-8873-440af4dfb6b4",
};

const DATA_YEARS = Object.keys(RESOURCES)
  .map(Number)
  .sort((a, b) => b - a);

const resourceOf = (fy: number): string => {
  const id = RESOURCES[fy];
  if (!id) throw new Error(`no Budget resource for FY ${fy}`);
  return id;
};

type DataQuery = "department" | "fund" | "generalDepartment" | "source" | "generalSource";

const DATA_QUERIES: Record<DataQuery, Omit<CkanQuery, "resource" | "fiscalYear">> = {
  department: { group: "Department Name", kind: "Expenditures", funds: "budget" },
  fund: { group: "Fund Name", kind: "Expenditures", funds: "budget" },
  generalDepartment: { group: "Department Name", kind: "Expenditures", funds: "general" },
  source: { group: "GL Category", kind: "Revenues", funds: "budget" },
  generalSource: { group: "GL Category", kind: "Revenues", funds: "general" },
};

const PACKAGE_DOC = "budget-dataset-package";
const fieldsDocId = (fy: number) => `fy${fy}-budget-dataset-fields`;
const dataDocId = (fy: number, q: DataQuery) =>
  `fy${fy}-budget-dataset-${q.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/** How a query reads, for titles and the receipts' page label. */
function queryLabel(q: DataQuery): string {
  const spec = DATA_QUERIES[q];
  const rows = spec.kind === "Expenditures" ? "expenditure rows" : "revenue rows";
  const funds =
    spec.funds === "general"
      ? "of the General Fund (Fund ID 1000)"
      : "of the General, Enterprise and Special Revenue Funds";
  return `sum of Adopted by ${spec.group}, ${rows} ${funds}, with the ROLLUP total`;
}

const resourceTitle = (fy: number) => `Budget ${fy}`;

const dataDocuments = (fy: number): DocumentSpec[] => [
  {
    id: fieldsDocId(fy),
    title: `${resourceTitle(fy)}: field definitions (data.houstontx.gov datastore)`,
    publisher: FINANCE,
    url: ckanFieldsUrl(resourceOf(fy)),
    format: "json",
    file: `${fieldsDocId(fy)}.json`,
    coversYear: fy,
    terms: DATA_TERMS,
  },
  ...(Object.keys(DATA_QUERIES) as DataQuery[]).map((q) => ({
    id: dataDocId(fy, q),
    title: `${resourceTitle(fy)}, Adopted: ${queryLabel(q)} (data.houstontx.gov datastore query)`,
    publisher: FINANCE,
    url: ckanSqlUrl({ ...DATA_QUERIES[q], resource: resourceOf(fy), fiscalYear: fy }),
    format: "json" as const,
    file: `${dataDocId(fy, q)}.json`,
    coversYear: fy,
    terms: DATA_TERMS,
  })),
];

const DATA_COLUMN = "Adopted";

function dataSnapshot(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const name = resourceName(ctx, PACKAGE_DOC, resourceOf(fy));
  if (name !== resourceTitle(fy))
    throw new Error(`resource ${resourceOf(fy)} is named "${name}", expected "Budget ${fy}"`);
  const edition = editionStage(name, DATA_COLUMN);
  if (edition.fiscalYear !== fy) throw new Error(`"${name}" is not FY ${fy}`);
  adoptedDefinition(ctx, fieldsDocId(fy));
  const table = (
    id: string,
    q: DataQuery,
    fields: {
      measure: "spending" | "revenue";
      scope: "all_funds" | "general_fund";
      dimension: "department" | "fund" | "source";
      basisKey: string;
    },
  ) =>
    ckanTable(ctx, {
      id,
      ...fields,
      precision: 1,
      doc: dataDocId(fy, q),
      page: null,
      pageLabel: `data.houstontx.gov datastore query: ${queryLabel(q)}`,
      title: `${name} (Finance Department Budget dataset), Adopted: ${queryLabel(q)}`,
      column: DATA_COLUMN,
      totalLabel: "ROLLUP total (all rows of the query)",
    });
  const byDepartment = table("spending-all-funds-by-department", "department", {
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: BASIS_KEY.budgetFundsSpending,
  });
  const byFund = table("spending-all-funds-by-fund", "fund", {
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_KEY.budgetFundsSpending,
  });
  const generalByDepartment = table("spending-general-fund-by-department", "generalDepartment", {
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS_KEY.generalSpending,
  });
  const bySource = table("revenue-all-funds-by-source", "source", {
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: BASIS_KEY.budgetFundsRevenue,
  });
  const generalBySource = table("revenue-general-fund-by-source", "generalSource", {
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS_KEY.generalRevenueData,
  });
  return {
    id: `fy${fy}-${edition.stage}`,
    fiscalYear: fy,
    stage: edition.stage,
    stageLabel: "Adopted Budget",
    role: "budget_year",
    columnLabel: `${name} (data.houstontx.gov): ${DATA_COLUMN}`,
    totals: [
      totalOf(byDepartment, BASIS.budgetFundsSpending),
      totalOf(generalByDepartment, BASIS.generalSpending),
      totalOf(bySource, BASIS.budgetFundsRevenue),
      totalOf(generalBySource, BASIS.generalRevenueData),
    ],
    tables: [byDepartment, byFund, generalByDepartment, bySource, generalBySource],
    notes: [
      `Read from the Finance Department's Budget dataset on data.houstontx.gov (resource "${name}"), whose Adopted column the dataset defines as the Annual Operating Budget City Council passes in June. The dataset has one row per fund, department and GL account and prints no totals: each table is a sum the portal's datastore computes (datastore_search_sql), and its total is the same query's ROLLUP row.`,
      "The budget book of this year is published as scanned pages, so its tables are not read. The dataset's adopted General Fund expenditures equal the books' General Fund Total Expenditures and Other Uses; its all-funds figures are gross of transfers between funds, unlike the book's citywide summaries, which are net of interfund eliminations.",
      "No proposed budget and no FTEs are recorded for this year: the dataset holds the adopted budget only and no positions.",
      'Department and fund names are as the dataset spells them, which differs from the books ("Houston Police Department-HPD", "Wtr&SwrSystOperating").',
    ],
  };
}

// ---- the place ----

const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.flatMap(bookDocuments),
  ...ORDINANCES.map(ordinanceDocument),
  {
    id: PACKAGE_DOC,
    title: "Budget (dataset record on data.houstontx.gov: resources and their names)",
    publisher: FINANCE,
    url: ckanPackageUrl(BUDGET_PACKAGE),
    format: "json",
    file: `${PACKAGE_DOC}.json`,
    coversYear: 2025,
    terms: DATA_TERMS,
  },
  ...DATA_YEARS.flatMap(dataDocuments),
];

const cycleLabel = (fy: number) => `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`;

function bookCycle(ctx: PlaceContext, fy: number): CycleDraft {
  const books = BOOKS.filter((b) => b.fiscalYear === fy);
  return {
    cycle: `fy${fy}`,
    cycleLabel: cycleLabel(fy),
    cadence: "annual",
    events: events(ctx, fy),
    snapshots: books.map((b) => bookSnapshot(ctx, b)),
    notes: [
      "The Mayor's Proposed Budget is the book the Mayor files with the City Secretary in May; the Adopted Budget is the book as City Council amended and adopted it by ordinance. Dates come from the budget ordinance, printed in the adopted book.",
      "City Council's budget workshops and committee briefings in May are not recorded: the ordinance does not date them.",
    ],
  };
}

function dataCycle(ctx: PlaceContext, fy: number): CycleDraft {
  const ordinance = ORDINANCES.some((o) => o.fiscalYear === fy);
  return {
    cycle: `fy${fy}`,
    cycleLabel: cycleLabel(fy),
    cadence: "annual",
    events: events(ctx, fy),
    snapshots: [dataSnapshot(ctx, fy)],
    notes: [
      "Adopted budget only, from the Finance Department's Budget dataset: the proposed and adopted books of this year are published as scanned pages without a readable text layer.",
      ordinance
        ? "Dates come from the summary of City Council actions printed with the budget ordinance in the adopted book; the rest of the ordinance (the filing and hearing dates) is a scan."
        : "No dates are recorded: the budget ordinance printed in this year's adopted book is a scan.",
    ],
  };
}

export const HOUSTON: PlaceBudgetSpec = {
  placeId: "4835000",
  placeName: "Houston",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => [
    bookCycle(ctx, 2027),
    bookCycle(ctx, 2026),
    ...DATA_YEARS.map((fy) => dataCycle(ctx, fy)),
  ],
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the adopted budget is set in June before the year; Census counts what was spent.",
          "Transfers between funds: the Budget dataset counts each fund's budget gross, so a transfer (the General Fund's transfers for debt service and to the drainage fund, transfers between utility funds) is counted in the fund that transfers and again in the fund that spends; Census counts each dollar once. The FY 2024 adopted book's citywide total, net of interfund eliminations, is $6,183 million against this $6,783 million.",
          "Utilities: the Combined Utility System (water and sewer) is in the budget and outside Census general expenditure (utility expenditure).",
          "Debt principal: the debt service funds' principal payments are in the budget; Census expenditure leaves out debt retirement.",
          "Capital: the Capital Improvement Plan is adopted apart from the operating budget and is largely paid from bond proceeds, which Census general expenditure counts as capital outlay; the operating budget holds only pay-as-you-go transfers.",
          "Internal Service and Service Chargeback Funds are not in this total (the dataset holds them; the ordinance does not adopt them).",
        ],
      },
    ],
    unavailable: null,
  },
};
