// City and County of Honolulu (1517000). The fiscal year runs from July 1 to June 30: FY 2027 is
// July 1, 2026 to June 30, 2027. By early March the Mayor submits the executive operating budget
// (and the capital budget) to the City Council as bills; the Council amends and passes them in
// June, and they become ordinances when the Mayor signs them or lets them become law.
//
// Figures come from the Department of Budget and Fiscal Services' budget datasets on
// data.honolulu.gov, which label their edition in their names ("Proposed FY27 Budget", "Adopted
// FY25 Budget"): one row per department, division, fund and object code, and no totals. Every
// figure is the sum of the rows, added by the pipeline and recorded as derived (./socrata.ts). The
// stage is read from the dataset's name in its metadata (editionStage), never from a column.
// Dates come from the Mayor's news releases on www.honolulu.gov.
//
// Not recorded, and why:
// - The budget books and ordinances. BFS's Executive Program and Budget page links the FY 2022 to
//   FY 2027 operating budget books, bills and ordinances on hnldoc.ehawaii.gov, which answers the
//   workspace with HTTP 403 (its robots.txt too), and the FY 2021 and earlier ones on
//   www4.honolulu.gov, whose robots.txt disallows every path for all agents. So revenue (the
//   budgeted revenue estimates are printed only in the books), positions and the ordinances' totals
//   are not recorded, and the datasets cannot be checked against the ordinances.
// - FY 2027 adopted, until the budgets lead approves a stage alias: the "Adopted FY27 Budget"
//   dataset heads its budget-year column "FY 2027 Proposed Budget" (docs/budgets-requests.md). The
//   snapshot is built only once ./aliases.ts declares that header as the adopted stage.
// - FY 2026 adopted as its own edition: data.honolulu.gov has no Adopted FY26 Budget dataset, and
//   Ordinance 25-38 is on hnldoc.ehawaii.gov. It is read instead from the Adopted FY27 Budget
//   dataset's "FY 2026 Budget" column, as a labeled restatement (prior_year_restated): in every year
//   that can be checked (FY 2020 to FY 2025) the next year's datasets restate the adopted dataset
//   exactly, department by department; the pipeline checks this on every run
//   (checkRestatements) and stops the place if any year differs.
// - FY 2020 proposed: the Proposed FY20 Budget dataset's column names are its first data row
//   ("op_dhr", "_110", "_0_1"...), so its columns cannot be identified. FY 2019 and earlier are not
//   read. The Adopted FY20 and Proposed FY21 Budget datasets each have one unlabeled row holding
//   exactly the sum of the other rows; it is checked, not added (Edition.totalRow).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { aliasStage } from "../lib/stage-aliases.ts";
import {
  columnsUrl,
  datasetNameOf,
  datasetSums,
  metadataUrl,
  rowsUrl,
  sumTable,
  sumValue,
  type Edition,
  type SumCite,
} from "./socrata.ts";

const BFS =
  "City and County of Honolulu, Department of Budget and Fiscal Services (data.honolulu.gov)";
const MAYOR = "City and County of Honolulu, Office of the Mayor";
const DATA_TERMS =
  "Open data published by the City and County of Honolulu on data.honolulu.gov under the portal's terms of use; reused with attribution";
const NEWS_TERMS =
  "News release published by the Office of the Mayor, City and County of Honolulu, on www.honolulu.gov; quoted for dates with attribution";

const edition = (
  fiscalYear: number,
  stage: BudgetStage,
  dataset: string,
  codes: { departmentCode: string; fundCode: string } = {
    departmentCode: "department",
    fundCode: "fund",
  },
): Edition => ({
  fiscalYear,
  stage,
  dataset,
  field: `fy_${fiscalYear}_${stage === "adopted" && fiscalYear !== 2027 ? "adopted" : "proposed"}_budget`,
  ...codes,
});

/** The FY 2027 adopted dataset's budget-year column, as the snapshot would record it. */
const FY2027_ADOPTED_COLUMN = "Adopted FY27 Budget: FY 2027 Proposed Budget";

