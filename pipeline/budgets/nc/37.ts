// North Carolina (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is biennial: in an odd-numbered year the Governor's recommended budget (prepared by the
// Office of State Budget and Management, OSBM) goes to the General Assembly, each chamber passes
// its own version of the Current Operations Appropriations Act, a conference committee reconciles
// them, and the act appropriates both years of the biennium. In the even-numbered year the
// Governor recommends adjustments and the General Assembly may pass an adjustments act. Each fiscal
// year is its own snapshot.
//
// What is read, and from where:
// - Proposed: the Governor's recommended budget, "Revenue and Budget Summary" (OSBM,
//   www.osbm.nc.gov): Table 3 and Table 5 (the recommended General Fund net appropriation of
//   every budget code, ./readers.ts recAgencyRows), Table 2 and Table 4 (the General Fund total),
//   and Table 1 (the consensus revenue forecast the budget is built on).
// - Adopted: the Current Operations Appropriations Act as ratified (www.ncleg.gov), Section 2.1:
//   each agency's General Fund requirements (all sources), receipts and net appropriation
//   (./readers.ts actGeneralFund); and the Joint Conference Committee Report on the act, which the
//   act makes part of itself ("shall be considered a part of this act", Section 43.2 of S.L.
//   2023-134): General Fund revenue by source after the act's changes, and General Fund FTE.
// - Dates: the bill status pages (www.ncleg.gov/BillLookUp), the Governor's press releases
//   (governor.nc.gov) and letter of transmittal, and each act's effective-date section.
//
// A snapshot's stage comes from the document's edition, read from its first page (editionStage):
// a Governor's recommended budget is proposed; a session law or its conference report is adopted.
// Column headers are recorded with their edition ("Governor's Recommended Budget FY 2023-25, Table
// 3: Recommended Net Appropriation"); ./aliases.ts maps the two header forms the general stage words
// cannot read.
//
// Cycles: 2021-23 (S.L. 2021-180), 2023-25 (S.L. 2023-134) and 2025-27 (no act in 2025; S.L.
// 2026-41 appropriates fiscal year 2027 only). The Governor's 2025-27 recommendation and his
// FY 2026-27 recommendation of April 2026 are both recorded as proposals for fiscal year 2027, as
// California's January budget and May Revision are.
//
// Not recorded, and why:
// - The Highway Fund and Highway Trust Fund (Parts III of each act; the Governor's Tables 6 and 7):
//   both stages print them by program, but no table prints a total across them and the General
//   Fund, and the method does not build one by adding.
// - All-funds requirements for the proposed budget: the Governor's summary prints net
//   appropriations by budget code; total requirements are printed only per budget code in the
//   section books, with no statewide table.
// - Proposed positions: the Governor's tables print the change in positions, not the total.
// - Proposed spending by agency for 2023-25, 2025-27 and 2026-27: those books print Table 3 and
//   Table 5 sideways, and the second reading (pdfplumber) cannot read them; see AGENCY_TABLES_READ
//   and docs/budgets-requests.md. Their General Fund figures are recorded by function (Table 2/4).
// - The even-year adjustments (the Governor's 2022 and 2024 recommended adjustments, S.L. 2022-74,
//   the 2024 adjustment acts) and later supplemental acts: they amend the adopted budget, which is
//   recorded as the biennial act enacted it.
// - The Governor's 2019-21 recommendation: no 2019-21 budget act became law (H.B. 966 was vetoed),
//   so the cycle has no adopted budget to compare; it is not recorded.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { nameKey, normalizeLabel, tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  actGeneralFund,
  jccrAvailabilityRevenue,
  jccrFte,
  jccrRevenue,
  JCCR_REVISED_FTE,
  JCCR_REVISED_REVENUE,
  labeledLine,
  plain,
  recAgencyRows,
  recFunctionTable,
  recRevenueForecast,
  REC_NET_APPROPRIATION,
  value,
  type ActGeneralFund,
  type PageText,
  type Row,
} from "./readers.ts";

const OSBM = "North Carolina Office of State Budget and Management";
const NCGA = "North Carolina General Assembly";
const FRD = "North Carolina General Assembly, Fiscal Research Division";
const GOVERNOR = "Office of the Governor of North Carolina";
const TERMS =
  "Public record of the State of North Carolina (G.S. Chapter 132); no license stated, reused as a public record with attribution";

// ---- names ----

/**
 * One agency printed several ways across the Governor's tables, the acts and the conference
 * reports; each tidied label maps to the name Section 2.1 of S.L. 2023-134 prints. Renamed
 * divisions keep their budget code: Vocational Rehabilitation (14480) became Employment and
 * Independence for People with Disabilities, and the Medical Assistance code (14445) is the
 * Division of Health Benefits.
 */
