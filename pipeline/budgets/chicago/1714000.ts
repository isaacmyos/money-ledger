// City of Chicago (1714000). The fiscal year is the calendar year: FY 2026 is January 1 to
// December 31, 2026. Each October the Mayor introduces the Budget Recommendations (the Mayor's
// proposed annual appropriation ordinance) at a special meeting of the City Council, which refers
// them to the Committee on Budget and Government Operations. The committee holds departmental
// budget hearings, recommends the ordinance (usually as a substitute), and the City Council passes
// the Annual Appropriation Ordinance, normally in November or December, before the year begins.
//
// Figures come from the Office of Budget and Management's datasets on data.cityofchicago.org
// (Socrata). Each year has a "Budget Recommendations" edition (proposed) and a "Budget Ordinance"
// edition (adopted), each in three datasets: Appropriations (one row per department, fund and
// appropriation account, local and grant funds), Revenue (budgeted revenue estimates of the local
// funds, from FY 2024; no earlier year has a revenue dataset) and Positions and Salaries (one row
// per budgeted title). The datasets print no totals, so each table is a grouped sum and each total
// an ungrouped sum, both computed by data.cityofchicago.org (./socrata.ts). A snapshot's stage is
// read from the edition in the dataset's own name, from its metadata document (editionStage),
// never from a column heading; the column headers are recorded with the dataset's name so the
// stage check can read the edition (./aliases.ts).
//
// Dates come from the City Clerk's legislative record (the eLMS API at
// api.chicityclerkelms.chicago.gov, the data behind chicityclerkelms.chicago.gov): the
// appropriation ordinance's matter record (introduction and referral, the committee's
// recommendation, final passage) and the committee's meeting records for the first and last
// departmental budget hearings. The Clerk's PDF attachments (agendas, notices, the Mayor's
// transmittal) are scanned images and are not read.
//
// Not recorded, and why:
// - FY 2027 adopted: the City Council has not passed the FY 2027 ordinance; the Clerk's record of
//   the Budget Recommendations (O2026-0029642) shows the matter in committee, and data.cityofchicago.org
//   has no 2027 Budget Ordinance dataset.
// - Revenue before FY 2024: data.cityofchicago.org has no Revenue dataset for the 2023 or earlier
//   ordinances or recommendations.
// - FTE: the Positions and Salaries datasets count positions (employees and vacancies), not
//   full-time equivalents; they are recorded as the positions the ordinance authorizes.
// - The capital improvement program, and the net totals the books print after deducting transfers
//   between funds and proceeds of debt (not in the datasets).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  datasetName,
  editionStage,
  metadataUrl,
  socrataSum,
  socrataTable,
  socrataUrl,
  type SocrataCite,
} from "./socrata.ts";

const OBM = "City of Chicago Office of Budget and Management (data.cityofchicago.org)";
const CLERK = "Office of the City Clerk of Chicago (eLMS legislative record)";
const DATA_TERMS =
  "Open data published by the City of Chicago on data.cityofchicago.org under the portal's Terms of Use; reused with attribution";
const CLERK_TERMS =
  "Public legislative record published by the Office of the City Clerk of Chicago through the eLMS legislation API (terms: https://chicityclerkelms.chicago.gov/TermsAndConditions); reused with attribution";
const CLERK_API = "https://api.chicityclerkelms.chicago.gov";

type Stage = BudgetSnapshot["stage"];
type Part = "appropriations" | "revenue" | "positions";

/** One edition of a year's budget: its three datasets' four-by-four ids. */
interface Edition {
  fiscalYear: number;
  /** The edition named in the datasets' names; confirmed against each dataset's metadata. */
  edition: "Ordinance" | "Recommendations";
  appropriations: string;
  positions: string;
  revenue: string | null;
}

