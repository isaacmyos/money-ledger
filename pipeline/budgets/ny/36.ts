// New York State (state government). Fiscal year April 1 to March 31, named for the year it ends:
// FY 2027 is April 1, 2026 to March 31, 2027. Each January the Governor submits the Executive
// Budget and its appropriation bills; the Legislature holds joint budget hearings, then passes the
// bills (often after April 1). Appropriation bills submitted by the Governor become law when the
// Legislature passes them, apart from items the Legislature adds, which the Governor may veto; so
// passage is the adoption recorded here. The budget is annual.
//
// Figures come from the Division of the Budget's appropriation datasets on data.ny.gov (Socrata):
// "Executive Budget Appropriations (Non-Capital)" is the proposal and "Enacted Budget Appropriations
// (Non-Capital)" is the adopted budget, one row per agency, fund, program and appropriation category.
// They print no totals, so each table is a grouped sum and each total an ungrouped sum, both
// computed by data.ny.gov (./socrata.ts). The Division of the Budget's own site (www.budget.ny.gov),
// with the Executive Budget books and the Financial Plan, closes the connection on requests from
// this workspace (curl: empty reply from server), so it is not read. Dates come from the Assembly's
// bill-status pages, its joint budget hearing pages, and the Governor's press releases.
//
// Not recorded, and why:
// - Capital projects appropriations are separate datasets (for example a9yt-44f6 for FY 2027). Their
//   totals are far below the General Fund's non-capital appropriations, so as an all-funds table they
//   fail the general-within-all check, and adding them to the non-capital tables would be a figure
//   no dataset prints. They are left for a later basis.
// - Revenue: the Financial Plan's revenue tables are not machine-readable on data.ny.gov; no dataset
//   there holds budgeted receipts; "New York State Revenue: Beginning
//   Fiscal Year 1991-92" (eda3-in2f) is actuals only, ending FY 2022. The Financial Plan's receipts
//   are on www.budget.ny.gov (unreachable, above).
// - Positions: the datasets' FTE columns are headed "Estimated FTEs 03/31/<year>", which the stage
//   check refuses ("estimat"); see docs/budgets-requests.md (New York, 2026-12-12).
// - FY 2024 adopted: data.ny.gov has no "Enacted Budget Appropriations (Non-Capital): 2023-24"
//   dataset (only the capital one, vyev-6uwn). FY 2025 proposed: no "Executive Budget Appropriations
//   (Non-Capital): 2024-25" dataset (only the capital one, ckc5-wk92).
//
// Proposed snapshots read the Executive Budget column "Appropriations Recommended 2026-27" through
// the stage alias the budgets lead approved (pipeline/budgets/lib/stage-aliases.ts): the general
// stage words read "Appropriations" as the adopted stage.
import type { BudgetEvent, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { socrataSum, socrataTable, socrataUrl, type SocrataCite } from "./socrata.ts";
import { itemAt } from "../../../shared/must.ts";

const DOB = "New York State Division of the Budget (data.ny.gov)";
const ASSEMBLY = "New York State Assembly";
const GOVERNOR = "Office of the Governor of New York";
const DATA_TERMS =
  "Open data published by the New York State Division of the Budget on data.ny.gov; no license stated on the dataset, reused as a public record with attribution";
const PAGE_TERMS = "Public record published by the State of New York; reused with attribution";

type Stage = BudgetSnapshot["stage"];

/** One Division of the Budget appropriation dataset and the column that holds the budget year. */
interface Dataset {
  stage: Stage;
  fiscalYear: number;
  /** Socrata four-by-four id. */
  id: string;
  /** The dataset's name on data.ny.gov. */
  name: string;
  /** API field name of the budget year's appropriations. */
  field: string;
  /** That column's header, as data.ny.gov shows it. */
  column: string;
}

const enacted = (fiscalYear: number, id: string, label: string, field: string): Dataset => ({
  stage: "adopted",
  fiscalYear,
  id,
  name: `New York State Enacted Budget Appropriations (Non-Capital): ${label}`,
  field,
  column: `Enacted Appropriations ${label}`,
});

const executive = (fiscalYear: number, id: string, name: string, label: string): Dataset => ({
  stage: "proposed",
  fiscalYear,
  id,
  name,
  field: "appropriations_recommended",
  column: `Appropriations Recommended ${label}`,
});

const EXEC = "New York State Executive Budget Appropriations";

const DATASETS: Dataset[] = [
  enacted(2027, "ctxp-cw4g", "2026-27", "enacted_appropriations_2026"),
  enacted(2026, "um85-223c", "2025-26", "enacted_appropriations_2025"),
  enacted(2025, "da8p-pr34", "2024-25", "enacted_appropriations_2024"),
  enacted(2023, "3tju-wrq2", "2022-23", "enacted_appropriations_2022"),
  enacted(2022, "imig-4kbk", "2021-22", "enacted_appropriations_2021"),
  executive(2027, "psp9-qzgk", `${EXEC} (Non-Capital): 2026-27`, "2026-27"),
  executive(2026, "xvpb-vk4k", `${EXEC} (Non-Capital): 2025-26`, "2025-26"),
  executive(2024, "v82q-ugsn", `${EXEC} (Non-Capital): 2023-2024`, "2023-24"),
  executive(2023, "mdnu-4zh4", `${EXEC} (Non-Capital): 2022-23`, "2022-23"),
  executive(2022, "pmm6-wgik", `${EXEC}: 2021-22`, "2021-22"),
];

/** The queries read from each dataset: four grouped tables and three sums. */
const QUERIES = {
  agency: { group: "agency_name", where: undefined, label: "Agency Name" },
  fundType: { group: "fund_type", where: undefined, label: "Fund Type" },
  category: { group: "appropriation_category", where: undefined, label: "Appropriation Category" },
  gfAgency: { group: "agency_name", where: "fund_type='General Fund'", label: "Agency Name" },
  total: { group: undefined, where: undefined, label: undefined },
  gfTotal: { group: undefined, where: "fund_type='General Fund'", label: undefined },
  otherTotal: { group: undefined, where: "fund_type!='General Fund'", label: undefined },
} as const;
type QueryKey = keyof typeof QUERIES;

const STAGE_WORD: Record<Stage, string> = { proposed: "executive", adopted: "enacted" };

const docId = (d: Dataset, q: QueryKey) =>
  `${STAGE_WORD[d.stage]}-${d.fiscalYear}-${q.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/** How the query reads, for the document title and the receipts' page label. */
function queryLabel(q: QueryKey): string {
  const spec = QUERIES[q];
  const filter =
    spec.where === "fund_type='General Fund'"
      ? ", rows whose Fund Type is General Fund"
      : spec.where === "fund_type!='General Fund'"
        ? ", rows whose Fund Type is not General Fund"
        : "";
  return spec.label ? `sum by ${spec.label}${filter}` : `sum of all rows${filter}`;
}

function datasetDocuments(d: Dataset): DocumentSpec[] {
  return (Object.keys(QUERIES) as QueryKey[]).map((q) => {
    const spec = QUERIES[q];
    return {
      id: docId(d, q),
      title: `${d.name}: ${d.column}, ${queryLabel(q)} (data.ny.gov query)`,
      publisher: DOB,
      url: socrataUrl({ dataset: d.id, field: d.field, group: spec.group, where: spec.where }),
      format: "json",
      file: `${docId(d, q)}.json`,
      coversYear: d.fiscalYear,
      terms: DATA_TERMS,
    };
  });
}

/** An Assembly bill-status page (summary and actions). */
interface Bill {
  id: string;
  /** "A10000" */
  number: string;
  /** The Assembly's two-year session term, named for its first year. */
  term: number;
  fiscalYear: number;
}

const BILLS: Bill[] = [
  { id: "assembly-a10000-2026", number: "A10000", term: 2025, fiscalYear: 2027 },
  { id: "assembly-a03000-2025", number: "A03000", term: 2025, fiscalYear: 2026 },
  { id: "assembly-a08800-2024", number: "A08800", term: 2023, fiscalYear: 2025 },
  { id: "assembly-a03000-2023", number: "A03000", term: 2023, fiscalYear: 2024 },
  { id: "assembly-a09000-2022", number: "A09000", term: 2021, fiscalYear: 2023 },
  { id: "assembly-a03000-2021", number: "A03000", term: 2021, fiscalYear: 2022 },
];

const billDocument = (b: Bill): DocumentSpec => ({
  id: b.id,
  title: `New York State Assembly, bill ${b.number} (${b.term}-${String(b.term + 1).slice(2)} session): State Operations Budget, summary and actions`,
  publisher: ASSEMBLY,
  url: `https://nyassembly.gov/leg/?default_fld=&leg_video=&bn=${b.number}&term=${b.term}&Summary=Y&Actions=Y`,
  format: "html",
  file: `${b.id}.html`,
  coversYear: b.fiscalYear,
  terms: PAGE_TERMS,
});

