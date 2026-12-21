// North Carolina: the vendor payment files of NC OpenBudget (Office of State Budget and Management),
// offered under "Bulk Download Data" on https://www.nc.gov/government/open-budget, where
// openbudget.nc.gov and its robots.txt redirect. Plain file downloads: no form, login or terms page.
//
// Field meanings, checked against the values (files as downloaded on 2026-12-14):
// - Columns: fiscal_year, vendor, payment_amount, agency, division, Budget_code_description, Funds,
//   account_description, Major_Category_of_spending. Every row of a file carries the file's year.
// - A row is not one payment: it is the year's total paid to one vendor from one budget code, fund
//   and account (FY2023: 140,226 rows from 12,375 vendor names). There is no date, payment number or
//   vendor id, so the files give no months and no payment counts.
// - `agency` is usually the department ("DEPARTMENT OF PUBLIC SAFETY"), but some rows carry a
//   division's name instead: every DHHS budget code is filed under "CENTRAL ADMINISTRATION", the
//   Administrative Office of the Courts' general fund under "COURT OF APPEALS", Commerce's under
//   "WORKFORCE SOLUTIONS", the State Fair (a division of Agriculture) under "STATE FAIR", and the
//   NC School of Science and Mathematics under "SYSTEM OFFICE". The budget code says which
//   department each belongs to ("DHHS - MEDICAL ASSISTANCE - GENERAL FUND"); NC_AGENCY_NAMES names
//   them for that department and keeps the state's label in originalNames.
// - `Budget_code_description` is the budget code's title ("PUBLIC SAFETY - GENERAL FUND"); a few
//   are bare numbers ("63423", Treasurer pension funds). `Funds` is the fund's title.
// - `account_description` is the account title cut at 28 characters; `Major_Category_of_spending`
//   is its account group. A few rows carry the account number in both instead ("53690P",
//   "5364A1"); categories.ts maps those by hand from their budget codes and payees.
// - `payment_amount` is dollars and cents. Negative amounts (111-187 rows a year) are refunds or
//   corrections and are kept as recorded. 80-135 rows a year hold floating-point residue in
//   scientific notation (largest 1.94e-10), read as zero.
// - Coverage: payments from the North Carolina Financial System (NCAS before it) for state agencies
//   in every fund type (general, special revenue, trust, internal service, enterprise). The
//   Department of Transportation, the UNC System's universities and the community colleges
//   themselves do not appear in the files.
// - Names withheld: OpenBudget's FAQ says some payments for purposes known to contain private
//   information are left out entirely (public assistance, workers' compensation, legal
//   settlements), and that in other cases "the payee's name has been replaced with a generic term
//   in place of a specific individual's name". Those generic terms are listed below.
import { nameKey } from "../../../shared/names.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { must } from "../../../shared/must.ts";

export const NC = {
  st: "nc",
  fips: "37",
  postal: "NC",
  name: "North Carolina",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/37",
  page: "https://www.nc.gov/government/open-budget",
  /** The complete fiscal years published as bulk vendor payment files. */
  firstYear: 2020,
  lastYear: 2023,
  topPayees: 100,
  terms:
    "Public record of the State of North Carolina, published by the Office of State Budget and Management on NC OpenBudget (nc.gov/government/open-budget); no license is stated. The files are plain downloads, with no terms to accept.",
} as const;

const NCGOV = "https://www.nc.gov";

/** The vendor payment files, as linked from the Bulk Download Data section on December 14, 2026. */
export const NC_VENDOR_FILES: Readonly<Record<number, { url: string; file: string }>> = {
  2020: {
    url: `${NCGOV}/nc-vendor-payment-data-fy-2020/download?attachment`,
    file: "NC_Vendor_Payment_Data_FY2020.csv",
  },
  2021: {
    url: `${NCGOV}/nc-vendor-payment-data-fy-2021/download?attachment`,
    file: "NC_Vendor_Payment_Data_FY2021.csv",
  },
  2022: {
    url: `${NCGOV}/nc-vendor-payment-data-fy-2022/download?attachment`,
    file: "NC_Vendor_Payment_Data_FY2022.csv",
  },
  2023: {
    url: `${NCGOV}/nc-vendor-payment-data-fy-2023/download?attachment`,
    file: "NC_Vendor_Payment_Data_FY2023.csv",
  },
};

/**
 * OpenBudget's budget and actual files ("N.C. Budget Data"): the General Fund and Highway Fund
 * budget codes, by fund and account, with budget, adjusted budget and actual rows. Used only for
 * the cross-check with the publisher's own ledger.
 */