/**
 * Whether an approved alias reads the FY 2027 adopted dataset's column as the adopted stage. Until
 * the budgets lead approves one (docs/budgets-requests.md), that snapshot is not built.
 */
export const FY2027_ADOPTED_READY = aliasStage(FY2027_ADOPTED_COLUMN) === "adopted";

export const EDITIONS: Edition[] = [
  edition(2027, "proposed", "puaw-t6sa"),
  ...(FY2027_ADOPTED_READY ? [edition(2027, "adopted", "i2hb-dkds")] : []),
  edition(2026, "proposed", "7sq2-y9vx"),
  {
    fiscalYear: 2026,
    stage: "adopted",
    dataset: "i2hb-dkds",
    field: "fy_2026_budget",
    departmentCode: "department",
    fundCode: "fund",
    restatedIn: 2027,
  },
  edition(2025, "proposed", "mpdv-p8pt"),
  edition(2025, "adopted", "4mj2-5un8"),
  edition(2024, "proposed", "ejp8-2fun"),
  edition(2024, "adopted", "p45d-q3xd"),
  edition(2023, "proposed", "6s4t-8syz"),
  edition(2023, "adopted", "rqrs-32nd"),
  edition(2022, "proposed", "hi8x-h7cf", { departmentCode: "dept", fundCode: "fund_code" }),
  edition(2022, "adopted", "k8va-67va"),
  { ...edition(2021, "proposed", "cgu9-vsgm"), totalRow: true },
  edition(2021, "adopted", "dxdd-mf4t"),
  { ...edition(2020, "adopted", "cxe8-45ut"), totalRow: true },
];

const prefix = (e: Edition) => `fy${e.fiscalYear}-${e.stage}`;
/** The metadata and columns documents are the dataset's; the rows document is one column's. */
const docIds = (e: Edition) => ({
  rows: `${e.dataset}-${e.field.replace(/_/g, "-")}-rows`,
  metadata: `${e.dataset}-metadata`,
  columns: `${e.dataset}-columns`,
});

function editionDocuments(e: Edition): DocumentSpec[] {
  const ids = docIds(e);
  const name = datasetNameOf(e);
  const year = e.restatedIn ?? e.fiscalYear;
  const common = { publisher: BFS, format: "json" as const, coversYear: year, terms: DATA_TERMS };
  return [
    {
      ...common,
      id: ids.metadata,
      title: `${name} (dataset ${e.dataset}, metadata)`,
      url: metadataUrl(e),
      file: `${ids.metadata}.json`,
    },
    {
      ...common,
      id: ids.columns,
      title: `${name} (dataset ${e.dataset}, columns)`,
      url: columnsUrl(e),
      file: `${ids.columns}.json`,
    },
    {
      ...common,
      id: ids.rows,
      title: `${name} (dataset ${e.dataset}, every row: department, fund and the column ${e.field})`,
      url: rowsUrl(e),
      file: `${ids.rows}.json`,
    },
  ];
}

/** A Mayor's news release used for dates. */
interface Release {
  id: string;
  fiscalYear: number;
  title: string;
  slug: string;
}