export const NAME_ALIASES: Readonly<Record<string, string>> = {
  // the acts and conference reports
  "Community College System": "North Carolina Community College System",
  "Public Instruction": "Department of Public Instruction",
  "UNC BOG - Related Educational Programs": "UNC BOG - Related Ed. Programs",
  Aging: "Aging and Adult Services",
  "Health Service Regulation": "Health Services Regulation",
  "Mental Hlth/Dev. Disabl./Subs. Abuse Serv.": "Mental Hlth./Dev. Disabl./Subs. Use Serv.",
  "Mental Hlth/Dev. Disabl./Subs. Use Serv.": "Mental Hlth./Dev. Disabl./Subs. Use Serv.",
  "Vocational Rehabilitation Services": "Emp. and Indep. for People with Disabilities",
  "Emp. and Indep. For People with Disabilities": "Emp. and Indep. for People with Disabilities",
  "Public Safety": "Department of Public Safety",
  Justice: "Department of Justice",
  "Department of Agriculture and Consumer Services": "Agriculture and Consumer Services",
  "Department of Agriculture and Consumer Servi": "Agriculture and Consumer Services",
  "Department of Commerce": "Commerce",
  "Department of Environmental Quality": "Environmental Quality",
  "Department of Labor": "Labor",
  "Department of Natural and Cultural Resources": "Natural and Cultural Resources",
  "University of North Carolina": "The University of North Carolina",
  // the Governor's tables
  "Community Colleges": "North Carolina Community College System",
  "NC Community College System - General Fund": "North Carolina Community College System",
  "Public Instruction - General Fund": "Department of Public Instruction",
  "Governor Morehead School- General Fund": "Governor Morehead School",
  "NC School for the Deaf- General Fund": "NC School for the Deaf",
  "Eastern NC School for the Deaf- General Fund": "Eastern NC School for the Deaf",
  "General Assembly - General Fund": "General Assembly",
  "Office of the Governor": "Governor",
  "Governor's Office - General Fund": "Governor",
  "Office of State Budget and Management": "Budget and Management",
  "State Budget and Management - General Fund": "Budget and Management",
  "OSBM-Special Projects": "Budget and Management - Special Approp.",
  "NC Housing Finance Agency": "Housing Finance Agency",
  "NC Housing Finance Agency - Home Match": "Housing Finance Agency",
  "Department of Military and Veterans Affairs": "Military and Veterans Affairs",
  "Office of the Lieutenant Governor": "Lieutenant Governor",
  "Lieutenant Governor - General Fund": "Lieutenant Governor",
  "Department of Secretary of State": "Secretary of State",
  "Secretary of State - General Fund": "Secretary of State",
  "Office of the State Auditor": "Auditor",
  "State Auditor - General Fund": "Auditor",
  "Department of State Treasurer": "Treasurer",
  "State Treasurer - General Fund": "Treasurer",
  "State Treasurer - Retirement System": "Treasurer - Other Retirement Plans/Benefits",
  "State Treasurer - Transfer Retirement System": "Treasurer - Other Retirement Plans/Benefits",
  "Department of Insurance": "Insurance",
  "Insurance - General Fund": "Insurance",
  "Department of Administration": "Administration",
  "Administration - General Fund": "Administration",
  "Office of State Human Resources - General": "Human Resources",
  "Office of State Human Resources - General Fund": "Human Resources",
  "Office of the State Controller": "Controller",
  "State Controller - General Fund": "Controller",
  "Information Technology": "Department of Information Technology",
  "Department of Revenue": "Revenue",
  "Revenue - General": "Revenue",
  "State Board of Elections": "Elections",
  "State Board of Elections - General": "Elections",
  "Office of Administrative Hearings": "Administrative Hearings",
  "Division of Central Management and Support": "Central Management and Support",
  "DHHS - Central Management and Support": "Central Management and Support",
  "Division of Aging and Adult Services": "Aging and Adult Services",
  "DHHS - Aging and Adult Services": "Aging and Adult Services",
  "Division of Child Development and Early": "Child Development and Early Education",
  "DHHS - Child Development and Early Education": "Child Development and Early Education",
  "Division of Public Health": "Public Health",
  "DHHS - Public Health": "Public Health",
  "Division of Child and Family Well Being": "Child and Family Well-Being",
  "Division of Social Services": "Social Services",
  "DHHS - Social Services - General": "Social Services",
  "Division of Health Benefits": "Health Benefits",
  "DHHS - Medical Assistance - General Fund": "Health Benefits",
  "DHHS - Health Benefits - General Fund": "Health Benefits",
  "Division of Services for the Blind, Deaf and": "Services for the Blind/Deaf/Hard of Hearing",
  "DHHS - Services for the Blind/Deaf/Hard of": "Services for the Blind/Deaf/Hard of Hearing",
  "Division of Mental Health/Developmental": "Mental Hlth./Dev. Disabl./Subs. Use Serv.",
  "DHHS - Mental Health/Developmental": "Mental Hlth./Dev. Disabl./Subs. Use Serv.",
  "Division of Health Services Regulation": "Health Services Regulation",
  "DHHS - Health Services Regulation": "Health Services Regulation",
  "Division of Vocational Rehabilitation": "Emp. and Indep. for People with Disabilities",
  "DHHS - Vocational Rehabilitation Services": "Emp. and Indep. for People with Disabilities",
  "Judicial Branch": "Administrative Office of the Courts",
  "Judicial - AOC - General Fund": "Administrative Office of the Courts",
  "Judicial Branch - Indigent Defense": "Indigent Defense Services",
  "Judicial - AOC - Indigent Defense Services": "Indigent Defense Services",
  "Justice - General Fund": "Department of Justice",
  "Public Safety - General Fund": "Department of Public Safety",
  "Adult Correction - General Fund": "Department of Adult Correction",
  "State Bureau of Investigation General Fund": "State Bureau of Investigation",
  "State Bureau of Investigation- General Fund": "State Bureau of Investigation",
  "State Highway Patrol - General Fund": "North Carolina State Highway Patrol",
  "Department of Agriculture and Consumer": "Agriculture and Consumer Services",
  "Agriculture and Consumer Services - General": "Agriculture and Consumer Services",
  "Labor - General Fund": "Labor",
  "Environmental Quality - General Fund": "Environmental Quality",
  "Wildlife Resources Commission - General Fund": "Wildlife Resources Commission",
  "Commerce - General": "Commerce",
  "Commerce Economic Development": "Commerce - Economic Development",
  "Natural and Cultural Resources - General Fund": "Natural and Cultural Resources",
  "General Debt Service": "State Treasurer - General Debt Service",
};

// ---- documents ----

interface RecYear {
  fy: number;
  /** Index of the year's column in Table 1. */
  column: 0 | 1;
  agency: { table: string; pages: number[]; header: string };
  fn: { table: string; page: number; header: string };
}

interface RecSpec {
  doc: DocumentSpec;
  /** "Governor's Recommended Budget FY 2023-25", the edition named in column labels. */
  edition: string;
  stageLabel: string;
  folios: Readonly<Record<number, string>>;
  table1: { page: number; title: string; kind: "forecast" | "base-line" };
  years: RecYear[];
  released: { date: string; doc: DocumentSpec; page: number | null; quote: string };
}

interface ActSpec {
  doc: DocumentSpec;
  /** "Current Operations Appropriations Act of 2023". */
  name: string;
  /** "S.L. 2023-134". */
  law: string;
  bill: string;
  /** Pages scanned for Section 2.1. */
  pages: number[];
  effective: { date: string; page: number; quote: string; label: string };
}

interface JccrSpec {
  doc: DocumentSpec;
  /** "Joint Conference Committee Report on the Current Operations Appropriations Act of 2023". */
  title: string;
  session: string;
  folios: Readonly<Record<number, string>>;
  revenue:
    | { kind: "adjustments"; pages: Readonly<Record<number, number>> }
    | { kind: "availability"; page: number };
  fte: Readonly<Record<number, number[]>>;
}

const osbm = (
  id: string,
  title: string,
  path: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher: OSBM,
  url: `https://www.osbm.nc.gov/${path}/download?attachment`,
  format: "pdf",
  file,
  coversYear,
  terms: TERMS,
});

const REC_2021 = osbm(
  "osbm-recommended-2021-23-summary",
  "Governor Cooper's Recommended Budget 2021-23: Revenue and Budget Summary",
  "2021-23revbudsummary",
  "recommended-2021-23-revenue-budget-summary.pdf",
  2022,
);
const REC_2023 = osbm(
  "osbm-recommended-2023-25-summary",
  "Governor's Budget Recommendations for FY 2023-25: Revenue and Budget Summary",
  "fy2023-25-budget-rec-budget-econ-summary",
  "recommended-2023-25-revenue-budget-summary.pdf",
  2024,
);
const REC_2025 = osbm(
  "osbm-recommended-2025-27-summary",
  "Governor Stein's Recommended Budget FY 2025-27: Revenue and Budget Summary",
  "media/4279",
  "recommended-2025-27-revenue-budget-summary.pdf",
  2026,
);
const REC_2026 = osbm(
  "osbm-recommended-2026-27-summary",
  "Governor Stein's Recommended Budget FY 2026-27: Budget Summary",
  "fy2026-27-budget-rec-budget",
  "recommended-2026-27-budget-summary.pdf",
  2027,
);

const act = (
  id: string,
  title: string,
  url: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher: NCGA,
  url,
  format: "pdf",
  file,
  coversYear,
  terms: TERMS,
});

const ACT_2021 = act(
  "sl-2021-180",
  "Session Law 2021-180 (Senate Bill 105): Current Operations Appropriations Act of 2021",
  "https://www.ncleg.gov/Sessions/2021/Bills/Senate/PDF/S105v8.pdf",
  "sl-2021-180-s105v8.pdf",
  2022,
);
const ACT_2023 = act(
  "sl-2023-134",
  "Session Law 2023-134 (House Bill 259): Current Operations Appropriations Act of 2023",
  "https://www.ncleg.gov/Sessions/2023/Bills/House/PDF/H259v7.pdf",
  "sl-2023-134-h259v7.pdf",
  2024,
);
const ACT_2026 = act(
  "sl-2026-41",
  "Session Law 2026-41 (Senate Bill 257): Current Operations Appropriations Act of 2026",
  "https://www.ncleg.gov/Sessions/2025/Bills/Senate/PDF/S257v8.pdf",
  "sl-2026-41-s257v8.pdf",
  2027,
);

