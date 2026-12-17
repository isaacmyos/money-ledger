// Minnesota: Minnesota Management and Budget's Open Checkbook (State Payments), through the
// Minnesota Money Ledger site's published summaries of it.
//
// Why not MMB directly: the checkbook is an Oracle BI dashboard (transparency.systems.state.mn.us)
// behind bot protection, with exports one view at a time and no bulk file or API (our transparency
// evidence, data/transparency/27.json criterion 2, says the same). We do not get around that.
// The Minnesota site exported the checkbook on 2026-12-02 and publishes the results; its files at
// https://minnesota-money-ledger.vercel.app/ are byte-identical to the repository's public/ folder,
// so this pipeline reads them from there, records their sha256, and cites MMB as the original.
import type { CheckbookCategory } from "../../../schema/checkbook.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const MN = {
  st: "mn",
  fips: "27",
  postal: "MN",
  name: "Minnesota",
  fiscalYearStartMonth: 7,
  siteBase: "https://minnesota-money-ledger.vercel.app",
  /** The page whose embedded data object holds totals, agencies and categories by year. */
  pageFile: "index.html",
  /** Every payee paid $5,000 or more in a year, FY2019 to FY2026, whole dollars. */
  payeesFile: "payees-all.json",
  /** Every agency-to-payee total for FY2026, whole dollars. */
  agencyPayeesFile: "agency-payees-2026.json",
  checkbookUrl:
    "https://transparency.systems.state.mn.us/analytics/TransPortalPublicEntry?Dashboard&PortalPath=%2Fshared%2FCitizens%20Portal%2F_portal%2FPayments",
  /** When the Minnesota site exported the checkbook (its data object's "asof"). */
  exported: "2026-12-02",
  firstYear: 2015,
  /** FY2026 ended June 30, 2026; FY2027 is in progress and left out. */
  lastYear: 2026,
  firstCategoryYear: 2019,
  firstPayeeYear: 2019,
  topPayees: 100,
  /** The site publishes totals, agencies and categories in millions with one decimal. */
  precision: 100_000,
} as const;

/** The Minnesota site's spending categories, built from MMB expense types, and ours. */
export const MN_CATEGORY_MAP: Readonly<Record<string, CheckbookCategory>> = {
  "Medical care for people on Medical Assistance": "medical_care",
  "Aid to school districts": "aid_to_schools",
  "Pension checks to retirees": "pensions",
  "Aid to counties, cities & other local govts": "aid_to_local_governments",
  "Other aid paid to individuals": "aid_to_individuals",
  "Debt payments & loans": "debt_payments",
  "Contractors, IT & consultants": "contractors_and_it",
  "Insurance & medical claims": "insurance_and_claims",
  "Grants to nonprofits": "grants_to_organizations",
  "Roads, bridges & buildings": "construction",
  "Colleges & universities": "higher_education",
  "Running agencies (rent, supplies, travel, etc.)": "agency_operations",
};

export const MN_PRIVACY: PrivacyConfig = {
  // MMB masks payees whose identity is not public data; its FAQ also calls them "Confidential".
  // The Minnesota site (commit 4acc9af, 2026-12-12) folds payees that read as private individuals
  // into one row per list, "Payments to individuals (names not shown)": already an aggregate of
  // people, so it counts with them and is never listed as an organization.
  redactedLabels: [
    "Masked to protect Not Public Data",
    "Confidential",
    "Payments to individuals (names not shown)",
  ],
  // Lines MMB records without a payee: agency payment systems, Medicaid claims (MMIS) and pension
  // benefit runs (PERA, MSRS, TRA), each sent as one line instead of by payee.
  bulkLabels: [
    "Payments from Agency Sub-systems",
    "MMIS PAYMENTS",
    "PERA PAYMENTS",
    "PERA PAYMENTS - FOREIGN ADDRESS",
    "MSRS PAYMENTS",
    "TRA PAYMENTS",
    "121 BENEFITS DEBIT CARD PAYMENTS",
    "EXPENDITURE CORRECTION VENDOR",
  ],
  // MMB pads payee names to 30 characters and appends a one-letter remit-address code
  // ("MINN UNIV OF MPLS            C"); the code is not part of the name.
  cleanName: (raw) => (raw.length === 30 && / [A-Z0-9]$/.test(raw) ? raw.slice(0, -2) : raw).trim(),
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed by hand (2026-12-12): every payee that would rank in a year's top 100 but carries no
  // legal form or institutional word in its name. Each is a health plan, company, nonprofit or
  // school, never a person. `npx tsx pipeline/checkbooks/mn/run.ts --review` lists new ones.
  knownOrganizations: new Set(
    [
      "BLUE PLUS",
      "U CARE MINN",
      "BLUE CROSS BLUE SHIELD",
      "INNOVO BENEFITS ADMINISTRATION &",
      "FEEDING OUR FUTURE",
      "PREFERRED ONE ADMINISTRATIVE",
      "MINN TRANSITIONS CHARTER",
      "EVANGELICAL LUTHERAN GOOD",
      "STRATACOR",
      "CHILD CARE AWARE OF MINNESOTA",
      "CENTRAL SPECIALTIES",
    ].map(nameKey),
  ),
  // A state account: Minnesota, Department of Employment and Economic Development.
  knownGovernments: new Set(["MN ST LBA DEED UCF"].map(nameKey)),
};

/** Acronyms kept uppercase in agency names. */
export const MN_ACRONYMS = new Set([
  "MMB",
  "MN",
  "MNIT",
  "POST",
  "LCC",
  "MNSCU",
  "IT",
  "PERA",
  "MSRS",
]);

/** Readable names for agency labels the general rules would get wrong. */
export const MN_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "Mn Management & Budget": "Minnesota Management and Budget",
  "Mmb Debt Service": "MMB Debt Service",
  "Mmb Non-operating": "MMB Non-operating",
  "MN.IT Services": "MNIT Services",
  "MN St Colleges & Universities": "Minnesota State Colleges and Universities",
  "MN State Retirement System": "Minnesota State Retirement System",
  "Public Employees Retire Assoc": "Public Employees Retirement Association",
  "Teachers Retirement Assoc": "Teachers Retirement Association",
  "Employ & Econ Development Dept": "Department of Employment and Economic Development",
  "Children Youth & Families Dept": "Department of Children, Youth, and Families",
  "Revenue Intergovt Payments": "Revenue Department, Intergovernmental Payments",
  "Iron Range Resources & Rehab": "Iron Range Resources and Rehabilitation",
  "Water & Soil Resources Board": "Board of Water and Soil Resources",
  "Peace Officer Board (POST)": "Peace Officer Standards and Training Board (POST)",
  "LCC-Leg Coordinating Comm": "Legislative Coordinating Commission",
  "Office of Emergency Med Svc": "Emergency Medical Services Regulatory Board",
  "Climate Innovn Finance Authrty": "Minnesota Climate Innovation Finance Authority",
  "Campaign Fin & Public Discl Bd": "Campaign Finance and Public Disclosure Board",
  "Perpich Ctr For Arts Education": "Perpich Center for Arts Education",
  "Agriculture Utilization Resrch": "Agricultural Utilization Research Institute",
};

/** "Transportation Dept" → "Department of Transportation"; "Mn ..." → "Minnesota ...". */
export function mnAgencyLabel(raw: string): string {
  return raw
    .trim()
    .replace(/^Mn /, "Minnesota ")
    .replace(/^(.+) (Dept|Department)$/, "Department of $1");
}