const RELEASES: Release[] = [
  {
    id: "release-2026-03-02",
    fiscalYear: 2027,
    title:
      "Mayor Blangiardi delivers disciplined $5.08 billion proposed budget amid economic uncertainty",
    slug: "mayor-blangiardi-delivers-disciplined-5-08-billion-proposed-budget-amid-economic-uncertainty",
  },
  {
    id: "release-2025-02-28",
    fiscalYear: 2026,
    title:
      "Mayor Blangiardi submits Fiscal Year 2026 budget proposals to the Honolulu City Council",
    slug: "mayor-blangiardi-submits-fiscal-year-2026-budget-proposals-to-the-honolulu-city-council",
  },
  {
    id: "release-2024-03-01",
    fiscalYear: 2025,
    title: "Mayor Blangiardi submits FY2025 budget proposals to Honolulu City Council",
    slug: "mayor-blangiardi-submits-fy2025-budget-proposals-to-honolulu-city-council",
  },
  {
    id: "release-2024-06-24",
    fiscalYear: 2025,
    title: "Mayor Blangiardi signs City’s FY25 budget bills into law",
    slug: "mayor-blangiardi-signs-citys-fy25-budget-bills-into-law",
  },
  {
    id: "release-2023-03-02",
    fiscalYear: 2024,
    title:
      "Commitment to affordable housing highlighted as Mayor Blangiardi submits proposed FY24 budget",
    slug: "commitment-to-affordable-housinghighlighted-as-mayor-blangiardi-submits-proposed-fy24-budget",
  },
  {
    id: "release-2019-06-21",
    fiscalYear: 2020,
    title: "Mayor renders decision on city and HART budget bills",
    slug: "mayor-renders-decision-on-city-and-hart-budget-bills",
  },
  {
    id: "release-2020-06-17",
    fiscalYear: 2021,
    title: "Mayor Caldwell takes action on Fiscal Year 2021 Budget Bills",
    slug: "mayor-caldwell-takes-action-on-fiscal-year-2021-budget-bills",
  },
];

const releaseDocument = (r: Release): DocumentSpec => ({
  id: r.id,
  title: `${r.title} (news release, Office of the Mayor)`,
  publisher: MAYOR,
  url: `https://www.honolulu.gov/mayor/${r.slug}/`,
  format: "html",
  file: `${r.id}.html`,
  coversYear: r.fiscalYear,
  terms: NEWS_TERMS,
});

/**
 * The next year's restatement of each adopted budget that has its own dataset: the "FY N Budget"
 * column of a dataset of year N + 1. Each must equal the adopted dataset (and the two FY 2027
 * datasets must agree on FY 2026), department by department, or the place stops: that is what
 * makes the FY 2026 restatement a fair stand-in for the missing Adopted FY26 Budget dataset.
 */
const restated = (year: number, stage: BudgetStage, dataset: string): Edition => ({
  ...edition(year, stage, dataset),
  field: `fy_${year}_budget`,
  restatedIn: year + 1,
});

export const RESTATEMENTS: { label: string; a: Edition; b: Edition }[] = [
  ...[
    { year: 2020, next: restated(2020, "adopted", "dxdd-mf4t") },
    { year: 2021, next: restated(2021, "adopted", "k8va-67va") },
    { year: 2022, next: restated(2022, "adopted", "rqrs-32nd") },
    { year: 2023, next: restated(2023, "adopted", "p45d-q3xd") },
    { year: 2024, next: restated(2024, "adopted", "4mj2-5un8") },
    { year: 2025, next: restated(2025, "proposed", "7sq2-y9vx") },
  ].map(({ year, next }) => {
    const a = EDITIONS.find((e) => e.fiscalYear === year && e.stage === "adopted" && !e.restatedIn);
    if (!a) throw new Error(`no adopted edition for FY ${year}`);
    return { label: `FY ${year} adopted, restated a year later`, a, b: next };
  }),
  {
    label: "FY 2026 as the two FY 2027 datasets restate it",
    a: restated(2026, "proposed", "puaw-t6sa"),
    b: restated(2026, "adopted", "i2hb-dkds"),
  },
];

/** Each document once: two editions read from one dataset share its metadata and columns. */
const DOCUMENTS: DocumentSpec[] = [
  ...EDITIONS.flatMap(editionDocuments),
  ...RESTATEMENTS.flatMap((r) => editionDocuments(r.b)),
  ...RESTATEMENTS.flatMap((r) => editionDocuments(r.a)),
  ...RELEASES.map(releaseDocument),
].filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i);

const BASIS_KEY = "hnl-departmental-operating";

const WHAT: Record<BudgetStage, string> = {
  proposed: "the Mayor's proposed executive operating budget",
  adopted: "the executive operating budget as adopted",
};

