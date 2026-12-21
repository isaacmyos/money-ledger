// City of Raleigh, North Carolina (3755000). The fiscal year runs July 1 to June 30 and is named for
// the year it ends: FY 2019 is July 1, 2018 to June 30, 2019. The City Manager presents a Proposed
// Budget in May and the City Council adopts the budget ordinance in June.
//
// Source: the City's two adopted budget datasets on its open data site (data.raleighnc.gov, an
// ArcGIS Hub; the layers are served by services.arcgis.com), read with ./arcgis.ts:
// - "Adopted Expense Budget" (item cf76b49c6bb743f3a413b5bdb5868c9e): "All adopted expense budgets
//   from FY2012 through the latest, most current FY", one row per fund, department, program and
//   account, FY2012 to FY2019 (the item says "Update Frequency: Never, Time Period: 2012-2019");
// - "Adopted Revenue Budget" (item 0913d9e82b48414dafae0e60569f1158), the same rows for revenue.
// The layers' names and item descriptions say the edition, "adopted", and the stage comes from
// that edition. They hold no proposed budget. Neither prints a total, so each table is a grouped
// sum and each total an ungrouped sum, both computed by the City's ArcGIS server, one query
// document per table across all eight years. For every year the revenue rows add up to the expense
// rows within $1,503 (FY 2019: both $1,146,310,812), as a balanced budget ordinance requires.
//
// Fetching (2026-12-13, curl, the shared User-Agent; nothing used Chrome):
// - raleighnc.gov and www.raleighnc.gov answer every request, robots.txt included, with a
//   Cloudflare challenge (HTTP 403, cf-mitigated: challenge). Under the bot-block rule they are
//   blocked: the Budget and Management Services pages, the City Manager's Proposed Budget books and
//   the adopted budget books (FY 2020 to FY 2027 included) were not read, nor any date source.
// - raleigh.legistar.com (Council agendas and the budget ordinances) answers robots.txt with an
//   Akamai 403 ("Access Denied"): blocked.
// - data.raleighnc.gov and data-ral.opendata.arcgis.com: robots.txt sets Crawl-delay: 60 and
//   disallows /sites/, /admin/, /sessions/, /groups/, /people/ and /workspace/; nothing was
//   requested there apart from robots.txt. Its "Budget" Hub page links only a Power BI report.
// - services.arcgis.com answers /robots.txt with ArcGIS's own HTTP 403 "Invalid URL" (not a
//   CDN bot block): no robots.txt, which RFC 9309 and pipeline/lib/fetch/robots.ts treat as allowed.
//   www.arcgis.com's robots.txt has no Disallow rule (used for item metadata only).
//
// Not recorded, and why:
// - Every proposed budget, and adopted budgets from FY 2020: only on raleighnc.gov (blocked).
// - Events: the dates of proposal, hearings and adoption are on raleighnc.gov and Legistar
//   (blocked); the datasets give none.
// - Positions: the datasets have no FTE.
// - "Adopted Revenue Budget Current Fiscal Year" (a8b2be430a494c24a5673664939d019f): its query
//   endpoint answers "Unable to perform query", and the multi-year layer covers the same rows.
// - Revenue by Account_Type for FY 2012 to FY 2017: the layer files every row of those years under
//   "DNU Unknown Breakdown" (apart from a few), so revenue by source for those years is read by
//   account (Account_Description) instead.
import type { BudgetSnapshot, BudgetTable, BudgetTotal } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { arcgisSum, arcgisTable, arcgisUrl, type ArcgisCite } from "./arcgis.ts";
import { lastOf } from "../../../shared/must.ts";

const PUBLISHER = "City of Raleigh (Open Data, ArcGIS Online organization OpenData_ral)";
const TERMS =
  "Open data published by the City of Raleigh under the Open Raleigh Data Policy (data.raleighnc.gov), which disclaims warranties; reused with attribution";

export const FISCAL_YEARS = [2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019] as const;

const GF = "Fund_Description = 'General Fund'";
const NOT_GF = "Fund_Description <> 'General Fund'";

type Layer = "expense" | "revenue";