const EDITIONS: Edition[] = [
  {
    fiscalYear: 2027,
    edition: "Recommendations",
    appropriations: "pptx-hhw3",
    positions: "t952-rj49",
    revenue: "p4pq-bxn9",
  },
  {
    fiscalYear: 2026,
    edition: "Recommendations",
    appropriations: "axxr-vais",
    positions: "wd4x-2xf8",
    revenue: "iiqa-6c55",
  },
  {
    fiscalYear: 2026,
    edition: "Ordinance",
    appropriations: "6694-f78c",
    positions: "v2t2-vajc",
    revenue: "nydj-5nax",
  },
  {
    fiscalYear: 2025,
    edition: "Recommendations",
    appropriations: "miyk-k49p",
    positions: "diwb-fcpu",
    revenue: "u72v-5iyn",
  },
  {
    fiscalYear: 2025,
    edition: "Ordinance",
    appropriations: "t59y-fr3k",
    positions: "2bp7-w85v",
    revenue: "e5cq-t86i",
  },
  {
    fiscalYear: 2024,
    edition: "Recommendations",
    appropriations: "rrdf-6mjk",
    positions: "v9kx-pj2u",
    revenue: "at79-usba",
  },
  {
    fiscalYear: 2024,
    edition: "Ordinance",
    appropriations: "x394-e874",
    positions: "jeta-egyx",
    revenue: "rmi8-cugu",
  },
  {
    fiscalYear: 2023,
    edition: "Recommendations",
    appropriations: "pn35-trku",
    positions: "d6ui-3yap",
    revenue: null,
  },
  {
    fiscalYear: 2023,
    edition: "Ordinance",
    appropriations: "xbjh-7zvh",
    positions: "pkjy-hzin",
    revenue: null,
  },
  {
    fiscalYear: 2022,
    edition: "Recommendations",
    appropriations: "ncj3-k47t",
    positions: "kwap-s85k",
    revenue: null,
  },
  {
    fiscalYear: 2022,
    edition: "Ordinance",
    appropriations: "2cr6-8u6w",
    positions: "v2mx-icwv",
    revenue: null,
  },
  {
    fiscalYear: 2021,
    edition: "Recommendations",
    appropriations: "385z-7dwt",
    positions: "7b5w-rzes",
    revenue: null,
  },
  {
    fiscalYear: 2021,
    edition: "Ordinance",
    appropriations: "6tbx-h7y2",
    positions: "gcwx-xm5a",
    revenue: null,
  },
  {
    fiscalYear: 2020,
    edition: "Recommendations",
    appropriations: "3f6y-yfk8",
    positions: "j6b9-brjc",
    revenue: null,
  },
  {
    fiscalYear: 2020,
    edition: "Ordinance",
    appropriations: "fyin-2vyd",
    positions: "txys-725h",
    revenue: null,
  },
];

const PART_NAME: Record<Part, string> = {
  appropriations: "Appropriations",
  revenue: "Revenue",
  positions: "Positions and Salaries",
};

/** The dataset's name as data.cityofchicago.org gives it. */
const nameOf = (e: Edition, part: Part) =>
  `Budget - ${e.fiscalYear} Budget ${e.edition} - ${PART_NAME[part]}`;

const datasetOf = (e: Edition, part: Part): string => {
  const id = part === "revenue" ? e.revenue : e[part];
  if (!id) throw new Error(`FY ${e.fiscalYear} ${e.edition} has no ${part} dataset`);
  return id;
};

/** The API field holding the budget year's figure, and its header as data.cityofchicago.org shows it. */
function valueColumn(e: Edition, part: Part): { field: string; header: string } {
  if (part === "revenue") return { field: "estimated_revenue", header: "ESTIMATED_REVENUE" };
  if (part === "positions") return { field: "total_budgeted_unit", header: "TOTAL BUDGETED UNIT" };
  return e.edition === "Ordinance"
    ? { field: "_ordinance_amount_", header: `${e.fiscalYear} ORDINANCE (AMOUNT $)` }
    : { field: "recommendation", header: `${e.fiscalYear} RECOMMENDATION` };
}

/** The column label recorded on every figure: the dataset's name, then the column's header. */
const columnOf = (e: Edition, part: Part) => `${nameOf(e, part)}: ${valueColumn(e, part).header}`;

const CORPORATE = "fund_code='0100'";

/**
 * Rows the Positions and Salaries datasets count as positions. Position Control 1 rows give the
 * number of employees and vacancies for a title; Position Control 0 rows give hours or months
 * (the datasets' own description). The ordinance datasets store the flag as a number and the
 * recommendations datasets as text.
 */
const positionRows = (e: Edition) =>
  e.edition === "Ordinance" ? "position_control=1" : "position_control='1'";

interface QuerySpec {
  part: Part;
  group?: string;
  /** The group's column header, for labels. */
  groupLabel?: string;
  filter?: "corporate" | "other" | "local";
}

const QUERIES = {
  apDepartment: {
    part: "appropriations",
    group: "department_description",
    groupLabel: "DEPARTMENT DESCRIPTION",
  },
  apLocalFund: {
    part: "appropriations",
    group: "fund_description",
    groupLabel: "FUND DESCRIPTION",
    filter: "local",
  },
  apFundType: { part: "appropriations", group: "fund_type", groupLabel: "FUND TYPE" },
  apTotal: { part: "appropriations" },
  apCorporateDepartment: {
    part: "appropriations",
    group: "department_description",
    groupLabel: "DEPARTMENT DESCRIPTION",
    filter: "corporate",
  },
  apCorporateTotal: { part: "appropriations", filter: "corporate" },
  apOtherTotal: { part: "appropriations", filter: "other" },
  apLocalTotal: { part: "appropriations", filter: "local" },
  revFund: { part: "revenue", group: "fund_name", groupLabel: "FUND_NAME" },
  revSource: { part: "revenue", group: "revenue_source", groupLabel: "REVENUE_SOURCE" },
  revTotal: { part: "revenue" },
  revCorporateCategory: {
    part: "revenue",
    group: "revenue_category",
    groupLabel: "REVENUE_CATEGORY",
    filter: "corporate",
  },
  revCorporateTotal: { part: "revenue", filter: "corporate" },
  posDepartment: {
    part: "positions",
    group: "department_description",
    groupLabel: "DEPARTMENT DESCRIPTION",
  },
  posTotal: { part: "positions" },
  posCorporateDepartment: {
    part: "positions",
    group: "department_description",
    groupLabel: "DEPARTMENT DESCRIPTION",
    filter: "corporate",
  },
  posCorporateTotal: { part: "positions", filter: "corporate" },
} as const satisfies Record<string, QuerySpec>;
type QueryKey = keyof typeof QUERIES;