function basis(stage: BudgetStage, scope: "all" | "general" | "other"): string {
  const rows =
    scope === "all"
      ? "every row of the dataset, all funds"
      : scope === "general"
        ? "the rows of the General Fund (fund 110)"
        : "the rows of every fund other than the General Fund";
  return `Departmental operating budgets in ${WHAT[stage]}, as the Department of Budget and Fiscal Services publishes them on data.honolulu.gov: ${rows} (one row per department, division, fund and object code). The dataset covers only the executive departments it lists; it has no rows for debt service or any other part of the operating budget outside those departments, nor for the separate legislative, capital and rapid-transit (HART) budgets, so it is smaller than the operating budget total the Mayor announces. A budget sets ceilings on spending; it is not a forecast of what will be spent.`;
}

const STAGE_LABEL: Record<BudgetStage, string> = {
  proposed: "Mayor's Proposed Executive Operating Budget",
  adopted: "Adopted Executive Operating Budget",
};

/** What the Mayor's releases give as the whole operating budget, for the snapshot's notes. */
const ANNOUNCED: Record<string, string> = {
  "fy2027-proposed":
    "The Mayor's release of March 2, 2026 gives the proposed FY 2027 Operating budget as $3.97 billion; the departmental rows here are part of it.",
  "fy2026-proposed":
    "The Mayor's release of February 28, 2025 gives the proposed FY 2026 Operating budget as $3.93 billion; the departmental rows here are part of it.",
  "fy2025-proposed":
    "The Mayor's release of March 1, 2024 gives the proposed FY 2025 Operating budget as $3.63 billion; the departmental rows here are part of it.",
  "fy2025-adopted":
    "The Mayor's release of June 24, 2024 gives the FY 2025 Operating budget (Bill 12 (2024)) as $3.63 billion; the departmental rows here are part of it.",
  "fy2024-proposed":
    "The Mayor's release of March 2, 2023 gives the proposed FY 2024 Operating budget as $3.41 billion; the departmental rows here are part of it.",
  "fy2024-adopted":
    "The Mayor's release of March 1, 2024 gives the adopted FY 2024 operating budget as $3.41 billion; the departmental rows here are part of it.",
};

