// Delaware: the State of Delaware Checkbook on data.delaware.gov (Socrata 5s6n-7hpx), published by
// the Department of Finance, Division of Accounting, from First State Financials. Field meanings
// were checked against the values (docs/checkbooks-adding-a-state.md, step 2):
// - department is the paying organization ("DEPT OF HEALTH & SOCIAL SVS"); division is its unit,
//   and inside "DEPT OF EDUCATION" each school district and charter school is a division.
// - category is the expense account's name ("MEDFAC EXPENSES", "TEACHERS"); the dataset carries no
//   account code, so the name is the state's code here.
// - vendor is the payee as recorded, with no entity type. People are named as recorded ("Lisa
//   Sneed"), so the name detector decides; payroll is two bulk lines ("EMPLOYEE COMPENSATION" and
//   "OTHER EMPLOYMENT COSTS BENEFITS"), not one line per employee.
// - fiscal_period 1 is July and matches the month of check_date in every row (checked FY2024).
// - amounts include negative lines (refunds and corrections, $63-177 million a year); there is no
//   payment status field, so nothing is filtered out.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const DE = {
  st: "de",
  fips: "10",
  postal: "DE",
  name: "Delaware",
  fiscalYearStartMonth: 7,
  domain: "data.delaware.gov",
  /** "State of Delaware Checkbook", FY2015 onward, updated monthly. */
  dataset: "5s6n-7hpx",
  datasetUrl:
    "https://data.delaware.gov/Government-and-Finance/State-of-Delaware-Checkbook/5s6n-7hpx",
  /** "Delaware Checkbook Expenditure Details": the same payments with fund, account and program
   *  chartfields, FY2021 onward. Used only as a published cross-check of the yearly totals. */
  detailDataset: "7bip-nb4g",
  detailUrl:
    "https://data.delaware.gov/Government-and-Finance/Delaware-Checkbook-Expenditure-Details/7bip-nb4g",
  rawDir: "data/raw/checkbooks/10",
  firstYear: 2015,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026). FY2027 is in progress. */
  lastYear: 2026,
  topPayees: 100,
  terms: "Public domain (as marked on data.delaware.gov)",
} as const;

/** The Department of Finance's FY2025 ACFR, for the state ledger comparison (see run.ts). */
export const DE_ACFR = {
  url: "https://accountingfiles.delaware.gov/docs/2025acfr.pdf",
  path: "data/raw/checkbooks/10/acfr/2025acfr.pdf",
  /** "Changes in Fund Balances, Governmental Funds - Last Ten Fiscal Years": printed page 197. */
  printedPage: "197",
  pdfPage: 216,
} as const;

/**
 * "Total Expenditures" of the governmental funds (modified accrual basis), in thousands, from the
 * FY2025 ACFR's statistical section, "Changes in Fund Balances, Governmental Funds - Last Ten
 * Fiscal Years" (printed page 197, PDF page 216). tests/checkbooks/de.test.ts re-reads them from the cached PDF.
 */
export const DE_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2016: 7_928_772,
  2017: 8_214_973,
  2018: 7_918_111,
  2019: 8_313_932,
  2020: 8_533_918,
  2021: 10_958_389,
  2022: 10_641_945,
  2023: 11_547_510,
  2024: 12_320_516,
  2025: 12_910_466,
};

/**
 * Account names whose payments are summed by payee as well, so that grants can be split by who
 * received them (a government, an organization or a person): the dataset has no payee type.
 */
export const DE_GRANT_CATEGORIES = ["GRANTS", "GRANTS IN AID", "FED GRANT SUB RECIPIENT"] as const;

/**
 * Bulk lines recorded without a real payee: payroll and its benefits; small purchases (supplies,
 * food, travel; about 197,000 payments in FY2025) recorded as paid to the Division of Accounting;
 * and client and child care payments recorded as paid to an agency's own payment account.
 */