const jccr = (
  id: string,
  title: string,
  url: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher: FRD,
  url,
  format: "pdf",
  file,
  coversYear,
  terms: TERMS,
});

const JCCR_2021 = jccr(
  "jccr-2021-s105",
  "Joint Conference Committee Report on the Current Operations Appropriations Act of 2021 for Senate Bill 105 (November 15, 2021)",
  "https://sites.ncleg.gov/frd/wp-content/uploads/sites/7/2021/11/S105-BD-NBC-9279.pdf",
  "jccr-2021-s105.pdf",
  2022,
);
const JCCR_2023 = jccr(
  "jccr-2023-h259",
  "Joint Conference Committee Report on the Current Operations Appropriations Act of 2023, House Bill 259 (September 20, 2023)",
  "https://webservices.ncleg.gov/ViewNewsFile/81/CommitteeReport_2023_09_20_Final",
  "jccr-2023-h259.pdf",
  2024,
);
const JCCR_2026 = jccr(
  "jccr-2026-s257",
  "Joint Conference Committee Report on the Current Operations Appropriations Act of 2026 for Senate Bill 257 (June 30, 2026)",
  "https://sites.ncleg.gov/frd/wp-content/uploads/sites/7/2026/07/Final_Committee_Report_SB257_2026_06_30.pdf",
  "jccr-2026-s257.pdf",
  2027,
);

const billPage = (
  session: number,
  bill: string,
  label: string,
  coversYear: number,
): DocumentSpec => ({
  id: `bill-status-${session}-${bill.toLowerCase()}`,
  title: `North Carolina General Assembly: ${label} (${session}-${session + 1} Session), bill information and history`,
  publisher: NCGA,
  url: `https://www.ncleg.gov/BillLookUp/${session}/${bill}`,
  format: "html",
  file: `bill-${session}-${bill.toLowerCase()}.html`,
  coversYear,
  terms: TERMS,
});

const BILL_2021 = billPage(2021, "S105", "Senate Bill 105 / S.L. 2021-180", 2022);
const BILL_2023 = billPage(2023, "H259", "House Bill 259 / S.L. 2023-134", 2024);
const BILL_2025 = billPage(2025, "S257", "Senate Bill 257 / S.L. 2026-41", 2027);

const release = (path: string, title: string, coversYear: number): DocumentSpec => ({
  id: `governor-release-${path.slice(0, 10).replace(/\//g, "-")}`,
  title,
  publisher: GOVERNOR,
  url: `https://governor.nc.gov/news/press-releases/${path}`,
  format: "html",
  file: `governor-release-${path.slice(0, 10).replace(/\//g, "-")}.html`,
  coversYear,
  terms: TERMS,
});

const PR_2023 = release(
  "2023/03/15/governor-cooper-releases-proposed-budget-first-opportunity",
  "Governor Cooper Releases Proposed Budget, First in Opportunity (press release, March 15, 2023)",
  2024,
);
const PR_2025 = release(
  "2025/03/19/governor-stein-announces-2025-2027-budget-proposal-keep-north-carolina-strong",
  "Governor Stein Announces 2025-2027 Budget Proposal to Keep North Carolina Strong (press release, March 19, 2025)",
  2026,
);
const PR_2026 = release(
  "2026/04/21/governor-stein-announces-budget-keep-north-carolina-strong",
  "Governor Stein Announces Budget to Keep North Carolina Strong (press release, April 21, 2026)",
  2027,
);

// ---- specifications ----

const recYear = (
  fy: number,
  column: 0 | 1,
  agency: [string, number[], string],
  fn: [string, number, string],
): RecYear => ({
  fy,
  column,
  agency: { table: agency[0], pages: agency[1], header: agency[2] },
  fn: { table: fn[0], page: fn[1], header: fn[2] },
});

const RECS = {
  r2021: {
    doc: REC_2021,
    edition: "Governor's Recommended Budget FY 2021-23",
    stageLabel: "Governor Cooper's Recommended Budget 2021-23",
    folios: {
      9: "printed page iii",
      15: "printed page 7",
      17: "printed page 9",
      18: "printed page 10",
      19: "printed page 11",
      20: "printed page 12",
      21: "printed page 13",
      22: "printed page 14",
    },
    table1: {
      page: 15,
      title: "Table 1: Governor's Budget Recommendations for FY 2021-23",
      kind: "base-line",
    },
    years: [
      recYear(
        2022,
        0,
        [
          "Table 3: Governor's Recommended General Fund Budget 2021-22 Adjustments",
          [18, 19],
          "2021-22 Recommended Net Appropriation",
        ],
        [
          "Table 2: Recommended General Fund Budget by Function FY 2021-22",
          17,
          "FY 2021-22 Recommended",
        ],
      ),
      recYear(
        2023,
        1,
        [
          "Table 5: Governor's Recommended General Fund Budget 2022-23 Adjustments",
          [21, 22],
          "2022-23 Recommended Net Appropriation",
        ],
        [
          "Table 4: Recommended General Fund Budget by Function FY 2022-23",
          20,
          "FY 2022-23 Recommended",
        ],
      ),
    ],
    released: {
      date: "2021-03-24",
      doc: REC_2021,
      page: 9,
      quote: "GOVERNOR March 24, 2021 The North Carolina Senate",
    },
  },
  r2023: {
    doc: REC_2023,
    edition: "Governor's Recommended Budget FY 2023-25",
    stageLabel: "Governor's Budget Recommendations for FY 2023-25 (Governor Cooper)",
    folios: {
      1: "printed page 31",
      3: "printed page 33",
      5: "printed page 35",
      6: "printed page 37",
      8: "printed page 39",
    },
    table1: {
      page: 1,
      title: "Table 1: Governor's Budget Recommendations for FY 2023-25",
      kind: "forecast",
    },
    years: [
      recYear(
        2024,
        0,
        [
          "Table 3: Governor's Recommended General Fund Budget 2023-24 Adjustments",
          [4, 5],
          "Recommended Net Appropriation",
        ],
        ["Table 2: Recommended General Fund Budget by Function 2023-24", 3, "2023-24 Recommended"],
      ),
      recYear(
        2025,
        1,
        [
          "Table 5: Governor's Recommended General Fund Budget 2024-25 Adjustments",
          [7, 8],
          "Recommended Net Appropriation",
        ],
        [
          "Table 4: Recommended General Fund Budget by Function FY 2024-25",
          6,
          "FY 2024-25 Recommended",
        ],
      ),
    ],
    released: {
      date: "2023-03-15",
      doc: PR_2023,
      page: null,
      quote:
        "Wednesday, March 15, 2023 Governor Cooper Releases Proposed Budget, First in Opportunity",
    },
  },
  r2025: {
    doc: REC_2025,
    edition: "Governor's Recommended Budget FY 2025-27",
    stageLabel: "Governor Stein's Recommended Budget FY 2025-27",
    folios: {},
    table1: { page: 1, title: "Governor Stein's Recommended Budget FY 2025-27", kind: "forecast" },
    years: [
      recYear(
        2026,
        0,
        [
          "Table 3: Governor's Recommended General Fund Budget 2025-26 Adjustments",
          [4, 5],
          "Recommended Net Appropriation",
        ],
        [
          "Table 2: Recommended General Fund Budget by Function FY 2025-26",
          3,
          "FY 2025-26 Recommendation",
        ],
      ),
      recYear(
        2027,
        1,
        [
          "Table 5: Governor's Recommended General Fund Budget 2026-27 Adjustments",
          [8, 9],
          "Recommended Net Appropriation",
        ],
        [
          "Table 4: Recommended General Fund Budget by Function FY 2026-27",
          7,
          "FY 2026-27 Recommendation",
        ],
      ),
    ],
    released: {
      date: "2025-03-19",
      doc: PR_2025,
      page: null,
      quote:
        "Wednesday, March 19, 2025 Governor Stein Announces 2025-2027 Budget Proposal to Keep North Carolina Strong",
    },
  },
  r2026: {
    doc: REC_2026,
    edition: "Governor's Recommended Budget FY 2026-27",
    stageLabel: "Governor Stein's Recommended Budget FY 2026-27 (April 2026)",
    folios: {},
    table1: {
      page: 1,
      title: "Table 1. Governor Stein's Recommended Budget FY 2026-27",
      kind: "forecast",
    },
    years: [
      recYear(
        2027,
        1,
        [
          "Table 5: Governor's Recommended General Fund Budget 2026-27 Adjustments",
          [8, 9],
          "Recommended Net Appropriation",
        ],
        [
          "Table 4: Recommended General Fund Budget by Function FY 2026-27",
          7,
          "FY 2026-27 Recommendation",
        ],
      ),
    ],
    released: {
      date: "2026-04-21",
      doc: PR_2026,
      page: null,
      quote:
        "Tuesday, April 21, 2026 Governor Stein Announces Budget to Keep North Carolina Strong",
    },
  },
} satisfies Record<string, RecSpec>;

