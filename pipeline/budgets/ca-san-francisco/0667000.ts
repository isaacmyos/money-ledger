// City and County of San Francisco. Fiscal year July 1 to June 30, named for the year it ends:
// FY 2027 is July 1, 2026 to June 30, 2027. The Mayor submits a proposed budget to the Board of
// Supervisors by June 1 (enterprise departments by May 1); the Board's Budget and Appropriations
// Committee hears it in June and reports it; the Board passes it in July and the Mayor signs it.
//
// San Francisco adopts a rolling two-year budget. Each year's Budget and Appropriation Ordinance
// (the "AAO") appropriates the coming fiscal year and the one after it, and the next year's
// ordinance adopts that second year again, with changes. Every figure is printed for one fiscal
// year, so nothing here is a two-year total: each cycle is one year's ordinance (fy2027 is the
// ordinance passed in July 2026), its budget year as `budget_year` and its second year as
// `biennium_year`, each from its own column. Where two ordinances print the same fiscal year, the
// later is the one in force.
//
// Figures come from the summary schedules the Controller's Budget Office prints at the front of
// two editions of the ordinance: the Mayor's proposed (interim) ordinance, posted with the Mayor's
// June budget, is the proposal; the final ordinance is the adopted budget. Both are PDFs on sf.gov.
// The Budget and Appropriations Committee's amended edition (July) is not recorded. The Controller's
// Budget dataset on DataSF (xdgd-c79v) holds one figure per year from the latest ordinance, with no
// proposed edition and no printed totals (its FY 2028 total is the department schedule's, which
// differs from the Consolidated Schedule's; see DEPT_TOTAL_DIFFERS), so the ordinances themselves
// are read. Dates come from the Mayor's press releases on sf.gov;
// the Board's legislative system (sfgov.legistar.com and its web API) answers HTTP 403 to the
// workspace.
//
// Per snapshot: spending, all funds, General Fund and self-supporting funds (Consolidated Schedule
// of Sources and Uses); spending by department (Sources of Funds by Service Area and Department,
// each department's total sources, which the ordinance balances to its uses); spending by type of
// use, all funds and General Fund (Uses of Funds); sources of funds by source, all funds and General
// Fund (Sources of Funds), recorded as budgeted revenue; funded positions by department.
//
// Not recorded, and why:
// - Spending by fund: the Major Fund Budgetary Recap is printed in thousands, counts transfers
//   between funds in both funds and so totals more than the net budget; not read for now.
// - General Fund spending by department: the ordinance prints each department's "Allocated General
//   Fund Support", which is not the General Fund spending in that department (departmental General
//   Fund revenue sits in the other column), so it is not recorded as General Fund spending.
// - FY 2023 proposed: the Mayor's June 2022 proposed ordinance is not among the City's posted budget
//   documents for that year (only the May 1 edition for enterprise departments is).
// - FY 2024 adopted: in the final ordinance posted on sf.gov the Consolidated Schedule and the
//   Sources of Funds pages are set in a font whose text cannot be extracted (pdftotext reads symbols),
//   so revenue and the self-supporting total are left out of that snapshot. The Board's signed copy
//   (sfbos.org, o0144-23.pdf) is a scan with an OCR text layer, which is not a printed figure.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { gridFigure, gridTable, type GridSpec } from "./aao.ts";
import { capture } from "../../../shared/must.ts";

type Stage = BudgetSnapshot["stage"];

const CONTROLLER = "City and County of San Francisco, Office of the Controller (Budget Office)";
const MAYOR = "City and County of San Francisco, Office of the Mayor";
const TERMS =
  "Public record published by the City and County of San Francisco on sf.gov; reused with attribution";

// ---- the ordinances ----

interface Pages {
  /** Consolidated Schedule of Sources and Uses; null where its text cannot be read. */
  cons: number | null;
  /** Sources of Funds by Service Area and Department, two pages. */
  dept: [number, number];
  /** Sources of Funds, [first year, second year]; null where the text cannot be read. */
  srcGeneral: [number, number] | null;
  srcAll: [number, number] | null;
  /** Uses of Funds, [first year, second year]. */
  useGeneral: [number, number];
  useAll: [number, number];
  /** Funded Positions, Grand Recap, two pages. */
  pos: [number, number];
}

/** The 2020 to 2023 books (FY 2021 to 2024) and the 2024 to 2026 books (FY 2025 to 2027). */
const OLD: Pages = {
  cons: 12,
  dept: [14, 15],
  srcGeneral: [18, 19],
  srcAll: [20, 21],
  useGeneral: [24, 25],
  useAll: [26, 27],
  pos: [30, 31],
};
const NEW: Pages = {
  cons: 13,
  dept: [17, 18],
  srcGeneral: [21, 22],
  srcAll: [23, 24],
  useGeneral: [27, 28],
  useAll: [29, 30],
  pos: [33, 34],
};

interface Edition {
  id: string;
  stage: Stage;
  /** The first fiscal year the ordinance appropriates (the year it ends). */
  year: number;
  /** The edition as its cover names it, without the fiscal years. */
  name: string;
  /** The ordinance number, for the adopted edition, where the cover prints it. */
  ordinance: string | null;
  url: string;
  /** "2020-2021" (books for FY 2021 and 2022) or "2022-23" (later books). */
  years: "long" | "short";
  pages: Pages;
  notes: string[];
}

