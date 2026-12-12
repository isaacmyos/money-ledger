// Georgia (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is annual. Each January the Governor presents two budgets at once in The Governor's Budget
// Report: an Amended budget for the year under way and the General budget for the next year. The
// General Assembly passes both as separate acts (the Amended act in February or March, the General
// act at the end of the session), and the Governor signs them, with any line-item vetoes, by May.
//
// Proposed: the budget year's column ("FY 2027 Budget") of The Governor's Budget Report, published
// by the Governor's Office of Planning and Budget (OPB, opb.georgia.gov): all funds by department
// from "Expenditures and Appropriations: Total Funds", and the state general funds total from
// "Summary of Appropriations". The report's Amended-year columns are not read.
//
// Adopted: the General Appropriations Act for the year as OPB posts it (the act as passed by the
// General Assembly): each section's total funds and state general funds, and Part I's fund
// sources. ./books.ts reads both of OPB's layouts. The Governor's line-item vetoes are subtracted:
// they are read from his veto and disregard statement (at the front of OPB's copy of the act, or,
// where that copy prints it as scanned pages, in OPB's Budget in Brief for the year), and every
// figure they change is a derived figure citing the act and each veto. Disregard instructions are
// not subtracted (the funds stay appropriated). FY 2022's statement is printed only as scanned
// pages, so FY 2022 has no adopted snapshot.
//
// The Amended act for a year (for FY 2026, HB 973 of the 2026 session) is a later appropriation
// that revises the year's General act; it is not recorded as the adopted budget, and each cycle's
// notes name it. Georgia's "State General Funds" is the general fund here; "State Funds" also
// counts lottery proceeds, motor fuel funds, tobacco settlement funds, provider fees and trust
// funds, and appears as a fund source of the adopted budget.
//
// Revenue: the proposed snapshot records the report's budgeted revenue estimate ("Estimated State
// Revenues: State Funds Sources and Appropriations", the budget year's column), state funds only,
// labeled as an estimate under the lead's ruling. The act adopts no revenue. Positions are not
// recorded (neither document prints a statewide count). HB 916 (FY 2025) and HB 19 (FY 2024) as
// posted begin with scanned pages; HB 916's Part I is among them, so its totals are the sums of its
// section totals.
//
// Dates come from the Governor's press releases (gov.georgia.gov): the State of the State address
// or budget presentation, when OPB posted the proposals, and the signing of the General act. No
// release was found for the FY 2022 proposal or signing. The General Assembly's bill pages
// (www.legis.ga.gov) are a JavaScript application whose data API answers HTTP 401 to the
// workspace, so the dates of final passage are not recorded.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { printedFigure, quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  actFolio,
  money,
  partIRow,
  readActPartI,
  readActSections,
  readReportTable,
  readVetoes,
  type ActFigure,
  type ActLayout,
  type ActSection,
} from "./books.ts";

const OPB = "Georgia Governor's Office of Planning and Budget";
const GOV = "Office of the Governor of Georgia";
const TERMS =
  "Public record published by the State of Georgia; no license stated, reused as a public record with attribution";

const ALL_FUNDS_BASIS =
  "Total funds: every appropriated fund source (state funds, federal funds, agency funds and intra-state government transfers). Intra-state government transfers (chiefly agencies' payments for employee health insurance) are counted again in the agency that receives them";
const GENERAL_BASIS =
  "State general funds: the state general fund appropriations, without lottery proceeds, motor fuel funds, tobacco settlement funds, provider fees and trust funds (which Georgia counts as other state funds)";

const REVENUE_LABEL = "Budgeted revenue estimate";
const REVENUE_TABLE = "Estimated State Revenues: State Funds Sources and Appropriations";
const REVENUE_BASIS =
  "Budgeted revenue estimate of state treasury receipts: state general fund receipts (taxes, including motor fuel taxes, and the fees, interest and provider payments Georgia deposits in the state general fund) plus lottery proceeds and reserves, tobacco settlement funds and two small trust funds. These are Georgia's state funds; federal funds, agency funds and intra-state government transfers are not included. Recorded under the general fund scope, the closest the schema offers; it is wider than the state general funds appropriated";

/** The page of "Estimated State Revenues" in each report, and its folio. */
const REVENUE_PAGES: Record<number, [number, string]> = {
  2027: [23, "15"],
  2026: [23, "15"],
  2025: [23, "15"],
  2024: [23, "17"],
  2023: [23, "17"],
  2022: [19, "13"],
};