const ACTS = {
  a2021: {
    doc: ACT_2021,
    name: "Current Operations Appropriations Act of 2021",
    law: "S.L. 2021-180",
    bill: "S.B. 105",
    pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    effective: {
      date: "2021-07-01",
      page: 628,
      quote: "Except as otherwise provided, this act is effective July 1, 2021.",
      label:
        "The act's effective date: July 1, 2021, the first day of fiscal year 2022 (the act became law on November 18, 2021)",
    },
  },
  a2023: {
    doc: ACT_2023,
    name: "Current Operations Appropriations Act of 2023",
    law: "S.L. 2023-134",
    bill: "H.B. 259",
    pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    effective: {
      date: "2023-07-01",
      page: 625,
      quote: "Except as otherwise provided, this act becomes effective July 1, 2023.",
      label:
        "The act's effective date: July 1, 2023, the first day of fiscal year 2024 (the act became law on October 3, 2023)",
    },
  },
  a2026: {
    doc: ACT_2026,
    name: "Current Operations Appropriations Act of 2026",
    law: "S.L. 2026-41",
    bill: "S.B. 257",
    pages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    effective: {
      date: "2026-07-01",
      page: 634,
      quote: "Except as otherwise provided, this act becomes effective July 1, 2026.",
      label:
        "The act's effective date: July 1, 2026, the first day of fiscal year 2027 (the act became law on July 7, 2026)",
    },
  },
} satisfies Record<string, ActSpec>;

const JCCRS = {
  j2021: {
    doc: JCCR_2021,
    title: "Joint Conference Committee Report on the Current Operations Appropriations Act of 2021",
    session: "2021 Legislative Session",
    folios: {
      7: "report page A1",
      22: "report page A 15",
      23: "report page A 16",
      24: "report page A 17",
      25: "report page A 18",
    },
    revenue: { kind: "availability", page: 7 },
    fte: { 2022: [22, 23], 2023: [24, 25] },
  },
  j2023: {
    doc: JCCR_2023,
    title: "Joint Conference Committee Report on the Current Operations Appropriations Act of 2023",
    session: "2023 Legislative Session",
    folios: {
      21: "report page A 14",
      22: "report page A 15",
      23: "report page A 16",
      24: "report page A 17",
      25: "report page A 18",
      26: "report page A 19",
    },
    revenue: { kind: "adjustments", pages: { 2024: 25, 2025: 26 } },
    fte: { 2024: [21, 22], 2025: [23, 24] },
  },
  j2026: {
    doc: JCCR_2026,
    title: "Joint Conference Committee Report on the Current Operations Appropriations Act of 2026",
    session: "2026 Legislative Session",
    folios: { 15: "report page A8", 16: "report page A9", 17: "report page A 10" },
    revenue: { kind: "adjustments", pages: { 2027: 17 } },
    fte: { 2027: [15, 16] },
  },
} satisfies Record<string, JccrSpec>;

/**
 * The Governor's books whose Table 3 and Table 5 the second reading (pdfplumber,
 * lib/pdf_numbers.py) can confirm. In the 2023-25, 2025-27 and 2026-27 books those tables are
 * printed sideways on a portrait page, and pdfplumber returns each printed line as a column of
 * characters in reverse ("549,165,049,21" for 12,940,561,945), so no figure on them can be
 * confirmed and the tables are left out (docs/budgets-requests.md, North Carolina). The function
 * tables (Table 2 and Table 4) carry those years' General Fund figures.
 */
const AGENCY_TABLES_READ: ReadonlySet<string> = new Set([REC_2021.id]);

// ---- stage from the edition ----

/**
 * The stage a document's first page names: a Governor's recommended budget is proposed; a session
 * law, or the conference report on a Current Operations Appropriations Act, is adopted.
 */
export function editionStage(firstPage: string): BudgetStage {
  const text = plain(firstPage).replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  const adopted =
    /\bSESSION LAW \d{4}-\d+\b/.test(text) ||
    /Joint Conference Committee Report on the Current Operations Appropriations Act of \d{4}/.test(
      text,
    );
  const proposed = /Governor('s| \w+'s) (Recommended Budget|Budget Recommendations)/i.test(text);
  if (adopted === proposed)
    throw new Error(`cannot tell the edition from the first page: "${text.slice(0, 120)}"`);
  return adopted ? "adopted" : "proposed";
}

function assertStage(ctx: PlaceContext, doc: DocumentSpec, stage: BudgetStage): void {
  const found = editionStage(ctx.pageText(doc.id, 1));
  if (found !== stage)
    throw new Error(`${doc.id}: the first page names the ${found} stage, expected ${stage}`);
}

// ---- helpers ----

const BASIS_KEY = {
  requirements: "nc-gf-total-requirements",
  net: "nc-gf-net-appropriation",
  forecast: "nc-gf-revenue-forecast",
  enacted: "nc-gf-revenue-enacted",
  fte: "nc-gf-fte",
};