const SF = "https://www.sf.gov/documents";
const API = "https://api.sf.gov/documents";

const EDITIONS: Edition[] = [
  {
    id: "aao-fy2027-final",
    stage: "adopted",
    year: 2027,
    name: "Budget and Appropriation Ordinance",
    ordinance: "File No. 260596, Ordinance No. 140-26",
    url: `${SF}/61482/FY2027__FY2028_-_FINAL_AAO.pdf`,
    years: "short",
    pages: NEW,
    notes: [],
  },
  {
    id: "aao-fy2027-mayor-proposed",
    stage: "proposed",
    year: 2027,
    name: "Mayor's Proposed Interim Budget and Appropriation Ordinance as of June 1, 2026",
    ordinance: null,
    url: `${SF}/56915/FY2027__FY2028_-_MAYORS_PROPOSED_INTERIM_AAO.pdf`,
    years: "short",
    pages: NEW,
    notes: [],
  },
  {
    id: "aao-fy2026-final",
    stage: "adopted",
    year: 2026,
    name: "Budget and Appropriation Ordinance",
    ordinance: "File No. 250589, Ordinance No. 119-25",
    url: `${SF}/43114/FY2026__FY2027_-_FINAL_AAO.pdf`,
    years: "short",
    pages: {
      ...NEW,
      srcAll: [21, 22],
      srcGeneral: [23, 24],
      useAll: [27, 28],
      useGeneral: [29, 30],
    },
    notes: [],
  },
  {
    id: "aao-fy2026-mayor-proposed",
    stage: "proposed",
    year: 2026,
    name: "Mayor's Proposed Interim Budget and Appropriation Ordinance as of May 30, 2025",
    ordinance: null,
    url: `${SF}/41137/FY2026__FY2027_-_MAYORS_PROPOSED_INTERIM_AAO_-_6.1.25.pdf`,
    years: "short",
    pages: NEW,
    notes: [],
  },
  {
    id: "aao-fy2025-final",
    stage: "adopted",
    year: 2025,
    name: "Budget and Appropriation Ordinance",
    ordinance: "File No. 240595, Ordinance No. 190-24",
    url: `${API}/10951/AAO_FY2024-25__FY2025-26_-_FINAL_7.31.24.pdf`,
    years: "short",
    pages: NEW,
    notes: [],
  },
  {
    id: "aao-fy2025-mayor-proposed",
    stage: "proposed",
    year: 2025,
    name: "Mayor's Proposed Interim Budget and Appropriation Ordinance as of June 1, 2024",
    ordinance: null,
    url: `${API}/28376/FY2025__FY2026_-_MAYORS_PROPOSED_INTERIM_AAO.pdf`,
    years: "short",
    pages: NEW,
    notes: [],
  },
  {
    id: "aao-fy2024-final",
    stage: "adopted",
    year: 2024,
    name: "Budget and Appropriation Ordinance",
    ordinance: null,
    url: `${API}/27348/AAO20FY2023-24202620FY2024-2520-20FINAL2020230731_u1yC7cr.pdf`,
    years: "short",
    pages: { ...OLD, cons: null, srcGeneral: null, srcAll: null },
    notes: [
      "This edition of the final ordinance (posted on sf.gov as the final ordinance of July 31, 2023) sets its cover, its Consolidated Schedule of Sources and Uses and its Sources of Funds pages in a font whose text cannot be extracted, so the self-supporting funds total and revenue by source are not recorded for this year, and the General Fund total is the Uses of Funds (General Fund) table's Grand Total. The Board of Supervisors' signed copy (Ordinance No. 144-23, sfbos.org) is a scanned image with an OCR text layer, which is not read.",
    ],
  },
  {
    id: "aao-fy2024-mayor-proposed",
    stage: "proposed",
    year: 2024,
    name: "Mayor's Proposed Interim Budget and Appropriation Ordinance as of June 1, 2023",
    ordinance: null,
    url: `${API}/2357/AAO20FY2023-24202620FY2024-2520-20INTERIM20MAYOR20-20FINAL2020230531_3308VkQ.pdf`,
    years: "short",
    pages: OLD,
    notes: [],
  },
  {
    id: "aao-fy2023-final",
    stage: "adopted",
    year: 2023,
    name: "Budget and Appropriation Ordinance",
    ordinance: "File No. 220669, Ordinance No. 161-22",
    url: `${API}/6657/AAO_FY2022-23__FY2023-24_-_FINAL_20220727.pdf`,
    years: "short",
    pages: OLD,
    notes: [],
  },
  {
    id: "aao-fy2022-final",
    stage: "adopted",
    year: 2022,
    name: "Budget and Appropriation Ordinance",
    ordinance: "File No. 210643, Ordinance No. 108-21",
    url: `${API}/33407/AAO20FY2021-22202620FY2022-2320-20FINAL2020210730_bWeWqt3.pdf`,
    years: "long",
    pages: OLD,
    notes: [],
  },
  {
    id: "aao-fy2022-mayor-proposed",
    stage: "proposed",
    year: 2022,
    name: "Mayor's Proposed Interim Budget and Appropriation Ordinance as of June 1, 2021",
    ordinance: null,
    url: `${API}/33403/AAO20FY2021-22202620FY2022-2320-20INTERIM20MAYOR20-202021-05-2720143020FINAL_8IwJYiA.pdf`,
    years: "long",
    pages: OLD,
    notes: [],
  },
  {
    id: "aao-fy2021-final",
    stage: "adopted",
    year: 2021,
    name: "Budget and Appropriation Ordinance",
    ordinance: "File No. 200567, Ordinance No. 165-20",
    url: `${API}/35632/AAO_FY2020-21__FY2021-22_-_FINAL.pdf`,
    years: "long",
    pages: OLD,
    notes: [],
  },
  {
    id: "aao-fy2021-mayor-proposed",
    stage: "proposed",
    year: 2021,
    name: "Mayor's Proposed Budget and Appropriation Ordinance as of July 31, 2020",
    ordinance: null,
    url: `${API}/35627/AAO_FY2020-21__FY2021-22_-_Aug_Mayor_Proposed.pdf`,
    years: "long",
    pages: OLD,
    notes: [
      "In 2020 the Mayor's proposal came in August, not June, because of the COVID-19 emergency; the City ran on interim budgets until the final ordinance passed.",
    ],
  },
];

