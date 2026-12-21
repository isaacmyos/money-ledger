// Massachusetts (state government). Fiscal year July 1 to June 30, named for the year it ends: FY 2027
// is July 1, 2026 to June 30, 2027. The budget is annual. In January the Governor files the budget
// recommendation as House 1 (the first year of a two-year General Court) or House 2 (the second);
// the House Ways and Means Committee reports its own bill in April, the House passes it, the Senate
// Ways and Means Committee and the Senate follow in May, a conference committee reports a final bill
// that both branches enact, and the Governor signs it as the General Appropriations Act (GAA),
// vetoing or reducing items; the Legislature may override vetoes. Supplemental budgets enacted
// later in the year amend the GAA and are not recorded here.
//
// Every figure but the adopted revenue is machine-readable; only that is read from a PDF:
// - Proposed: the Governor's budget recommendation site (budget.digital.mass.gov/govbudget/fyNN),
//   read from its page data (./readers.ts): the Statewide Summary's "Budget Summary" tab (budgetary
//   recommendation and total spending, including federal, trust and intragovernmental service
//   spending, by state organization), its "Employment Levels" tab (the preliminary FTE cap), and
//   Section 1A, Revenue by Source and Fund (all budgeted funds and the General Fund).
// - Adopted: the enacted budget summary site (budget.digital.mass.gov/summary/fyNN, "Enacted"),
//   Statewide Summary, "Budget Summary" tab, column "FY 2027 GAA" (the GAA after vetoes and
//   overrides) by state organization; and the Comptroller's CTHRU Budgets dataset (Socrata
//   kv7m-35wn), column "Original Enacted Budget": all funds by department and by fund, the General
//   Fund by department, and the General Fund and other funds totals. CTHRU records each account's
//   GAA appropriation separately from supplemental budgets ("Supplemental Budget Appropriations",
//   not read) and does not count retained revenue authorizations as enacted budget, so it is a
//   second basis, never compared with the summary site's. Adopted revenue is Section 1A of the
//   conference committee's bill as both branches enacted it (its PDF on malegislature.gov, read by
//   ./section1a-bill.ts): the act's revenue by source and fund, all budgeted funds and the General
//   Fund, in millions, recorded as the budgeted revenue estimate.
// - Dates: the Massachusetts Legislature's bill pages (malegislature.gov): the Governor's bill (its
//   referral to House Ways and Means, and the Ways and Means bill that reported it), the House bill
//   as engrossed (House passage, Senate Ways and Means, Senate passage), and the conference bill
//   (final enactment and the Governor's signature). FY 2021's signature is not on the conference
//   bill's first page of history, so it comes from the session law (Chapter 227 of the Acts of 2020).
//
// A snapshot's stage comes from the edition of its source (editionStage): the Governor's
// recommendation site is the proposal; the enacted summary site and the Comptroller's "Original
// Enacted Budget" are the adoption. Column headers only confirm it.
//
// Not recorded, and why:
// - Proposed General Fund spending: the recommendation prints spending by state organization and
//   line item but no total by fund. Adopted General Fund spending comes from CTHRU.
// - Adopted revenue from the enacted budget summary: it has no Section 1A page
//   (budget.digital.mass.gov answers 403 for summary/fyNN/page-data/section-1a), so the enacted
//   bill's own Section 1A is read instead. FY 2021's bill (H.5164) prints Section 1A's text without
//   its table, so FY 2021 has no adopted revenue; FY 2020's General Fund column does not add up to
//   its printed non-tax subtotal, so only its all-budgeted-funds column is recorded.
// - Adopted positions: the GAA sets no FTE levels; the enacted summary has no employment tab.
// - The proposed FTE cap is the measure "authorized_positions" (labeled "Authorized positions
//   (cap)"): a ceiling the Governor proposes, not a count of FTE the state employs.
// - Department detail of the proposal: the recommendation's Statewide Summary is by state
//   organization (secretariat and independent offices); departments appear only on each
//   organization's own page, with its own total, and are not added up here.
// - FY 2019 and earlier: budget.digital.mass.gov answers 403 for the FY 2019 sites' page data.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  BUDGET_SITE,
  CTHRU_BUDGETS,
  cthruSum,
  cthruTable,
  cthruUrl,
  section1aTable,
  siteTitle,
  summaryFootnotes,
  summaryTable,
  summaryTotal,
  type CthruCite,
  type CthruQuery,
} from "./readers.ts";
import { columnProblems, rawPageText, readSection1A } from "./section1a-bill.ts";
import { itemAt } from "../../../shared/must.ts";

const ANF =
  "Massachusetts Executive Office for Administration and Finance (budget.digital.mass.gov)";
const COMPTROLLER =
  "Office of the Comptroller of the Commonwealth of Massachusetts (CTHRU, cthru.data.socrata.com)";
const LEGISLATURE =
  "The 194th General Court of the Commonwealth of Massachusetts (malegislature.gov)";
const SITE_TERMS =
  "Public record of the Commonwealth of Massachusetts, published by the Executive Office for Administration and Finance; no license stated, reused as a public record with attribution";
const CTHRU_TERMS =
  "Open data published by the Office of the Comptroller of the Commonwealth on CTHRU (Socrata); no license stated on the dataset, reused as a public record with attribution";
const LEG_TERMS =
  "Public record published by the General Court of the Commonwealth of Massachusetts; reused with attribution";