const BASIS = {
  requirements:
    "Total requirements of the General Fund budget codes, as Section 2.1 of the Current Operations Appropriations Act appropriates them: each agency's General Fund net appropriation plus the receipts budgeted in the same budget codes (chiefly federal funds, with fees, transfers and other receipts), \"the total amount of funds, including agency receipts, appropriated to an agency\" (Section 2.1(b)). The Highway Fund and Highway Trust Fund (Part III of the act), agencies' special revenue, enterprise and internal service budget codes, and capital appropriations are outside it; money one budget code pays another can be counted in both.",
  net: "General Fund net appropriation: each agency's General Fund requirements less its receipts, the State's own General Fund money appropriated to it (for a proposal, the Governor's recommended net appropriation). Reservations of revenue (to the State Capital and Infrastructure Fund and other reserves) and other acts' appropriations are outside it.",
  forecast:
    "Budgeted revenue estimate (consensus revenue forecast): the General Fund tax and non-tax revenue the State's consensus revenue forecast projected for the year, which this version of the budget was built on, before its own revenue changes. Fund balances, reversions and reservations of revenue are outside it.",
  enacted:
    "Budgeted revenue estimate (Summary of General Fund Revenue Adjustments, Revised Projected Revenue): the General Fund tax and non-tax revenue the enacted budget plans on, the consensus forecast with its revisions and the act's revenue changes. Fund balances, reversions and reservations of revenue are outside it.",
  fte: "Full-time-equivalent positions in the General Fund budget codes (whether supported by net appropriation or by receipts), as the conference report totals them for the enacted budget.",
};

const folioOf = (folios: Readonly<Record<number, string>>, page: number): string =>
  folios[page] ?? `PDF page ${page} (no printed page number)`;

const pagesOf = (ctx: PlaceContext, doc: string, pages: number[]): PageText[] =>
  pages.map((page) => ({ page, text: ctx.pageText(doc, page) }));

const shortFy = (fy: number) => `${fy - 1}-${String(fy).slice(2)}`;

function amount(row: Row, index: number): number | null {
  const v = value(row.figures[index]);
  return v === null || v === 0 ? null : v;
}

function line(
  original: string,
  amountValue: number,
  receipt: BudgetCite,
  name?: string,
): BudgetLine {
  const n = name ?? normalizeLabel(original, NAME_ALIASES).name;
  return { key: nameKey(n), name: n, original, amount: amountValue, receipt };
}

function table(
  meta: Omit<BudgetTable, "lines" | "total">,
  lines: BudgetLine[],
  total: BudgetValue,
): BudgetTable {
  return { ...meta, lines, total };
}

const totalOf = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

// ---- proposed snapshots ----

function proposedSnapshot(ctx: PlaceContext, rec: RecSpec, y: RecYear, id: string): BudgetSnapshot {
  const doc = rec.doc.id;
  assertStage(ctx, rec.doc, "proposed");
  const cite = (page: number, tableTitle: string, row: string, column: string): BudgetCite => ({
    doc,
    page,
    pageLabel: folioOf(rec.folios, page),
    table: tableTitle,
    row,
    column,
  });

  // General Fund net appropriation by function (Table 2/4), and by budget code (Table 3/5) where
  // the second reading can confirm it (see AGENCY_TABLES_READ).
  const fnPage = { page: y.fn.page, text: ctx.pageText(doc, y.fn.page) };
  if (!new RegExp(`${y.fy - 1}\\s?-${String(y.fy).slice(2)}`).test(plain(fnPage.text)))
    throw new Error(`${doc} p${y.fn.page}: not the ${shortFy(y.fy)} table`);
  const fn = recFunctionTable(fnPage);
  const fnColumn = `${rec.edition}, ${y.fn.table.split(":")[0]}: ${y.fn.header}`;
  const fnTotal: BudgetValue = {
    amount: value(fn.total.figures[0]) ?? 0,
    receipt: cite(fn.total.page, y.fn.table, fn.total.label, fnColumn),
  };
  const byFunction = table(
    {
      id: "spending-general-fund-by-function",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS_KEY.net,
      precision: 1,
      title: y.fn.table,
    },
    fn.lines.flatMap((r) => {
      const a = amount(r, 0);
      return a === null ? [] : [line(r.label, a, cite(r.page, y.fn.table, r.label, fnColumn))];
    }),
    fnTotal,
  );
  const totals: BudgetTotal[] = [totalOf(byFunction, BASIS.net)];
  const tables: BudgetTable[] = [byFunction];
  if (AGENCY_TABLES_READ.has(rec.doc.id)) {
    const columnLabel = `${rec.edition}, ${y.agency.table.split(":")[0]}: ${y.agency.header}`;
    const agencyPages = pagesOf(ctx, doc, y.agency.pages);
    if (!plain(agencyPages[0]?.text ?? "").includes(shortFy(y.fy)))
      throw new Error(`${doc} p${y.agency.pages[0]}: not the ${shortFy(y.fy)} table`);
    const rows = recAgencyRows(agencyPages);
    tables.push(
      table(
        {
          id: "spending-general-fund-by-agency",
          measure: "spending",
          scope: "general_fund",
          dimension: "department",
          basisKey: BASIS_KEY.net,
          precision: 1,
          title: y.agency.table,
        },
        rows.flatMap((r) => {
          const a = amount(r, REC_NET_APPROPRIATION);
          return a === null
            ? []
            : [line(r.label, a, cite(r.page, y.agency.table, `${r.code} ${r.label}`, columnLabel))];
        }),
        fnTotal,
      ),
    );
  }

  // Revenue: the consensus forecast in Table 1.
  const t1 = { page: rec.table1.page, text: ctx.pageText(doc, rec.table1.page) };
  const revColumn = `${rec.edition}, Table 1: FY ${shortFy(y.fy)}`;
  if (rec.table1.kind === "forecast") {
    const forecast = recRevenueForecast(t1);
    const revenue = table(
      {
        id: "revenue-general-fund-forecast",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: BASIS_KEY.forecast,
        precision: 1,
        title: `${rec.table1.title}: Consensus Revenue Forecast`,
      },
      forecast.lines.flatMap((r) => {
        const a = amount(r, y.column);
        return a === null
          ? []
          : [line(r.label, a, cite(r.page, rec.table1.title, r.label, revColumn))];
      }),
      {
        amount: value(forecast.subtotal.figures[y.column]) ?? 0,
        receipt: cite(t1.page, rec.table1.title, "Consensus Revenue Forecast: Subtotal", revColumn),
      },
    );
    tables.push(revenue);
    totals.push(totalOf(revenue, BASIS.forecast));
  } else {
    const base = labeledLine(t1, "Base Revenue Forecast", 2);
    totals.push({
      measure: "revenue",
      scope: "general_fund",
      basisKey: BASIS_KEY.forecast,
      basis: BASIS.forecast,
      value: {
        amount: value(base.figures[y.column]) ?? 0,
        receipt: cite(t1.page, rec.table1.title, base.label, revColumn),
      },
    });
  }

  return {
    id,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: rec.stageLabel,
    role: "biennium_year",
    columnLabel: fnColumn,
    totals,
    tables,
    notes: [
      AGENCY_TABLES_READ.has(rec.doc.id)
        ? `Read from the Governor's recommended budget summary (${rec.doc.title}): ${y.fn.table.split(":")[0]} for the General Fund net appropriation by function and its total, ${y.agency.table.split(":")[0]} for each budget code, and Table 1 for the revenue forecast.`
        : `Read from the Governor's recommended budget summary (${rec.doc.title}): ${y.fn.table.split(":")[0]} for the General Fund net appropriation by function and its total, and Table 1 for the revenue forecast. The book's ${y.agency.table.split(":")[0]} (each budget code) is printed sideways and the second reading cannot confirm its figures, so spending by agency is not recorded for this proposal.`,
      "Proposed spending is the General Fund net appropriation only: the Governor's summary prints no statewide table of total requirements (all sources), so no proposed all-funds figure is recorded, and its tables print each agency's change in positions but not the total, so no proposed positions are recorded.",
      ...(rec.table1.kind === "base-line"
        ? [
            'Table 1 prints the revenue forecast as one figure ("Base Revenue Forecast"), not by source; it is recorded as a total only.',
          ]
        : []),
      ...(AGENCY_TABLES_READ.has(rec.doc.id)
        ? [
            "Agency names follow the act's names where the Governor's table prints the same budget code another way; the table's own label is kept with each line. The Governor's table prints the University of North Carolina as one line (\"University System\"); the act prints each institution.",
          ]
        : []),
      "The Governor's functions group agencies as his book does (Education, General Government, Health and Human Services, Justice and Public Safety, Natural and Economic Resources, reserves and, where printed, debt service); the act prints agencies, not functions, so the function figures have no adopted counterpart.",
    ],
  };
}