function snapshot(ctx: PlaceContext, e: Edition): BudgetSnapshot {
  const { sums, dataset, header } = datasetSums(ctx, e, docIds(e));
  const sid = prefix(e);
  const column = `${dataset}: ${header}`;
  const at = (table: string): SumCite => ({
    doc: docIds(e).rows,
    dataset,
    header,
    column,
    stage: e.stage,
    table,
  });
  const money = { measure: "spending" as const, basisKey: BASIS_KEY };
  const byDepartment = sumTable(at(`${dataset}: all funds by Department Name (sum of rows)`), {
    ...money,
    id: "spending-all-funds-by-department",
    scope: "all_funds",
    dimension: "department",
    groups: sums.byDepartment,
    groupLabel: "Department Name",
    filter: "all rows",
    total: sums.total,
  });
  const generalByDepartment = sumTable(
    at(`${dataset}: General Fund by Department Name (sum of rows)`),
    {
      ...money,
      id: "spending-general-fund-by-department",
      scope: "general_fund",
      dimension: "department",
      groups: sums.generalFundByDepartment,
      groupLabel: "Department Name",
      filter: "rows of Fund 110 (General Fund)",
      total: sums.generalFund,
    },
  );
  const byFund = sumTable(at(`${dataset}: all funds by Fund Name (sum of rows)`), {
    ...money,
    id: "spending-all-funds-by-fund",
    scope: "all_funds",
    dimension: "fund",
    groups: sums.byFund,
    groupLabel: "Fund Name",
    filter: "all rows",
    total: sums.total,
  });
  const tables: BudgetTable[] = [byDepartment, generalByDepartment, byFund];
  const totals: BudgetTotal[] = [
    { ...money, scope: "all_funds", basis: basis(e.stage, "all"), value: byDepartment.total },
    {
      ...money,
      scope: "general_fund",
      basis: basis(e.stage, "general"),
      value: generalByDepartment.total,
    },
    {
      ...money,
      scope: "non_general_fund",
      basis: basis(e.stage, "other"),
      value: sumValue(
        at(`${dataset}: funds other than the General Fund (sum of rows)`),
        sums.otherFunds,
        null,
        "rows of every fund other than Fund 110 (General Fund)",
      ),
    },
  ];
  return {
    id: sid,
    fiscalYear: e.fiscalYear,
    stage: e.stage,
    stageLabel: e.restatedIn
      ? `Adopted FY ${e.fiscalYear}, as restated in the ${dataset} dataset`
      : STAGE_LABEL[e.stage],
    role: e.restatedIn ? "prior_year_restated" : "budget_year",
    columnLabel: column,
    totals,
    tables,
    notes: [
      `Read from the dataset "${dataset}" (${e.dataset}) on data.honolulu.gov: ${sums.rows.toLocaleString("en-US")} rows, one per department, division, fund and object code. The dataset prints no totals; every figure is the sum of its rows in the column "${header}", added by the pipeline from the downloaded rows (a derived figure whose method names the rows).`,
      e.restatedIn
        ? `Adopted FY ${e.fiscalYear}, as restated in the ${dataset} dataset: data.honolulu.gov has no Adopted FY${String(e.fiscalYear).slice(2)} Budget dataset and the ordinance is on hnldoc.ehawaii.gov, which refuses the workspace (HTTP 403), so the figures are the "${header}" column of the next year's adopted edition. In every year that can be checked (FY 2020 to FY 2025) that column of the next year's datasets equals the adopted dataset exactly, department by department, and the Proposed FY27 Budget dataset's "${header}" column holds the same figures (the pipeline checks both on every run).`
        : `The stage is the edition in the dataset's name ("${dataset}"), read from its metadata.`,
      ...(sums.totalRow !== null
        ? [
            `The dataset also has one row with no department, division, fund or object code, holding ${sums.totalRow.toLocaleString("en-US")} in the column "${header}": exactly the sum of the other rows, so it is a total row; it is checked and not added.`,
          ]
        : []),
      ...(ANNOUNCED[sid] ? [ANNOUNCED[sid]] : []),
      ...(SNAPSHOT_NOTES[sid] ?? []),
    ],
  };
}

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2027-adopted": [
    'The dataset "Adopted FY27 Budget" heads its budget-year column "FY 2027 Proposed Budget", as the proposal\'s dataset does; its figures differ from the proposal\'s (for example the Office of Economic Revitalization, Managing Director, $991,340 against $2,648,353 proposed), and the stage is taken from the dataset\'s name.',
  ],
};

/** An event quoted from a Mayor's release. */
function releaseEvent(
  ctx: PlaceContext,
  r: Release,
  e: Omit<BudgetEvent, "receipt" | "status"> & { quote: string },
): BudgetEvent {
  return quotedEvent(ctx, {
    kind: e.kind,
    date: e.date,
    label: e.label,
    status: "held",
    receipt: {
      doc: r.id,
      page: null,
      pageLabel: `news release, www.honolulu.gov/mayor/${r.slug}/`,
      table: r.title,
      row: null,
      column: null,
      quote: e.quote,
    },
  });
}