const LAYERS: Record<Layer, { service: string; name: string }> = {
  expense: { service: "Adopted_Expense_Budget", name: "Adopted Expense Budget" },
  revenue: { service: "Adopted_Revenue_Budget", name: "Adopted Revenue Budget" },
};

interface Query {
  layer: Layer;
  group?: string;
  where?: string;
  /** How the query reads, for titles and page labels. */
  label: string;
}

/** The queries read, each one document covering FY 2012 to FY 2019. */
export const QUERIES = {
  "expense-total": { layer: "expense", label: "sum by Budget_Year" },
  "expense-gf-total": {
    layer: "expense",
    where: GF,
    label: "sum by Budget_Year, rows whose Fund_Description is General Fund",
  },
  "expense-other-total": {
    layer: "expense",
    where: NOT_GF,
    label: "sum by Budget_Year, rows whose Fund_Description is not General Fund",
  },
  "expense-by-fund": {
    layer: "expense",
    group: "Fund_Description",
    label: "sum by Budget_Year and Fund_Description",
  },
  "expense-by-department": {
    layer: "expense",
    group: "DeptID_Description",
    label: "sum by Budget_Year and DeptID_Description",
  },
  "expense-by-account-type": {
    layer: "expense",
    group: "Account_Type",
    label: "sum by Budget_Year and Account_Type",
  },
  "expense-gf-by-department": {
    layer: "expense",
    group: "DeptID_Description",
    where: GF,
    label: "sum by Budget_Year and DeptID_Description, rows whose Fund_Description is General Fund",
  },
  "revenue-total": { layer: "revenue", label: "sum by Budget_Year" },
  "revenue-gf-total": {
    layer: "revenue",
    where: GF,
    label: "sum by Budget_Year, rows whose Fund_Description is General Fund",
  },
  "revenue-other-total": {
    layer: "revenue",
    where: NOT_GF,
    label: "sum by Budget_Year, rows whose Fund_Description is not General Fund",
  },
  "revenue-by-fund": {
    layer: "revenue",
    group: "Fund_Description",
    label: "sum by Budget_Year and Fund_Description",
  },
  "revenue-by-account-type": {
    layer: "revenue",
    group: "Account_Type",
    where: "Budget_Year >= 2018",
    label: "sum by Budget_Year and Account_Type, FY2018 and later",
  },
  "revenue-gf-by-account-type": {
    layer: "revenue",
    group: "Account_Type",
    where: `Budget_Year >= 2018 AND ${GF}`,
    label:
      "sum by Budget_Year and Account_Type, FY2018 and later, rows whose Fund_Description is General Fund",
  },
  "revenue-by-account": {
    layer: "revenue",
    group: "Account_Description",
    where: "Budget_Year <= 2017",
    label: "sum by Budget_Year and Account_Description, FY2017 and earlier",
  },
  "revenue-gf-by-account": {
    layer: "revenue",
    group: "Account_Description",
    where: `Budget_Year <= 2017 AND ${GF}`,
    label:
      "sum by Budget_Year and Account_Description, FY2017 and earlier, rows whose Fund_Description is General Fund",
  },
} as const satisfies Record<string, Query>;

export type QueryKey = keyof typeof QUERIES;

const docId = (q: QueryKey) => `open-data-${q}`;

function queryDocument(q: QueryKey): DocumentSpec {
  const spec: Query = QUERIES[q];
  const layer = LAYERS[spec.layer];
  return {
    id: docId(q),
    title: `City of Raleigh ${layer.name} (open data), FY2012 to FY2019: Budget_Amount, ${spec.label} (ArcGIS query)`,
    publisher: PUBLISHER,
    url: arcgisUrl({ service: layer.service, group: spec.group, where: spec.where }),
    format: "json",
    file: `${docId(q)}.json`,
    coversYear: 2019,
    terms: TERMS,
  };
}

const EXPENSE_BASIS_KEY = "raleigh-adopted-expense-dataset";
const REVENUE_BASIS_KEY = "raleigh-adopted-revenue-dataset";