const fiscalYears = (e: Edition) =>
  `Fiscal Years Ending June 30, ${e.year} and June 30, ${e.year + 1}`;

const editionTitle = (e: Edition) =>
  `${e.name}, ${fiscalYears(e)}${e.ordinance ? ` (${e.ordinance})` : ""}`;

function editionDocument(e: Edition): DocumentSpec {
  return {
    id: e.id,
    title: editionTitle(e),
    publisher: CONTROLLER,
    url: e.url,
    format: "pdf",
    file: `${e.id}.pdf`,
    coversYear: e.year,
    terms: TERMS,
  };
}

// ---- press releases ----

interface Release {
  id: string;
  title: string;
  url: string;
  year: number;
}

const NEWS = "https://www.sf.gov";
const RELEASES: Release[] = [
  {
    id: "mayor-2026-06-01-proposed",
    title:
      "Mayor Lurie Presents Responsible Budget Strengthening Social Safety Net In Response To Significant Federal Cuts, Advancing San Francisco's Economic Recovery",
    url: `${NEWS}/news-mayor-lurie-presents-responsible-budget-strengthening-social-safety-net-in-response-to-significant-federal-cuts-advancing-san-franciscos-economic-recovery`,
    year: 2027,
  },
  {
    id: "mayor-2026-06-26-committee",
    title:
      "Mayor Lurie's Statement On Board Of Supervisor's Committee Unanimous Vote In Support Of City Budget",
    url: `${NEWS}/news-mayor-luries-statement-on-board-of-supervisors-committee-unanimous-vote-in-support-of-city-budget`,
    year: 2027,
  },
  {
    id: "mayor-2026-07-30-signed",
    title:
      "Mayor Lurie Signs Balanced Budget Strengthening San Francisco's Social Safety Net, Advancing City's Economic Recovery",
    url: `${NEWS}/news-mayor-lurie-signs-balanced-budge-strengthening-san-franciscos-social-safety-net-advancing-citys-economic-recover`,
    year: 2027,
  },
  {
    id: "mayor-2025-05-30-proposed",
    title: "Mayor Lurie Presents Balanced, Responsible Budget to Advance San Francisco's Recovery",
    url: `${NEWS}/news-mayor-lurie-presents-balanced-responsible-budget-to-advance-san-franciscos-recovery`,
    year: 2026,
  },
  {
    id: "mayor-2025-06-26-committee",
    title:
      "Mayor Lurie's Statement on Board of Supervisors Budget and Appropriations Committee Unanimous Vote in Support of City Budget",
    url: `${NEWS}/news-mayor-luries-statement-on-board-of-supervisors-budget-and-appropriations-committee-unanimous-vote-in-support-of-city-budget`,
    year: 2026,
  },
  {
    id: "mayor-2025-07-24-signed",
    title: "Mayor Lurie Signs Balanced, Responsible Budget Driving San Francisco's Recovery",
    url: `${NEWS}/news-mayor-lurie-signs-balanced-responsible-budget-driving-san-franciscos-recovery`,
    year: 2026,
  },
  {
    id: "mayor-2024-05-31-proposed",
    title:
      "Mayor London Breed Releases Balanced Budget that Delivers Key City Priorities to Move San Francisco Forward",
    url: `${NEWS}/news--mayor-london-breed-releases-balanced-budget-delivers-key-city-priorities-move-san-francisco`,
    year: 2025,
  },
  {
    id: "mayor-2024-08-01-signed",
    title:
      "Mayor Breed Signs Balanced Budget To Fund Key City Priorities To Move San Francisco Forward",
    url: `${NEWS}/news--mayor-breed-signs-balanced-budget-fund-key-city-priorities-move-san-francisco-forward`,
    year: 2025,
  },
  {
    id: "mayor-2023-05-31-proposed",
    title: "Mayor London Breed Announces Balanced Budget that Delivers Key City Priorities",
    url: `${NEWS}/news--mayor-london-breed-announces-balanced-budget-delivers-key-city-priorities`,
    year: 2024,
  },
  {
    id: "mayor-2023-07-26-signed",
    title: "Mayor Breed Signs Balanced Budget that Delivers Key City Priorities",
    url: `${NEWS}/news--mayor-breed-signs-balanced-budget-delivers-key-city-priorities`,
    year: 2024,
  },
  {
    id: "mayor-2022-06-01-proposed",
    title:
      "Mayor London Breed Announces Balanced Budget that Focuses on Building San Francisco Back from COVID-19",
    url: `${NEWS}/news--mayor-london-breed-announces-balanced-budget-focuses-building-san-francisco-back-covid-19`,
    year: 2023,
  },
  {
    id: "mayor-2022-07-27-signed",
    title: "Mayor Breed Signs Balanced Budget that Sets San Francisco on Path to Recovery",
    url: `${NEWS}/news--mayor-breed-signs-balanced-budget-sets-san-francisco-path-recovery`,
    year: 2023,
  },
  {
    id: "mayor-2021-06-01-speech",
    title: "Mayor London Breed's 2021 Budget Proposal Speech",
    url: `${NEWS}/news--mayor-london-breeds-2021-budget-proposal-speech`,
    year: 2022,
  },
];