const queriesFor = (e: Edition): QueryKey[] =>
  (Object.keys(QUERIES) as QueryKey[]).filter((q) => QUERIES[q].part !== "revenue" || e.revenue);

const prefix = (e: Edition) => `fy${e.fiscalYear}-${e.edition.toLowerCase()}`;
const docId = (e: Edition, q: QueryKey) =>
  `${prefix(e)}-${q.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
const metaDocId = (e: Edition, part: Part) => `${prefix(e)}-${part}-metadata`;

function whereOf(e: Edition, spec: QuerySpec): string | undefined {
  const filters: string[] = [];
  if (spec.part === "positions") filters.push(positionRows(e));
  if (spec.filter === "corporate") filters.push(CORPORATE);
  if (spec.filter === "other") filters.push("fund_code!='0100'");
  if (spec.filter === "local") filters.push("fund_type='LOCAL'");
  return filters.length ? filters.join(" AND ") : undefined;
}

/** How the query reads, for the document title and the receipts' page label. */
function queryLabel(q: QueryKey): string {
  const spec: QuerySpec = QUERIES[q];
  const rows = [
    spec.part === "positions" ? "rows whose POSITION CONTROL is 1" : null,
    spec.filter === "corporate" ? "rows whose FUND CODE is 0100 (Corporate Fund)" : null,
    spec.filter === "other"
      ? "rows whose FUND CODE is not 0100 (every fund but the Corporate Fund)"
      : null,
    spec.filter === "local" ? "rows whose FUND TYPE is LOCAL" : null,
  ].filter((x) => x !== null);
  const filter = rows.length ? `, ${rows.join(", ")}` : "";
  return spec.groupLabel ? `sum by ${spec.groupLabel}${filter}` : `sum of all rows${filter}`;
}

function editionDocuments(e: Edition): DocumentSpec[] {
  const parts: Part[] = e.revenue
    ? ["appropriations", "revenue", "positions"]
    : ["appropriations", "positions"];
  const metadata = parts.map((part) => ({
    id: metaDocId(e, part),
    title: `${nameOf(e, part)} (dataset metadata, data.cityofchicago.org)`,
    publisher: OBM,
    url: metadataUrl(datasetOf(e, part)),
    format: "json" as const,
    file: `${metaDocId(e, part)}.json`,
    coversYear: e.fiscalYear,
    terms: DATA_TERMS,
  }));
  const queries = queriesFor(e).map((q) => {
    const spec: QuerySpec = QUERIES[q];
    return {
      id: docId(e, q),
      title: `${columnOf(e, spec.part)}, ${queryLabel(q)} (data.cityofchicago.org query)`,
      publisher: OBM,
      url: socrataUrl({
        dataset: datasetOf(e, spec.part),
        field: valueColumn(e, spec.part).field,
        group: spec.group,
        where: whereOf(e, spec),
      }),
      format: "json" as const,
      file: `${docId(e, q)}.json`,
      coversYear: e.fiscalYear,
      terms: DATA_TERMS,
    };
  });
  return [...metadata, ...queries];
}

/** The appropriation ordinance's matter record in the City Clerk's eLMS. */
interface Matter {
  fiscalYear: number;
  /** eLMS matter id. */
  matterId: string;
  /** The record number as the Clerk shows it ("SO2025-0020516"). */
  record: string;
  /** The matter's title in the record. */
  title: string;
}

const MATTERS: Matter[] = [
  {
    fiscalYear: 2027,
    matterId: "6642F407-AECC-F111-A05C-001DD80B58E5",
    record: "O2026-0029642",
    title: "Fiscal Year 2027 Budget Recommendations",
  },
  {
    fiscalYear: 2026,
    matterId: "F67E0904-AFAA-F011-BBD2-001DD80B7FF7",
    record: "SO2025-0020516",
    title: "Annual Appropriation Ordinance Year 2026, as amended",
  },
  {
    fiscalYear: 2025,
    matterId: "0FC43FA2-CF96-EF11-AC21-001DD804C7AB",
    record: "SO2024-0013682",
    title: "Annual Appropriation Ordinance Year 2025, as amended",
  },
  {
    fiscalYear: 2024,
    matterId: "C69F2CBA-3B68-EE11-9AE6-001DD80977D6",
    record: "SO2023-0005140",
    title: "Annual Appropriation Ordinance Year 2024, as amended",
  },
  {
    fiscalYear: 2023,
    matterId: "02412A60-23F4-ED11-A7C6-001DD806ACE0",
    record: "SO2022-3025",
    title: "Annual Appropriation Ordinance Year 2023, as amended",
  },
  {
    fiscalYear: 2022,
    matterId: "0ECB6F10-E20D-ED11-82E3-001DD80693B4",
    record: "SO2021-4238",
    title: "Annual Appropriation Ordinance Year 2022, as amended",
  },
  {
    fiscalYear: 2021,
    matterId: "A4F1E9F6-E10D-ED11-82E3-001DD80698CB",
    record: "SO2020-5216",
    title: "Annual Appropriation Ordinance Year 2021, as amended",
  },
  {
    fiscalYear: 2020,
    matterId: "EBBAB0D4-E10D-ED11-82E3-001DD80693B4",
    record: "SO2019-8407",
    title: "Annual Appropriation Ordinance Year 2020, as amended",
  },
];

const matterDocId = (m: Matter) => `clerk-${m.record.toLowerCase()}`;

const matterDocument = (m: Matter): DocumentSpec => ({
  id: matterDocId(m),
  title: `City Clerk of Chicago, legislative record ${m.record}: ${m.title}`,
  publisher: CLERK,
  url: `${CLERK_API}/matter/${m.matterId}`,
  format: "json",
  file: `${matterDocId(m)}.json`,
  coversYear: m.fiscalYear,
  terms: CLERK_TERMS,
});

/** A meeting of the Committee on Budget and Government Operations in the Clerk's eLMS. */
interface Meeting {
  fiscalYear: number;
  meetingId: string;
  /** Local (Chicago) date of the meeting. */
  date: string;
  /** The first or last departmental hearing, or the first whose record links its recording. */
  which: "first" | "last" | "first-recorded";
}

const MEETINGS: Meeting[] = [
  {
    fiscalYear: 2027,
    meetingId: "4E4F726A-90C9-F111-AAAE-001DD80B58E5",
    date: "2026-10-26",
    which: "first",
  },
  {
    fiscalYear: 2027,
    meetingId: "D7BBF3E9-94C9-F111-AAAE-001DD80B58E5",
    date: "2026-11-10",
    which: "last",
  },
  {
    fiscalYear: 2026,
    meetingId: "E233D27C-C19F-F011-B4CB-001DD8001AAF",
    date: "2025-10-21",
    which: "first",
  },
  {
    fiscalYear: 2026,
    meetingId: "41B45E25-C99F-F011-B4CB-001DD8001AAF",
    date: "2025-11-13",
    which: "last",
  },
  {
    fiscalYear: 2025,
    meetingId: "B9005FD9-0E87-EF11-AC21-001DD809A88D",
    date: "2024-11-06",
    which: "first",
  },
  {
    fiscalYear: 2025,
    meetingId: "751D1352-F6A1-EF11-8A6B-001DD8306DF0",
    date: "2024-12-04",
    which: "last",
  },
  // The records of the October 16 to 18, 2023 hearings link only the committee's video showcase,
  // not a recording of the meeting, so the earliest hearing recorded here is October 19.
  {
    fiscalYear: 2024,
    meetingId: "CD8CE243-7568-EE11-9AE6-001DD80977D6",
    date: "2023-10-19",
    which: "first-recorded",
  },
  {
    fiscalYear: 2024,
    meetingId: "2A492164-7D68-EE11-9AE6-001DD80977D6",
    date: "2023-10-27",
    which: "last",
  },
  {
    fiscalYear: 2023,
    meetingId: "A0DA8A84-2DF4-ED11-A7C6-001DD806AE56",
    date: "2022-10-06",
    which: "first",
  },
  {
    fiscalYear: 2023,
    meetingId: "FA51FF86-2DF4-ED11-A7C6-001DD806AE67",
    date: "2022-10-24",
    which: "last",
  },
  {
    fiscalYear: 2022,
    meetingId: "DFB45AFF-9811-ED11-82E3-001DD80682F6",
    date: "2021-09-24",
    which: "first",
  },
  {
    fiscalYear: 2022,
    meetingId: "B9EB90FB-9811-ED11-82E3-001DD8068077",
    date: "2021-10-08",
    which: "last",
  },
  {
    fiscalYear: 2021,
    meetingId: "E9B35AFF-9811-ED11-82E3-001DD80682F6",
    date: "2020-10-26",
    which: "first",
  },
  {
    fiscalYear: 2021,
    meetingId: "F6B35AFF-9811-ED11-82E3-001DD80682F6",
    date: "2020-11-10",
    which: "last",
  },
];

const meetingDocId = (m: Meeting) => `clerk-meeting-budget-${m.date}`;

// Pages write dates in words, never as ISO dates.
const inWords = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const meetingDocument = (m: Meeting): DocumentSpec => ({
  id: meetingDocId(m),
  title: `City Clerk of Chicago, meeting record: Committee on Budget and Government Operations, ${inWords(m.date)}`,
  publisher: CLERK,
  url: `${CLERK_API}/meeting/${m.meetingId}`,
  format: "json",
  file: `${meetingDocId(m)}.json`,
  coversYear: m.fiscalYear,
  terms: CLERK_TERMS,
});

const DOCUMENTS: DocumentSpec[] = [
  ...EDITIONS.flatMap(editionDocuments),
  ...MATTERS.map(matterDocument),
  ...MEETINGS.map(meetingDocument),
];

const BASIS = {
  spendingAll: "appropriations-all-funds",
  spendingLocal: "appropriations-local-funds",
  revenue: "revenue-local-funds",
  positions: "positions-under-position-control",
} as const;

const EDITION_NAME: Record<Stage, string> = {
  proposed: "Mayor's Budget Recommendations",
  adopted: "Annual Appropriation Ordinance as passed by the City Council",
};

function basis(stage: Stage, which: string): string {
  const what = EDITION_NAME[stage];
  switch (which) {
    case "spending-all":
      return `Appropriations in the ${what}, all funds, as the Appropriations dataset's rows add up: the local funds (the Corporate Fund and the special revenue, enterprise, pension and debt service funds the City balances with its own revenue) plus the grant funds (federal, state and private grants the City expects to receive, including Community Development Block Grant funds). Local funds are counted gross: transfers between funds and spending from proceeds of debt are included, which the book's net total deducts. An appropriation is a legal ceiling on spending in the year, not an estimate of spending.`;
    case "spending-local":
      return `Appropriations in the ${what} from the local funds only (rows whose fund type is LOCAL), gross of transfers between funds and proceeds of debt: the "Total - All Funds" the budget book prints before its deductions. Grant funds are not included.`;
    case "spending-general":
      return `Appropriations in the ${what} from the Corporate Fund (fund 0100), the City's general operating fund.`;
    case "spending-other":
      return `Appropriations in the ${what} from every fund other than the Corporate Fund, local and grant funds.`;
    case "revenue-all":
      return `Budgeted revenue estimate of the local funds in the ${what} (the Revenue dataset, which covers the local funds only): taxes, charges, fees, intergovernmental revenue, transfers in and proceeds of debt each local fund expects in the year. Grant funds are not included. An estimate, not actual collections.`;
    case "revenue-general":
      return `Budgeted revenue estimate of the Corporate Fund (fund 0100) in the ${what}. An estimate, not actual collections.`;
    case "positions-all":
      return `Positions in the ${what}'s Positions and Salaries dataset, all funds (local and grant): rows under position control, which count employees and vacancies for each budgeted title. Each position counts once, whether paid annually, monthly or hourly. A count of authorized positions, not full-time equivalents.`;
    case "positions-general":
      return `Positions in the ${what}'s Positions and Salaries dataset paid from the Corporate Fund (fund 0100): rows under position control, each position counted once. A count of authorized positions, not full-time equivalents.`;
    default:
      throw new Error(`no basis ${which}`);
  }
}