export const NC_BUDGET_FILES: Readonly<Record<number, { url: string; file: string }>> = {
  2020: { url: `${NCGOV}/ncbudgetdatafy2020csv/open`, file: "NC_Budget_Data_FY2020.csv" },
  2021: { url: `${NCGOV}/nc-budget-data-fy2021-44-mb/open`, file: "NC_Budget_Data_FY2021.csv" },
  2022: { url: `${NCGOV}/media/419/download?attachment`, file: "NC_Budget_Data_FY2022.csv" },
  2023: {
    url: `${NCGOV}/nc-budget-data-fy2023-49-mb/download?attachment`,
    file: "NC_Budget_Data_FY2023.csv",
  },
};

export const ncVendorPath = (fy: number): string =>
  `${NC.rawDir}/vendor/${must(NC_VENDOR_FILES[fy], `NC_VENDOR_FILES[${fy}]`).file}`;
export const ncBudgetPath = (fy: number): string =>
  `${NC.rawDir}/budget/${must(NC_BUDGET_FILES[fy], `NC_BUDGET_FILES[${fy}]`).file}`;

export const NC_VENDOR_HEADER = [
  "fiscal_year",
  "vendor",
  "payment_amount",
  "agency",
  "division",
  "Budget_code_description",
  "Funds",
  "account_description",
  "Major_Category_of_spending",
] as const;

export const NC_BUDGET_HEADER = [
  "FISCAL_YEAR",
  "Committee",
  "agency",
  "BUDGET_CODE",
  "BUD_LONG_TITLE",
  "FUND_CODE",
  "Funds",
  "ACCOUNT_GROUP_TITLE",
  "ACCOUNT_TITLE6",
  "budget_type",
  "Requirement",
  "Receipts",
  "Appropriations",
] as const;

/** Account groups of the budget files that are not payments to vendors. */
export const NC_LEDGER_NON_VENDOR_GROUPS: ReadonlySet<string> = new Set([
  "Personal Services",
  "Intragovernmental Transactions",
  "Reserves",
]);

/** Years before the first bulk file, back to FY2015, and why each is missing. */
export const NC_MISSING_YEARS: { fiscalYear: number; reason: string }[] = Array.from(
  { length: NC.firstYear - 2015 },
  (_, i) => ({
    fiscalYear: 2015 + i,
    reason:
      "NC OpenBudget's Bulk Download Data offers vendor payment files only for FY2020 to FY2023 and the first quarter of FY2024 (checked December 14, 2026). Its budget data files go back to FY2013 but hold budget codes and accounts, not payees.",
  }),
);

/** Why FY2024 and later are left out (recorded in the file's notes and scope). */
export const NC_LATER_YEARS_NOTE =
  "FY2024 is published as a bulk file for its first quarter only (July to September 2023), and later years only in OpenBudget's interactive SAS Visual Analytics report, which has no bulk download; so the file ends at FY2023, the latest complete year published.";