// ---- adopted snapshots ----

function adoptedSnapshot(
  ctx: PlaceContext,
  a: ActSpec,
  parsed: ActGeneralFund,
  j: JccrSpec,
  fy: number,
  notes: string[],
): BudgetSnapshot {
  assertStage(ctx, a.doc, "adopted");
  assertStage(ctx, j.doc, "adopted");
  const column = parsed.years.indexOf(`FY ${fy - 1}-${fy}`);
  if (column < 0) throw new Error(`${a.law} appropriates no FY ${fy - 1}-${fy}`);
  const columnLabel = `${a.name} (${a.law}), Section 2.1: ${parsed.years[column]}`;
  const actTable = "Section 2.1, Current Operations - General Fund";
  const actCite = (row: Row, rowLabel: string): BudgetCite => ({
    doc: a.doc.id,
    page: row.page,
    pageLabel: `${a.law}, page ${row.page}`,
    table: actTable,
    row: rowLabel,
    column: columnLabel,
  });
  const fromAct = (which: "requirements" | "net", totalRow: Row, totalLabel: string): BudgetTable =>
    table(
      {
        id:
          which === "requirements"
            ? "spending-all-funds-by-agency"
            : "spending-general-fund-by-agency",
        measure: "spending",
        scope: which === "requirements" ? "all_funds" : "general_fund",
        dimension: "department",
        basisKey: which === "requirements" ? BASIS_KEY.requirements : BASIS_KEY.net,
        precision: 1,
        title: `${actTable}: ${which === "requirements" ? "Requirements" : "Net Appropriation"} by agency`,
      },
      parsed.agencies.flatMap((ag) => {
        const row = ag[which];
        const v = amount(row, column);
        return v === null ? [] : [line(ag.label, v, actCite(row, `${ag.label}: ${row.label}`))];
      }),
      { amount: value(totalRow.figures[column]) ?? 0, receipt: actCite(totalRow, totalLabel) },
    );
  const all = fromAct("requirements", parsed.totals.requirements, "Total Requirements");
  const general = fromAct("net", parsed.totals.net, "Total Net Appropriation");
  const totals: BudgetTotal[] = [totalOf(all, BASIS.requirements), totalOf(general, BASIS.net)];
  const tables: BudgetTable[] = [all, general];

  const jCite = (page: number, tableTitle: string, row: string, col: string): BudgetCite => ({
    doc: j.doc.id,
    page,
    pageLabel: folioOf(j.folios, page),
    table: tableTitle,
    row,
    column: col,
  });
  const fyLabel = `Fiscal Year ${shortFy(fy)}`;
  const requirePage = (page: number) => {
    const text = ctx.pageText(j.doc.id, page);
    if (!text.includes(fyLabel) && !text.includes(`FY ${shortFy(fy)}`))
      throw new Error(`${j.doc.id} p${page}: not the ${fyLabel} page`);
    return { page, text };
  };

  // Revenue by source.
  if (j.revenue.kind === "adjustments") {
    const page = j.revenue.pages[fy];
    if (!page) throw new Error(`${j.doc.id}: no revenue page for ${fy}`);
    const t = jccrRevenue(requirePage(page));
    const title = `Summary of General Fund Revenue Adjustments, ${j.session}, ${fyLabel}`;
    const col = `${j.title}, Summary of General Fund Revenue Adjustments: Revised Projected Revenue, ${fyLabel}`;
    const revenue = table(
      {
        id: "revenue-general-fund-by-source",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: BASIS_KEY.enacted,
        precision: 1,
        title,
      },
      t.lines.flatMap((r) => {
        const v = amount(r, JCCR_REVISED_REVENUE);
        return v === null ? [] : [line(r.label, v, jCite(r.page, title, r.label, col))];
      }),
      {
        amount: value(t.total.figures[JCCR_REVISED_REVENUE]) ?? 0,
        receipt: jCite(t.total.page, title, t.total.label, col),
      },
    );
    tables.push(revenue);
    totals.push(totalOf(revenue, BASIS.enacted));
  } else {
    const t = jccrAvailabilityRevenue(requirePage(j.revenue.page));
    const title = "Net General Fund Availability";
    const col = `${j.title}, ${title}: FY ${shortFy(fy)}`;
    // The statement's two columns are the act's two years, in the same order.
    if (
      !new RegExp(`FY ${shortFy(fy - column)}\\s+FY ${shortFy(fy - column + 1)}`).test(
        ctx.pageText(j.doc.id, j.revenue.page),
      )
    )
      throw new Error(`${j.doc.id} p${j.revenue.page}: the columns are not the act's years`);
    const index = column;
    const revenue = table(
      {
        id: "revenue-general-fund-forecast",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: BASIS_KEY.forecast,
        precision: 1,
        title: `${title}: Tax Revenue and Non-Tax Revenue`,
      },
      t.lines.flatMap((r) => {
        const v = amount(r, index);
        // Tax and non-tax sections both print "Insurance": each line is named with its section.
        const name = `General Fund ${r.section === "tax" ? "Tax" : "NonTax"} - ${tidyName(r.label)}`;
        return v === null ? [] : [line(r.label, v, jCite(r.page, title, r.label, col), name)];
      }),
      {
        amount: value(t.total.figures[index]) ?? 0,
        receipt: jCite(t.total.page, title, t.total.label, col),
      },
    );
    tables.push(revenue);
    totals.push(totalOf(revenue, BASIS.forecast));
  }

  // Positions.
  const ftePages = j.fte[fy];
  if (!ftePages) throw new Error(`${j.doc.id}: no FTE pages for ${fy}`);
  const fte = jccrFte(ftePages.map(requirePage));
  const fteTitle = `Summary of General Fund Total Requirements FTE, ${j.session}, ${fyLabel}`;
  const fteCol = `${j.title}, Summary of General Fund Total Requirements FTE: Revised Total Requirements, ${fyLabel}`;
  const positions = table(
    {
      id: "positions-general-fund-by-agency",
      measure: "positions",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS_KEY.fte,
      precision: 0.001,
      title: fteTitle,
    },
    fte.lines.flatMap((r) => {
      const v = amount(r, JCCR_REVISED_FTE);
      return v === null ? [] : [line(r.label, v, jCite(r.page, fteTitle, r.label, fteCol))];
    }),
    {
      amount: value(fte.total.figures[JCCR_REVISED_FTE]) ?? 0,
      receipt: jCite(fte.total.page, fteTitle, fte.total.label, fteCol),
    },
  );
  tables.push(positions);
  totals.push(totalOf(positions, BASIS.fte));

  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: `${a.name} (${a.law}, ${a.bill}), as enacted`,
    role: "biennium_year",
    columnLabel,
    totals,
    tables,
    notes: [
      `Spending is read from Section 2.1 of the ${a.name} (${a.law}): each agency's General Fund requirements (all sources budgeted in its General Fund codes) and net appropriation, the act's column for fiscal year ${fy}. Revenue and positions are read from the act's Joint Conference Committee Report, which the act makes part of itself.`,
      "The all-funds figure is the General Fund budget's total requirements, not every State fund: the Highway Fund and Highway Trust Fund, which the act appropriates in Part III, and agencies' special revenue, enterprise and internal service funds are outside it.",
      'Agency names follow S.L. 2023-134\'s names where another act or table prints the same agency another way (for example "Public Instruction" and "Department of Public Instruction"); the printed label is kept with each line.',
      ...notes,
    ],
  };
}