type Stage = BudgetSnapshot["stage"];

/** One fiscal year: the Governor's bill, the House bill as engrossed, the conference bill, and quotes. */
interface Year {
  fiscalYear: number;
  /** "House 2" or "House 1", as the Governor's bill is numbered. */
  houseNo: "House 1" | "House 2";
  /** The General Court (session) number: 194 for 2025-2026. */
  court: number;
  /** Bill numbers as malegislature.gov writes them in URLs. */
  governorBill: string;
  engrossedBill: string;
  conferenceBill: string;
  /** The session law, where the signature is not on the conference bill's page. */
  sessionLaw?: { year: number; chapter: number };
  chapter: string;
  /** [date, quote] pairs, each quote copied from the cited page. */
  referred: [string, string];
  waysAndMeans: [string, string, string];
  housePassed: [string, string];
  senateWaysAndMeans: [string, string];
  senatePassed: [string, string];
  enacted: [string, string];
  signed: [string, string];
  notes: string[];
}

const YEARS: Year[] = [
  {
    fiscalYear: 2027,
    houseNo: "House 2",
    court: 194,
    governorBill: "H2",
    engrossedBill: "H5501",
    conferenceBill: "H5555",
    chapter: "Chapter 137 of the Acts of 2026",
    referred: [
      "2026-01-29",
      "1/29/2026 House Read; and referred to the committee on House Ways and Means",
    ],
    waysAndMeans: ["2026-04-15", "4/15/2026 House Reported, in part, by H5500", "H.5500"],
    housePassed: ["2026-04-29", "4/29/2026 House Passed to be engrossed"],
    senateWaysAndMeans: ["2026-05-07", "5/7/2026 Senate Committee recommended ought to pass"],
    senatePassed: ["2026-05-21", "5/21/2026 Senate Passed to be engrossed"],
    enacted: ["2026-07-01", "7/1/2026 Senate Enacted"],
    signed: [
      "2026-07-09",
      "7/9/2026 Executive Signed by the Governor, Chapter 137 of the Acts of 2026",
    ],
    notes: [],
  },
  {
    fiscalYear: 2026,
    houseNo: "House 1",
    court: 194,
    governorBill: "H1",
    engrossedBill: "H4001",
    conferenceBill: "H4240",
    chapter: "Chapter 9 of the Acts of 2025",
    referred: [
      "2025-01-23",
      "1/23/2025 House Read; and referred to the committee on House Ways and Means",
    ],
    waysAndMeans: ["2025-04-17", "4/17/2025 House Reported, in part, by H4000", "H.4000"],
    housePassed: ["2025-04-30", "4/30/2025 House Passed to be engrossed"],
    senateWaysAndMeans: ["2025-05-08", "5/8/2025 Senate Committee recommended ought to pass"],
    senatePassed: ["2025-05-22", "5/22/2025 Senate Passed to be engrossed"],
    enacted: ["2025-06-30", "6/30/2025 Senate Enacted and laid before the Governor"],
    signed: [
      "2025-07-04",
      "7/4/2025 Executive Signed (in part) by the Governor, Chapter 9 of the Acts of 2025",
    ],
    notes: [],
  },
  {
    fiscalYear: 2025,
    houseNo: "House 2",
    court: 193,
    governorBill: "H2",
    engrossedBill: "H4601",
    conferenceBill: "H4800",
    chapter: "Chapter 140 of the Acts of 2024",
    referred: [
      "2024-01-25",
      "1/25/2024 House Read; and referred to the committee on House Ways and Means",
    ],
    waysAndMeans: ["2024-04-11", "4/11/2024 House Reported, in part, by H4600", "H.4600"],
    housePassed: ["2024-04-26", "4/26/2024 House Passed to be engrossed"],
    senateWaysAndMeans: ["2024-05-09", "5/9/2024 Senate Committee recommended ought to pass"],
    senatePassed: ["2024-05-23", "5/23/2024 Senate Passed to be engrossed"],
    enacted: ["2024-07-19", "7/19/2024 Senate Enacted and laid before the Governor"],
    signed: [
      "2024-07-29",
      "7/29/2024 Executive Signed (in part) by the Governor, Chapter 140 of the Acts of 2024",
    ],
    notes: [],
  },
  {
    fiscalYear: 2024,
    houseNo: "House 1",
    court: 193,
    governorBill: "H1",
    engrossedBill: "H3901",
    conferenceBill: "H4040",
    chapter: "Chapter 28 of the Acts of 2023",
    referred: ["2023-03-02", "3/2/2023 House Referred to the committee on House Ways and Means"],
    waysAndMeans: ["2023-04-13", "4/13/2023 House Reported, in part, by H3900", "H.3900"],
    housePassed: ["2023-04-26", "4/26/2023 House Passed to be engrossed"],
    senateWaysAndMeans: ["2023-05-09", "5/9/2023 Senate Committee recommended ought to pass"],
    senatePassed: ["2023-05-25", "5/25/2023 Senate Passed to be engrossed"],
    enacted: ["2023-07-31", "7/31/2023 Senate Enacted and laid before the Governor"],
    signed: [
      "2023-08-09",
      "8/9/2023 Executive Signed (in part) by the Governor, Chapter 28 of the Acts of 2023",
    ],
    notes: [],
  },
  {
    fiscalYear: 2023,
    houseNo: "House 2",
    court: 192,
    governorBill: "H2",
    engrossedBill: "H4701",
    conferenceBill: "H5050",
    chapter: "Chapter 126 of the Acts of 2022",
    referred: ["2022-01-27", "1/27/2022 House Referred to the committee on House Ways and Means"],
    waysAndMeans: ["2022-04-14", "4/14/2022 House Reported, in part, by H4700", "H.4700"],
    housePassed: ["2022-04-27", "4/27/2022 House Passed to be engrossed"],
    senateWaysAndMeans: ["2022-05-10", "5/10/2022 Senate Committee recommended ought to pass"],
    senatePassed: ["2022-05-26", "5/26/2022 Senate Passed to be engrossed"],
    enacted: ["2022-07-18", "7/18/2022 Senate Enacted and laid before the Governor"],
    signed: [
      "2022-07-28",
      "7/28/2022 Executive Signed (in part) by the Governor, Chapter 126 of the Acts of 2022",
    ],
    notes: [],
  },
  {
    fiscalYear: 2022,
    houseNo: "House 1",
    court: 192,
    governorBill: "H1",
    engrossedBill: "H4001",
    conferenceBill: "H4002",
    chapter: "Chapter 24 of the Acts of 2021",
    referred: ["2021-02-25", "2/25/2021 House Referred to the committee on House Ways and Means"],
    waysAndMeans: ["2021-04-15", "4/15/2021 House Reported, in part, by H4000", "H.4000"],
    housePassed: ["2021-05-03", "5/3/2021 House Passed to be engrossed"],
    senateWaysAndMeans: ["2021-05-11", "5/11/2021 Senate Committee recommended ought to pass"],
    senatePassed: ["2021-05-27", "5/27/2021 Senate Passed to be engrossed"],
    enacted: ["2021-07-09", "7/9/2021 Senate Enacted and laid before the Governor"],
    signed: [
      "2021-07-16",
      "7/16/2021 Executive Signed (in part) by the Governor, Chapter 24 of the Acts of 2021",
    ],
    notes: [],
  },
  {
    fiscalYear: 2021,
    houseNo: "House 2",
    court: 191,
    governorBill: "H2",
    engrossedBill: "H5151",
    conferenceBill: "H5164",
    sessionLaw: { year: 2020, chapter: 227 },
    chapter: "Chapter 227 of the Acts of 2020",
    referred: ["2020-01-23", "1/23/2020 House Referred to the committee on House Ways and Means"],
    waysAndMeans: ["2020-11-05", "11/5/2020 House Reported, in part, H5150", "H.5150"],
    housePassed: ["2020-11-12", "11/12/2020 House Passed to be engrossed"],
    senateWaysAndMeans: ["2020-11-16", "11/16/2020 Senate Committee recommended ought to pass"],
    senatePassed: ["2020-11-18", "11/18/2020 Senate Passed to be engrossed"],
    enacted: ["2020-12-04", "12/4/2020 Senate Enacted and laid before the Governor"],
    signed: ["2020-12-11", "Approved, December 11, 2020."],
    notes: [
      "The FY 2021 budget was delayed by the COVID-19 pandemic: the Commonwealth ran on interim budgets from July 1, 2020 until the GAA was signed in December 2020.",
    ],
  },
  {
    fiscalYear: 2020,
    houseNo: "House 1",
    court: 191,
    governorBill: "H1",
    engrossedBill: "H3801",
    conferenceBill: "H4000",
    chapter: "Chapter 41 of the Acts of 2019",
    referred: ["2019-01-24", "1/24/2019 House Referred to the committee on House Ways and Means"],
    waysAndMeans: ["2019-04-10", "4/10/2019 House Reported, in part, by H3800", "H.3800"],
    housePassed: ["2019-04-25", "4/25/2019 House Passed to be engrossed"],
    senateWaysAndMeans: ["2019-05-07", "5/7/2019 Senate Committee recommended ought to pass"],
    senatePassed: ["2019-05-23", "5/23/2019 Senate Passed to be engrossed"],
    enacted: ["2019-07-22", "7/22/2019 Senate Enacted"],
    signed: [
      "2019-07-31",
      "7/31/2019 Executive Signed (in part) by the Governor, Chapter 41 of the Acts of 2019",
    ],
    notes: [],
  },
];