const releaseDocument = (r: Release): DocumentSpec => ({
  id: r.id,
  title: r.title,
  publisher: MAYOR,
  url: r.url,
  format: "html",
  file: `${r.id}.html`,
  coversYear: r.year,
  terms: TERMS,
});

// ---- bases ----

const NET = "net-total-sources-uses";
const SOURCES = "sources-of-funds";
const POSITIONS = "funded-positions";

const BASIS = {
  all: "All funds, net, as the ordinance's Consolidated Schedule of Sources and Uses totals them: each department's budget, less interdepartmental recoveries and citywide transfer adjustments, so money one department pays another is counted once; transfers between the General Fund and the self-supporting funds appear in both columns and net to zero. Includes capital projects, facilities maintenance and reserves appropriated in the year.",
  allDept:
    "All funds, net, as the department schedule totals them (Net Total Sources of Funds): each department's budget, less interdepartmental recoveries and citywide transfer adjustments, so money one department pays another is counted once. It is the same net total the Consolidated Schedule of Sources and Uses prints, and the Uses of Funds table's Grand Total; includes capital projects, facilities maintenance and reserves appropriated in the year.",
  general:
    "General Fund, as the Consolidated Schedule of Sources and Uses prints it: its departments' spending net of recoveries, its capital, maintenance and reserves, and its transfers out to other funds (Transfers From the General Fund).",
  general_uses:
    "General Fund, as the Uses of Funds (General Fund) table totals it: its departments' spending, its capital, maintenance and reserves, and its transfers out to other funds (Transfer from General Fund).",
  other:
    "Self-supporting funds (every fund other than the General Fund: enterprise departments such as the Airport, the Public Utilities Commission and the Municipal Transportation Agency, special revenue, debt service and others), net, as the Consolidated Schedule of Sources and Uses prints them, less the General Fund's transfers in.",
  dept: "All funds, net: each department's total sources (its own revenue and recoveries plus its General Fund support), which the ordinance balances to its uses, with the citywide transfer adjustments and interdepartmental recoveries taken off as their own lines, so the lines add up to the net total.",
  revenueAll:
    "Budgeted revenue estimate (Consolidated Schedule of Sources and Uses, Sources of Funds): the regular revenues the ordinance appropriates for the year, plus prior-year fund balance and reserves used. Not actual collections.",
  revenueGeneral:
    "Budgeted revenue estimate (Consolidated Schedule of Sources and Uses, Sources of Funds), General Fund: its regular revenues, transfers in from other funds, and prior-year fund balance and reserves used. Not actual collections.",
  revenueOther:
    "Budgeted revenue estimate (Consolidated Schedule of Sources and Uses, Sources of Funds), self-supporting funds: their regular revenues and prior-year fund balance and reserves used, less their transfers to the General Fund. Not actual collections.",
  positions:
    "Funded positions (FTE), all funds, as the ordinance's Grand Recap prints them by department: authorized positions less those left unfunded for attrition savings and capital and other projects.",
} as const;

// ---- reading one edition ----

/** "2026-27" or "2026-2027" for the fiscal year ending in `fy`. */
function yearText(e: Edition, fy: number): string {
  return e.years === "long" ? `${fy - 1}-${fy}` : `${fy - 1}-${String(fy).slice(2)}`;
}

/** The year as the schedules head it: "FY 2026-27", or "2020-2021" in the older books. */
const fyHead = (e: Edition, fy: number) =>
  e.years === "long" ? yearText(e, fy) : `FY ${yearText(e, fy)}`;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The book prints its folio two pages behind the PDF index. */
const folio = (page: number) => `printed page ${page - 2}`;
const folioLine = (page: number) => new RegExp(`^\\s*${page - 2}\\s*$`, "m");

const STAGE_WORD: Record<Stage, string> = { proposed: "Proposed", adopted: "Adopted" };

const PAGE_NUMBER = /^\s*\d{1,3}\s*$/;