/** The act's sections, printed with the name first, as the Governor's Budget Report names them. */
const ALIASES: Readonly<Record<string, string>> = {
  "Accounting Office, State": "State Accounting Office",
  "Administrative Services, Department of": "Department of Administrative Services",
  "Agriculture, Department of": "Department of Agriculture",
  "Appeals, Court of": "Court of Appeals",
  "Audits and Accounts, Department of": "Department of Audits and Accounts",
  "Banking and Finance, Department of": "Department of Banking and Finance",
  "Behavioral Health and Developmental Disabilities, Department of":
    "Department of Behavioral Health and Developmental Disabilities",
  "Community Affairs, Department of": "Department of Community Affairs",
  "Community Health, Department of": "Department of Community Health",
  "Community Supervision, Department of": "Department of Community Supervision",
  "Corrections, Department of": "Department of Corrections",
  "Defense, Department of": "Department of Defense",
  "Driver Services, Department of": "Department of Driver Services",
  "Early Care and Learning, Bright from the Start: Department of":
    "Bright from the Start: Georgia Department of Early Care and Learning",
  "Early Care and Learning, Department of":
    "Bright from the Start: Georgia Department of Early Care and Learning",
  "Economic Development, Department of": "Department of Economic Development",
  "Education, Department of": "Department of Education",
  "Forestry Commission, State": "State Forestry Commission",
  "Georgia General Assembly Joint Offices": "General Assembly",
  "State of Georgia General Obligation Debt Sinking Fund":
    "Georgia General Obligation Debt Sinking Fund",
  "Governor, Office of the": "Office of the Governor",
  "Human Services, Department of": "Department of Human Services",
  "Insurance, Office of the Commissioner of": "Commissioner of Insurance",
  "Investigation, Georgia Bureau of": "Georgia Bureau of Investigation",
  "Juvenile Justice, Department of": "Department of Juvenile Justice",
  "Labor, Department of": "Department of Labor",
  "Law, Department of": "Department of Law",
  "Natural Resources, Department of": "Department of Natural Resources",
  "Pardons and Paroles, State Board of": "State Board of Pardons and Paroles",
  "Properties Commission, State": "State Properties Commission",
  "Public Defender Council, Georgia": "Georgia Public Defender Council",
  "Public Health, Department of": "Department of Public Health",
  "Public Safety, Department of": "Department of Public Safety",
  "Regents, University System of Georgia": "Board of Regents of the University System of Georgia",
  "Regents, University System of Georgia Board of":
    "Board of Regents of the University System of Georgia",
  "Revenue, Department of": "Department of Revenue",
  "Student Finance Commission and Authority, Georgia": "Georgia Student Finance Commission",
  "Student Finance Commission, Georgia": "Georgia Student Finance Commission",
  "Transportation, Department of": "Department of Transportation",
  "Veterans Service, Department of": "Department of Veterans Service",
  "Workers' Compensation, State Board of": "State Board of Workers' Compensation",
  // Fund sources: the tracking layout prints "TOTAL STATE FUNDS", the lc layout "State Funds".
  "Total State Funds": "State Funds",
  "Total Federal Funds": "Federal Funds",
  "Total Agency Funds": "Agency Funds",
  "Total Intra-State Government Transfers": "Intra-State Government Transfers",
};

// ---- the documents ----

interface Report {
  doc: DocumentSpec;
  /** The two pages of "Expenditures and Appropriations: Total Funds", with their folios. */
  totalFunds: [number, number];
  folios: [string, string];
  /** The second page of "Summary of Appropriations", which ends in the state general funds total. */
  summary: number;
  summaryFolio: string;
}

interface Act {
  doc: DocumentSpec;
  bill: string;
  layout: ActLayout;
  /** Part I's pages, or null where they are scanned images. */
  partI: number[] | null;
  /** The pages holding a section heading. */
  sections: number[];
  /** The page stating the fiscal year the act appropriates for, when it is text. */
  yearPage: number | null;
}

interface Release {
  doc: DocumentSpec;
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  quote: string;
}

interface Year {
  fy: number;
  report: Report;
  act: Act;
  /** The Amended act that later revised the year (for the notes), or null when none is enacted yet. */
  amendedBy: string | null;
  releases: Release[];
}

const report = (
  fy: number,
  slug: string,
  file: string,
  totalFunds: [number, number],
  folios: [string, string],
  summary: number,
  summaryFolio: string,
): Report => ({
  doc: {
    id: `gbr-fy${fy}`,
    title: `The Governor's Budget Report: Amended Fiscal Year ${fy - 1} and Fiscal Year ${fy}`,
    publisher: OPB,
    url: `https://opb.georgia.gov/document/${slug}/download`,
    format: "pdf",
    file,
    coversYear: fy,
    terms: TERMS,
  },
  totalFunds,
  folios,
  summary,
  summaryFolio,
});

const act = (
  fy: number,
  bill: string,
  slug: string,
  file: string,
  layout: ActLayout,
  partI: number[] | null,
  sections: number[],
  yearPage: number | null,
): Act => ({
  doc: {
    id: `act-fy${fy}`,
    title: `${bill} FY ${fy} Appropriations Bill (the General Appropriations Act as passed, with the Governor's veto and disregard statement)`,
    publisher: OPB,
    url: `https://opb.georgia.gov/document/${slug}/download`,
    format: "pdf",
    file,
    coversYear: fy,
    terms: TERMS,
  },
  bill,
  layout,
  partI,
  sections,
  yearPage,
});

const release = (
  fy: number,
  path: string,
  title: string,
  event: Omit<Release, "doc">,
): Release => ({
  doc: {
    id: `release-${path.slice(0, 10)}`,
    title,
    publisher: GOV,
    url: `https://gov.georgia.gov/press-releases/${path}`,
    format: "html",
    file: `release-${path.slice(0, 10)}.html`,
    coversYear: fy,
    terms: TERMS,
  },
  ...event,
});

const proposed = (fy: number, path: string, title: string, date: string, quote: string) =>
  release(fy, path, title, {
    kind: "proposed_released",
    date,
    label: `The Governor presents his Amended FY ${fy - 1} and FY ${fy} budget proposals, which OPB posts`,
    quote,
  });

const signed = (
  fy: number,
  bill: string,
  path: string,
  title: string,
  date: string,
  quote: string,
) =>
  release(fy, path, title, {
    kind: "adopted",
    date,
    label: `The Governor signs the FY ${fy} General Appropriations Act (${bill})`,
    quote,
  });