const yy = (fy: number) => String(fy).slice(2);
const courtName = (court: number) => `${court}th General Court`;

// ---- documents ----

const govDoc = (fy: number, page: "appropriations" | "section-1a") => `gov-fy${fy}-${page}`;
const enactedDoc = (fy: number) => `enacted-fy${fy}-statewide`;

/** The Comptroller queries read for each fiscal year. */
const QUERIES = {
  department: { group: "department_name", where: undefined, label: "Department Name" },
  fund: { group: "fund_name", where: undefined, label: "Fund Name" },
  gfDepartment: { group: "department_name", where: "fund_number='0010'", label: "Department Name" },
  total: { group: undefined, where: undefined, label: undefined },
  gfTotal: { group: undefined, where: "fund_number='0010'", label: undefined },
  otherTotal: { group: undefined, where: "fund_number!='0010'", label: undefined },
} as const;
type QueryKey = keyof typeof QUERIES;

const cthruDoc = (fy: number, q: QueryKey) =>
  `cthru-fy${fy}-${q.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

function queryLabel(q: QueryKey): string {
  const spec = QUERIES[q];
  const filter =
    spec.where === "fund_number='0010'"
      ? ", rows whose fund is the General Fund (0010)"
      : spec.where === "fund_number!='0010'"
        ? ", rows whose fund is not the General Fund (0010)"
        : "";
  return spec.label ? `sum by ${spec.label}${filter}` : `sum of all rows${filter}`;
}

const CTHRU_NAME = "CTHRU Budgets, Budget Actual With Other Spending Authorization (kv7m-35wn)";

function cthruDocuments(fy: number): DocumentSpec[] {
  return (Object.keys(QUERIES) as QueryKey[]).map((q) => {
    const spec = QUERIES[q];
    const query: CthruQuery = { fiscalYear: fy, group: spec.group, where: spec.where };
    return {
      id: cthruDoc(fy, q),
      title: `${CTHRU_NAME}: Original Enacted Budget, fiscal year ${fy}, ${queryLabel(q)} (cthru.data.socrata.com query)`,
      publisher: COMPTROLLER,
      url: cthruUrl(query),
      format: "json",
      file: `${cthruDoc(fy, q)}.json`,
      coversYear: fy,
      terms: CTHRU_TERMS,
    };
  });
}

const billUrl = (court: number, bill: string) => `https://malegislature.gov/Bills/${court}/${bill}`;
const billDocId = (court: number, bill: string) => `malegislature-${court}-${bill.toLowerCase()}`;
const billLabel = (bill: string) => bill.replace(/^([HS])/, "$1.");
const conferenceTextDoc = (y: Year) => `${billDocId(y.court, y.conferenceBill)}-text`;