const GRID = {
  dept: {
    start: /^\s*Recoveries\s+(Support\s+)?Sources\s+Recoveries/,
    end: /^Net Total Sources of Funds$/,
    columns: 6,
    skip: new RegExp(`^\\s*(\\d\\d: |TOTAL )|${PAGE_NUMBER.source}|^\\s*\\*`),
    section: /^\s*\d\d: (.+?)\s*$/,
  },
  sources: {
    start: /^\s*Sources of Funds\s+FY ?(19|20)\d{2}-\d{2,4}\s+% of Total/,
    end: /^Total Sources$/,
    columns: 2,
    // "Regular Revenues" totals the revenue rows above it; the unlabeled row totals the rows below.
    skip: new RegExp(
      `^\\s*Regular Revenues\\s|^\\s*[\\d,]+\\s+[\\d.]+%\\s*$|${PAGE_NUMBER.source}`,
    ),
  },
  uses: {
    start: /^\s*Types of Uses?\s+FY/,
    end: /^Grand Total$/,
    columns: 4,
    skip: new RegExp(`Sub Total|${PAGE_NUMBER.source}`),
  },
  positions: {
    start: /^\s*(19|20)\d{2}-\d{2,4}\s+(19|20)\d{2}-\d{2,4}/,
    end: /^Grand Total$/,
    columns: 5,
    skip: new RegExp(`^\\s*Service Area:|${PAGE_NUMBER.source}`),
    section: /^\s*Service Area: [A-Z], ([^\d]+?)\s*$/,
  },
} satisfies Record<string, GridSpec>;

/**
 * Names the older books abbreviate or print another way, spelled as the later books print them,
 * so a department lines up across years. Each pair shares the department code the ordinance prints
 * (MTA, PUC, REC, ECN, DPW, TIS, ADM, HOM, HSA, DPA, CHF, BOA, GEN, SDA, DPW's Sanitation and Streets).
 */
const NAMES: Readonly<Record<string, string>> = {
  "Municipal Transprtn Agncy": "Municipal Transportation Agency",
  "Public Utilities Commissn": "Public Utilities Commission",
  "Recreation and Park Commsn": "Recreation and Park Commission",
  "Economic and Wrkfrce Dvlpmnt": "Economic and Workforce Development",
  "Children and Families Commsn": "Children and Families Commission",
  "Children;youth and Families": "Children; Youth and Their Families",
  "Children, Youth and Their Families": "Children; Youth and Their Families",
  "Gsa Public Works": "Public Works",
  "General Services Agency - Public Works": "Public Works",
  "Gsa - Technology": "General Services Agency - Technology",
  "General Services Agency-Technology": "General Services Agency - Technology",
  "Gen Svcs Agency-City Admin": "General Services Agency - City Admin",
  "General Services Agency-City Admin": "General Services Agency - City Admin",
  "Homelessness Services": "Homelessness and Supportive Housing",
  "Human Services Agency": "Human Services",
  "Police Accountabilty": "Department of Police Accountability",
  "Board of Appeals - Pab": "Board of Appeals",
  "General City / Unallocated": "General City Responsibility",
  "Dept of Sanitation and Sts": "Sanitation and Streets",
  "Sheriff Accountability Oig": "Office of Sheriff's Inspector General",
  "Sheriff Accountability OIG": "Office of Sheriff's Inspector General",
  "Sheriff's Department Office of Inspector General": "Office of Sheriff's Inspector General",
  "Prior Year Designated Reserve": "Prior Year Reserves",
};

/** The tidied name, footnote stars taken off, spelled as the later books print it. */
const canonical = (label: string): string => {
  const name = tidyName(label).replace(/\*+$/, "");
  return NAMES[name] ?? name;
};

/** "ADP Adult Probation" is Adult Probation (the ordinance prefixes its three-letter code). */
const withoutCode = (label: string): string => {
  const m = /^[A-Z]{3} (.+)$/.exec(label);
  if (!m) throw new Error(`department "${label}" has no three-letter code`);
  return canonical(capture(m, 1));
};

interface YearRead {
  snapshot: BudgetSnapshot;
}

/** The fiscal years whose department table total is not the Consolidated Schedule's. */
const DEPT_TOTAL_DIFFERS: Record<string, string> = {
  "fy2028-proposed":
    "The department schedule's FY 2027-28 Net Total Sources of Funds ($17,234,988,285) is $3,833,838 less than the Consolidated Schedule of Sources and Uses, Sources of Funds and Uses of Funds totals ($17,238,822,123) in the same ordinance; its departments add up to its own total. It is recorded on its own basis (net-total-by-department) beside the Consolidated Schedule's total, and the two are not compared.",
  "fy2028-adopted":
    "The department schedule's FY 2027-28 Net Total Sources of Funds ($17,215,010,270) is $3,833,838 less than the Consolidated Schedule of Sources and Uses, Sources of Funds and Uses of Funds totals ($17,218,844,108) in the same ordinance; its departments add up to its own total. It is recorded on its own basis (net-total-by-department) beside the Consolidated Schedule's total, and the two are not compared.",
};