const YEARS: Year[] = [
  {
    fy: 2027,
    report: report(
      2027,
      "governors-budget-reports-current-year/afy-2026-fy-2027-governors-budget-report",
      "gbr-afy2026-fy2027.pdf",
      [35, 36],
      ["27", "28"],
      28,
      "20",
    ),
    act: act(
      2027,
      "HB 974",
      "appropriations-bills-current-year/hb-974-fy-2027-appropriations-bill",
      "hb974-fy2027.pdf",
      "lc",
      [16, 17],
      [
        18, 19, 20, 21, 22, 25, 26, 28, 29, 30, 32, 35, 38, 39, 45, 48, 57, 59, 63, 64, 66, 67, 71,
        80, 82, 84, 89, 98, 100, 103, 105, 106, 107, 111, 112, 114, 120, 125, 126, 135, 138, 142,
        146, 149, 155, 157, 158,
      ],
      16,
    ),
    amendedBy: null,
    releases: [
      proposed(
        2027,
        "2026-01-15/gov-kemp-delivers-2026-state-state-address",
        "Gov. Kemp Delivers 2026 State of the State Address",
        "2026-01-15",
        "Amended Fiscal Year 2026 and Fiscal Year 2027 budget proposals",
      ),
      signed(
        2027,
        "HB 974",
        "2026-05-12/gov-kemp-signs-fy27-budget",
        "Gov. Kemp Signs FY27 Budget",
        "2026-05-12",
        "today signed the state budget for Fiscal Year 2027",
      ),
    ],
  },
  {
    fy: 2026,
    report: report(
      2026,
      "governors-budget-reports/afy-2025-and-fy-2026-governors-budget-report",
      "gbr-afy2025-fy2026.pdf",
      [35, 36],
      ["27", "28"],
      28,
      "20",
    ),
    act: act(
      2026,
      "HB 68",
      "appropriations-bills-prior-years/hb-68-fy-2026-appropriations-bill",
      "hb68-fy2026.pdf",
      "tracking",
      [5, 6, 7],
      [
        8, 9, 11, 14, 15, 19, 20, 24, 26, 27, 30, 36, 41, 42, 51, 60, 75, 78, 86, 88, 90, 92, 97,
        115, 116, 120, 127, 140, 144, 149, 153, 155, 157, 163, 164, 165, 167, 175, 182, 184, 199,
        204, 208, 216, 217, 222, 231, 233, 234, 241, 244, 245,
      ],
      5,
    ),
    amendedBy: "HB 973, the Amended FY 2026 act of the 2026 session",
    releases: [
      proposed(
        2026,
        "2025-01-16/gov-kemp-delivers-2025-state-state-address",
        "Gov. Kemp Delivers 2025 State of the State Address",
        "2025-01-16",
        "Amended Fiscal Year 2025 and Fiscal Year 2026 budget proposals",
      ),
      signed(
        2026,
        "HB 68",
        "2025-05-09/atlanta-governor-brian-p-kemp-joined",
        "Gov. Kemp Signs FY26 Budget - Providing Hurricane Helene Relief and Important Investments in Education, Healthcare, and Public Safety",
        "2025-05-09",
        "today signed the budget for Fiscal Year 2026",
      ),
    ],
  },
  {
    fy: 2025,
    report: report(
      2025,
      "governors-budget-reports/afy-2024-and-fy-2025-governors-budget-report",
      "gbr-afy2024-fy2025.pdf",
      [35, 36],
      ["27", "28"],
      28,
      "20",
    ),
    act: act(
      2025,
      "HB 916",
      "appropriations-bills/hb-916-fy-2025-appropriations-bill",
      "hb916-fy2025.pdf",
      "lc",
      null,
      [
        11, 12, 14, 15, 17, 18, 20, 21, 22, 24, 27, 30, 31, 36, 40, 48, 51, 54, 55, 56, 58, 61, 71,
        72, 73, 78, 86, 88, 92, 94, 95, 96, 100, 101, 102, 103, 108, 114, 115, 124, 127, 131, 135,
        136, 139, 145, 146, 147, 151,
      ],
      null,
    ),
    amendedBy: "HB 67, the Amended FY 2025 act of the 2025 session",
    releases: [
      proposed(
        2025,
        "2024-01-11/gov-kemp-delivers-2024-state-state-address",
        "Gov. Kemp Delivers 2024 State of the State Address",
        "2024-01-11",
        "Amended Fiscal Year 2024 and Fiscal Year 2025 budget proposals",
      ),
      signed(
        2025,
        "HB 916",
        "2024-05-07/gov-kemp-signs-fy25-budget-invest-education-public-safety-healthcare-and",
        "Gov. Kemp Signs FY25 Budget to Invest in Education, Public Safety, Healthcare, and More",
        "2024-05-07",
        "signed the Fiscal Year 2025 Budget",
      ),
    ],
  },
  {
    fy: 2024,
    report: report(
      2024,
      "governors-budget-reports/afy-2023-and-fy-2024-governors-budget-report",
      "gbr-afy2023-fy2024.pdf",
      [35, 36],
      ["29", "30"],
      28,
      "22",
    ),
    act: act(
      2024,
      "HB 19",
      "appropriations-bills/hb-19-fy-2024-appropriations-bill",
      "hb19-fy2024.pdf",
      "tracking",
      [35, 36, 37],
      [
        38, 39, 40, 41, 43, 45, 48, 49, 53, 55, 57, 60, 67, 72, 73, 83, 92, 107, 111, 121, 124, 126,
        129, 134, 149, 151, 154, 161, 175, 179, 186, 189, 191, 193, 200, 202, 204, 212, 221, 223,
        238, 244, 250, 258, 259, 264, 274, 276, 278, 296, 297, 298,
      ],
      35,
    ),
    amendedBy: "HB 915, the Amended FY 2024 act of the 2024 session",
    releases: [
      proposed(
        2024,
        "2023-01-13/gov-kemp-presents-budget-recommendations-general-assembly",
        "Gov. Kemp Presents Budget Recommendations to General Assembly",
        "2023-01-13",
        "presented his recommendations for the AFY 2023 and FY 2024 budgets",
      ),
      signed(
        2024,
        "HB 19",
        "2023-05-05/gov-kemp-signs-fy24-budget-invest-public-safety-healthcare-workforce-and",
        "Gov. Kemp Signs FY24 Budget to Invest in Public Safety, Healthcare, the Workforce, and More",
        "2023-05-05",
        "signed the Fiscal Year 2024 Budget",
      ),
    ],
  },
  {
    fy: 2023,
    report: report(
      2023,
      "governors-budget-reports/afy-2022-and-fy-2023-governor-budget-report",
      "gbr-afy2022-fy2023.pdf",
      [34, 35],
      ["28", "29"],
      28,
      "22",
    ),
    act: act(
      2023,
      "HB 911",
      "appropriations-bills-prior-years/hb-911-fy-2023-appropriations-bill",
      "hb911-fy2023.pdf",
      "lc",
      [11, 12],
      [
        13, 14, 15, 17, 18, 21, 22, 23, 25, 26, 28, 32, 36, 37, 44, 49, 57, 60, 64, 65, 66, 68, 71,
        82, 83, 85, 90, 99, 102, 106, 109, 111, 112, 116, 117, 118, 119, 125, 131, 132, 141, 145,
        149, 154, 158, 165, 167,
      ],
      11,
    ),
    amendedBy: "HB 18, the Amended FY 2023 act of the 2023 session",
    releases: [
      proposed(
        2023,
        "2022-01-13/governor-brian-p-kemps-2022-state-state-address-0",
        "Governor Brian P. Kemp's 2022 State of the State Address",
        "2022-01-13",
        "Amended Fiscal Year 2022 and Fiscal Year 2023 budget proposals",
      ),
      signed(
        2023,
        "HB 911",
        "2022-05-12/gov-kemp-signs-fy2023-budget-strengthen-public-safety-invest-education",
        "Gov. Kemp Signs FY2023 Budget to Strengthen Public Safety, Invest in Education and Healthcare, Further No. 1 Business Environment, and More",
        "2022-05-12",
        "today signed the Fiscal Year 2023 Budget",
      ),
    ],
  },
  {
    fy: 2022,
    report: report(
      2022,
      "governors-budget-reports/afy-2021-and-fy-2022-governors-budget-report",
      "gbr-afy2021-fy2022.pdf",
      [30, 31],
      ["24", "25"],
      24,
      "18",
    ),
    act: act(
      2022,
      "HB 81",
      "appropriations-bills-prior-years/hb-81-fy-2022-appropriations-bill",
      "hb81-fy2022.pdf",
      "tracking",
      [1, 2, 3],
      [
        4, 5, 7, 9, 10, 13, 14, 16, 18, 19, 22, 27, 31, 32, 40, 47, 60, 62, 66, 68, 69, 72, 75, 88,
        90, 93, 98, 111, 113, 118, 120, 123, 124, 129, 130, 131, 132, 139, 146, 147, 161, 165, 168,
        174, 175, 180, 187, 189, 190, 207, 208,
      ],
      1,
    ),
    amendedBy: "HB 910, the Amended FY 2022 act of the 2022 session",
    releases: [],
  },
];