function billDocument(y: Year, bill: string, what: string): DocumentSpec {
  return {
    id: billDocId(y.court, bill),
    title: `Massachusetts Legislature, Bill ${billLabel(bill)} (${courtName(y.court)}), An Act making appropriations for the fiscal year ${y.fiscalYear}: ${what}, bill history`,
    publisher: LEGISLATURE,
    url: billUrl(y.court, bill),
    format: "html",
    file: `${billDocId(y.court, bill)}.html`,
    coversYear: y.fiscalYear,
    terms: LEG_TERMS,
  };
}

function yearDocuments(y: Year): DocumentSpec[] {
  const fy = y.fiscalYear;
  const n = yy(fy);
  const docs: DocumentSpec[] = [
    {
      id: govDoc(fy, "appropriations"),
      title: `Governor's FY${n} Budget Recommendation: Statewide Summary (page data)`,
      publisher: ANF,
      url: `${BUDGET_SITE}/govbudget/fy${n}/page-data/appropriations/page-data.json`,
      format: "json",
      file: `${govDoc(fy, "appropriations")}.json`,
      coversYear: fy,
      terms: SITE_TERMS,
    },
    {
      id: govDoc(fy, "section-1a"),
      title: `Governor's FY${n} Budget Recommendation: Section 1A, Revenue by Source and Fund (page data)`,
      publisher: ANF,
      url: `${BUDGET_SITE}/govbudget/fy${n}/page-data/section-1a/page-data.json`,
      format: "json",
      file: `${govDoc(fy, "section-1a")}.json`,
      coversYear: fy,
      terms: SITE_TERMS,
    },
    {
      id: enactedDoc(fy),
      title: `Summary FY${n} Budget, FY${fy} Enacted: Statewide Summary (page data)`,
      publisher: ANF,
      url: `${BUDGET_SITE}/summary/fy${n}/page-data/enacted/page-data.json`,
      format: "json",
      file: `${enactedDoc(fy)}.json`,
      coversYear: fy,
      terms: SITE_TERMS,
    },
    ...cthruDocuments(fy),
    billDocument(y, y.governorBill, `the Governor's budget recommendation (${y.houseNo})`),
    billDocument(y, y.engrossedBill, "the House bill as engrossed"),
    billDocument(y, y.conferenceBill, "the conference committee's bill"),
    {
      id: conferenceTextDoc(y),
      title: `Massachusetts Legislature, Bill ${billLabel(y.conferenceBill)} (${courtName(y.court)}), An Act making appropriations for the fiscal year ${fy}: the conference committee's bill as enacted by both branches (${y.chapter}), bill text`,
      publisher: LEGISLATURE,
      url: `${billUrl(y.court, y.conferenceBill)}.pdf`,
      format: "pdf",
      file: `${conferenceTextDoc(y)}.pdf`,
      coversYear: fy,
      terms: LEG_TERMS,
    },
  ];
  if (y.sessionLaw) {
    const { year, chapter } = y.sessionLaw;
    docs.push({
      id: `session-law-${year}-chapter-${chapter}`,
      title: `Massachusetts Session Laws, Acts of ${year}, Chapter ${chapter}: An Act making appropriations for the fiscal year ${fy}`,
      publisher: LEGISLATURE,
      url: `https://malegislature.gov/Laws/SessionLaws/Acts/${year}/Chapter${chapter}`,
      format: "html",
      file: `session-law-${year}-chapter-${chapter}.html`,
      coversYear: fy,
      terms: LEG_TERMS,
    });
  }
  return docs;
}

// ---- stage from the edition ----

/**
 * The stage of a budget.digital.mass.gov page from the site's own edition: the Governor's
 * recommendation site ("Governor's FY27 Budget Recommendation") is the proposal; the budget summary
 * site ("Summary FY27 Budget"), read on its Enacted pages, is the adoption. Anything else stops the
 * place.
 */