const EXPENSE_BASIS =
  "Every row of the City's Adopted Expense Budget dataset for the fiscal year (all funds the dataset holds: the General Fund, debt service, enterprise funds such as Public Utilities, Stormwater, Solid Waste, Parking, Transit and the Convention Center, special revenue and grant funds), as summed by the City's ArcGIS server. Interfund expenditures and transfers out are counted in the paying fund and again where the receiving fund spends them. The City's budget books, which print its own headline total, could not be read from this workspace, so this sum is not compared with a printed total.";
const REVENUE_BASIS =
  "Budgeted revenue estimate: every row of the City's Adopted Revenue Budget dataset for the fiscal year, as summed by the City's ArcGIS server. It includes transfers in from other funds and appropriations of fund balance (\"Prior Year Revenue Approp\"), which balance the budget but are not new revenue. An estimate adopted with the budget, not actual collections.";

const columnOf = (layer: Layer, fy: number) =>
  `${LAYERS[layer].name}: Budget_Amount, Budget_Year ${fy}`;

function snapshot(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const cite = (q: QueryKey): ArcgisCite => {
    const spec: Query = QUERIES[q];
    return {
      doc: docId(q),
      pageLabel: `ArcGIS query on ${LAYERS[spec.layer].name}: ${spec.label}; row Budget_Year ${fy}`,
      table: `${LAYERS[spec.layer].name}, ${spec.label}`,
      column: columnOf(spec.layer, fy),
    };
  };
  const table = (
    id: string,
    q: QueryKey,
    total: QueryKey,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey">,
  ): BudgetTable => {
    const spec: Query = QUERIES[q];
    if (!spec.group) throw new Error(`${q} is not a grouped query`);
    const c = cite(q);
    const title = fields.measure === "revenue" ? `Budgeted revenue estimate (${c.table})` : c.table;
    return arcgisTable(ctx, {
      id,
      ...fields,
      precision: 1,
      doc: c.doc,
      page: null,
      pageLabel: c.pageLabel,
      title,
      group: spec.group,
      column: c.column,
      fiscalYear: fy,
      total: cite(total),
    });
  };
  const total = (
    q: QueryKey,
    measure: "spending" | "revenue",
    scope: BudgetTotal["scope"],
  ): BudgetTotal => {
    const basisKey = measure === "spending" ? EXPENSE_BASIS_KEY : REVENUE_BASIS_KEY;
    const basis = measure === "spending" ? EXPENSE_BASIS : REVENUE_BASIS;
    const c = cite(q);
    const value = arcgisSum(
      ctx,
      measure === "revenue" ? { ...c, table: `Budgeted revenue estimate (${c.table})` } : c,
      fy,
    );
    return { measure, scope, basisKey, basis, value };
  };
  const spending = { measure: "spending", basisKey: EXPENSE_BASIS_KEY } as const;
  const revenue = { measure: "revenue", basisKey: REVENUE_BASIS_KEY } as const;
  const bySource: QueryKey = fy >= 2018 ? "revenue-by-account-type" : "revenue-by-account";
  const gfBySource: QueryKey = fy >= 2018 ? "revenue-gf-by-account-type" : "revenue-gf-by-account";

  const tables: BudgetTable[] = [
    table("spending-all-funds-by-fund", "expense-by-fund", "expense-total", {
      ...spending,
      scope: "all_funds",
      dimension: "fund",
    }),
    table("spending-all-funds-by-department", "expense-by-department", "expense-total", {
      ...spending,
      scope: "all_funds",
      dimension: "department",
    }),
    table("spending-all-funds-by-account-type", "expense-by-account-type", "expense-total", {
      ...spending,
      scope: "all_funds",
      dimension: "category",
    }),
    table("spending-general-fund-by-department", "expense-gf-by-department", "expense-gf-total", {
      ...spending,
      scope: "general_fund",
      dimension: "department",
    }),
    table("revenue-all-funds-by-fund", "revenue-by-fund", "revenue-total", {
      ...revenue,
      scope: "all_funds",
      dimension: "fund",
    }),
    table("revenue-all-funds-by-source", bySource, "revenue-total", {
      ...revenue,
      scope: "all_funds",
      dimension: "source",
    }),
    table("revenue-general-fund-by-source", gfBySource, "revenue-gf-total", {
      ...revenue,
      scope: "general_fund",
      dimension: "source",
    }),
  ];

  const notes = [
    "Read from the City of Raleigh's Adopted Expense Budget and Adopted Revenue Budget datasets on its open data site; each figure is a sum the City's ArcGIS server computes over the dataset's rows (the datasets print no totals). The City's budget book for the year could not be read (raleighnc.gov answers this workspace with a Cloudflare challenge).",
    'Department, fund and account names are as the datasets store them, cut at 30 characters ("Community Dev Block Grant (Cdb").',
    fy >= 2018
      ? "Revenue by source is by the dataset's Account_Type (its revenue categories)."
      : 'Revenue by source is by account (Account_Description): for FY 2012 to FY 2017 the dataset files nearly every revenue row under the Account_Type "DNU Unknown Breakdown".',
  ];

  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel:
      "Adopted budget (City of Raleigh open data: Adopted Expense Budget and Adopted Revenue Budget)",
    role: "budget_year",
    columnLabel: `Adopted Expense Budget, Budget_Year ${fy}`,
    totals: [
      total("expense-total", "spending", "all_funds"),
      total("expense-gf-total", "spending", "general_fund"),
      total("expense-other-total", "spending", "non_general_fund"),
      total("revenue-total", "revenue", "all_funds"),
      total("revenue-gf-total", "revenue", "general_fund"),
      total("revenue-other-total", "revenue", "non_general_fund"),
    ],
    tables,
    notes,
  };
}