const page = (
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
  format: "html",
  file: `${id}.html`,
  coversYear,
  terms: PAGE_TERMS,
});

const GOV_NEWS = "https://www.governor.ny.gov/news";
const PAGES: DocumentSpec[] = [
  page(
    "governor-fy2027-executive",
    "Governor Hochul Unveils Highlights of the Fiscal Year 2027 Executive Budget",
    GOVERNOR,
    `${GOV_NEWS}/governor-hochul-unveils-highlights-fiscal-year-2027-executive-budget-stronger-safer-more`,
    2027,
  ),
  page(
    "governor-fy2026-executive",
    "Governor Hochul Unveils Highlights of the Fiscal Year 2026 Executive Budget",
    GOVERNOR,
    `${GOV_NEWS}/governor-hochul-unveils-highlights-fiscal-year-2026-executive-budget-more-money-your-pockets`,
    2026,
  ),
  page(
    "governor-fy2024-executive",
    "Governor Hochul Announces Highlights of FY 2024 Executive Budget",
    GOVERNOR,
    `${GOV_NEWS}/governor-hochul-announces-highlights-fy-2024-executive-budget`,
    2024,
  ),
  page(
    "assembly-2026-budget-hearings",
    "NYS Assembly 2026-2027 Budget Information: Joint Budget Hearings",
    ASSEMBLY,
    "https://nyassembly.gov/2026budget/?sec=hearings",
    2027,
  ),
  page(
    "assembly-2025-budget-hearings",
    "NYS Assembly 2025-2026 Budget Information: Joint Budget Hearings",
    ASSEMBLY,
    "https://nyassembly.gov/2025budget/?sec=hearings",
    2026,
  ),
];