// ---- events ----

const billCite = (doc: DocumentSpec, quote: string) => ({
  doc: doc.id,
  page: null,
  pageLabel: "bill information page, History table",
  table: "History",
  row: null,
  column: null,
  quote,
});

function proposalEvent(ctx: PlaceContext, rec: RecSpec, label: string): BudgetEvent {
  const r = rec.released;
  return quotedEvent(ctx, {
    kind: "proposed_released",
    date: r.date,
    label,
    status: "held",
    receipt: {
      doc: r.doc.id,
      page: r.page,
      pageLabel: r.page === null ? "press release" : folioOf(rec.folios, r.page),
      table: r.page === null ? "Press release" : "Governor's letter of transmittal",
      row: null,
      column: null,
      quote: r.quote,
    },
  });
}

function effectiveEvent(ctx: PlaceContext, a: ActSpec): BudgetEvent {
  return quotedEvent(ctx, {
    kind: "fiscal_year_start",
    date: a.effective.date,
    label: a.effective.label,
    status: "held",
    receipt: {
      doc: a.doc.id,
      page: a.effective.page,
      pageLabel: `${a.law}, page ${a.effective.page}`,
      table: "Effective Date",
      row: null,
      column: null,
      quote: a.effective.quote,
    },
  });
}

const billEvent = (
  ctx: PlaceContext,
  doc: DocumentSpec,
  kind: BudgetEvent["kind"],
  date: string,
  label: string,
  quote: string,
): BudgetEvent =>
  quotedEvent(ctx, { kind, date, label, status: "held", receipt: billCite(doc, quote) });

// ---- cycles ----

const COMMON_CYCLE_NOTES = [
  "Each fiscal year of the biennium is its own snapshot, read from its own column; the two years are never added together.",
  "General Fund figures are the State's own General Fund money (net appropriation). The all-funds figure for adopted budgets is the General Fund budget's total requirements, which add the federal funds and other receipts budgeted in the same agencies' General Fund codes; the Highway Fund, Highway Trust Fund and other State funds are outside it.",
];

function cycle2021(ctx: PlaceContext): CycleDraft {
  const a = ACTS.a2021;
  const parsed = actGeneralFund(pagesOf(ctx, a.doc.id, a.pages));
  const rec = RECS.r2021;
  const [y1, y2] = rec.years as [RecYear, RecYear];
  return {
    cycle: "fy2022-2023",
    cycleLabel: "Fiscal years 2022 and 2023 (July 1, 2021 to June 30, 2023)",
    cadence: "biennial",
    events: [
      proposalEvent(
        ctx,
        rec,
        "Governor Cooper transmits his recommended budget for 2021-23 to the General Assembly",
      ),
      billEvent(
        ctx,
        BILL_2021,
        "hearing",
        "2021-06-25",
        "The Senate passes its budget (S.B. 105) on third reading",
        "Date: 6/25/2021 Chamber: Senate Action: Passed 3rd Reading",
      ),
      billEvent(
        ctx,
        BILL_2021,
        "hearing",
        "2021-08-12",
        "The House passes its version of S.B. 105 on third reading",
        "Date: 8/12/2021 Chamber: House Action: Passed 3rd Reading",
      ),
      billEvent(
        ctx,
        BILL_2021,
        "adopted",
        "2021-11-17",
        "The Senate adopts the conference report on S.B. 105",
        "Date: 11/17/2021 Chamber: Senate Action: Conf Report Adopted 3rd",
      ),
      billEvent(
        ctx,
        BILL_2021,
        "adopted",
        "2021-11-18",
        "The House adopts the conference report on S.B. 105 (final passage)",
        "Date: 11/18/2021 Chamber: House Action: Conf Report Adopted 3rd",
      ),
      billEvent(
        ctx,
        BILL_2021,
        "adopted",
        "2021-11-18",
        "The Governor signs S.B. 105, the Current Operations Appropriations Act of 2021 (S.L. 2021-180)",
        "Date: 11/18/2021 Chamber: Action: Signed by Gov. 11/18/2021",
      ),
      effectiveEvent(ctx, a),
    ],
    snapshots: [
      proposedSnapshot(ctx, rec, y1, "fy2022-proposed"),
      adoptedSnapshot(ctx, a, parsed, JCCRS.j2021, 2022, [
        "Revenue for 2021-23 is the consensus forecast by source as the conference report's availability statement prints it, before the act's revenue changes (which the statement lists separately); the report has no summary of revenue by source after the changes.",
      ]),
      proposedSnapshot(ctx, rec, y2, "fy2023-proposed"),
      adoptedSnapshot(ctx, a, parsed, JCCRS.j2021, 2023, [
        "Revenue for 2021-23 is the consensus forecast by source as the conference report's availability statement prints it, before the act's revenue changes (which the statement lists separately); the report has no summary of revenue by source after the changes.",
        "The Current Operations Appropriations Act of 2022 (S.L. 2022-74) later revised fiscal year 2023's appropriations; those changes amend the adopted budget and are not recorded here.",
      ]),
    ],
    notes: [
      ...COMMON_CYCLE_NOTES,
      "The act became law on November 18, 2021, after fiscal year 2022 began on July 1, 2021; the act is effective from July 1, 2021 (Section 43.8).",
      "The Governor's recommended adjustments for 2022-23 (2022) are not recorded: the adopted fiscal 2023 budget is the 2021 act's, and the 2022 act's revisions of it are not recorded either.",
    ],
  };
}