const FUND_TYPES: Readonly<Record<string, string>> = {
  Local: "Local funds",
  Grants: "Grant funds",
  CDBG: "Community Development Block Grant funds",
};

const STAGE_LABEL: Record<Stage, string> = {
  proposed: "Mayor's Budget Recommendations",
  adopted: "Annual Appropriation Ordinance",
};

/** The stage the edition's datasets name, read from each one's metadata; all must agree. */
function stageOf(ctx: PlaceContext, e: Edition): Stage {
  const parts: Part[] = e.revenue
    ? ["appropriations", "revenue", "positions"]
    : ["appropriations", "positions"];
  const stages = parts.map((part) => {
    const name = datasetName(ctx, metaDocId(e, part));
    if (name !== nameOf(e, part))
      throw new Error(
        `${metaDocId(e, part)}: dataset is named "${name}", expected "${nameOf(e, part)}"`,
      );
    const found = editionStage(name);
    if (found.fiscalYear !== e.fiscalYear)
      throw new Error(`${metaDocId(e, part)}: "${name}" is not fiscal ${e.fiscalYear}`);
    return found.stage;
  });
  const stage = stages[0] as Stage;
  if (stages.some((s) => s !== stage))
    throw new Error(`FY ${e.fiscalYear} ${e.edition}: datasets disagree on the stage`);
  return stage;
}