const DOCUMENTS: DocumentSpec[] = [
  ...DATASETS.flatMap(datasetDocuments),
  ...BILLS.map(billDocument),
  ...PAGES,
];

const BASIS_KEY = "dob-noncapital-appropriations";

const ACTION: Record<Stage, string> = {
  proposed: "recommended in the Executive Budget's",
  adopted: "enacted in the budget's",
};

function basis(stage: Stage, scope: "all" | "general" | "other"): string {
  const which =
    scope === "all"
      ? "all funds"
      : scope === "general"
        ? "General Fund only (rows whose fund type is General Fund)"
        : "every fund other than the General Fund (rows whose fund type is not General Fund)";
  return `New appropriations ${ACTION[stage]} non-capital appropriation bills (State Operations, Legislature and Judiciary, Aid to Localities, Debt Service), ${which}, as the Division of the Budget's dataset lists them. Reappropriations of earlier years' authority and the separate capital projects appropriations are not included. An appropriation is a legal ceiling on spending in the year, not an estimate of spending.`;
}

const FUND_TYPES: Readonly<Record<string, string>> = {
  "Spec Rev Fedl": "Special Revenue Funds (Federal)",
  "Spec Rev Other": "Special Revenue Funds (Other)",
  "Internl Service": "Internal Service Funds",
  "Cap Proj Fedl": "Capital Projects Funds (Federal)",
  "Cap Proj Other": "Capital Projects Funds (Other)",
  Enterprise: "Enterprise Funds",
  Fiduciary: "Fiduciary Funds",
  "Debt Service": "Debt Service Funds",
};

const STAGE_LABEL: Record<Stage, string> = {
  proposed: "Executive Budget",
  adopted: "Enacted Budget",
};