const release = (id: string): Release => {
  const r = RELEASES.find((x) => x.id === id);
  if (!r) throw new Error(`no release ${id}`);
  return r;
};

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  switch (fy) {
    case 2027:
      return [
        releaseEvent(ctx, release("release-2026-03-02"), {
          kind: "proposed_filed",
          date: "2026-03-02",
          label: "The Mayor submits the proposed FY 2027 budget to the City Council",
          quote:
            "March 2, 2026 Uncategorized Aerial photo of Honolulu Hale, taken in March 2026. HONOLULU – Mayor Rick Blangiardi on Monday submitted to the Honolulu City Council a fiscally disciplined Fiscal Year 2027 (FY 2027) budget",
        }),
      ];
    case 2026:
      return [
        releaseEvent(ctx, release("release-2025-02-28"), {
          kind: "proposed_filed",
          date: "2025-02-28",
          label: "The Mayor submits the proposed FY 2026 budget to the City Council",
          quote:
            "February 28, 2025 Uncategorized HONOLULU – Mayor Rick Blangiardi on Friday submitted to the Honolulu City Council his proposed $3.93 billion Operating and $1.21 billion Capital Improvement Program (CIP) budgets for Fiscal Year 2026.",
        }),
      ];
    case 2025:
      return [
        releaseEvent(ctx, release("release-2024-03-01"), {
          kind: "proposed_filed",
          date: "2024-03-01",
          label:
            "The Mayor's proposed FY 2025 budget is submitted to the City Council (as announced in the Mayor's release of March 1, 2024)",
          quote:
            "Honolulu Mayor Rick Blangiardi has submitted to the Honolulu City Council his proposed $3.63 billion Operating and $919 million Capital Improvement Program (CIP) budgets for the 2025 fiscal year.",
        }),
        releaseEvent(ctx, release("release-2024-06-24"), {
          kind: "floor_vote",
          date: "2024-06-05",
          label:
            "The City Council passes the FY 2025 budget bills, including Bill 12 (2024), the operating budget",
          quote:
            "All three budget bills were passed unanimously during the full meeting of the Honolulu City Council on Wednesday, June 5, 2024.",
        }),
        releaseEvent(ctx, release("release-2024-06-24"), {
          kind: "adopted",
          date: "2024-06-21",
          label: "The Mayor signs the FY 2025 budget bills into law",
          quote:
            "Mayor Blangiardi signed the budget bills for the City’s 2025 fiscal year on June 21, 2024.",
        }),
      ];
    case 2024:
      return [
        releaseEvent(ctx, release("release-2023-03-02"), {
          kind: "proposed_filed",
          date: "2023-03-02",
          label: "The Mayor submits the proposed FY 2024 budget to the City Council",
          quote:
            "March 2, 2023 Uncategorized HONOLULU – Honolulu Mayor Rick Blangiardi on Thursday submitted to the Honolulu City Council his proposed Operating and Capital Improvement Program (CIP) budgets for the 2024 fiscal year",
        }),
      ];
    case 2021:
      return [
        releaseEvent(ctx, release("release-2020-06-17"), {
          kind: "proposed_filed",
          date: "2020-03-02",
          label:
            "The Mayor submits the proposed FY 2021 budget to the City Council (revised by proposed amendments sent on May 21, 2020)",
          quote:
            "The City revised the proposed budget submitted on March 2 to reflect a downward trend of revenues and subsequent reduction in expenses. Proposed amendments to the Budget were sent to the City Council on May 21.",
        }),
      ];
    case 2020:
      return [
        releaseEvent(ctx, release("release-2019-06-21"), {
          kind: "fiscal_year_start",
          date: "2019-07-01",
          label: "Fiscal year 2020 begins",
          quote: "the upcoming Fiscal Year 2020, which begins on July 1 and ends on June 30, 2020.",
        }),
      ];
    default:
      return [];
  }
}

const PROCESS_NOTE =
  "Dates are from the Mayor's news releases on www.honolulu.gov. The City Council's legislative record (hnldoc.ehawaii.gov) answers the workspace with HTTP 403, so hearings, committee reports and Council votes are recorded only where a release states them.";