function snapshot(ctx: PlaceContext, e: Edition): BudgetSnapshot {
  const stage = stageOf(ctx, e);
  const sid = `fy${e.fiscalYear}-${stage}`;
  const cite = (q: QueryKey): SocrataCite => ({
    doc: docId(e, q),
    pageLabel: `data.cityofchicago.org query: ${queryLabel(q)}`,
    table: `${nameOf(e, QUERIES[q].part)}, ${queryLabel(q)}`,
    column: columnOf(e, QUERIES[q].part),
  });
  const table = (
    id: string,
    q: QueryKey,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
    total: QueryKey,
    aliases: Readonly<Record<string, string>> = {},
    titleOf: (printed: string) => string = (printed) => printed,
  ): BudgetTable => {
    const c = cite(q);
    const spec: QuerySpec = QUERIES[q];
    if (!spec.group) throw new Error(`${q} is not a grouped query`);
    return socrataTable(ctx, {
      id,
      doc: c.doc,
      page: null,
      pageLabel: c.pageLabel,
      title: titleOf(c.table),
      aliases,
      group: spec.group,
      column: c.column,
      total: cite(total),
      ...fields,
    });
  };
  const money = { measure: "spending", precision: 1 } as const;
  const tables: BudgetTable[] = [
    table(
      "spending-all-funds-by-department",
      "apDepartment",
      { ...money, scope: "all_funds", dimension: "department", basisKey: BASIS.spendingAll },
      "apTotal",
    ),
    table(
      "spending-local-funds-by-fund",
      "apLocalFund",
      { ...money, scope: "all_funds", dimension: "fund", basisKey: BASIS.spendingLocal },
      "apLocalTotal",
    ),
    table(
      "spending-all-funds-by-fund-type",
      "apFundType",
      { ...money, scope: "all_funds", dimension: "fund", basisKey: BASIS.spendingAll },
      "apTotal",
      FUND_TYPES,
    ),
    table(
      "spending-general-fund-by-department",
      "apCorporateDepartment",
      { ...money, scope: "general_fund", dimension: "department", basisKey: BASIS.spendingAll },
      "apCorporateTotal",
    ),
  ];
  const [all, , , general] = tables as [BudgetTable, BudgetTable, BudgetTable, BudgetTable];
  const sum = (q: QueryKey, kind: "dollars" | "count" = "dollars") =>
    socrataSum(ctx, cite(q), kind);
  const totals: BudgetTotal[] = [
    totalOf(all, basis(stage, "spending-all")),
    totalOf(general, basis(stage, "spending-general")),
    {
      measure: "spending",
      scope: "non_general_fund",
      basisKey: BASIS.spendingAll,
      basis: basis(stage, "spending-other"),
      value: sum("apOtherTotal"),
    },
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS.spendingLocal,
      basis: basis(stage, "spending-local"),
      value: sum("apLocalTotal"),
    },
  ];
  if (e.revenue) {
    const est = (printed: string) => `Budgeted revenue estimate (${printed})`;
    const rev = { measure: "revenue", precision: 1 } as const;
    const revenue = [
      table(
        "revenue-all-funds-by-fund",
        "revFund",
        { ...rev, scope: "all_funds", dimension: "fund", basisKey: BASIS.revenue },
        "revTotal",
        {},
        est,
      ),
      table(
        "revenue-all-funds-by-source",
        "revSource",
        { ...rev, scope: "all_funds", dimension: "source", basisKey: BASIS.revenue },
        "revTotal",
        {},
        est,
      ),
      table(
        "revenue-general-fund-by-category",
        "revCorporateCategory",
        { ...rev, scope: "general_fund", dimension: "source", basisKey: BASIS.revenue },
        "revCorporateTotal",
        {},
        est,
      ),
    ];
    tables.push(...revenue);
    totals.push(
      totalOf(revenue[0] as BudgetTable, basis(stage, "revenue-all")),
      totalOf(revenue[2] as BudgetTable, basis(stage, "revenue-general")),
    );
  }
  const pos = { measure: "authorized_positions", precision: 0.01 } as const;
  const positions = [
    table(
      "positions-all-funds-by-department",
      "posDepartment",
      { ...pos, scope: "all_funds", dimension: "department", basisKey: BASIS.positions },
      "posTotal",
    ),
    table(
      "positions-general-fund-by-department",
      "posCorporateDepartment",
      { ...pos, scope: "general_fund", dimension: "department", basisKey: BASIS.positions },
      "posCorporateTotal",
    ),
  ];
  tables.push(...positions);
  totals.push(
    totalOf(positions[0] as BudgetTable, basis(stage, "positions-all")),
    totalOf(positions[1] as BudgetTable, basis(stage, "positions-general")),
  );
  return {
    id: sid,
    fiscalYear: e.fiscalYear,
    stage,
    stageLabel: STAGE_LABEL[stage],
    role: "budget_year",
    columnLabel: columnOf(e, "appropriations"),
    totals,
    tables,
    notes: [...COMMON_NOTES, ...(e.revenue ? [] : [NO_REVENUE]), ...(SNAPSHOT_NOTES[sid] ?? [])],
  };
}