const COMMON_NOTES = [
  "Read from the Division of the Budget's appropriation dataset on data.ny.gov. The dataset prints no totals: each table's lines are a grouped sum and its total an ungrouped sum over the same rows, both computed by data.ny.gov; each query's URL is the receipt.",
  'Fund types are shown with their abbreviations spelled out ("Spec Rev Fedl" is Special Revenue Funds (Federal)); the dataset\'s own label is kept with each line.',
  'Not recorded: capital projects appropriations (separate datasets), budgeted revenue (no dataset; the Financial Plan is on www.budget.ny.gov, which refuses requests from the pipeline), and positions (the dataset\'s FTE columns are headed "Estimated FTEs").',
];

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2023-adopted": [
    "Against Census: this all-funds total is 1.626 times Census general expenditure of the State for fiscal 2023 (census-crosscheck.json). Appropriations are spending authority across all funds, not spending: they set the most each agency may spend, include contingency and federal authority that may never be used, and cover enterprise, internal service and fiduciary funds that Census leaves out.",
  ],
  "fy2025-adopted": [
    "Every row of the Debt Service appropriation category in this dataset shows 0 in the \"Enacted Appropriations 2024-25\" column, while the other years' datasets carry debt service appropriations; this year's totals therefore hold no debt service.",
  ],
  "fy2022-proposed": [
    'The FY 2022 Executive Budget dataset is named "New York State Executive Budget Appropriations: 2021-22" without "(Non-Capital)"; its rows are the non-capital bills (capital projects are in the separate dataset "New York State Executive Budget Capital Appropriations: 2021-22").',
  ],
};

function snapshot(ctx: PlaceContext, d: Dataset): BudgetSnapshot {
  const sid = `fy${d.fiscalYear}-${d.stage}`;
  const cite = (q: QueryKey): SocrataCite => ({
    doc: docId(d, q),
    pageLabel: `data.ny.gov query: ${queryLabel(q)}`,
    table: `${d.name}, ${queryLabel(q)}`,
    column: d.column,
  });
  const meta = (
    id: string,
    q: QueryKey,
    fields: Pick<TableMeta, "scope" | "dimension">,
    total: QueryKey,
    aliases?: Readonly<Record<string, string>>,
  ) => {
    const c = cite(q);
    const group = QUERIES[q].group;
    if (!group) throw new Error(`${q} is not a grouped query`);
    return socrataTable(ctx, {
      id,
      measure: "spending",
      basisKey: BASIS_KEY,
      precision: 1,
      doc: c.doc,
      page: null,
      pageLabel: c.pageLabel,
      title: c.table,
      aliases: aliases ?? {},
      group,
      column: d.column,
      total: cite(total),
      ...fields,
    });
  };
  const tables: BudgetTable[] = [
    meta(
      "spending-all-funds-by-agency",
      "agency",
      { scope: "all_funds", dimension: "department" },
      "total",
    ),
    meta(
      "spending-all-funds-by-fund-type",
      "fundType",
      { scope: "all_funds", dimension: "fund" },
      "total",
      FUND_TYPES,
    ),
    meta(
      "spending-all-funds-by-category",
      "category",
      { scope: "all_funds", dimension: "category" },
      "total",
    ),
    meta(
      "spending-general-fund-by-agency",
      "gfAgency",
      { scope: "general_fund", dimension: "department" },
      "gfTotal",
    ),
  ];
  const first = itemAt(tables, 0);
  const general = itemAt(tables, 3);
  return {
    id: sid,
    fiscalYear: d.fiscalYear,
    stage: d.stage,
    stageLabel: STAGE_LABEL[d.stage],
    role: "budget_year",
    columnLabel: d.column,
    totals: [
      totalOf(first, basis(d.stage, "all")),
      totalOf(general, basis(d.stage, "general")),
      {
        measure: "spending",
        scope: "non_general_fund",
        basisKey: BASIS_KEY,
        basis: basis(d.stage, "other"),
        value: socrataSum(ctx, cite("otherTotal")),
      },
    ],
    tables,
    notes: [...(SNAPSHOT_NOTES[sid] ?? []), ...COMMON_NOTES],
  };
}

