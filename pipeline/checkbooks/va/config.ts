// Virginia: the Auditor of Public Accounts' Commonwealth Data Point, read from its yearly
// expenditure files. The fiscal year runs July 1 to June 30.
//
// Files (docs/checkbooks-adding-a-state.md, step 1), all on www.datapoint.apa.virginia.gov, which
// has no robots.txt (HTTP 404 when checked on December 14, 2026, so nothing is disallowed):
// - FY2003-FY2016: "FY <year> Expenditures.zip" under historicaldata/, linked from legacyindex.php
//   ("Downloadable Data Sets and Documents"). These years come from the Commonwealth's former
//   accounting system (CARS) and the universities' own systems.
// - FY2017 onward: "All Expenditures for Fiscal Year <year>.zip" under data/extracts/<year>/, the
//   file behind the expenditure dashboard's "Export all expenditures" menu item (the dashboard's
//   code builds this address for every completed year; the menu item itself is commented out in
//   the page). These years come from Cardinal, the Commonwealth's accounting system since FY2017.
// - The dashboard's own total for each year: the cached result of its first view,
//   data/dashboard/dashboardExpendituresBranch<year>.json (expenditures by branch of government),
//   which the page reads with a plain GET. It exists from FY2016; FY2016's holds only the
//   $3.4 billion recorded in Cardinal's first months, so the source total check starts in FY2017.
//
// Fields, checked against the values (step 2):
// - Each zip holds one CSV per month of the fiscal year ("Expenditures Aug 2015.csv"); every row's
//   transaction date falls in its file's month.
// - FY2015-FY2016 columns: AGENCY_NAME, AMOUNT, FUND_NAME, LOCALITY, OBJECT_NAME, PROGRAM_NAME,
//   VENDOR_NAME, VOUCHER_NUMBER, VOUCHER_DATE. OBJECT_NAME is the expense object ("MEDICAL
//   SERVICES"); there is no expense category.
// - FY2017 onward: BRANCH_NAME, SECRETARIAT_NAME, AGENCY_NAME, FUNCTION_NAME, PROGRAM_NAME,
//   SERVICE_AREA_NAME, FUND_NAME, FUND_DETAIL_NAME, CATEGORY_NAME (the expense category, "CONTRACTUAL
//   SERVICES"), EXPENSE_TYPE (the expense object, abbreviated: "Medical Services"), TRANS_DATE,
//   FISCAL_YEAR, AMOUNT, VENDOR_NAME. FISCAL_YEAR equals the file's year on every row.
// - Most files are quoted CSV. Eleven monthly files of FY2025 are SQL*Plus output instead: unquoted,
//   every field but the last four padded to a fixed width in bytes (Windows-1252), so commas inside
//   a name do not split it; five of them also carry two lines of a SQL*Plus error message.
// - VENDOR_NAME is the payee for payments to vendors, governments and people. Lines without a payee
//   carry the accounting system's label instead: payroll runs ("PAYROLL", "CIPPS", "HR Payroll 2016
//   SM 5 0"), journal entries ("ADJUSTING JOURNAL", "Journal Voucher"), cost distributions ("Labor
//   Cost", "Burden Cost", "Usage Cost"), warrant registers for public assistance checks, and, from
//   FY2017, Medicaid claims and other system-paid lines ("MISCELLANEOUS ADJUSTMENT") and university
//   lines loaded without detail ("** DETAILED DATA NOT YET AVAILABLE **"). Some lines have an empty
//   VENDOR_NAME (mostly payroll).
// - Payees withheld as confidential carry "** CONTACT AGENCY FOR MORE INFO **", "*****" or "Contact
//   George Mason University for payee information".
// - Amounts include negative corrections and recoveries (in FY2016, 727,435 negative rows summing to
//   -$15.6 billion against $65.3 billion of positive rows); they are kept, as Data Point's own totals
//   keep them. The files have no payment status: there are no canceled or voided payments to drop.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { classifyName } from "../lib/person.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";