const COMMON_NOTES = [
  "Read from the Office of Budget and Management's datasets on data.cityofchicago.org. The datasets print no totals: each table's lines are a grouped sum and its total an ungrouped sum over the same rows, both computed by data.cityofchicago.org; each query's URL is the receipt.",
  "The stage is the edition the dataset's name gives (Budget Recommendations: the Mayor's proposal; Budget Ordinance: the appropriation ordinance as passed), read from the dataset's metadata.",
  'All-funds appropriations count the local funds gross of transfers between funds, so money the Corporate Fund transfers to another fund is counted in both; the local-funds total is the "Total - All Funds" of the budget book before its deductions for transfers and proceeds of debt.',
  "Positions are a count of budgeted positions (employees and vacancies) under position control, recorded as authorized positions: a position paid hourly or monthly counts as one, so they are not full-time equivalents.",
];

const NO_REVENUE =
  "Revenue is not recorded for this year: data.cityofchicago.org has Revenue datasets only from the 2024 budget on.";

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2023-adopted": [
    "Against Census: this all-funds total is 1.208 times Census general expenditure of the City for fiscal 2023 (census-crosscheck.json); see the differences listed there.",
  ],
};

const fmtDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Chicago calendar date of an eLMS timestamp ("2025-12-20T06:00:00+00:00" is 2025-12-20). */
export function chicagoDate(timestamp: string): string {
  const t = new Date(timestamp);
  if (Number.isNaN(t.getTime())) throw new Error(`not a timestamp: ${timestamp}`);
  return fmtDate.format(t);
}