function readYear(ctx: PlaceContext, e: Edition, fy: number, second: boolean): YearRead {
  const i = second ? 1 : 0;
  const head = fyHead(e, fy);
  const sid = `fy${fy}-${e.stage}`;
  const doc = e.id;
  const yearRe = new RegExp(esc(head));
  const both = new RegExp(`${esc(fyHead(e, e.year))}[\\s\\S]*${esc(fyHead(e, e.year + 1))}`);
  const scopeWord = { all: "All Funds", general: "General Fund" } as const;

  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];

  // Consolidated Schedule of Sources and Uses: one row, six columns (General Fund, Self
  // Supporting, Total for each year).
  const consFigure = (row: RegExp, k: 0 | 1 | 2, sub: string, page: number) =>
    gridFigure(ctx, {
      doc,
      page,
      pageLabel: folio(page),
      table: "Consolidated Schedule of Sources and Uses",
      row,
      columns: 6,
      index: i * 3 + k,
      columnLabel: `${head} ${sub}`,
      header: [both, folioLine(page)],
    });

  const dept = gridTable(ctx, {
    id: "spending-all-funds-by-department",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: DEPT_TOTAL_DIFFERS[sid] ? "net-total-by-department" : NET,
    precision: 1,
    doc,
    page: e.pages.dept[0],
    pageLabel: folio(e.pages.dept[0]),
    title: "Sources of Funds by Service Area and Department",
    grid: GRID.dept,
    column: i * 3 + 2,
    columnLabel: `Fiscal Year ${head} Total Departmental Sources`,
    header: [both],
    onPage: (p) => [folioLine(p)],
    continuedOn: [{ page: e.pages.dept[1], pageLabel: folio(e.pages.dept[1]) }],
    rename: (label) => (label.startsWith("Less ") ? label : withoutCode(label)),
  });

  const usesTable = (scope: "all" | "general", page: number) =>
    gridTable(ctx, {
      id: `spending-${scope === "all" ? "all-funds" : "general-fund"}-by-category`,
      measure: "spending",
      scope: scope === "all" ? "all_funds" : "general_fund",
      dimension: "category",
      basisKey: NET,
      precision: 1,
      doc,
      page,
      pageLabel: folio(page),
      title: `Uses of Funds - ${head}, ${scopeWord[scope]}`,
      grid: GRID.uses,
      column: 2,
      columnLabel: `Net Recoveries ${head}`,
      header: [yearRe, /Net Recoveries/],
      onPage: (p) => [folioLine(p)],
    });
  const usesAll = usesTable("all", e.pages.useAll[i]);
  const usesGeneral = usesTable("general", e.pages.useGeneral[i]);
  if (!usesGeneral.lines.some((l) => /^Transfer from General Fund$/.test(l.original)))
    throw new Error(`${sid}: the General Fund uses page has no "Transfer from General Fund" row`);

  if (e.pages.cons !== null) {
    const cons = e.pages.cons;
    const uses = /^Uses of Funds Total$/;
    const sources = /^Sources of Funds Total$/;
    totals.push(
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: NET,
        basis: BASIS.all,
        value: consFigure(uses, 2, "Total", cons),
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: NET,
        basis: BASIS.general,
        value: consFigure(uses, 0, "General Fund", cons),
      },
      {
        measure: "spending",
        scope: "non_general_fund",
        basisKey: NET,
        basis: BASIS.other,
        value: consFigure(uses, 1, "Self Supporting", cons),
      },
      {
        measure: "revenue",
        scope: "all_funds",
        basisKey: SOURCES,
        basis: BASIS.revenueAll,
        value: consFigure(sources, 2, "Total", cons),
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: SOURCES,
        basis: BASIS.revenueGeneral,
        value: consFigure(sources, 0, "General Fund", cons),
      },
      {
        measure: "revenue",
        scope: "non_general_fund",
        basisKey: SOURCES,
        basis: BASIS.revenueOther,
        value: consFigure(sources, 1, "Self Supporting", cons),
      },
    );
    if (DEPT_TOTAL_DIFFERS[sid]) totals.push(totalOf(dept, BASIS.dept));
  } else {
    totals.push(totalOf(dept, BASIS.allDept), totalOf(usesGeneral, BASIS.general_uses));
  }
  tables.push(dept, usesAll, usesGeneral);

  const srcTable = (scope: "all" | "general", page: number) =>
    gridTable(ctx, {
      id: `revenue-${scope === "all" ? "all-funds" : "general-fund"}-by-source`,
      measure: "revenue",
      scope: scope === "all" ? "all_funds" : "general_fund",
      dimension: "source",
      basisKey: SOURCES,
      precision: 1,
      doc,
      page,
      pageLabel: folio(page),
      title: `Sources of Funds - ${head}, ${scopeWord[scope]}`,
      grid: GRID.sources,
      rename: canonical,
      column: 0,
      columnLabel: head,
      header: [yearRe],
      onPage: (p) => [folioLine(p)],
    });
  if (e.pages.srcAll && e.pages.srcGeneral) {
    const all = srcTable("all", e.pages.srcAll[i]);
    const general = srcTable("general", e.pages.srcGeneral[i]);
    if (!general.lines.some((l) => /^Transfers into General Fund$/i.test(l.original)))
      throw new Error(
        `${sid}: the General Fund sources page has no "Transfers into General Fund" row`,
      );
    if (all.lines.some((l) => /^Transfers into General Fund$/i.test(l.original)))
      throw new Error(`${sid}: the all-funds sources page has a "Transfers into General Fund" row`);
    tables.push(all, general);
  }

  const positions = gridTable(ctx, {
    id: "positions-by-department",
    measure: "positions",
    scope: "all_funds",
    dimension: "department",
    basisKey: POSITIONS,
    precision: 0.01,
    doc,
    page: e.pages.pos[0],
    pageLabel: folio(e.pages.pos[0]),
    title: "Funded Positions, Grand Recap by Major Service Area and Department Title",
    grid: GRID.positions,
    rename: canonical,
    column: i === 0 ? 1 : 3,
    columnLabel: `${yearText(e, fy)} ${STAGE_WORD[e.stage]} Budget`,
    header: [new RegExp(esc(yearText(e, fy)))],
    // The stage word heads the columns on the line below the years.
    onPage: (p) => [folioLine(p), new RegExp(`\\b${STAGE_WORD[e.stage]}\\b`)],
    continuedOn: [{ page: e.pages.pos[1], pageLabel: folio(e.pages.pos[1]) }],
  });
  tables.push(positions);
  totals.push(totalOf(positions, BASIS.positions));

  const columnLabel = `${e.name}${e.ordinance ? ` (${e.ordinance.replace(/^File No\. \d+, /, "")})` : ""}: ${head}`;
  return {
    snapshot: {
      id: sid,
      fiscalYear: fy,
      stage: e.stage,
      stageLabel: e.stage === "proposed" ? "Mayor's Proposed Budget" : "Adopted Budget",
      role: second ? "biennium_year" : "budget_year",
      columnLabel,
      totals,
      tables,
      notes: [
        ...(second ? [SECOND_YEAR_NOTE(fy)] : []),
        ...(e.stage === "proposed" ? [PROPOSED_NOTE] : []),
        ...(DEPT_TOTAL_DIFFERS[sid] ? [DEPT_TOTAL_DIFFERS[sid]] : []),
        ...e.notes,
        ...COMMON_NOTES,
      ],
    },
  };
}