/** Readable agency names for the state's agency labels (department named for division labels). */
export const NC_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "CENTRAL ADMINISTRATION": "Department of Health and Human Services",
  "DEPARTMENT OF HEALTH AND HUMAN SERVICES": "Department of Health and Human Services",
  "COMMUNITY COLLEGE SYSTEM": "NC Community College System Office",
  "COMMUNITY COLLEGES SYSTEM OFFICE": "NC Community College System Office",
  "COURT OF APPEALS": "Judicial Branch",
  "JUDICIAL BRANCH": "Judicial Branch",
  "INDIGENT DEFENSE SERVICES": "Office of Indigent Defense Services",
  "DEPARTMENT OF ADMINISTRATION": "Department of Administration",
  "DEPARTMENT OF AGRICULTURE AND CONSUMER SERVICES":
    "Department of Agriculture and Consumer Services",
  "STATE FAIR": "Department of Agriculture and Consumer Services",
  "DEPARTMENT OF COMMERCE": "Department of Commerce",
  "WORKFORCE SOLUTIONS": "Department of Commerce",
  "DEPARTMENT OF ENVIRONMENTAL QUALITY": "Department of Environmental Quality",
  "DEPARTMENT OF INFORMATION TECHNOLOGY": "Department of Information Technology",
  "DEPARTMENT OF INSURANCE": "Department of Insurance",
  "DEPARTMENT OF JUSTICE": "Department of Justice",
  "DEPARTMENT OF LABOR": "Department of Labor",
  "DEPARTMENT OF MILITARY AND VETERANS AFFAIRS": "Department of Military and Veterans Affairs",
  "DEPARTMENT OF NATURAL AND CULTURAL RESOURCES": "Department of Natural and Cultural Resources",
  "DEPARTMENT OF PUBLIC INSTRUCTION": "Department of Public Instruction",
  "DEPARTMENT OF PUBLIC SAFETY": "Department of Public Safety",
  "DEPARTMENT OF REVENUE": "Department of Revenue",
  "DEPARTMENT OF SECRETARY OF STATE": "Department of the Secretary of State",
  "NC AUCTIONEER LICENSING BOARD": "NC Auctioneer Licensing Board",
  "NC BOARD OF BARBER EXAMINERS": "NC Board of Barber Examiners",
  "NC GENERAL ASSEMBLY": "NC General Assembly",
  "NC PSYCHOLOGY BOARD": "NC Psychology Board",
  "NC SCHOOL OF SCIENCE AND MATHEMATICS": "NC School of Science and Mathematics",
  "SYSTEM OFFICE": "NC School of Science and Mathematics",
  "NC STATE BOARD OF COSMETIC ART EXAMINERS": "NC State Board of Cosmetic Art Examiners",
  "NC STATE BOARD OF ELECTROLYSIS EXAMINERS": "NC State Board of Electrolysis Examiners",
  "NC STATE BOARD OF OPTICIANS": "NC State Board of Opticians",
  "OFFICE OF ADMINISTRATIVE HEARINGS": "Office of Administrative Hearings",
  "OFFICE OF STATE BUDGET AND MANAGEMENT": "Office of State Budget and Management",
  "OFFICE OF THE LT. GOVERNOR": "Office of the Lieutenant Governor",
  "OFFICE OF THE STATE AUDITOR": "Office of the State Auditor",
  "OFFICE OF THE STATE CONTROLLER": "Office of the State Controller",
  "OFFICE OF THE STATE TREASURER": "Department of State Treasurer",
  "STATE BOARD OF ELECTIONS": "State Board of Elections",
  "STATEWIDE RESERVES": "Statewide Reserves",
  "WILDLIFE RESOURCES COMMISSION": "Wildlife Resources Commission",
};

/** The label for rows with no agency; they are named for their budget code's department. */
export const NC_NO_AGENCY = "_Not Specified_";
export const NC_NO_AGENCY_BY_BUDGET_PREFIX: Readonly<Record<string, string>> = {
  "PUBLIC INSTRUCTION": "Department of Public Instruction",
  "DEPARTMENT OF ENVIRONMENTAL QUALITY": "Department of Environmental Quality",
};

/**
 * Generic terms the state puts in place of people's names (OpenBudget FAQ, "How is the data
 * protection provided?"): counted among payments to individuals, names withheld by the state.
 */
export const NC_WITHHELD_LABELS: readonly string[] = [
  "EMPLOYEE REIMBURSEMENT",
  "BOARD/NON-EMPLOYEE REIMBURSEMENT",
  "LEGAL SETTLEMENT RECIPIENT",
  "EDUCATIONAL ASSISTANCE RECIPIENT",
  // Indigent Defense Services' and the courts' payments to appointed counsel, interpreters and
  // other court service providers, most of them people.
  "COURT RELATED SERVICES",
];

/**
 * Generic terms for pooled lines of many payees, shown as not itemized under the state's label:
 * Medicaid and other public assistance ("BENEFIT RECIPIENT"), State Health Plan claims and pension
 * benefits ("PENSION AND BENEFIT CLAIMANT"), and payees outside the vendor file, such as the
 * Department of Public Instruction's statutory distributions ("NON-TRADE VENDOR PAYMENTS").
 */
export const NC_BULK_LABELS: readonly string[] = [
  "BENEFIT RECIPIENT",
  "PENSION AND BENEFIT CLAIMANT",
  "NON-TRADE VENDOR PAYMENTS",
];

/**
 * Payees whose names carry no legal form or institutional word, reviewed by hand with
 * `run.ts --review` (December 14, 2026): each is a company, nonprofit or public body, never a
 * person. nameKey form.
 */