interface ClerkAction {
  actionDate: string;
  journalPage: string | null;
  actionByName: string;
  actionName: string;
}

const COMMITTEE = "Committee on Budget and Government Operations";

/**
 * An event from one action in a matter record: the action named `actionName` by `by`, which must
 * be dated `date` (Chicago time). The quote is the action's date, journal page, body and name as
 * the record holds them, and is confirmed on the document.
 */
function actionEvent(
  ctx: PlaceContext,
  m: Matter,
  a: { kind: BudgetEvent["kind"]; by: string; actionName: RegExp; date: string; label: string },
): BudgetEvent {
  const record = ctx.json(matterDocId(m)) as { recordNumber?: string; actions?: ClerkAction[] };
  if (record.recordNumber !== m.record)
    throw new Error(`${matterDocId(m)} is not record ${m.record}`);
  const found = (record.actions ?? []).filter(
    (x) => x.actionByName === a.by && a.actionName.test(x.actionName),
  );
  if (found.length !== 1)
    throw new Error(`${m.record}: ${found.length} actions match ${a.by} ${a.actionName}`);
  const action = found[0] as ClerkAction;
  if (chicagoDate(action.actionDate) !== a.date)
    throw new Error(
      `${m.record}: ${action.actionName} is dated ${action.actionDate}, expected ${a.date}`,
    );
  const quote = [
    `"actionDate":${JSON.stringify(action.actionDate)}`,
    `"journalPage":${JSON.stringify(action.journalPage)}`,
    `"actionByName":${JSON.stringify(action.actionByName)}`,
    `"actionName":${JSON.stringify(action.actionName)}`,
  ].join(",");
  return quotedEvent(ctx, {
    kind: a.kind,
    date: a.date,
    label: a.label,
    status: "held",
    receipt: {
      doc: matterDocId(m),
      page: null,
      pageLabel: `eLMS record ${m.record}, actions`,
      table: "Actions",
      row: action.actionName,
      column: null,
      quote,
    },
  });
}

/**
 * A departmental budget hearing from the committee's meeting record. It is recorded as held
 * because the record links the hearing's video recording; the quote is that link and the date.
 */
function hearingEvent(ctx: PlaceContext, m: Meeting): BudgetEvent {
  const record = ctx.json(meetingDocId(m)) as {
    meetingId?: string;
    body?: string;
    videoLink?: string;
    transcriptLink?: string;
    date?: string;
    status?: string;
  };
  if (record.meetingId !== m.meetingId || record.body !== COMMITTEE)
    throw new Error(`${meetingDocId(m)} is not a ${COMMITTEE} meeting record`);
  if (!record.date || chicagoDate(record.date) !== m.date)
    throw new Error(`${meetingDocId(m)} is dated ${record.date}, expected ${m.date}`);
  // A link to one video (".../video/878483537", "?video=1238928881", ".../videos/756469652"), not
  // just the committee's showcase of recordings.
  if (!/(\/videos?\/|[?&]video=)\d+$/.test(record.videoLink ?? ""))
    throw new Error(`${meetingDocId(m)} links no video recording of the meeting`);
  if (/cancel/i.test(record.status ?? "")) throw new Error(`${meetingDocId(m)} was cancelled`);
  const quote = [
    `"videoLink":${JSON.stringify(record.videoLink)}`,
    `"transcriptLink":${JSON.stringify(record.transcriptLink ?? "")}`,
    `"date":${JSON.stringify(record.date)}`,
  ].join(",");
  return quotedEvent(ctx, {
    kind: "hearing",
    date: m.date,
    label:
      m.which === "first-recorded"
        ? `Departmental budget hearing of the City Council's Committee on Budget and Government Operations on the FY ${m.fiscalYear} recommendations (the earliest of the series whose record links its recording)`
        : `${m.which === "first" ? "First" : "Last"} departmental budget hearing of the City Council's Committee on Budget and Government Operations on the FY ${m.fiscalYear} recommendations`,
    status: "held",
    receipt: {
      doc: meetingDocId(m),
      page: null,
      pageLabel: "eLMS meeting record",
      table: "Meeting",
      row: null,
      column: null,
      quote,
    },
  });
}

/** The dated steps of one cycle, all from the Clerk's records. */
interface CycleSpec {
  fiscalYear: number;
  filed: string;
  committee: string | null;
  passed: string | null;
  notes: string[];
}