export const VA = {
  st: "va",
  fips: "51",
  postal: "VA",
  name: "Virginia",
  fiscalYearStartMonth: 7,
  host: "https://www.datapoint.apa.virginia.gov",
  dashboardUrl: "https://www.datapoint.apa.virginia.gov/dashboard.php?Page=Expenditures",
  legacyIndexUrl: "https://www.datapoint.apa.virginia.gov/legacyindex.php",
  rawDir: "data/raw/checkbooks/51",
  /** FY2015 is the first year the recipe asks for; the legacy files go back to FY2003. */
  firstYear: 2015,
  /** The last year built: the last whose file equals the dashboard's own total (see VA_GAP_YEARS). */
  lastYear: 2019,
  /** The latest year whose file comes from the legacy (CARS) download page. */
  lastLegacyYear: 2016,
  /** The first year with a full dashboard total to check against. */
  firstDashboardYear: 2017,
  topPayees: 100,
} as const;

/**
 * Years whose file was downloaded and summed but not built: the export does not equal the
 * dashboard's own total for the year. run.ts measures both totals and writes the reason.
 */
export const VA_GAP_YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026] as const;

/** What the dashboard does with the years in VA_GAP_YEARS, as measured on December 14, 2026. */
export const VA_GAP_CAUSE =
  "When compared agency by agency on December 14, 2026, most of the gap was in the universities and colleges (in fiscal year 2020 the export holds the University of Virginia at -$0.8 billion, the dashboard at $3.1 billion; in fiscal years 2024 and 2025 the export holds about $0.5 billion less for Virginia Tech and $0.3 billion less for Virginia Commonwealth University), whose data the Auditor loads from their own systems; the dashboard also leaves out lines of agencies it no longer files under the same part of government (in fiscal years 2024 and 2025, about $0.9 billion recorded under the Alcoholic Beverage Control Authority's former Public Safety listing).";

/** Fiscal year 2027 (July 2026 to June 2027) is in progress. */
export const VA_IN_PROGRESS = 2027;

/** The kinds of payee the rules and the privacy config use, read from the name. */
export const PAYEE_KINDS = {
  bulk: "Line recorded without a payee",
  withheld: "Name withheld by the agency",
  person: "Name reads as a person's",
  schoolDivision: "School division",
  localGovernment: "Local government",
  stateAccount: "Government agency or account",
  college: "College or university",
  vendor: "Other payee",
} as const;
export type PayeeKind = (typeof PAYEE_KINDS)[keyof typeof PAYEE_KINDS];

/** The label used for lines whose VENDOR_NAME is empty. */
export const NO_PAYEE = "NO PAYEE RECORDED";
/** All of the universities' HR payroll runs ("HR Payroll 2016 SM 5 0") under one label. */
export const HR_PAYROLL = "HR Payroll";
/** Every "contact the agency" label under one, as the agencies use it for withheld payees. */
export const CONTACT_AGENCY = "** CONTACT AGENCY FOR MORE INFO **";

/** Labels the agencies use in place of a withheld payee's name. "*****" has no letters, so it is
 *  withheld as an empty name. */
export const VA_REDACTED_LABELS = [CONTACT_AGENCY];

/**
 * Lines recorded without a payee: payroll runs, journal entries, cost distributions, system-paid
 * claims and warrant registers. Every label here was read in the files, FY2015-FY2019.
 */