function cycle2023(ctx: PlaceContext): CycleDraft {
  const a = ACTS.a2023;
  const parsed = actGeneralFund(pagesOf(ctx, a.doc.id, a.pages));
  const rec = RECS.r2023;
  const [y1, y2] = rec.years as [RecYear, RecYear];
  return {
    cycle: "fy2024-2025",
    cycleLabel: "Fiscal years 2024 and 2025 (July 1, 2023 to June 30, 2025)",
    cadence: "biennial",
    events: [
      proposalEvent(ctx, rec, "Governor Cooper releases his recommended budget for 2023-25"),
      billEvent(
        ctx,
        BILL_2023,
        "hearing",
        "2023-04-06",
        "The House passes its budget (H.B. 259) on third reading",
        "Date: 4/6/2023 Chamber: House Action: Passed 3rd Reading",
      ),
      billEvent(
        ctx,
        BILL_2023,
        "hearing",
        "2023-05-18",
        "The Senate passes its version of H.B. 259 on third reading",
        "Date: 5/18/2023 Chamber: Senate Action: Passed 3rd Reading",
      ),
      billEvent(
        ctx,
        BILL_2023,
        "adopted",
        "2023-09-22",
        "The House adopts the conference report on H.B. 259",
        "Date: 9/22/2023 Chamber: House Action: Conf Report Adopted 3rd",
      ),
      billEvent(
        ctx,
        BILL_2023,
        "adopted",
        "2023-09-22",
        "The Senate adopts the conference report on H.B. 259 (final passage)",
        "Date: 9/22/2023 Chamber: Senate Action: Conf Report Adopted 3rd",
      ),
      billEvent(
        ctx,
        BILL_2023,
        "adopted",
        "2023-10-03",
        "H.B. 259 becomes law without the Governor's signature (S.L. 2023-134)",
        "Date: 10/3/2023 Chamber: House Action: Became Law W/o Signature",
      ),
      effectiveEvent(ctx, a),
    ],
    snapshots: [
      proposedSnapshot(ctx, rec, y1, "fy2024-proposed"),
      adoptedSnapshot(ctx, a, parsed, JCCRS.j2023, 2024, []),
      proposedSnapshot(ctx, rec, y2, "fy2025-proposed"),
      adoptedSnapshot(ctx, a, parsed, JCCRS.j2023, 2025, [
        "Acts of 2024 (among them S.L. 2024-39 and S.L. 2024-40, which adjusted the 2023 act, and the Disaster Recovery Acts) later changed fiscal year 2025's appropriations; those changes amend the adopted budget and are not recorded here.",
      ]),
    ],
    notes: [
      ...COMMON_CYCLE_NOTES,
      "The act became law without the Governor's signature on October 3, 2023, after fiscal year 2024 began on July 1, 2023; the act is effective from July 1, 2023 (Section 43.8).",
      "The Governor's recommended adjustments for 2024-25 (2024) are not recorded: the adopted fiscal 2025 budget is the 2023 act's, and the 2024 acts' changes to it are not recorded either.",
    ],
  };
}

function cycle2025(ctx: PlaceContext): CycleDraft {
  const a = ACTS.a2026;
  const parsed = actGeneralFund(pagesOf(ctx, a.doc.id, a.pages));
  if (parsed.years.length !== 1 || parsed.years[0] !== "FY 2026-2027")
    throw new Error(
      `${a.law}: expected one column, FY 2026-2027, found ${parsed.years.join(", ")}`,
    );
  const [y1, y2] = RECS.r2025.years as [RecYear, RecYear];
  const [april] = RECS.r2026.years as [RecYear];
  return {
    cycle: "fy2026-2027",
    cycleLabel: "Fiscal years 2026 and 2027 (July 1, 2025 to June 30, 2027)",
    cadence: "biennial",
    events: [
      proposalEvent(ctx, RECS.r2025, "Governor Stein announces his recommended budget for 2025-27"),
      proposalEvent(
        ctx,
        RECS.r2026,
        "Governor Stein announces his recommended budget for fiscal year 2026-27",
      ),
      billEvent(
        ctx,
        BILL_2025,
        "hearing",
        "2026-06-30",
        "The conference committee reports its budget (S.B. 257) to both chambers",
        "Date: 6/30/2026 Chamber: Senate Action: Conf Com Reported",
      ),
      billEvent(
        ctx,
        BILL_2025,
        "adopted",
        "2026-07-02",
        "The Senate adopts the conference report on S.B. 257",
        "Date: 7/2/2026 Chamber: Senate Action: Conf Report Adopted 3rd",
      ),
      billEvent(
        ctx,
        BILL_2025,
        "adopted",
        "2026-07-02",
        "The House adopts the conference report on S.B. 257 (final passage)",
        "Date: 7/2/2026 Chamber: House Action: Conf Report Adopted 3rd",
      ),
      billEvent(
        ctx,
        BILL_2025,
        "adopted",
        "2026-07-07",
        "The Governor signs S.B. 257, the Current Operations Appropriations Act of 2026 (S.L. 2026-41)",
        "Date: 7/7/2026 Chamber: Action: Signed by Gov. 7/7/2026",
      ),
      effectiveEvent(ctx, a),
    ],
    snapshots: [
      proposedSnapshot(ctx, RECS.r2025, y1, "fy2026-proposed"),
      proposedSnapshot(ctx, RECS.r2025, y2, "fy2027-proposed"),
      proposedSnapshot(ctx, RECS.r2026, april, "fy2027-proposed-april-2026"),
      adoptedSnapshot(ctx, a, parsed, JCCRS.j2026, 2027, [
        "The act appropriates fiscal year 2027 only (Section 2.1 prints one column, FY 2026-2027); the conference report's starting column for the year is the enacted budget carried from earlier acts.",
      ]),
    ],
    notes: [
      ...COMMON_CYCLE_NOTES,
      "No Current Operations Appropriations Act became law for fiscal year 2026, so that year has the Governor's proposal only. S.B. 257 passed the Senate on April 17, 2025 and the House, in its own version, on May 22, 2025; the chambers did not agree on a budget in 2025, and the conference report was adopted in July 2026 (bill information page). Fiscal 2026 ran on separate 2025 acts, among them the continuing budget operations acts (S.L. 2025-97 is Part IV), which are not recorded.",
      "Two proposals are recorded for fiscal year 2027: the Governor's 2025-27 recommendation (March 2025) and his recommended budget for fiscal year 2026-27 (April 2026). The April 2026 book's column for fiscal year 2026, a recommendation for the year then under way, is not recorded.",
      "The 2025 chamber votes are not recorded as dated steps: the timeline runs proposal, legislative steps and adoption in order, and the April 2026 proposal came after them.",
    ],
  };
}

export const NORTH_CAROLINA: PlaceBudgetSpec = {
  placeId: "37",
  placeName: "North Carolina",
  fiscalYearStartMonth: 7,
  documents: [
    REC_2021,
    REC_2023,
    REC_2025,
    REC_2026,
    ACT_2021,
    ACT_2023,
    ACT_2026,
    JCCR_2021,
    JCCR_2023,
    JCCR_2026,
    BILL_2021,
    BILL_2023,
    BILL_2025,
    PR_2023,
    PR_2025,
    PR_2026,
  ],
  cycles: (ctx) => [cycle2021(ctx), cycle2023(ctx), cycle2025(ctx)],
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were set in 2023; Census counts what was spent in fiscal 2024.",
          "The budget figure is the General Fund budget's total requirements (General Fund money plus the federal funds and other receipts budgeted in General Fund codes). The Highway Fund ($2,966,600,000 for fiscal 2024, Section 3.1 of S.L. 2023-134) and the Highway Trust Fund ($2,309,034,972, Section 3.3) are outside it; Census counts the highway spending they pay for.",
          "Agencies' special revenue, enterprise and other non-General Fund budget codes are outside the budget figure, as are the University of North Carolina's institutional trust funds; Census counts the State's spending from them, including the universities' own spending.",
          "Capital: money the act reserves to the State Capital and Infrastructure Fund and other reserves (Section 2.2) is outside Section 2.1's requirements; Census counts the capital spending.",
          "Other appropriation acts, such as the American Rescue Plan Act State Fiscal Recovery Fund appropriations of earlier sessions and disaster recovery acts, are outside the budget figure; Census counts the spending.",
          "Receipts transferred between General Fund budget codes can be budgeted in both; Census counts each dollar once. Insurance trust spending (retirement, unemployment) is outside Census general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