const CYCLES: CycleSpec[] = [
  {
    fiscalYear: 2027,
    filed: "2026-10-21",
    committee: null,
    passed: null,
    notes: [
      "Not adopted when read (2026-12-12): the City Clerk's record of the FY 2027 Budget Recommendations (O2026-0029642) shows the matter in the Committee on Budget and Government Operations, and data.cityofchicago.org has no 2027 Budget Ordinance dataset.",
    ],
  },
  {
    fiscalYear: 2026,
    filed: "2025-10-16",
    committee: "2025-12-17",
    passed: "2025-12-20",
    notes: [],
  },
  {
    fiscalYear: 2025,
    filed: "2024-10-30",
    committee: "2024-12-10",
    passed: "2024-12-16",
    notes: [],
  },
  {
    fiscalYear: 2024,
    filed: "2023-10-11",
    committee: "2023-11-06",
    passed: "2023-11-15",
    notes: [],
  },
  {
    fiscalYear: 2023,
    filed: "2022-10-03",
    committee: "2022-11-02",
    passed: "2022-11-07",
    notes: [],
  },
  {
    fiscalYear: 2022,
    filed: "2021-09-20",
    committee: "2021-10-22",
    passed: "2021-10-27",
    notes: [],
  },
  {
    fiscalYear: 2021,
    filed: "2020-10-21",
    committee: "2020-11-19",
    passed: "2020-11-24",
    notes: [],
  },
  {
    fiscalYear: 2020,
    filed: "2019-10-23",
    committee: "2019-11-18",
    passed: "2019-11-26",
    notes: [
      "No hearings are recorded for FY 2020: of the Clerk's meeting records for the departmental budget hearings dated October 28 to November 8, 2019, only one (November 7) links a video recording and none has a summary, so the records do not show the first and last hearings as held.",
    ],
  },
];

const PROCESS_NOTE =
  "Dates are from the City Clerk's legislative record (eLMS): the appropriation ordinance's introduction and referral, the Committee on Budget and Government Operations' recommendation and the City Council's final passage, and the committee's first and last departmental budget hearings on the recommendations, each recorded as held because its meeting record links a video recording of the hearing.";

function cycle(ctx: PlaceContext, c: CycleSpec): CycleDraft {
  const fy = c.fiscalYear;
  const matter = MATTERS.find((m) => m.fiscalYear === fy);
  if (!matter) throw new Error(`no matter record for FY ${fy}`);
  const events: BudgetEvent[] = [
    actionEvent(ctx, matter, {
      kind: "proposed_filed",
      by: "City Council",
      actionName: /^Referred$/,
      date: c.filed,
      label: `The Mayor's FY ${fy} budget recommendations are introduced at the City Council and referred to the Committee on Budget and Government Operations`,
    }),
    ...MEETINGS.filter((m) => m.fiscalYear === fy).map((m) => hearingEvent(ctx, m)),
  ];
  if (c.committee)
    events.push(
      actionEvent(ctx, matter, {
        kind: "committee_report",
        by: COMMITTEE,
        actionName: /^Recommended to Pass$/,
        date: c.committee,
        label: `The Committee on Budget and Government Operations recommends the FY ${fy} appropriation ordinance to the City Council`,
      }),
    );
  if (c.passed)
    events.push(
      actionEvent(ctx, matter, {
        kind: "adopted",
        by: "City Council",
        actionName: /^Passed( as Substitute)?$/,
        date: c.passed,
        label: `The City Council passes the Annual Appropriation Ordinance for ${fy}`,
      }),
    );
  const order: Stage[] = ["proposed", "adopted"];
  const snapshots = EDITIONS.filter((e) => e.fiscalYear === fy)
    .map((e) => snapshot(ctx, e))
    .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (January 1 to December 31, ${fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes: [PROCESS_NOTE, ...c.notes],
  };
}

export const CHICAGO: PlaceBudgetSpec = {
  placeId: "1714000",
  placeName: "Chicago",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  cycles: (ctx) => CYCLES.map((c) => cycle(ctx, c)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Appropriations versus spending: an appropriation is the most a department may spend, not a forecast; Census counts what was spent.",
          "Grant funds: the all-funds total includes the grant appropriations the City expects to receive in the year, a ceiling that unspent grant authority and multi-year grants make larger than the year's grant spending.",
          "Transfers between funds: local funds are counted gross, so a transfer (such as the Corporate Fund's payments into other funds) is counted in the fund that transfers and again in the fund that spends; Census counts each dollar once.",
          "Pension funds: the four pension funds' appropriations are in the budget total; Census reports retirement systems' benefit payments as insurance-trust expenditure, outside general expenditure.",
          "Water utility: the Water Fund's appropriations are in the budget and outside Census general expenditure (utility expenditure).",
          "Capital: the capital improvement program and bond-funded capital projects are largely outside the annual appropriation ordinance, while Census general expenditure includes capital outlay.",
        ],
      },
    ],
    unavailable: null,
  },
};