// ---- the Governor's veto and disregard statements ----

const BIB = (fy: number, slug: string, file: string): DocumentSpec => ({
  id: `bib-fy${fy}`,
  title: `Budget in Brief: Amended Fiscal Year ${fy - 1} and Fiscal Year ${fy}`,
  publisher: OPB,
  url: `https://opb.georgia.gov/document/budget-briefs/${slug}/download`,
  format: "pdf",
  file,
  coversYear: fy,
  terms: TERMS,
});

/** Where the Governor's statement on the year's General act is printed as text. */
interface Statement {
  doc: DocumentSpec;
  pages: number[];
  /** How a reader finds a page of it. */
  pageLabel: (page: number) => string;
}

function actDoc(fy: number): DocumentSpec {
  const y = YEARS.find((x) => x.fy === fy);
  if (!y) throw new Error(`no year ${fy}`);
  return y.act.doc;
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const inBrief = (fy: number, slug: string, file: string, from: number, to: number): Statement => ({
  doc: BIB(fy, slug, file),
  pages: range(from, to),
  pageLabel: (page) => `Budget in Brief printed page ${page - from + 1} (Vetoes by the Governor)`,
});

/**
 * The statement for each year: printed at the front of OPB's copy of the act (FY 2027), or, where
 * that copy prints it as scanned pages, in "Vetoes by the Governor" at the front of OPB's Budget in
 * Brief for the year. FY 2022: the Budget in Brief prints it as scanned pages too, and no text copy
 * was found, so the year's vetoes cannot be read and its adopted figures are not recorded.
 */
const STATEMENTS: Record<number, Statement | null> = {
  2027: {
    doc: actDoc(2027),
    pages: range(3, 15),
    pageLabel: (page) => `PDF page ${page} (the Governor's statement, before the act)`,
  },
  2026: inBrief(2026, "fy-2026-budget-brief", "bib-afy2025-fy2026.pdf", 9, 10),
  2025: inBrief(2025, "fy-2025-afy-2024-bib", "bib-afy2024-fy2025.pdf", 9, 12),
  2024: inBrief(2024, "fy-2024-afy-2023", "bib-afy2023-fy2024.pdf", 9, 35),
  2023: inBrief(2023, "fy-2023-afy-2022", "bib-afy2022-fy2023.pdf", 11, 16),
  2022: null,
};

/** Running heads, footers and folios of the statement pages. */
const STATEMENT_NOISE = /^\s*Vetoes by the Governor\s*$|Budget in Brief Amended FY|^\s*\d{1,3}\s*$/;

/**
 * A veto whose sentence states an amount other than the vetoed item's: the judgment recorded here,
 * with the act's own line as the receipt. FY 2027, page 150, line 4808: the statement's account of
 * the item says "$317,100 in debt service" and the act's line 4808 appropriates "From State General
 * Funds, $317,100", but the veto sentence repeats the previous item's "$119,917". A veto strikes the
 * whole item, so $317,100 is subtracted; OPB's Budget in Brief for FY 2027 prints the debt sinking
 * fund and the statewide totals with $317,100 removed.
 */
const VETO_RESOLUTIONS: Record<
  string,
  { amount: number; actPage: number; actText: string; note: string }
> = {
  "2027 page 150, line 4808": {
    amount: 317100,
    actPage: 165,
    actText: "4808 [Bond # 59] From State General Funds, $317,100 is specifically appropriated",
    note: 'One veto amount differs between documents, and not by fund scope (both figures are state general funds). The veto of Section 51, line 4808 (Jack Hill Conference Center, Savannah Technical College) reads "the state general funds of $119,917" (statement, PDF page 14), the same figure as the item vetoed just before it (line 4793, also on PDF page 14). The statement\'s own account of the line 4808 item, on the same page, says "authorizes the appropriation of $317,100 in debt service", and the act\'s line 4808 (PDF page 165, printed page 150) reads "From State General Funds, $317,100 is specifically appropriated". The veto strikes the whole line, so $317,100 is subtracted, not $119,917; OPB\'s Budget in Brief for FY 2027 subtracts the same.',
  },
};

/** One veto, resolved to the amount it removes, with its receipts. */
interface VetoCut {
  section: number;
  amount: number;
  cites: BudgetCite[];
}

function vetoCuts(ctx: PlaceContext, y: Year, st: Statement): VetoCut[] {
  const vetoes = readVetoes((p) => ctx.pageText(st.doc.id, p), st.pages, STATEMENT_NOISE);
  return vetoes.map((v) => {
    const cite: BudgetCite = {
      doc: st.doc.id,
      page: v.page,
      pageLabel: st.pageLabel(v.page),
      table: "The Governor's veto and disregard statement: line-item vetoes",
      row: `Section ${v.section}, ${v.where}`,
      column: "state general funds",
    };
    if (v.itemFigure === null || money(v.itemFigure) === v.amount)
      return { section: v.section, amount: v.amount, cites: [cite] };
    const fix = VETO_RESOLUTIONS[`${y.fy} ${v.where}`];
    if (!fix || money(v.itemFigure) !== fix.amount)
      throw new Error(
        `FY ${y.fy}: the veto of Section ${v.section}, ${v.where} states ${v.figure} but the vetoed item is ${v.itemFigure}; the amount vetoed cannot be determined, so the adopted figures are blocked`,
      );
    const actText = ctx.pageText(y.act.doc.id, fix.actPage).replace(/\s+/g, " ");
    if (!actText.includes(fix.actText))
      throw new Error(`FY ${y.fy}: "${fix.actText}" is not on the act's page ${fix.actPage}`);
    const folio = actFolio(ctx.pageText(y.act.doc.id, fix.actPage));
    return {
      section: v.section,
      amount: fix.amount,
      cites: [
        cite,
        {
          doc: y.act.doc.id,
          page: fix.actPage,
          pageLabel: folio ? `printed page ${folio}` : `PDF page ${fix.actPage}`,
          table: `Section ${v.section}: the vetoed line`,
          row: v.where.replace(/^page \d+, /, ""),
          column: "state general funds",
        },
      ],
    };
  });
}

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/** A figure less the vetoes that strike it, as a derived figure citing the figure and each veto. */
function lessVetoes(value: BudgetValue, cuts: VetoCut[], what: string): BudgetValue {
  if (cuts.length === 0) return value;
  const cut = cuts.reduce((s, c) => s + c.amount, 0);
  const { derived, ...printed } = value.receipt;
  const base = derived ? derived.inputs : [printed];
  const method = derived
    ? `${derived.method}; less ${dollars(cut)} of line-item vetoes (${cuts.length}) in the Governor's veto statement`
    : `adopted ${what} = the act's printed figure less ${dollars(cut)} of line-item vetoes (${cuts.length}) in the Governor's veto statement`;
  return {
    amount: value.amount - cut,
    receipt: {
      ...printed,
      derived: { method, inputs: [...base, ...cuts.flatMap((c) => c.cites)] },
    },
  };
}

// ---- proposed: the Governor's Budget Report ----

const REPORT_HEADER =
  /^\s*Departments\/Agencies\s+Expenditures\s+Expenditures\s+Budget\s+Budget\s*$/;

function proposedSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const r = y.report;
  const doc = r.doc.id;
  const column = `FY ${y.fy} Budget`;
  const title = "Expenditures and Appropriations: Total Funds";
  const read = readReportTable((p) => ctx.pageText(doc, p), {
    pages: [...r.totalFunds],
    header: REPORT_HEADER,
    columns: 4,
    column: 3,
    total: /^TOTAL FUNDS APPROPRIATIONS$/,
  });
  const folio = (page: number) => `printed page ${r.folios[r.totalFunds.indexOf(page)] ?? "?"}`;
  const cite = (page: number, row: string): BudgetCite => ({
    doc,
    page,
    pageLabel: folio(page),
    table: title,
    row,
    column,
  });
  const lines: BudgetLine[] = [];
  for (const row of read.rows) {
    if (row.figure === null) continue;
    const amount = money(row.figure);
    if (amount === 0) continue;
    const { name, key } = normalizeLabel(row.label, ALIASES);
    lines.push({ key, name, original: row.label, amount, receipt: cite(row.page, row.label) });
  }
  const table: BudgetTable = {
    id: "departments-total-funds",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: "total-funds",
    precision: 1,
    title,
    total: {
      amount: money(read.total.figure),
      receipt: cite(read.total.page, read.total.label),
    },
    lines,
  };
  const general = printedFigure(ctx, {
    doc,
    page: r.summary,
    pageLabel: `printed page ${r.summaryFolio}`,
    table: "Summary of Appropriations",
    row: "TOTAL STATE GENERAL FUNDS APPROPRIATIONS",
    column: `FY ${y.fy}`,
    match: /TOTAL STATE GENERAL FUNDS APPROPRIATIONS/,
  });
  const [revenuePage, revenueFolio] = REVENUE_PAGES[y.fy] ?? [];
  if (revenuePage === undefined || revenueFolio === undefined)
    throw new Error(`FY ${y.fy}: no revenue page`);
  const revenueTitle = `${REVENUE_LABEL} (${REVENUE_TABLE})`;
  const rev = readReportTable((p) => ctx.pageText(doc, p), {
    pages: [revenuePage],
    header: /State Funds Sources and Appropriations/,
    columns: 3,
    column: 2,
    total: /^Total State Treasury Receipts$/,
    skip: /^(State Treasury Receipts|Funds Available from Beginning Fund Balance|(FY \d{4} ?)+)$/,
  });
  const revenueCite = (row: string): BudgetCite => ({
    doc,
    page: revenuePage,
    pageLabel: `printed page ${revenueFolio}`,
    table: REVENUE_TABLE,
    row,
    column: `FY ${y.fy}`,
  });
  const revenueLines: BudgetLine[] = rev.rows.flatMap((row) => {
    if (row.figure === null || money(row.figure) === 0) return [];
    const { name, key } = normalizeLabel(row.label, ALIASES);
    return [
      {
        key,
        name,
        original: row.label,
        amount: money(row.figure),
        receipt: revenueCite(row.label),
      },
    ];
  });
  const revenue: BudgetTable = {
    id: "revenue-state-treasury-receipts",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "state-treasury-receipts",
    precision: 1,
    title: revenueTitle,
    total: { amount: money(rev.total.figure), receipt: revenueCite(rev.total.label) },
    lines: revenueLines,
  };
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's recommendation (The Governor's Budget Report)",
    role: "budget_year",
    columnLabel: `The Governor's Budget Report, FY ${y.fy} recommendation: ${column}`,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: "total-funds",
        basis: ALL_FUNDS_BASIS,
        value: table.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: "state-general-funds",
        basis: GENERAL_BASIS,
        value: general,
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: "state-treasury-receipts",
        basis: REVENUE_BASIS,
        value: revenue.total,
      },
    ],
    tables: [table, revenue],
    notes: [
      `The budget year's column of the report (the Governor's recommendation for FY ${y.fy}). The report's Amended FY ${y.fy - 1} columns are not read.`,
      `Revenue is the report's budgeted revenue estimate for FY ${y.fy}: the state treasury receipts the Governor estimates will fund the state funds appropriations (${REVENUE_TABLE}). It is an estimate, not collections, and covers state funds only: federal funds, agency funds and intra-state transfers are not in it. Its total equals the state funds the report recommends appropriating.`,
    ],
  };
}

