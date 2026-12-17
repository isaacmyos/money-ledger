// New Mexico: purchase-order lines from SHARE, the state's accounting system, as published in the
// Sunshine Portal's bulk downloads (https://ssp.nm.gov/data-download, run by the Department of
// Information Technology with the Department of Finance and Administration).
//
// Field meanings, checked against the values (FY2022-FY2026 files, 2026-12-12):
// - `Agency` is the ordering and paying agency's name as SHARE abbreviates it ("Enrgy, Minrls &
//   Ntrl Rsrcs Dpt"); 118 agencies in every year's file.
// - `Vendor` is the payee's name, `Vendor Id` its SHARE supplier number. No entity type is recorded,
//   and people appear under their own names ("LAST, FIRST M" or "FIRST LAST").
// - One row is one purchase-order line: `PO #` repeats for each line of an order, and identical
//   rows are separate lines (970 groups in FY2025, e.g. repeated $750,000 FEMA debris lines).
// - `PO Amount` is what the line ordered, `Expended` what has been paid against it so far, and
//   `Balance` the rest (PO Amount - Expended, carried with floating-point noise). We sum `Expended`:
//   it is the payment side, and the only one a checkbook should count.
// - `PO Date` lies inside the file's fiscal year (July to June) in every row: the file year is the
//   budget year of the order. Payment dates are not published, so there are no months.
// - Negative `Expended` amounts (10-44 lines a year, under $0.5 million) are credits and discounts
//   ("15% Discount", "Amazon Credit") and are kept as recorded.
// - There is no account, object or commodity code in the export, so what was bought cannot be
//   mapped to the shared categories from the state's own codes.
// - The all-branches file is, row for row, the Executive, Judicial and Legislative branch files
//   together (checked for FY2025); the branch files give the independent source total.
import { nameKey } from "../../../shared/names.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";

export const NM = {
  st: "nm",
  fips: "35",
  postal: "NM",
  name: "New Mexico",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/35",
  portalUrl: "https://ssp.nm.gov/purchases",
  downloadPage: "https://ssp.nm.gov/data-download",
  /** The first fiscal year the portal publishes purchase-order lines for. */
  firstYear: 2022,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026). FY2027 is in progress. */
  lastYear: 2026,
  topPayees: 100,
  terms:
    "Public record of the State of New Mexico, published on the Sunshine Portal under the Sunshine Portal Transparency Act (NMSA 1978, 10-16D-1 et seq.)",
} as const;

export const NM_BRANCHES = ["executive", "judicial", "legislative"] as const;
export type NmBranch = (typeof NM_BRANCHES)[number];

/**
 * The bulk files the data-download page linked on 2026-12-12 (data as of October 31, 2026, files
 * dated December 2, 2026). The portal's links `/api/export/purchases?year=<fy>` (and
 * `&branch=<Branch>`) redirect to these files; their names carry a content hash, so a refreshed
 * export has a new name and this list must be updated with it.
 */
export const NM_PURCHASE_FILES: Readonly<Record<number, Record<"all" | NmBranch, string>>> = {
  2022: {
    all: "ssp_purchases_2022_all_0228215e92f1.csv",
    executive: "ssp_purchases_2022_executive_68ceca1ca1de.csv",
    judicial: "ssp_purchases_2022_judicial_06e857476e77.csv",
    legislative: "ssp_purchases_2022_legislative_030f65750bfb.csv",
  },
  2023: {
    all: "ssp_purchases_2023_all_db986387989e.csv",
    executive: "ssp_purchases_2023_executive_fe0654c6fef7.csv",
    judicial: "ssp_purchases_2023_judicial_1377bdc63480.csv",
    legislative: "ssp_purchases_2023_legislative_dd970933f399.csv",
  },
  2024: {
    all: "ssp_purchases_2024_all_fb89a2a2dddd.csv",
    executive: "ssp_purchases_2024_executive_8bc86c6dd917.csv",
    judicial: "ssp_purchases_2024_judicial_78b97f4b870a.csv",
    legislative: "ssp_purchases_2024_legislative_6127c4b95cc4.csv",
  },
  2025: {
    all: "ssp_purchases_2025_all_da60044d2287.csv",
    executive: "ssp_purchases_2025_executive_00ef4b4e2e98.csv",
    judicial: "ssp_purchases_2025_judicial_ed646b199505.csv",
    legislative: "ssp_purchases_2025_legislative_23c909e0f3a2.csv",
  },
  2026: {
    all: "ssp_purchases_2026_all_a1a618b8cb6b.csv",
    executive: "ssp_purchases_2026_executive_9d5f36952ee8.csv",
    judicial: "ssp_purchases_2026_judicial_a0ab5c7370b2.csv",
    legislative: "ssp_purchases_2026_legislative_ae9ffd3382be.csv",
  },
};