const SECOND_YEAR_NOTE = (fy: number) =>
  `The second year of this two-year ordinance. The City adopts FY ${fy - 1}-${String(fy).slice(2)} again, with changes, in the next year's ordinance, which is the one in force; enterprise departments' second-year figures are preliminary.`;

const PROPOSED_NOTE =
  "The Mayor's proposal as the Controller printed it in the Mayor's proposed (interim) Budget and Appropriation Ordinance, the edition submitted with the Mayor's budget; the Board of Supervisors amends it before passing the final ordinance.";

const COMMON_NOTES = [
  'Read from the summary schedules at the front of the Budget and Appropriation Ordinance. Department names are shown without the three-letter code the ordinance prints before them ("ADP Adult Probation" is Adult Probation); the printed label is kept with each line.',
  "Spending by department is the ordinance's Sources of Funds by Service Area and Department: each department's total sources, which the ordinance balances to its uses (each department's appropriation detail prints the same total for its uses).",
  "Revenue is the sources of funds the ordinance appropriates: budgeted revenue estimates, plus prior-year fund balance and reserves used, not actual collections.",
];

// ---- events ----

const quote = (doc: string, q: string) => ({
  doc,
  page: null,
  pageLabel: "sf.gov press release",
  table: "Press release",
  row: null,
  column: null,
  quote: q,
});

function events(ctx: PlaceContext, year: number): BudgetEvent[] {
  const e = (event: BudgetEvent) => quotedEvent(ctx, event);
  switch (year) {
    case 2027:
      return [
        e({
          kind: "proposed_released",
          date: "2026-06-01",
          label: "Mayor presents the proposed budget for FY 2026-27 and 2027-28",
          status: "held",
          receipt: quote(
            "mayor-2026-06-01-proposed",
            "Mayor Daniel Lurie today presented his $16.9 billion proposed budget for Fiscal Years (FY) 2026-2027 and 2027-2028",
          ),
        }),
        e({
          kind: "committee_report",
          date: "2026-06-26",
          label:
            "Budget and Appropriations Committee votes to advance the budget to the Board of Supervisors",
          status: "held",
          receipt: quote(
            "mayor-2026-06-26-committee",
            "the Board of Supervisors Budget and Appropriations Committee voted unanimously to advance the city budget",
          ),
        }),
        e({
          kind: "adopted",
          date: "2026-07-30",
          label: "Mayor signs the budget the Board of Supervisors passed",
          status: "held",
          receipt: quote(
            "mayor-2026-07-30-signed",
            "Mayor Daniel Lurie today signed a $16.9 billion budget for Fiscal Years (FY) 2026-2027 and 2027-2028",
          ),
        }),
      ];
    case 2026:
      return [
        e({
          kind: "proposed_released",
          date: "2025-05-30",
          label: "Mayor presents the proposed budget for FY 2025-26 and 2026-27",
          status: "held",
          receipt: quote(
            "mayor-2025-05-30-proposed",
            "Mayor Daniel Lurie today presented his $15.9 billion proposed budget for Fiscal Years (FY) 2025-2026 and 2026-2027",
          ),
        }),
        e({
          kind: "committee_report",
          date: "2025-06-26",
          label:
            "Budget and Appropriations Committee votes to advance the budget to the Board of Supervisors",
          status: "held",
          receipt: quote(
            "mayor-2025-06-26-committee",
            "the Board of Supervisors Budget and Appropriations Committee voted unanimously to advance the city budget",
          ),
        }),
        e({
          kind: "adopted",
          date: "2025-07-24",
          label: "Mayor signs the budget the Board of Supervisors passed",
          status: "held",
          receipt: quote(
            "mayor-2025-07-24-signed",
            "Mayor Daniel Lurie today signed a $15.9 billion budget for Fiscal Years 2025-2026 and 2026-2027",
          ),
        }),
      ];
    case 2025:
      return [
        e({
          kind: "proposed_released",
          date: "2024-05-31",
          label: "Mayor releases the proposed budget for FY 2024-25 and 2025-26",
          status: "held",
          receipt: quote(
            "mayor-2024-05-31-proposed",
            "today released her proposed City budget for Fiscal Years (FY) 2024-2025 and 2025-2026",
          ),
        }),
        e({
          kind: "adopted",
          date: "2024-08-01",
          label:
            "Mayor's office announces the Mayor signed the budget after the Board of Supervisors' final approval",
          status: "held",
          receipt: quote(
            "mayor-2024-08-01-signed",
            "signed San Francisco’s new budget following final approval by the Board of Supervisors on Tuesday",
          ),
        }),
      ];
    case 2024:
      return [
        e({
          kind: "proposed_released",
          date: "2023-05-31",
          label: "Mayor releases the proposed budget for FY 2023-24 and 2024-25",
          status: "held",
          receipt: quote(
            "mayor-2023-05-31-proposed",
            "today shared her proposed City budget for Fiscal Years (FY) 2023-2024",
          ),
        }),
        e({
          kind: "adopted",
          date: "2023-07-26",
          label: "Mayor signs the budget after the Board of Supervisors' final approval",
          status: "held",
          receipt: quote(
            "mayor-2023-07-26-signed",
            "Budget following final approval by the Board of Supervisors during Tuesday’s meeting",
          ),
        }),
      ];
    case 2023:
      return [
        e({
          kind: "proposed_released",
          date: "2022-06-01",
          label: "Mayor unveils the proposed budget for FY 2022-23 and 2023-24",
          status: "held",
          receipt: quote(
            "mayor-2022-06-01-proposed",
            "today unveiled her budget proposal for Fiscal Years (FY) 2022-2023 and 2023-2024",
          ),
        }),
        e({
          kind: "floor_vote",
          date: "2022-07-26",
          label: "Board of Supervisors gives the budget final approval",
          status: "held",
          receipt: quote(
            "mayor-2022-07-27-signed",
            "a day after the Board of Supervisors voted its final approval on Tuesday",
          ),
        }),
        e({
          kind: "adopted",
          date: "2022-07-27",
          label: "Mayor signs the budget",
          status: "held",
          receipt: quote(
            "mayor-2022-07-27-signed",
            "Today, Mayor London N. Breed signed San Francisco’s $14 billion dollar budget",
          ),
        }),
      ];
    case 2022:
      return [
        e({
          kind: "proposed_released",
          date: "2021-06-01",
          label: "Mayor announces the proposed two-year budget",
          status: "held",
          receipt: quote("mayor-2021-06-01-speech", "Delivered June 1, 2021 Good afternoon."),
        }),
      ];
    default:
      return [];
  }
}