export const NC_KNOWN_ORGANIZATIONS: readonly string[] = [
  "BLUE CROSS BLUE SHIELD OF NC", // the health insurer, State Health Plan administrator
  "PGBA", // Palmetto GBA, a claims processing company
  "ACCENTURE", // the consulting company
  "MCNC", // the nonprofit that runs the NC Research and Education Network
  "AT&T", // the telecommunications company
  "AT&T MOBILITY",
  "CENTURYLINK", // the telecommunications company
  "CARAHSOFT", // Carahsoft Technology Corp., an IT reseller
  "JE DUNN TA LOVING", // a construction joint venture (J.E. Dunn and T.A. Loving companies)
  "CLEAN DESIGN", // Clean Design, Inc., a cleaning products company
  "MODERN TOYOTA SCION", // a car dealership
  "ILDERTON DODGE CHRY JEEP", // a car dealership
  "MYERS AND STAUFFER LC", // an accounting firm (LC: limited company)
  "NEIMAND COLLABORATIVE", // a marketing company
  "NORTH CAROLINA RURAL ECONOMIC", // the NC Rural Economic Development Center, a nonprofit (name cut at 30)
  "INTRIVO DIAGNOSTIC", // Intrivo Diagnostics, a COVID-19 test maker
  // CSRA State and Local Solutions, the Medicaid claims system contractor: a company, though
  // "STATE AND LOCAL" reads as a public body.
  "CSRA STATE AND LOCAL",
  "THE COLLEGE BOARD", // a nonprofit ("BOARD" reads as a public body)
];

/** Public bodies whose names carry no governmental word. nameKey form. */
export const NC_KNOWN_GOVERNMENTS: readonly string[] = [
  // The Department of Information Technology's IT services (internal service fund) billing name.
  "INFORMATION TECHNOLOGY SERVICE",
  // The regional behavioral health managed care organizations (LME/MCOs), local political
  // subdivisions under G.S. 122C-116.
  "CARDINAL INNOVATIONS",
  "VAYA HEALTH",
  "TRILLIUM HEALTH RESOURCES",
  "ALLIANCE BEHAVIORAL HEALTHCARE",
  "PARTNERS BEHAVIORAL HEALTH MGM",
  "SANDHILLS CENTER",
  "EASTPOINTE HUMAN SERVICES",
  "PIEDMONT TRIAD AIRPORT AUTHORI", // Piedmont Triad Airport Authority (name cut at 30)
  // Public bodies the detector reads as organizations (no governmental word in its lists).
  "CENTRALINA COUNCIL OF GOVT", // regional councils of governments
  "PIEDMONT TRIAD REGIONAL COUNCI",
  "TRIANGLE J COUNCIL OF",
  "CHARLOTTE-MECKLENBURG SCHOOLS", // a school district
  "EAST CAROLINA UNIVERSITY", // UNC System universities
  "UNIVERSITY OF NORTH CAROLINA",
  "WAKE TECHNICAL COMM COLLEGE", // a public community college
  "GREENVILLE UTILITIES COMMISS.", // a municipal utility
  "N C HOUSING FINANCE AGENCY", // a public agency of the state
  "DHHS DIV OF HEALTH BENEFITS", // state agencies
  "NC DEPARTMENT OF INSURANCE",
  "NC JUSTICE ACADEMY", // the Department of Justice's training academy
  "UNC CHAPEL HILL", // public universities of the UNC System
  "UNC GREENSBORO",
  "UNC WILMINGTON",
  "F&AO USAED, WILMINGTON DISTRIC", // US Army Corps of Engineers, Wilmington District finance office
  "GUILFORD", // Guilford County (paid by DHHS Public Health for its health department)
  "US POSTMASTER", // the US Postal Service
  "CITYOFOXFORD", // the City of Oxford
];

export const NC_PRIVACY: PrivacyConfig = {
  redactedLabels: NC_WITHHELD_LABELS,
  bulkLabels: NC_BULK_LABELS,
  // The files record no payee type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  knownOrganizations: new Set(NC_KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(NC_KNOWN_GOVERNMENTS.map(nameKey)),
  // Names are cut at 30 characters and sometimes carry doubled spaces.
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};

/**
 * FY2025 Annual Comprehensive Financial Report (Office of the State Controller), statistical
 * section, "Changes in Fund Balances of Governmental Funds, For the Fiscal Years 2016-2025"
 * (Table 4, dollars in thousands), row "Total expenditures". FY2022-FY2025 are on PDF page 356
 * (printed page 354), FY2016-FY2021 on PDF page 357 (printed page 355).
 */
export const NC_ACFR = {
  url: "https://ncosc.gov/sites/default/files/2025-12/2025_North_Carolina_Annual_Comprehensive_Financial_Report.pdf",
  path: "data/raw/checkbooks/37/acfr/2025_North_Carolina_Annual_Comprehensive_Financial_Report.pdf",
  pages: { 2022: 356, 2023: 356, 2020: 357, 2021: 357 } as Readonly<Record<number, number>>,
} as const;

/** Total governmental funds expenditures, in thousands, by fiscal year (only years we compare). */
export const NC_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2020: 52_157_876,
  2021: 58_404_659,
  2022: 68_891_466,
  2023: 71_357_766,
};