export function editionStage(title: string, fiscalYear: number): Stage {
  const n = yy(fiscalYear);
  if (title === `Governor's FY${n} Budget Recommendation`) return "proposed";
  if (title === `Summary FY${n} Budget`) return "adopted";
  throw new Error(`"${title}" is not a FY${n} budget edition this place file knows`);
}

function assertEdition(ctx: PlaceContext, doc: string, fy: number, stage: Stage): void {
  const found = editionStage(siteTitle(ctx.json(doc), doc), fy);
  if (found !== stage) throw new Error(`${doc} is the ${found} edition, not the ${stage} one`);
}

// ---- bases ----

const BUDGETARY = "budgetary-line-items";
const TOTAL_SPENDING = "budgetary-federal-trust-isf";
const CTHRU_BASIS = "comptroller-original-enacted";
const SECTION_1A = "section-1a-budgeted-funds";
const FTE_CAP = "preliminary-fte-cap";

const BUDGETARY_BASIS: Record<Stage, string> = {
  proposed:
    "Budgetary recommendation: the line items of the Governor's bill (sections 2, 2E and 2F: direct appropriations, retained revenue authorizations and consolidated transfers) across all budgeted funds, by state organization. Federal grant, trust and intragovernmental service spending outside the budget is not included.",
  adopted:
    "The General Appropriations Act's line items (sections 2, 2E and 2F: direct appropriations, retained revenue authorizations and consolidated transfers) across all budgeted funds, by state organization, after the Governor's vetoes and the Legislature's overrides. Federal grant, trust and intragovernmental service spending outside the budget, and supplemental budgets enacted later, are not included.",
};

const TOTAL_SPENDING_BASIS =
  "Total spending in the Governor's recommendation: the budgetary recommendation plus the federal grant, trust and intragovernmental service (ISF) spending the Administration expects outside the budget. Intragovernmental service spending is charged again to the budgetary accounts that pay for it.";

const cthruBasis = (scope: "all" | "general" | "other") =>
  `Each appropriation account's "Original Enacted Budget" as the Comptroller records it (CTHRU Budgets): the General Appropriations Act as signed, including section 2E consolidated transfers, ${
    scope === "all"
      ? "in every fund"
      : scope === "general"
        ? "in the General Fund (fund 0010) only"
        : "in every fund other than the General Fund (fund 0010)"
  }. Retained revenue authorizations and supplemental budgets are recorded separately and not included.`;

const REVENUE_BASIS: Record<"all" | "general", string> = {
  all: "Budgeted revenue estimate (Section 1A, Revenue by Source and Fund), all budgeted funds: the consensus tax revenue estimate, less the tax transfers made before the budget (the pension contribution, the sales tax dedicated to the MBTA and the MSBA, and others), plus the Governor's tax initiatives and non-tax revenue (federal reimbursements, departmental revenue and consolidated transfers). Printed in millions of dollars to one decimal.",
  general:
    "Budgeted revenue estimate (Section 1A, Revenue by Source and Fund), General Fund column: the same sources as the all-budgeted-funds column, for the General Fund only. Printed in millions of dollars to one decimal.",
};

const FTE_BASIS =
  "The preliminary cap on full-time-equivalent (FTE) positions the Governor's recommendation sets for each executive state organization, counting positions paid from budgetary accounts, capital, federal grants and trust funds. Organizations without a cap (the Judiciary, independent agencies and constitutional officers, and the Legislature, blank or zero in the table) are not included.";

// ---- snapshots ----

const statewideLabel = (section: "govbudget" | "summary", fy: number, page: string, tab: string) =>
  `budget.digital.mass.gov/${section}/fy${yy(fy)}/${page}, Statewide Summary, "${tab}" tab`;

function proposedSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const fy = y.fiscalYear;
  const doc = govDoc(fy, "appropriations");
  assertEdition(ctx, doc, fy, "proposed");
  assertEdition(ctx, govDoc(fy, "section-1a"), fy, "proposed");
  const base = (
    id: string,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
    tab: string,
    tabName: string,
  ): TableMeta => ({
    id,
    ...fields,
    doc,
    page: null,
    pageLabel: statewideLabel("govbudget", fy, "appropriations", tabName),
    title: `Governor's FY${yy(fy)} Budget Recommendation, Statewide Summary: ${tabName}`,
    aliases: {},
  });
  const budgetary = summaryTable(ctx, {
    ...base(
      "spending-budgetary-by-organization",
      {
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: BUDGETARY,
        precision: 1,
      },
      "budgetSummary",
      "Budget Summary",
    ),
    tab: "budgetSummary",
    field: "budgetaryRecommendation",
    header: `FY${fy} Budgetary Recommendation`,
  });
  const totalSpending = summaryTable(ctx, {
    ...base(
      "spending-total-by-organization",
      {
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: TOTAL_SPENDING,
        precision: 1,
      },
      "budgetSummary",
      "Budget Summary",
    ),
    tab: "budgetSummary",
    field: "totalSpending",
    header: `FY ${fy} Total Spending`,
  });
  const fte = summaryTable(ctx, {
    ...base(
      "positions-fte-cap-by-organization",
      {
        measure: "authorized_positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: FTE_CAP,
        precision: 1,
      },
      "employmentLevels",
      "Employment Levels",
    ),
    tab: "employmentLevels",
    field: "fyProjected",
    header: `FY${fy} Preliminary FTE Cap`,
  });
  const revDoc = govDoc(fy, "section-1a");
  const revenue = (scope: "all" | "general") => {
    const header = scope === "all" ? "All Budgeted Funds" : "General Fund";
    return section1aTable(ctx, {
      id:
        scope === "all" ? "revenue-all-budgeted-funds-by-source" : "revenue-general-fund-by-source",
      measure: "revenue",
      scope: scope === "all" ? "all_funds" : "general_fund",
      dimension: "source",
      basisKey: SECTION_1A,
      precision: 100_000,
      doc: revDoc,
      page: null,
      pageLabel: `budget.digital.mass.gov/govbudget/fy${yy(fy)}/section-1a, Section 1A (millions of dollars)`,
      title: `Budgeted revenue estimate (Section 1A, Fiscal Year ${fy} Revenue by Source and Fund, in millions): ${header}`,
      aliases: {},
      field: scope === "all" ? "allBudgetedFunds" : "generalFund",
      header,
    }).table;
  };
  const revAll = revenue("all");
  const revGeneral = revenue("general");
  const tables: BudgetTable[] = [
    budgetary.table,
    totalSpending.table,
    revAll,
    revGeneral,
    fte.table,
  ];
  const totals: BudgetTotal[] = [
    totalOf(budgetary.table, BUDGETARY_BASIS.proposed),
    totalOf(totalSpending.table, TOTAL_SPENDING_BASIS),
    totalOf(revAll, REVENUE_BASIS.all),
    totalOf(revGeneral, REVENUE_BASIS.general),
    totalOf(fte.table, FTE_BASIS),
  ];
  const fteNotes = summaryFootnotes(ctx, doc, "employmentLevels").map(
    (t) => `Employment Levels footnote to the FTE cap column: "${t}"`,
  );
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: `Governor's Budget Recommendation (${y.houseNo})`,
    role: "budget_year",
    columnLabel: budgetary.column,
    totals,
    tables,
    notes: [
      `The Governor's budget recommendation for fiscal ${fy}, filed with the House as ${y.houseNo}, as the Governor's budget site (budget.digital.mass.gov/govbudget/fy${yy(fy)}) publishes it.`,
      "Spending is by state organization (secretariat, independent offices, the Judiciary and the Legislature), as the recommendation's Statewide Summary prints it.",
      ...fteNotes,
    ],
  };
}

function adoptedSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const fy = y.fiscalYear;
  const doc = enactedDoc(fy);
  assertEdition(ctx, doc, fy, "adopted");
  const gaa = summaryTable(ctx, {
    id: "spending-gaa-by-organization",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: BUDGETARY,
    precision: 1,
    doc,
    page: null,
    pageLabel: statewideLabel("summary", fy, "enacted", "Budget Summary"),
    title: `Summary FY${yy(fy)} Budget, FY${fy} Enacted, Statewide Summary: Budget Summary`,
    aliases: {},
    tab: "budgetSummary",
    field: "gaa",
    header: `FY ${fy} GAA`,
    footnoteInLabel: true,
  });
  const cite = (q: QueryKey): CthruCite => ({
    doc: cthruDoc(fy, q),
    pageLabel: `cthru.data.socrata.com query of ${CTHRU_BUDGETS}: ${queryLabel(q)}`,
    table: `${CTHRU_NAME}, fiscal year ${fy}, ${queryLabel(q)}`,
    column: "Original Enacted Budget",
  });
  const cthru = (
    id: string,
    q: QueryKey,
    fields: Pick<TableMeta, "scope" | "dimension">,
    total: QueryKey,
  ): BudgetTable => {
    const c = cite(q);
    const group = QUERIES[q].group;
    if (!group) throw new Error(`${q} is not a grouped query`);
    return cthruTable(ctx, {
      id,
      measure: "spending",
      basisKey: CTHRU_BASIS,
      precision: 1,
      doc: c.doc,
      page: null,
      pageLabel: c.pageLabel,
      title: c.table,
      aliases: {},
      group,
      column: c.column,
      total: cite(total),
      ...fields,
    });
  };
  const byDepartment = cthru(
    "spending-enacted-by-department",
    "department",
    { scope: "all_funds", dimension: "department" },
    "total",
  );
  const byFund = cthru(
    "spending-enacted-by-fund",
    "fund",
    { scope: "all_funds", dimension: "fund" },
    "total",
  );
  const gfByDepartment = cthru(
    "spending-enacted-general-fund-by-department",
    "gfDepartment",
    { scope: "general_fund", dimension: "department" },
    "gfTotal",
  );
  const other = cthruSum(ctx, cite("otherTotal"));
  const revenue = enactedRevenue(ctx, y);
  const conference = summaryTotal(ctx, doc, "budgetSummary", "conference");
  const vetoes = summaryTotal(ctx, doc, "budgetSummary", "veto");
  const overrides = summaryTotal(ctx, doc, "budgetSummary", "override");
  const dollars = (n: number) => `$${Math.abs(n).toLocaleString("en-US")}`;
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `General Appropriations Act (${y.chapter})`,
    role: "budget_year",
    columnLabel: gaa.column,
    totals: [
      totalOf(gaa.table, BUDGETARY_BASIS.adopted),
      totalOf(byDepartment, cthruBasis("all")),
      totalOf(gfByDepartment, cthruBasis("general")),
      {
        measure: "spending",
        scope: "non_general_fund",
        basisKey: CTHRU_BASIS,
        basis: cthruBasis("other"),
        value: other,
      },
      ...revenue.totals,
    ],
    tables: [gaa.table, byDepartment, byFund, gfByDepartment, ...revenue.tables],
    notes: [
      `The General Appropriations Act for fiscal ${fy}, ${y.chapter}, as the enacted budget summary (budget.digital.mass.gov/summary/fy${yy(fy)}) publishes it. Its "Budget Summary" tab prints the conference committee's bill at ${dollars(conference)}, the Governor's line-item vetoes and reductions at ${dollars(vetoes)}, the Legislature's veto overrides at ${dollars(overrides)}, and the GAA, the figure recorded here, at ${dollars(gaa.table.total.amount)}. Supplemental budgets enacted later in the year are not included.`,
      "Two bases are recorded and never compared: the enacted budget summary's GAA column by state organization, and the Comptroller's \"Original Enacted Budget\" by department and fund (CTHRU), which does not count retained revenue authorizations as enacted budget. The CTHRU tables print no totals; each line is a grouped sum and each total an ungrouped sum over the same rows, computed by cthru.data.socrata.com, and each query's URL is the receipt.",
      ...revenue.notes,
    ],
  };
}