export const nmFileUrl = (file: string): string => `https://ssp.nm.gov/documents/bulk/${file}`;
export const nmYearDir = (fy: number): string => `${NM.rawDir}/fy${fy}`;

/** Column names in the purchase files. */
export const NM_FIELDS = {
  po: "PO #",
  vendor: "Vendor",
  vendorId: "Vendor Id",
  agency: "Agency",
  poDate: "PO Date",
  poAmount: "PO Amount",
  expended: "Expended",
} as const;

/** Years before the first published one, back to FY2015, and why each is missing. */
export const NM_MISSING_YEARS: { fiscalYear: number; reason: string }[] = Array.from(
  { length: NM.firstYear - 2015 },
  (_, i) => ({
    fiscalYear: 2015 + i,
    reason:
      "The Sunshine Portal publishes purchase-order lines (with amounts paid) only from FY2022; for FY2010-FY2021 it shows only the amounts ordered, by branch, agency and vendor, in its web pages, and its data-download page says purchase exports are unavailable for those years.",
  }),
);

/**
 * FY2025 Annual Comprehensive Financial Report (State of New Mexico, audit report dated
 * March 2026), statistical section, Schedule A-4 "Changes in Fund Balances - Governmental Funds,
 * Last Ten Fiscal Years", row "Total Expenditures", in thousands (modified accrual basis).
 */
export const NM_ACFR = {
  url: "https://www.nmdfa.state.nm.us/wp-content/uploads/2026/04/FINAL-341-A-State-of-New-Mexico-FY-2025-FS-1.pdf",
  path: "data/raw/checkbooks/35/acfr/nm-acfr-fy2025.pdf",
  printedPage: 309,
  pdfPage: 323,
} as const;

export const NM_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2021: 20_047_926,
  2022: 21_555_494,
  2023: 24_316_972,
  2024: 26_812_468,
  2025: 26_648_534,
};

/** Acronyms kept uppercase in readable agency names. */
export const NM_ACRONYMS: ReadonlySet<string> = new Set(["DAS", "EXPO"]);