// ---- cycles ----

const CYCLE_NOTES = [
  "San Francisco adopts a rolling two-year budget: each year's Budget and Appropriation Ordinance appropriates the coming fiscal year and the one after, and the next year's ordinance adopts that second year again, with changes. This cycle is one year's ordinance; both of its years are recorded, each from its own column, and no two-year total is made.",
];

const CYCLE_EXTRA: Record<number, string[]> = {
  2023: [
    "No proposed figures: the Mayor's June 2022 proposed ordinance is not among the budget documents the City posts for that year (only the May 1 edition, for enterprise departments, is).",
  ],
  2021: [
    "No dates are recorded for this cycle: the Mayor's office posted no release on sf.gov for the August 2020 proposal or the signing.",
  ],
  2022: [
    "The Mayor's office posted no release on sf.gov for the signing of this budget, so its adoption date is not recorded.",
  ],
};

function cycle(ctx: PlaceContext, year: number): CycleDraft {
  const editions = EDITIONS.filter((e) => e.year === year);
  const snapshots: BudgetSnapshot[] = [];
  for (const second of [false, true])
    for (const stage of ["proposed", "adopted"] as const) {
      const e = editions.find((x) => x.stage === stage);
      if (e) snapshots.push(readYear(ctx, e, year + (second ? 1 : 0), second).snapshot);
    }
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (July 1, ${year - 1} to June 30, ${year}), with the second year of its two-year ordinance, fiscal ${year + 1}`,
    cadence: "annual",
    events: events(ctx, year),
    snapshots,
    notes: [...CYCLE_NOTES, ...(CYCLE_EXTRA[year] ?? [])],
  };
}

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022, 2021];

export const SAN_FRANCISCO: PlaceBudgetSpec = {
  placeId: "0667000",
  placeName: "San Francisco",
  fiscalYearStartMonth: 7,
  documents: [...EDITIONS.map(editionDocument), ...RELEASES.map(releaseDocument)],
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the ordinance is passed before the year; Census counts what was spent during it.",
          "Capital: the ordinance appropriates only the year's new capital projects; Census counts capital outlay as it is spent, including from general obligation and revenue bonds and from continuing projects appropriated in earlier years, which is a large part of the City's spending (airport, water, sewer and transit construction).",
          "Utilities and transit: the Public Utilities Commission's water, power and sewer systems ($1,788,497,463 in the FY 2023-24 department schedule) and the Municipal Transportation Agency ($1,472,760,301) are in the budget's all-funds total; Census counts their operations as utility expenditure, outside general expenditure, so this difference works the other way.",
          "Net of internal billing: the budget's net total takes off interdepartmental recoveries ($1,417,039,846) and citywide transfer adjustments ($1,250,317,956), as Census also counts each dollar once. Grants and federal or state funds received during the year and appropriated by supplemental ordinances are in Census spending but not in the adopted budget.",
          "The adopted budget here is the final ordinance's net total for FY 2023-24 as its department schedule prints it (Net Total Sources of Funds, $14,631,715,548), which its Uses of Funds table prints as its Grand Total too; the Consolidated Schedule's page in this edition cannot be read.",
        ],
      },
    ],
    unavailable: null,
  },
};