const html = (doc: string, pageLabel: string, table: string, quote: string) => ({
  doc,
  page: null,
  pageLabel,
  table,
  row: null,
  column: null,
  quote,
});

const billCite = (doc: string, quote: string) =>
  html(doc, "Assembly bill-status page, Actions", "Actions", quote);

interface CycleSpec {
  fiscalYear: number;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

/** Events read from the State Operations bill: introduction and final passage. */
function billEvents(
  ctx: PlaceContext,
  b: { doc: string; label: string; filed: [string, string]; passed: [string, string] },
): BudgetEvent[] {
  return [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: b.filed[0],
      label: `The Governor's budget bills are introduced; the State Operations bill (${b.label}) is referred to the Assembly Ways and Means Committee`,
      status: "held",
      receipt: billCite(b.doc, b.filed[1]),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: b.passed[0],
      label: `The Legislature completes passage of the appropriation bills: the State Operations bill (${b.label}) passes its second house`,
      status: "held",
      receipt: billCite(b.doc, b.passed[1]),
    }),
  ];
}

const released = (
  ctx: PlaceContext,
  doc: string,
  date: string,
  fy: number,
  quote: string,
): BudgetEvent =>
  quotedEvent(ctx, {
    kind: "proposed_released",
    date,
    label: `The Governor releases the FY ${fy} Executive Budget`,
    status: "held",
    receipt: html(doc, "press release", "Press release", quote),
  });

const hearings = (
  ctx: PlaceContext,
  doc: string,
  first: [string, string],
  last: [string, string],
): BudgetEvent[] => {
  const list: [string, [string, string]][] = [
    ["First joint legislative budget hearing", first],
    ["Last joint legislative budget hearing", last],
  ];
  return list.map(([label, [date, quote]]) =>
    quotedEvent(ctx, {
      kind: "hearing",
      date,
      label: `${label} on the Executive Budget`,
      status: "held",
      receipt: html(doc, "Joint Budget Hearings page", "Budget Hearings", quote),
    }),
  );
};

const PASSAGE_NOTE =
  "Adoption is dated by the State Operations bill, the last of the five appropriation bills (State Operations, Legislature and Judiciary, Debt Service, Aid to Localities, Capital Projects) to pass both houses this year, per the Assembly's bill-status pages. The budget's Article VII language bills are not read.";