/** Readable names for SHARE's abbreviated agency labels; others go through readableAgencyName. */
export const NM_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Admnstrtive Offc of the Courts": "Administrative Office of the Courts",
  "Admnstrtve Office of DAs": "Administrative Office of the District Attorneys",
  "Aging & Long-Term Services Dpt": "Aging and Long-Term Services Department",
  "Children, Youth & Families Dpt": "Children, Youth and Families Department",
  "Com for Deaf & Hard of Hearing": "Commission for Deaf and Hard of Hearing",
  "Com for Deaf/Hard of Hearing": "Commission for Deaf and Hard of Hearing",
  "Comm on the Status of Women": "Commission on the Status of Women",
  "Crime Victims Reparation Comm": "Crime Victims Reparation Commission",
  "Department of Finance & Admnst": "Department of Finance and Administration",
  "Department of Game & Fish": "Department of Game and Fish",
  "Department of Veteran Services": "Department of Veterans Services",
  "Dept of  Workforce Solutions": "Department of Workforce Solutions",
  "Dept of Workforce Solutions": "Department of Workforce Solutions",
  "Dept of Information Technology": "Department of Information Technology",
  "Dept of Vocational Rehab.": "Division of Vocational Rehabilitation",
  "Division of Vocational Rehab": "Division of Vocational Rehabilitation",
  "Dev Disabilities Council": "Developmental Disabilities Council",
  "District Attorney 10th Distrct": "District Attorney, 10th District",
  "District Attorney 11th Dst I": "District Attorney, 11th District Division I",
  "District Attorney 11th Dst II": "District Attorney, 11th District Division II",
  "District Attorney 12th Distrct": "District Attorney, 12th District",
  "District Attorney 13th Distrct": "District Attorney, 13th District",
  "District Attorney 1st District": "District Attorney, 1st District",
  "District Attorney 2nd District": "District Attorney, 2nd District",
  "District Attorney 3rd District": "District Attorney, 3rd District",
  "District Attorney 4th District": "District Attorney, 4th District",
  "District Attorney 5th District": "District Attorney, 5th District",
  "District Attorney 6th District": "District Attorney, 6th District",
  "District Attorney 7th District": "District Attorney, 7th District",
  "District Attorney 8th District": "District Attorney, 8th District",
  "District Attorney 9th District": "District Attorney, 9th District",
  "EXPO New Mexico": "EXPO New Mexico",
  "Economic Developmnt Department": "Economic Development Department",
  "Enrgy, Minrls & Ntrl Rsrcs Dpt": "Energy, Minerals and Natural Resources Department",
  "Governor's Comm. on Disability": "Governor's Commission on Disability",
  "Homeland Security & Emgncy Mgt": "Department of Homeland Security and Emergency Management",
  "Inter Tribal Ceremonial Office": "Inter-Tribal Ceremonial Office",
  "Legislatve Ed. Study Committee": "Legislative Education Study Committee",
  "Martin Luther King Jr Com": "Martin Luther King, Jr. Commission",
  "NM Compilation Commission": "New Mexico Compilation Commission",
  "NM Education Trust Board": "New Mexico Education Trust Board",
  "NM Sentencing Commission": "New Mexico Sentencing Commission",
  "New Mexico Corrections Dept": "Corrections Department",
  "Ofc of Family Rep and Advocacy": "Office of Family Representation and Advocacy",
  "Ofc of the Lieutenant Governor": "Office of the Lieutenant Governor",
  "Ofc of the State Engineer": "Office of the State Engineer",
  "Office of African Amer Affairs": "Office of African American Affairs",
  "Office of Natural Resc Trustee": "Office of the Natural Resources Trustee",
  "Prof Engneers & Lnd Srvyrs Brd": "Board of Licensure for Professional Engineers and Surveyors",
  "Public Empl Labor Relations Bd": "Public Employee Labor Relations Board",
  "Public Employee Retiremnt Asso": "Public Employees Retirement Association",
  "Public School Insurance Auth": "Public School Insurance Authority",
  "Public Schools Facility Auth": "Public School Facilities Authority",
  "Regulation & Licensing Dept": "Regulation and Licensing Department",
  "SpacePort Authority": "Spaceport Authority",
  "Taxation & Revenue Department": "Taxation and Revenue Department",
  "Workers Compensation Admin": "Workers' Compensation Administration",
};

/**
 * Payees whose names carry no legal form or institutional word, reviewed by hand with
 * `run.ts --review` (2026-12-12): each is a company, nonprofit or public body, never a person.
 * nameKey form.
 */
const KNOWN_ORGANIZATIONS: readonly string[] = [
  "SYNCRONYS", // the state's health information exchange (Health Care Authority contracts)
  "WORK QUEST", // batch printing and mailing, rest area maintenance (HCA, Department of Transportation)
  "WORKFORCE CONNECTION OF CENTRAL NM", // the central area workforce board (Workforce Solutions)
];

/** Public bodies whose names carry no governmental word. nameKey form. */
const KNOWN_GOVERNMENTS: readonly string[] = [
  "MISSION ACHIEVEMENT & SUCCESS CHARTER", // a state-chartered public school (State Equalization Guarantee)
];

export const NM_PRIVACY: PrivacyConfig = {
  // The export never withholds a name and has no bulk lines without a payee (checked FY2022-FY2026).
  redactedLabels: [],
  bulkLabels: [],
  // No entity type is published.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
  // SHARE pads some names with doubled spaces ("NATL CONF  OF COMMISSIONERS").
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};