// ---- adopted revenue: Section 1A of the enacted bill ----

const ENACTED_REVENUE_BASIS: Record<"all" | "general", string> = {
  all: "Budgeted revenue estimate (Section 1A of the General Appropriations Act as enacted by both branches), all budgeted funds: the consensus tax revenue estimate, less the statutory tax transfers made before the budget (the pension contribution, the sales tax dedicated to the MBTA and the MSBA, and others), plus the act's tax initiatives and non-tax revenue (federal reimbursements, departmental revenue and consolidated transfers). Printed in millions of dollars to one decimal.",
  general:
    "Budgeted revenue estimate (Section 1A of the General Appropriations Act as enacted by both branches), General Fund column: the same sources as the all-budgeted-funds column, for the General Fund only. Printed in millions of dollars to one decimal.",
};

/** The PDF pages that may hold Section 1A: from the page that opens it, three pages on. */
function section1aPages(ctx: PlaceContext, doc: string): number[] {
  for (let page = 1; page <= 8; page += 1)
    if (ctx.pageText(doc, page).includes("SECTION 1A."))
      return [page, page + 1, page + 2, page + 3];
  throw new Error(`${doc}: no SECTION 1A in its first 8 pages`);
}

/**
 * The enacted bill's Section 1A, all budgeted funds and General Fund columns, as budgeted revenue
 * estimates. A column whose printed subtotals do not add up is left out with a note saying where;
 * a bill that prints Section 1A's text without its table records no revenue and says so.
 */
function enactedRevenue(
  ctx: PlaceContext,
  y: Year,
): { tables: BudgetTable[]; totals: BudgetTotal[]; notes: string[] } {
  const fy = y.fiscalYear;
  const doc = conferenceTextDoc(y);
  const bill = billLabel(y.conferenceBill);
  const path = ctx.doc(doc).absPath;
  const pages = section1aPages(ctx, doc).map((page) => ({ page, text: rawPageText(path, page) }));
  const source = `Section 1A of the conference committee's bill (${bill}), which both branches enacted as ${y.chapter}`;
  if (!pages.some((p) => /^Alcoholic Beverages\b/m.test(p.text)))
    return {
      tables: [],
      totals: [],
      notes: [
        `Revenue is not recorded: ${source}, prints the section's text (the revenue "set forth in this section, by source") but not its table, so the act's revenue by source is not printed in it.`,
      ],
    };
  const s1a = readSection1A(pages);
  if (!/^(Revenue )?Source All Budgeted Funds\*? General Fund\b/.test(s1a.header))
    throw new Error(`${doc}: Section 1A's columns are "${s1a.header}"`);
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const notes: string[] = [
    `Revenue is ${source}: the revenue by source and fund the act declares necessary and sufficient to support its appropriations, printed in millions of dollars. It is recorded as the budgeted revenue estimate; the Governor's vetoes reduce appropriations and are not applied to it.`,
  ];
  const columns = [
    { scope: "all", index: 0, header: "All Budgeted Funds" },
    { scope: "general", index: 1, header: "General Fund" },
  ] as const;
  for (const c of columns) {
    const problems = columnProblems(s1a, c.index);
    if (problems.length > 0) {
      notes.push(
        `${c.header} revenue is not recorded: in ${source}, the ${c.header} column's printed subtotals do not add up (${problems.join("; ")}).`,
      );
      continue;
    }
    const title = `Budgeted revenue estimate (Section 1A of ${bill}, Fiscal Year ${fy} Revenue by Source and Budgeted Fund, in millions): ${c.header}`;
    const meta = (page: number): TableMeta => ({
      id:
        c.scope === "all"
          ? "revenue-all-budgeted-funds-by-source"
          : "revenue-general-fund-by-source",
      measure: "revenue",
      scope: c.scope === "all" ? "all_funds" : "general_fund",
      dimension: "source",
      basisKey: SECTION_1A,
      precision: 100_000,
      doc,
      page,
      pageLabel: `${bill}, Section 1A (millions of dollars), PDF page ${page}`,
      title,
      aliases: {},
    });
    const lines = s1a.rows.flatMap((r) => {
      const amount = section1aDollars(r.figures[c.index] ?? 0);
      return amount === 0 ? [] : [lineOf(meta(r.page), r.label, amount, c.header)];
    });
    const grand = s1a.grandTotal;
    const m = meta(grand.page);
    const table: BudgetTable = {
      id: m.id,
      measure: m.measure,
      scope: m.scope,
      dimension: m.dimension,
      basisKey: m.basisKey,
      precision: m.precision,
      title,
      total: {
        amount: section1aDollars(itemAt(grand.figures, c.index)),
        receipt: {
          doc,
          page: grand.page,
          pageLabel: m.pageLabel,
          table: title,
          row: grand.label,
          column: c.header,
        },
      },
      lines,
    };
    tables.push(table);
    totals.push(totalOf(table, ENACTED_REVENUE_BASIS[c.scope]));
  }
  return { tables, totals, notes };
}