const CYCLES: CycleSpec[] = [
  {
    fiscalYear: 2027,
    events: (ctx) => [
      released(
        ctx,
        "governor-fy2027-executive",
        "2026-01-20",
        2027,
        "January 20, 2026 Albany, NY Governor Hochul Unveils Highlights of the Fiscal Year 2027 Executive Budget",
      ),
      ...hearings(
        ctx,
        "assembly-2026-budget-hearings",
        [
          "2026-01-27",
          "Jan 27, 2026 2026 Joint Legislative Budget Hearing - Agriculture & Markets/Parks & Recreation",
        ],
        ["2026-02-26", "Feb 26, 2026 2026 Joint Legislative Budget Hearing - Taxes"],
      ),
      ...billEvents(ctx, {
        doc: "assembly-a10000-2026",
        label: "A.10000-D / S.9000-D",
        filed: ["2026-01-21", "01/21/2026 referred to ways and means"],
        passed: ["2026-05-27", "05/27/2026 PASSED SENATE"],
      }),
    ],
    notes: [PASSAGE_NOTE],
  },
  {
    fiscalYear: 2026,
    events: (ctx) => [
      released(
        ctx,
        "governor-fy2026-executive",
        "2025-01-21",
        2026,
        "January 21, 2025 Albany, NY Governor Hochul Unveils Highlights of the Fiscal Year 2026 Executive Budget",
      ),
      ...hearings(
        ctx,
        "assembly-2025-budget-hearings",
        [
          "2025-01-27",
          "Jan 27, 2025 2025 Joint Legislative Budget Hearing - Agriculture & Markets/ Parks & Recreation",
        ],
        ["2025-02-27", "Feb 27, 2025 2025 Joint Legislative Budget Hearing - Housing"],
      ),
      ...billEvents(ctx, {
        doc: "assembly-a03000-2025",
        label: "A.3000-D / S.3000-D",
        filed: ["2025-01-22", "01/22/2025 referred to ways and means"],
        passed: ["2025-05-08", "05/08/2025 PASSED SENATE"],
      }),
    ],
    notes: [PASSAGE_NOTE],
  },
  {
    fiscalYear: 2025,
    events: (ctx) =>
      billEvents(ctx, {
        doc: "assembly-a08800-2024",
        label: "S.8300-D / A.8800-D",
        filed: ["2024-01-17", "01/17/2024 referred to ways and means"],
        passed: ["2024-04-19", "04/19/2024 passed assembly"],
      }),
    notes: [
      PASSAGE_NOTE,
      "No proposed snapshot: data.ny.gov has no Executive Budget non-capital appropriations dataset for 2024-25.",
    ],
  },
  {
    fiscalYear: 2024,
    events: (ctx) => [
      released(
        ctx,
        "governor-fy2024-executive",
        "2023-02-01",
        2024,
        "February 1, 2023 Albany, NY Governor Hochul Announces Highlights of FY 2024 Executive Budget",
      ),
      ...billEvents(ctx, {
        doc: "assembly-a03000-2023",
        label: "S.4000-D / A.3000-D",
        filed: ["2023-02-01", "02/01/2023 referred to ways and means"],
        passed: ["2023-05-02", "05/02/2023 passed assembly"],
      }),
    ],
    notes: [
      PASSAGE_NOTE,
      "No adopted snapshot: data.ny.gov has no Enacted Budget non-capital appropriations dataset for 2023-24.",
    ],
  },
  {
    fiscalYear: 2023,
    events: (ctx) =>
      billEvents(ctx, {
        doc: "assembly-a09000-2022",
        label: "S.8000-E / A.9000-E",
        filed: ["2022-01-19", "01/19/2022 referred to ways and means"],
        passed: ["2022-04-08", "04/08/2022 passed assembly"],
      }),
    notes: [PASSAGE_NOTE],
  },
  {
    fiscalYear: 2022,
    events: (ctx) =>
      billEvents(ctx, {
        doc: "assembly-a03000-2021",
        label: "S.2500-D / A.3000-D",
        filed: ["2021-01-20", "01/20/2021 referred to ways and means"],
        passed: ["2021-04-07", "04/07/2021 passed assembly"],
      }),
    notes: [PASSAGE_NOTE],
  },
];

function cycle(ctx: PlaceContext, c: CycleSpec): CycleDraft {
  const fy = c.fiscalYear;
  const order: Stage[] = ["proposed", "adopted"];
  const datasets = DATASETS.filter((d) => d.fiscalYear === fy).sort(
    (a, b) => order.indexOf(a.stage) - order.indexOf(b.stage),
  );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (April 1, ${fy - 1} to March 31, ${fy})`,
    cadence: "annual",
    events: c.events(ctx),
    snapshots: datasets.map((d) => snapshot(ctx, d)),
    notes: c.notes,
  };
}

export const NEW_YORK: PlaceBudgetSpec = {
  placeId: "36",
  placeName: "New York",
  fiscalYearStartMonth: 4,
  documents: DOCUMENTS,
  cycles: (ctx) => CYCLES.map((c) => cycle(ctx, c)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Appropriations are spending authority across all funds, not spending; this is why the ratio is well above 1.",
          "Census's latest year is fiscal 2024, but data.ny.gov has no enacted non-capital appropriations dataset for 2023-24, so the comparison is fiscal 2023.",
          "Appropriations versus spending: an appropriation is the most an agency may spend, not a forecast. New York appropriates well beyond what it expects to disburse, and unspent authority lapses or is reappropriated in a later year; Census counts what was spent.",
          'Federal and contingency authority: the appropriations include amounts to receive federal aid the State may or may not get in the year, and contingency appropriations such as "Special Federal Emergency Appropriation" and "Special Emergency Appropriation".',
          "Funds outside Census general expenditure: enterprise, internal service and fiduciary fund appropriations are in the budget total.",
          "Capital: capital projects appropriations are in separate datasets and not in this total, while Census general expenditure includes capital outlay.",
        ],
      },
    ],
    unavailable: null,
  },
};
