// South Dakota: the Bureau of Finance and Management's (BFM) checkbook-level detail files, linked
// from Open SD's Vendor Payments page (https://open.sd.gov/vendor.aspx) as "Current Year",
// "Prior Year 1" and "Prior Year 2".
//
// Field meanings, checked against the values (files dated 2026-12-12):
// - Columns: agency, document_date, document_number, vendor_name, vendor_number,
//   vendor_group_number, ap_payment_date, voucher_number, amt. No account, object or expense code.
// - `agency` is the paying agency's code from the state's chart of accounts ("11", "012", "320").
//   Open SD's code list (https://open.sd.gov/info_agencies.htm) names most of them; three-digit
//   codes are units of the two-digit department they start with (010-014 under 01 Executive
//   Management, 281 and 288 under 28 Legislature, 321 under 32 State Treasurer). Codes 028, 032 and
//   320 are not on the list: their totals sit inside Revenue, Agriculture and Natural Resources and
//   the State Treasurer in the Open Checkbook app's FY2026 department totals.
// - `ap_payment_date` is the accounts payable payment date (YYYYMMDD). Every row of a file falls in
//   one July-June fiscal year: Prior Year 2 is FY2025, Prior Year 1 FY2026, Current Year FY2027 so far.
//   `document_date` is the invoice date and can be years earlier (an invoice of 2004 paid in FY2025).
// - `vendor_name` is the payee as registered (cut at 30 characters); people appear as
//   "LAST, FIRST M". `vendor_number` is BFM's vendor id and `vendor_group_number` a two-character
//   code for one of a vendor's addresses or bank accounts. No payee type is recorded, no name is
//   withheld, and every row has a payee.
// - One row is one invoice paid by one agency on a voucher: an invoice charged to several agencies
//   appears once per agency (a utility bill on voucher 501846 for 15 agencies).
// - `amt` is dollars and cents. Negative amounts (about 1,100 rows a year, $1.1-1.4 million) are
//   credits within the year and are kept as recorded. There are no canceled or voided markers.
// - The page says the amounts are 82.5% of all contract and non-contract expenditures and lists
//   the quasi-governmental agencies excluded because they keep their own financial systems.
import { nameKey } from "../../../shared/names.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";

export const SD = {
  st: "sd",
  fips: "46",
  postal: "SD",
  name: "South Dakota",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/46",
  page: "https://open.sd.gov/vendor.aspx",
  agencyCodesPage: "https://open.sd.gov/info_agencies.htm",
  /** The first fiscal year published as checkbook-level detail (Prior Year 2 on 2026-12-12). */
  firstYear: 2025,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  topPayees: 100,
  terms:
    "Public record of the State of South Dakota, published by the Bureau of Finance and Management on Open SD, the state transparency website; no license is stated.",
} as const;

/**
 * The detail file holding each fiscal year on 2026-12-12. The file names are relative ("Prior
 * Year 1"), so they move to the next fiscal year each July; fetch.ts refuses a file whose payment
 * dates fall outside the year listed here, and this table must then be updated.
 */
export const SD_DETAIL_FILES: Readonly<Record<number, string>> = {
  2025: "CheckbookDetailPriorYear2.csv",
  2026: "CheckbookDetailPriorYear1.csv",
};

export const sdFileUrl = (file: string): string => `https://bfm.sd.gov/ledger/${file}`;
export const sdYearDir = (fy: number): string => `${SD.rawDir}/fy${fy}`;

/** Column names in the detail files. */
export const SD_FIELDS = {
  agency: "agency",
  documentDate: "document_date",
  vendorName: "vendor_name",
  vendorNumber: "vendor_number",
  paymentDate: "ap_payment_date",
  voucher: "voucher_number",
  amount: "amt",
} as const;

export const SD_HEADER = [
  "agency",
  "document_date",
  "document_number",
  "vendor_name",
  "vendor_number",
  "vendor_group_number",
  "ap_payment_date",
  "voucher_number",
  "amt",
] as const;

/** Years before the first published one, back to FY2015, and why each is missing. */
export const SD_MISSING_YEARS: { fiscalYear: number; reason: string }[] = Array.from(
  { length: SD.firstYear - 2015 },
  (_, i) => ({
    fiscalYear: 2015 + i,
    reason:
      "Open SD publishes checkbook-level detail only for the current fiscal year and the two before it (FY2025-FY2027 on 2026-12-12), and the interactive Open Checkbook only FY2026 and FY2027; earlier years are not published as payment records. (Open SD's vendor pages list one vendor's invoices at a time, which is not a source for a whole year.)",
  }),
);

/**
 * Readable names for the agency codes. From Open SD's list of agency codes
 * (https://open.sd.gov/info_agencies.htm), with the department named in full; the list's
 * "Administration", "Information and Telecommunications" and "Labor" are given the names the
 * Open Checkbook app and the glossary use now (BHRA Administration, Bureau of Information and
 * Technology, Labor and Regulation). Codes 028, 032 and 320 are not on the list: see the notes.
 */