/** A Section 1A figure (millions, one decimal) as whole dollars. */
function section1aDollars(millionsValue: number): number {
  return Math.round(millionsValue * 10) * 100_000;
}

// ---- events ----

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const gov = billDocId(y.court, y.governorBill);
  const engrossed = billDocId(y.court, y.engrossedBill);
  const conference = billDocId(y.court, y.conferenceBill);
  const cite = (doc: string, bill: string, quote: string) => ({
    doc,
    page: null,
    pageLabel: `malegislature.gov, Bill ${billLabel(bill)} (${courtName(y.court)}), Bill History`,
    table: "Bill History",
    row: null,
    column: null,
    quote,
  });
  const event = (
    kind: BudgetEvent["kind"],
    [date, quote]: [string, string] | [string, string, string],
    label: string,
    doc: string,
    bill: string,
  ) => quotedEvent(ctx, { kind, date, label, status: "held", receipt: cite(doc, bill, quote) });
  const signed = y.sessionLaw
    ? quotedEvent(ctx, {
        kind: "adopted",
        date: y.signed[0],
        label: `The Governor signs the General Appropriations Act (${y.chapter}), with vetoes`,
        status: "held",
        receipt: {
          doc: `session-law-${y.sessionLaw.year}-chapter-${y.sessionLaw.chapter}`,
          page: null,
          pageLabel: `malegislature.gov, Session Laws, Acts of ${y.sessionLaw.year}, Chapter ${y.sessionLaw.chapter}`,
          table: "Session law text",
          row: null,
          column: null,
          quote: y.signed[1],
        },
      })
    : event(
        "adopted",
        y.signed,
        `The Governor signs the General Appropriations Act (${y.chapter})${y.signed[1].includes("in part") ? ", with vetoes" : ""}`,
        conference,
        y.conferenceBill,
      );
  return [
    event(
      "proposed_filed",
      y.referred,
      `The Governor's budget recommendation (${y.houseNo}) is before the House, which refers it to the House Ways and Means Committee`,
      gov,
      y.governorBill,
    ),
    event(
      "committee_report",
      y.waysAndMeans,
      `The House Ways and Means Committee reports its budget bill (${y.waysAndMeans[2]}) on the Governor's recommendation`,
      gov,
      y.governorBill,
    ),
    event(
      "floor_vote",
      y.housePassed,
      `The House passes its budget (${billLabel(y.engrossedBill)})`,
      engrossed,
      y.engrossedBill,
    ),
    event(
      "committee_report",
      y.senateWaysAndMeans,
      "The Senate Ways and Means Committee reports its budget as an amendment to the House bill",
      engrossed,
      y.engrossedBill,
    ),
    event("floor_vote", y.senatePassed, "The Senate passes its budget", engrossed, y.engrossedBill),
    event(
      "adopted",
      y.enacted,
      `Both branches enact the conference committee's budget (${billLabel(y.conferenceBill)}) and send it to the Governor`,
      conference,
      y.conferenceBill,
    ),
    signed,
  ];
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const fy = y.fiscalYear;
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), adoptedSnapshot(ctx, y)],
    notes: [...y.notes],
  };
}

export const MASSACHUSETTS: PlaceBudgetSpec = {
  placeId: "25",
  placeName: "Massachusetts",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(yearDocuments),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget figure is the General Appropriations Act's line items (budgetary spending) as signed; Census counts what the State spent in the year, on its general basis.",
          "Federal grants and trust funds spent outside the budget (the Governor's recommendation shows them beside the budget as federal, trust and intragovernmental service spending) are not in the GAA but are in Census general expenditure, except the insurance trusts Census leaves out.",
          "Sales tax dedicated to the Massachusetts Bay Transportation Authority and the Massachusetts School Building Authority is transferred before the budget (Section 1A's tax transfers) and is not appropriated in it.",
          "Capital spending from bond-funded capital accounts (the Capital Investment Plan) is outside the operating budget and inside Census general expenditure.",
          "Spending of the University of Massachusetts and the state universities and community colleges from their own tuition, fees and grants is outside the budget and inside Census general expenditure (higher education).",
          "Supplemental budgets enacted after the GAA add appropriations that Census counts when spent and this figure leaves out; retained revenue and intragovernmental service accounts are in the GAA figure, and internal charges are counted once by Census.",
        ],
      },
    ],
    unavailable: null,
  },
};