const CYCLE_NOTES = [
  "Adopted budget only. The City Manager's Proposed Budget is published on raleighnc.gov, which answers this workspace with a Cloudflare challenge (HTTP 403), so no proposed figures are recorded; the City's open data site has no proposed budget dataset.",
  "No dates are recorded: the City Manager's presentation, the public hearing and the Council's adoption of the budget ordinance are documented on raleighnc.gov and raleigh.legistar.com, which this workspace cannot read (Cloudflare and Akamai 403s).",
];

/** On the latest cycle: why nothing after it is recorded (rechecked December 21, 2026). */
const LATER_YEARS_NOTE =
  "Later budgets are not recorded. The City's open data tables end with FY 2019 (their description says \"Update Frequency: Never\"), and its budget books from FY 2020 on are posted only on raleighnc.gov, which doesn't allow automated collection (checked December 21, 2026).";

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  return {
    cycle: `fy${fy}`,
    cycleLabel: `FY ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: [],
    snapshots: [snapshot(ctx, fy)],
    notes: fy === lastOf(FISCAL_YEARS) ? [...CYCLE_NOTES, LATER_YEARS_NOTE] : CYCLE_NOTES,
  };
}

export const RALEIGH: PlaceBudgetSpec = {
  placeId: "3755000",
  placeName: "Raleigh",
  fiscalYearStartMonth: 7,
  documents: (Object.keys(QUERIES) as QueryKey[]).map(queryDocument),
  cycles: (ctx) => [...FISCAL_YEARS].reverse().map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2019,
        cycle: "fy2019",
        snapshot: "fy2019-adopted",
        differences: [
          "Census's latest year is fiscal 2024, but the City's adopted budget datasets end with FY 2019 and its budget books (raleighnc.gov) cannot be read from this workspace, so the comparison is fiscal 2019.",
          "Plan versus spending: the adopted budget is set before the year; Census counts what was spent.",
          "Transfers: the budget dataset counts interfund expenditures ($269,313,631 in FY 2019) and transfers out ($62,588,269) in the paying fund and again where the receiving fund spends them; Census counts each dollar once.",
          "Utilities: the Public Utilities Fund (water and sewer, $235,472,453 in FY 2019), its debt service fund and the water and sewer infrastructure funds are in the budget; Census counts utility spending outside general expenditure.",
          "Capital: capital projects funded by bonds and appropriations of earlier years are in Census's spending of the year and not in the year's operating budget dataset.",
        ],
      },
    ],
    unavailable: null,
  },
};