export const SD_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "010": "Governor's Office",
  "011": "Bureau of Finance and Management",
  "012": "Bureau of Human Resources and Administration",
  "013": "Bureau of Information and Technology",
  "014": "Bureau of Human Resources",
  "02": "Department of Revenue",
  "028": "Department of Revenue (agency code 028)",
  "03": "Department of Agriculture and Natural Resources",
  "032": "Department of Agriculture and Natural Resources (agency code 032)",
  "04": "Department of Tourism",
  "06": "Department of Game, Fish and Parks",
  "07": "Department of Tribal Relations",
  "08": "Department of Social Services",
  "09": "Department of Health",
  "10": "Department of Labor and Regulation",
  "11": "Department of Transportation",
  "12": "Department of Education",
  "14": "Department of Public Safety",
  "16": "Department of the Military",
  "17": "Department of Veterans Affairs",
  "18": "Department of Corrections",
  "19": "Department of Human Services",
  "25": "South Dakota Retirement System",
  "26": "Public Utilities Commission",
  "27": "Unified Judicial System",
  "281": "Legislative Research Council",
  "288": "Department of Legislative Audit",
  "29": "Office of the Attorney General",
  "30": "Office of School and Public Lands",
  "31": "Secretary of State",
  "320": "State Treasurer",
  "321": "South Dakota Investment Council",
  "33": "State Auditor",
};

/**
 * FY2025 Annual Comprehensive Financial Report (State of South Dakota, Bureau of Finance and
 * Management), statistical section, "Changes in Fund Balances, All Governmental Funds, Last Ten
 * Fiscal Years" (modified accrual basis, in thousands), row "Total Expenditures, as restated".
 * The FY2026 report was not yet posted on 2026-12-12 (https://bfm.sd.gov/ACFR/SD_ACFR_2026.PDF: 404).
 */
export const SD_ACFR = {
  url: "https://bfm.sd.gov/ACFR/SD_ACFR_2025.PDF",
  path: "data/raw/checkbooks/46/acfr/SD_ACFR_2025.PDF",
  printedPage: 165,
  pdfPage: 179,
} as const;

/** Total governmental funds expenditures, in thousands, by fiscal year (only years we compare). */
export const SD_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2025: 7_004_611,
};

/**
 * Open Checkbook (https://southdakota.spending.socrata.com/), BFM's interactive checkbook: its own
 * total for a fiscal year, from the app's public totals endpoint. It files payments by accounting
 * period and expense category, not by payment date, so it is a cross-check, not the same lines.
 */
export const SD_OPEN_CHECKBOOK = {
  app: "https://southdakota.spending.socrata.com/",
  totalsUrl: (fy: number) =>
    `https://southdakota.spending.socrata.com/api/totals.json?child_entity=expense_category&year=${fy}`,
  path: (fy: number) => `data/raw/checkbooks/46/open-checkbook/totals-fy${fy}.json`,
  /** Fiscal years the app offers (its all_years endpoint on 2026-12-12: 2027, 2026). */
  years: [2026],
} as const;

/**
 * Payees whose names carry no legal form or institutional word, reviewed by hand with
 * `run.ts --review` (2026-12-12): each is a company, nonprofit or public body, never a person.
 * nameKey form.
 */
const KNOWN_ORGANIZATIONS: readonly string[] = [
  "RAPID CITY PIERRE & EAST RR", // Rapid City, Pierre & Eastern Railroad, a freight railroad company
  "LEWIS & CLARK BEHVRL HLTH SVCS", // Lewis & Clark Behavioral Health Services, a community mental health center
];

/**
 * Public bodies whose names carry no governmental word, or read as a person's. A name the detector
 * reads as a person's moves from the individuals total to "other" when listed here, but it cannot
 * be shown as a payee row (tests/checkbooks/data.test.ts checks every row's name), so a large one
 * stays with individuals: "BRANDON VALLEY", the Brandon Valley School District 49-2 ($30-31 million
 * a year of the Department of Education's payments; see the file's notes and
 * docs/checkbooks-requests.md). nameKey form.
 */
const KNOWN_GOVERNMENTS: readonly string[] = [
  "OLDHAM-RAMONA-RUTLAND", // Oldham-Ramona-Rutland School District 39-6 (below the top 100)
  "HARRISBURG SCHOOL DISTRICT41-2", // a school district ("DISTRICT41-2" hides the word from the detector)
  "WAGNER COMMUNITY SCHOOL 11-4", // Wagner Community School District 11-4
  "CHEYENNE RIVER SIOUX TRIB", // the Cheyenne River Sioux Tribe (below the top 100)
  "CHEYENNE RIVER SIOUX TRB",
  "SIOUX FALLS REGIONAL AIRPORT", // Sioux Falls Regional Airport Authority
  "DAVISON REGIONAL RAILROAD AUTH", // a regional railroad authority, a public body
  "SOUTHEAST TECHNICAL INSTITUTE", // Southeast Technical College, a public technical college
  "MITCHELL TECHNICAL COLLEGE", // a public technical college
  "WESTERN DAKOTA TECHNICAL COLLE", // Western Dakota Technical College, a public technical college (name cut at 30)
];

export const SD_PRIVACY: PrivacyConfig = {
  // The files never withhold a name and have no lines without a payee (checked FY2025-FY2027).
  redactedLabels: [],
  bulkLabels: [],
  // No payee type is published.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
  // Names are cut at 30 characters and sometimes carry doubled spaces ("OGLALA LAKOTA  COUNTY").
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};