export const DE_BULK_LABELS = [
  "EMPLOYEE COMPENSATION",
  "OTHER EMPLOYMENT COSTS BENEFITS",
  "DIV OF ACCOUNTING",
  "DHSS CHILD CARE DIRECT DEPOSIT ACCOUNT",
  "DSCYF CLIENT PAYMENTS",
  "DIV OF VOC REHAB CLIENT",
];

export const DE_PRIVACY: PrivacyConfig = {
  // Confidential settlements are recorded with "SETTLEMENT PAYMENT" in place of the payee
  // (account "CONFIDENTIAL SETTLEMENT"), and unclaimed property paid back to its owners with
  // "ABANDONED PROPERTY" (mostly FY2015 and FY2016); rows with no vendor are withheld too.
  redactedLabels: ["SETTLEMENT PAYMENT", "ABANDONED PROPERTY"],
  bulkLabels: DE_BULK_LABELS,
  // The dataset records no payee type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): top payees whose names carry no legal form.
  knownOrganizations: new Set<string>(
    [
      "AECOM",
      "AETNA",
      "DELAWARE STATE EDUCATION ASSOC",
      "FISHER SCIENTIFIC",
      "GOODWILL DE AND DE COUNTY",
      "HARRINGTON RACEWAY",
      "PATHWAYS OF DELAWARE",
      "TUTOR PERINI CORPORATOIN",
      "US FOODSERVICE",
      "VERIZON",
      "VOYA RET INS & ANNUITY",
    ].map(nameKey),
  ),
  // State offices, school district and college accounts paid as payees.
  knownGovernments: new Set<string>(
    [
      "CSD - CHILD NUTRITION",
      "DIVISION OF STATEWIDE BENEFITS",
      "DTI CHIEF OPERATING OFFICER",
      "HIGHWAY SAFETY",
      "OMB BUDGET ADMINISTRATION",
      "OMB CONTINGENCIES & ONE TIME ITEMS",
      "RCCSD NUTRITION ACCT",
      "STANTON CAMPUS STUDENT DIRECT LENDING AC",
    ].map(nameKey),
  ),
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};

/** Acronyms kept uppercase in agency names. */
export const DE_ACRONYMS = new Set(["DE"]);

/** Readable names for the dataset's department labels. */
export const DE_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "DEPT OF HEALTH & SOCIAL SVS": "Department of Health and Social Services",
  "DEPT OF EDUCATION": "Department of Education (with the school districts and charter schools)",
  "DEPT OF EDUCATION CONTINUED": "Department of Education (continued)",
  "DEPARTMENT OF HUMAN RESOURCES": "Department of Human Resources",
  EXECUTIVE: "Executive Department",
  "DEPT OF TRANSPORTATION": "Department of Transportation",
  "HIGHER EDUCATION": "Higher Education",
  "DEPT OF CORRECTIONS": "Department of Correction",
  "DEPT OF FINANCE": "Department of Finance",
  "OTHER ELECTIVE OFFICES": "Other Elective Offices",
  "DEPT OF STATE": "Department of State",
  "DEPT OF NATRL RES AND ENV CONT": "Department of Natural Resources and Environmental Control",
  "DEPT OF SAFETY & HOMELAND SEC": "Department of Safety and Homeland Security",
  "SVS FR CHILDREN,YOUTH,FAMILIES": "Department of Services for Children, Youth and Their Families",
  JUDICIAL: "Judicial Branch",
  "DEPT OF TECHNOLOGY & INFORMATI": "Department of Technology and Information",
  "DEPT OF LABOR": "Department of Labor",
  LEGAL: "Department of Justice (Legal)",
  "DEPT OF AGRICULTURE": "Department of Agriculture",
  "LEGISLATIVE BRANCH": "Legislative Branch",
  "DELAWARE NATIONAL GUARD": "Delaware National Guard",
  "DEPT OF ELECTIONS": "Department of Elections",
  "FIRE PREVENTION COMMISSION": "Fire Prevention Commission",
  "ADVISORY COUNC EXCEPTNL CITIZN": "Advisory Council for Exceptional Citizens",
};