export const VA_BULK_LABELS = [
  NO_PAYEE,
  HR_PAYROLL,
  "MISCELLANEOUS ADJUSTMENT",
  "** DETAILED DATA NOT YET AVAILABLE **",
  // Payroll: the Commonwealth's payroll system (CIPPS) and the agencies' payroll feeds.
  "PAYROLL",
  "CIPPS",
  "Payroll from CIPPS",
  "Benefit data from CIPPS",
  "PAYROLL INTERFACE",
  "EMPLOYEE PAY AND BENEFITS",
  // Journal entries and internal charges.
  "ADJUSTING JOURNAL",
  "Journal Voucher",
  "Journal Voucher For Grants",
  "JOURNAL ENTRY",
  "DOA JOURNAL ENTRY",
  "General Journal",
  "Purchase Journal",
  "CWM JOURNAL ENTRIES",
  "Adjustment",
  "AGENCY TRANSACTION VOUCHER",
  "INTERAGENCY TRANSACTIONS",
  "AGENCY TO AGENCY TRANSFER",
  "BASE TRANSFER",
  "Expense Distribution",
  "Labor Cost",
  "Burden Cost",
  "Usage Cost",
  "Grant - Indirect Cost Charge",
  "Depreciation Feed Transaction",
  "DEPRECIATION",
  "UVA Medical Center Internal",
  "Auxiliary Expense",
  "CWM CAMPUS EXPENSES",
  "Maintenance Expenditure",
  "Defered Grant",
  "Financial Aid Transmittal",
  "Procurement Card",
  "NOT APPLICABLE",
  // Old Dominion University's labels on its local-fund transfer payments (student aid and refunds).
  "Grants",
  "FICA Refund",
  // The Employment Commission's unemployment benefit run.
  "TFA BENEFITS",
  // Program and account descriptions written in place of a payee.
  "PAYMENTS TO COLLEGES",
  "PYMT TO STATE T&F",
  "FEDERAL DIRECT SUB. STAFFORD",
  "FEDERAL DIRECT UNSUB STAFFORD",
  "FEDERAL PELL GRANT",
  "PELL",
  "730520-Construct Mltprps Ctr-Decr",
  // Warrant registers: public assistance checks written through the Treasury's banks.
  "WARRANT REGISTER WELLS FARGO",
  "WARRANT REGISTER - WELLS FARGO",
  "WARRANT REGISTER - BOA",
];

const SCHOOL_DIVISION =
  /PUBLIC SCHOOL|\bSCHOOL BOARD\b|\bSCHOOL DIVISION\b|\bCITY SCHOOLS\b|\bCOUNTY SCHOOLS\b|\bCO PUB SCHOOLS\b|\bPUB SCHS?\b/i;
const LOCAL_GOVERNMENT =
  /\b(COUNTY|CITY|TOWN)\b|\bCTY\b|\bTREASURER\b(?! OF VA)|DIRECTOR OF FINANCE|DIR OF FINANCE|\bCSB\b|COMMUNITY SERVICES BOARD|PLANNING DISTRICT|REGIONAL JAIL|SANITATION DISTRICT|SOIL (AND|&) WATER|TRANSPORTATION (AUTHORITY|COMMISSION|COMM\b|ACCOUNTABIL)|TRANSIT|\bWMATA\b|AIRPORT AUTH|SERVICE AUTHORITY|WATER AUTHORITY|REDEVELOPMENT|HOUSING AUTHORITY/i;
const STATE_ACCOUNT =
  /^(TREASURER OF VA|TREASURER OF VIRGINIA|COMMONWEALTH OF (VA|VIRGINIA)|COMMONWEALTH OF VA DEPT|DEPARTMENT OF (THE )?TREASURY$)|^(VA|VIRGINIA) (DEPT|DEPARTMENT)|^DEPARTMENT OF |^(VA|VIRGINIA) INFORMATION TECHNOLOGIES AGENCY|^VIRGINIA (EMPLOYMENT COMMISSION|RETIREMENT SYSTEM|LOTTERY|RESOURCES AUTHORITY|PORT AUTHORITY|PASSENGER RAIL AUTHORITY|CORRECTIONAL ENTERPRISES)|^VEC$|^VITA$/i;
const COLLEGE = /UNIVERSITY|\bCOLLEGE\b|\bUNIV\b|INSTITUTE OF TECHNOLOGY|COMMUNITY COLL/i;