// ---- adopted: the General Appropriations Act ----

function adoptedSnapshot(ctx: PlaceContext, y: Year, st: Statement): BudgetSnapshot {
  const a = y.act;
  const doc = a.doc.id;
  const text = (p: number) => ctx.pageText(doc, p);
  const column = a.layout === "lc" ? `FY${y.fy}` : "CC";
  const folio = (page: number) => {
    const n = actFolio(text(page));
    return n ? `printed page ${n}` : `PDF page ${page}`;
  };
  const cite = (f: ActFigure, table: string, col = column): BudgetCite => ({
    doc,
    page: f.page,
    pageLabel: folio(f.page),
    table,
    row: f.row,
    column: col,
  });
  const value = (f: ActFigure, table: string, col?: string): BudgetValue => ({
    amount: money(f.figure),
    receipt: cite(f, table, col),
  });
  const sectionTable = (s: ActSection) =>
    a.layout === "lc"
      ? `Section ${s.number}: ${s.name}`
      : `Section ${s.number}: ${s.name} (Section Total - Final)`;
  const sections = readActSections(text, a.layout, a.sections);
  const cuts = vetoCuts(ctx, y, st);
  for (const c of cuts)
    if (!sections.some((s) => s.number === c.section))
      throw new Error(
        `FY ${y.fy}: a veto strikes Section ${c.section}, which the act does not print`,
      );
  const lineFrom = (s: ActSection, f: ActFigure): BudgetLine | null => {
    const printed = { amount: money(f.figure), receipt: cite(f, sectionTable(s)) };
    const what = f.row === "State General Funds" ? "section state general funds" : "section total";
    const { amount, receipt } = lessVetoes(
      printed,
      cuts.filter((c) => c.section === s.number),
      what,
    );
    if (amount === 0) return null;
    const { name, key } = normalizeLabel(s.name, ALIASES);
    return { key, name, original: s.name, amount, receipt };
  };
  const deptLines = sections.flatMap((s) => lineFrom(s, s.totalFunds) ?? []);
  const generalLines = sections.flatMap((s) =>
    s.stateGeneralFunds ? (lineFrom(s, s.stateGeneralFunds) ?? []) : [],
  );
  const sumOf = (lines: BudgetLine[], what: string, method: string): BudgetValue => {
    const first = lines[0];
    const last = lines.at(-1);
    if (!first || !last) throw new Error(`${a.bill}: no ${what}`);
    return {
      amount: lines.reduce((s, l) => s + l.amount, 0),
      receipt: {
        doc,
        page: first.receipt.page,
        pageLabel: `sum of the section figures printed from ${first.receipt.pageLabel} to ${last.receipt.pageLabel}`,
        table: what,
        row: null,
        column,
        derived: {
          method,
          inputs: lines.map(({ receipt: r }) => ({
            doc: r.doc,
            page: r.page,
            pageLabel: r.pageLabel,
            table: r.table,
            row: r.row,
            column: r.column,
          })),
        },
      },
    };
  };

  const vetoed = cuts.reduce((sum, c) => sum + c.amount, 0);
  const notes: string[] = [
    cuts.length > 0
      ? `Reflects ${dollars(vetoed)} of line-item vetoes: ${a.bill} as passed by the General Assembly, less the ${cuts.length} line items the Governor vetoed (${st.doc.title}, "Vetoes by the Governor"). All of them strike state general funds.`
      : `Reflects no line-item vetoes: the Governor's statement on ${a.bill} (${st.doc.title}, "Vetoes by the Governor") vetoes no line item.`,
    ...Object.entries(VETO_RESOLUTIONS)
      .filter(([k]) => k.startsWith(`${y.fy} `))
      .map(([, r]) => r.note),
    "The Governor's disregard instructions (intent language he considers non-binding, and funds he instructs agencies to withhold) are not subtracted: those funds remain appropriated.",
    y.amendedBy
      ? `The year's appropriations were later revised by an Amended act (${y.amendedBy}); that later appropriation is not recorded as the adopted budget.`
      : `No Amended FY ${y.fy} act had been enacted when this was read; if one is, it is a later appropriation and is not recorded as the adopted budget.`,
  ];
  let allFunds: BudgetValue;
  let general: BudgetValue;
  const tables: BudgetTable[] = [];
  const partIName = "Part I";
  if (a.partI === null) {
    allFunds = sumOf(
      deptLines,
      `${a.bill}: Total Funds of each section`,
      `adopted all funds = the sum of the ${deptLines.length} section totals (Total Funds) the act prints; its Part I, which prints the statewide total, is a scanned image in OPB's copy`,
    );
    general = sumOf(
      generalLines,
      `${a.bill}: State General Funds of each section`,
      `adopted state general funds = the sum of the ${generalLines.length} sections' State General Funds the act prints; its Part I is a scanned image in OPB's copy`,
    );
    notes.push(
      `OPB's copy of ${a.bill} begins with scanned pages, Part I among them, so the statewide totals are the sums of the section totals the act prints.`,
    );
  } else {
    const part = readActPartI(text, a.layout, a.partI);
    if (a.layout === "lc") {
      allFunds = lessVetoes(value(partIRow(part, "Total Funds"), partIName), cuts, "all funds");
      general = lessVetoes(
        value(partIRow(part, "State General Funds"), partIName),
        cuts,
        "state general funds",
      );
      const groups = [
        "Federal Funds and Grants",
        "Federal Recovery Funds",
        "Other Funds",
        "State Funds",
        "Intra-State Government Transfers",
      ];
      const fundLines = part.rows
        .filter((r) => groups.includes(r.row))
        .filter((r, i, all) => all.findIndex((x) => x.row === r.row) === i)
        .map((r) => {
          const { name, key } = normalizeLabel(r.row, ALIASES);
          const v = lessVetoes(
            { amount: money(r.figure), receipt: cite(r, partIName) },
            r.row === "State Funds" ? cuts : [],
            "state funds",
          );
          return { key, name, original: r.row, amount: v.amount, receipt: v.receipt };
        });
      tables.push({
        id: "fund-sources",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: "total-funds",
        precision: 1,
        title: `${partIName}: fund sources of the appropriations`,
        total: allFunds,
        lines: fundLines,
      });
    } else {
      const revenueColumn = "CC Revenue";
      const groups = [
        "TOTAL STATE FUNDS",
        "TOTAL FEDERAL FUNDS",
        "TOTAL AGENCY FUNDS",
        "TOTAL INTRA-STATE GOVERNMENT TRANSFERS",
      ];
      const table = `${partIName}: Revenue Sources Available for Appropriation`;
      const fundLines: BudgetLine[] = groups.map((g) => {
        const r = partIRow(part, g);
        const { name, key } = normalizeLabel(r.row, ALIASES);
        const v = lessVetoes(
          { amount: money(r.figure), receipt: cite(r, table, revenueColumn) },
          g === "TOTAL STATE FUNDS" ? cuts : [],
          "state funds",
        );
        return { key, name, original: r.row, amount: v.amount, receipt: v.receipt };
      });
      const publicFunds = partIRow(part, "TOTAL PUBLIC FUNDS");
      const transfers = partIRow(part, "TOTAL INTRA-STATE GOVERNMENT TRANSFERS");
      const printedAll: BudgetValue = {
        amount: money(publicFunds.figure) + money(transfers.figure),
        receipt: {
          ...cite(publicFunds, table, revenueColumn),
          pageLabel: `${folio(publicFunds.page)} and ${folio(transfers.page)}`,
          row: null,
          derived: {
            method:
              "adopted all funds = TOTAL PUBLIC FUNDS plus TOTAL INTRA-STATE GOVERNMENT TRANSFERS, both printed in Part I (CC column); Part I's TOTAL PUBLIC FUNDS leaves out intra-state government transfers, which the section totals include",
            inputs: [
              cite(publicFunds, table, revenueColumn),
              cite(transfers, table, revenueColumn),
            ],
          },
        },
      };
      allFunds = lessVetoes(printedAll, cuts, "all funds");
      general = lessVetoes(
        value(partIRow(part, "State General Funds"), table, revenueColumn),
        cuts,
        "state general funds",
      );
      tables.push({
        id: "fund-sources",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: "total-funds",
        precision: 1,
        title: `${table} (fund totals, CC column)`,
        total: allFunds,
        lines: fundLines,
      });
      notes.push(
        `${a.bill} is posted in the Senate Budget and Evaluation Office's layout, with the Governor's, House, Senate and conference committee (CC) versions side by side; only the CC column, which is the act, is read. Part I's TOTAL PUBLIC FUNDS leaves out intra-state government transfers, so the all-funds total adds them.`,
      );
    }
  }
  const deptTable: BudgetTable = {
    id: "departments-total-funds",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: "total-funds",
    precision: 1,
    title: `${a.bill}: Total Funds of each section`,
    total: allFunds,
    lines: deptLines,
  };
  const generalTable: BudgetTable = {
    id: "departments-state-general-funds",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: "state-general-funds",
    precision: 1,
    title: `${a.bill}: State General Funds of each section`,
    total: general,
    lines: generalLines,
  };
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: "total-funds",
      basis: ALL_FUNDS_BASIS,
      value: allFunds,
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: "state-general-funds",
      basis: GENERAL_BASIS,
      value: general,
    },
  ];
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "General Appropriations Act (as passed)",
    role: "budget_year",
    columnLabel: `${a.bill}, FY ${y.fy} appropriations as passed: ${column}`,
    totals,
    tables: [deptTable, generalTable, ...tables],
    notes,
  };
}