const BOOKS_NOTE =
  "Revenue (the budgeted revenue estimates), positions and the ordinances' own totals are printed only in the budget books, bills and ordinances, which BFS links on hnldoc.ehawaii.gov (HTTP 403 to the workspace) and, for FY 2021 and earlier, www4.honolulu.gov (whose robots.txt disallows every path); they are not recorded.";

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    FY2027_ADOPTED_READY
      ? 'The adopted snapshot is read from the Adopted FY27 Budget dataset (i2hb-dkds), whose budget-year column is headed "FY 2027 Proposed Budget"; the budgets lead approved reading it as the adopted stage.'
      : 'Not recorded: the adopted budget. The "Adopted FY27 Budget" dataset (i2hb-dkds, rows of July 14, 2026) heads its budget-year column "FY 2027 Proposed Budget", which the stage check reads as the proposed stage; its stage-alias request is with the budgets lead (docs/budgets-requests.md).',
    "On July 8, 2026 the Mayor's office issued a statement on the City Council's vote to override his line-item veto, which it says eliminates the Office of Economic Revitalization's 15 jobs (www.honolulu.gov/mayor/mayor-blangiardi-council-vote-guts-office-of-economic-revitalization/).",
  ],
  2026: [
    'The adopted budget is a restatement: data.honolulu.gov has no Adopted FY26 Budget dataset and Ordinance 25-38 is on hnldoc.ehawaii.gov (HTTP 403), so it is read from the Adopted FY27 Budget dataset\'s "FY 2026 Budget" column and labeled so.',
  ],
  2023: [
    "No dates: no Mayor's release on www.honolulu.gov states the FY 2023 proposal or adoption.",
  ],
  2022: [
    "No dates: no Mayor's release on www.honolulu.gov states the FY 2022 proposal or adoption.",
  ],
  2021: [
    "The proposal is the Mayor's budget as submitted on March 2, 2020 (the Proposed FY21 Budget dataset). The administration later revised it, sending proposed amendments to the Council on May 21, 2020 (the release of June 17, 2020); that revision is not published as a dataset and is not recorded.",
  ],
  2020: [
    "Not recorded: the proposal. The Proposed FY20 Budget dataset (k4if-3w6n) has broken column names (its first data row became the header), so its budget-year column cannot be identified. The Mayor's release of June 21, 2019 says he let the operating budget bill become law without his signature, without giving the date it did.",
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const order: BudgetStage[] = ["proposed", "adopted"];
  const snapshots = EDITIONS.filter((e) => e.fiscalYear === fy)
    .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage))
    .map((e) => snapshot(ctx, e));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes: [PROCESS_NOTE, BOOKS_NOTE, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022, 2021, 2020];

/** Stop the place unless every restatement in RESTATEMENTS equals what it restates. */
export function checkRestatements(ctx: PlaceContext): void {
  for (const r of RESTATEMENTS) {
    const a = datasetSums(ctx, r.a, docIds(r.a)).sums;
    const b = datasetSums(ctx, r.b, docIds(r.b)).sums;
    const where = `${r.label} (${r.a.dataset} ${r.a.field} against ${r.b.dataset} ${r.b.field})`;
    if (a.total.amount !== b.total.amount)
      throw new Error(`${where}: totals ${a.total.amount} and ${b.total.amount} differ`);
    const names = new Set([...a.byDepartment.keys(), ...b.byDepartment.keys()]);
    for (const n of names) {
      const x = a.byDepartment.get(n)?.amount ?? 0;
      const y = b.byDepartment.get(n)?.amount ?? 0;
      if (x !== y) throw new Error(`${where}: ${n} is ${x} against ${y}`);
    }
  }
}

export const HONOLULU: PlaceBudgetSpec = {
  placeId: "1517000",
  placeName: "Honolulu",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => {
    checkRestatements(ctx);
    return YEARS.map((fy) => cycle(ctx, fy));
  },
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Coverage: the datasets hold only the executive departments' operating budgets. The Mayor's release of March 1, 2024 gives the adopted FY 2024 operating budget as $3.41 billion, against $1,969,090,841 in the Adopted FY24 Budget dataset's rows; debt service and the rest of the operating budget outside those departments are in Census spending and not in this figure.",
          "Capital: the capital budget is a separate ordinance (the same release gives the adopted FY 2024 capital budget as $1.34 billion) and is not in the datasets, while Census general expenditure includes capital outlay.",
          "Separate budgets: the City Council, City Clerk and City Auditor (the legislative budget) and the Honolulu Authority for Rapid Transportation have their own budget bills and are not in the datasets.",
          "Transit: the Department of Transportation Services' bus and paratransit operations are in the datasets (mostly the Transportation Fund), while Census counts transit as utility expenditure, outside general expenditure.",
          "Appropriations versus spending: a budget is a ceiling set before the year; Census counts what was spent.",
        ],
      },
    ],
    unavailable: null,
  },
};