/** What kind of payee this is, from its (cleaned) name. */
export function vaPayeeKind(name: string): PayeeKind {
  const key = nameKey(name);
  if (key === "" || VA_REDACTED_LABELS.some((l) => nameKey(l) === key)) return PAYEE_KINDS.withheld;
  if (BULK_KEYS.has(key)) return PAYEE_KINDS.bulk;
  if (classifyName(name).kind === "person") return PAYEE_KINDS.person;
  if (SCHOOL_DIVISION.test(name)) return PAYEE_KINDS.schoolDivision;
  if (STATE_ACCOUNT.test(name)) return PAYEE_KINDS.stateAccount;
  if (LOCAL_GOVERNMENT.test(name)) return PAYEE_KINDS.localGovernment;
  if (COLLEGE.test(name)) return PAYEE_KINDS.college;
  return PAYEE_KINDS.vendor;
}
const BULK_KEYS = new Set(VA_BULK_LABELS.map(nameKey));

/**
 * Data Point's raw name to the name used for grouping: the empty name gets its own label, the
 * universities' numbered HR payroll runs one label, and the "contact the agency" labels one label.
 */
export function vaCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "") return NO_PAYEE;
  if (/^HR Payroll \d{4}\b/i.test(name)) return HR_PAYROLL;
  if (/^\W*contact\b.*\b(info|information)\W*$/i.test(name)) return CONTACT_AGENCY;
  return name;
}

const GOVERNMENT_KINDS = new Set<string>([
  PAYEE_KINDS.schoolDivision,
  PAYEE_KINDS.localGovernment,
  PAYEE_KINDS.stateAccount,
]);

export const VA_PRIVACY: PrivacyConfig = {
  redactedLabels: VA_REDACTED_LABELS,
  bulkLabels: VA_BULK_LABELS,
  // Data Point records no entity type; people are found by name (person.ts).
  isIndividualType: () => false,
  isOrganizationType: (t) => t === PAYEE_KINDS.college,
  isGovernmentType: (t) => GOVERNMENT_KINDS.has(t),
  knownOrganizations: new Set<string>([].map(nameKey)),
  knownGovernments: new Set<string>([].map(nameKey)),
  cleanName: vaCleanName,
};

/** Acronyms kept uppercase in agency names. */
export const VA_ACRONYMS = new Set([
  "DMAS",
  "DSS",
  "DOE",
  "DOA",
  "DMV",
  "DBHDS",
  "DMHMRSAS",
  "VDH",
  "VDOT",
  "VEC",
  "VITA",
  "WBU",
  "UI",
  "VMI",
  "VCU",
  "VIMS",
  "VMFA",
  "CNU",
  "SCHEV",
  "ABC",
  "DGS",
]);

/**
 * A readable agency name: Cardinal's abbreviated labels are expanded ("Dept of Med Assistance
 * Svcs" → "Department of Medical Assistance Services", "VA Dept of Transportation" → "Virginia
 * Department of Transportation"); the legacy files' full names keep their words.
 */
export function vaAgencyName(raw: string): string {
  const expanded = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bVA\b/g, "Virginia")
    .replace(/\bMed\b/g, "Medical")
    .replace(/\bAsst\b/g, "Assistance")
    .replace(/\bCmnty\b|\bCmty\b/g, "Community")
    .replace(/\bColl\b/g, "College")
    .replace(/\bCorr\b/g, "Corrections")
    .replace(/\bPolytech Inst\b/g, "Polytechnic Institute")
    .replace(/\bInst\b/g, "Institute")
    .replace(/\bCtr\b/g, "Center")
    .replace(/\bSvcs?\b/g, "Services")
    .replace(/\bRsrc\b/g, "Resources")
    .replace(/\bAgr\b/g, "Agriculture")
    .replace(/\bExperimnt\b/g, "Experiment")
    .replace(/\bCoop\b/g, "Cooperative")
    .replace(/\bDevel\b/g, "Development")
    .replace(/\bEd\b/g, "Education")
    .replace(/\bEduc\b/g, "Education");
  return readableAgencyName(expanded, VA_ACRONYMS)
    .replace(/\bPayops\b/g, "PayOps")
    .replace(/^Virginia Virginia\b/, "Virginia");
}