// ---- events and cycles ----

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const out: BudgetEvent[] = y.releases.map((r) =>
    quotedEvent(ctx, {
      kind: r.kind,
      date: r.date,
      label: r.label,
      status: "held",
      receipt: {
        doc: r.doc.id,
        page: null,
        pageLabel: "press release",
        table: r.doc.title,
        row: null,
        column: null,
        quote: r.quote,
      },
    }),
  );
  const page = y.act.yearPage;
  if (page !== null) {
    const folio = actFolio(ctx.pageText(y.act.doc.id, page));
    out.push(
      quotedEvent(ctx, {
        kind: "fiscal_year_start",
        date: `${y.fy - 1}-07-01`,
        label: `Fiscal year ${y.fy} begins; ${y.act.bill} appropriates for it`,
        status: "held",
        receipt: {
          doc: y.act.doc.id,
          page,
          pageLabel: folio ? `printed page ${folio}` : `PDF page ${page}`,
          table: "Part I",
          row: null,
          column: null,
          quote: `appropriated for the State Fiscal Year beginning July 1, ${y.fy - 1}, and ending June 30, ${y.fy}`,
        },
      }),
    );
  }
  return out;
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const notes = [
    "Georgia's budget is annual. The Governor's Budget Report proposes the year's General budget together with an Amended budget for the year then under way; only the General budget for this fiscal year is recorded at each stage.",
    "Revenue is recorded for the proposed budget only, as the Governor's budgeted revenue estimate of state funds. The act appropriates by fund source (recorded as a fund table) and adopts no revenue. Positions are not printed statewide in either document.",
  ];
  const st = STATEMENTS[y.fy] ?? null;
  if (!st)
    notes.push(
      `The adopted budget is not recorded for FY ${y.fy}: the Governor's veto and disregard statement on ${y.act.bill} is not in OPB's copy of the act, and OPB's Budget in Brief prints it only as scanned pages, so the line-item vetoes cannot be read; the act as passed would overstate what was enacted.`,
    );
  if (y.releases.length === 0)
    notes.push(
      "No press release was found for the proposal or the signing of this year's budget, so those dates are not recorded.",
    );
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), ...(st ? [adoptedSnapshot(ctx, y, st)] : [])],
    notes,
  };
}

export const GEORGIA: PlaceBudgetSpec = {
  placeId: "13",
  placeName: "Georgia",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap((y) => {
    const st = STATEMENTS[y.fy];
    const brief = st && st.doc.id !== y.act.doc.id ? [st.doc] : [];
    return [y.report.doc, y.act.doc, ...brief, ...y.releases.map((r) => r.doc)];
  }),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Intra-state government transfers: the act's total funds count agencies' payments to other state agencies (chiefly employer contributions to the State Health Benefit Plan, printed in Part I as Health Insurance Payments) a second time in the agency that receives them; Census counts each dollar once.",
          "Plan versus spending: the General act is set before the year, and the Amended FY 2024 act (HB 915) later revised its appropriations; Census counts what was spent.",
          "Capital: most capital projects are financed by general obligation bonds whose proceeds are not appropriated in the act (only the debt service is); Census counts capital outlay as spent.",
          "Funds outside the act: some agency and component unit spending is not appropriated (for example the University System's auxiliary enterprises and other non-appropriated funds), while Census counts state government spending broadly.",
          "Insurance trusts: pension and unemployment benefit payments are outside Census general expenditure, and the act appropriates only contributions and administration.",
        ],
      },
    ],
    unavailable: null,
  },
};
