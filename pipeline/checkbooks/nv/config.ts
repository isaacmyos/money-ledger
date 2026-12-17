// Nevada: the yearly "Bulk CSV Expense Download" of Nevada Open Budget (openbudget.nv.gov, the
// Department of Administration's Budget Division), linked from the Statewide Expenditure Summary
// (ViewActualSummary.aep) as `DownloadExpenditures.aep?mode=Actual&fiscalYear=YYYY&format=csv`.
// A plain GET download: the page's only prompt is a browser confirm ("Are you sure you want to
// download this? It may take a minute."), with no terms, form or login. openbudget.nv.gov has no
// robots.txt (HTTP 404 on December 14, 2026), so no group restricts any path.
//
// Field meanings, checked against the values (files as downloaded on December 14, 2026):
// - Each file opens with three title lines ("Total Year to Date Expenditures", "Date: <time of
//   download>", "Fiscal Year: <year>") and a blank line, then the header: Function Description,
//   Department Description, Division Description, Budget Account Code, Budget Account Description,
//   Category Code, Category Description, General Ledger Code, General Ledger Description, Vendor
//   Code, Vendor Name, Amount. Code fields are written as Excel formulas (="1000"); the "=" is
//   dropped. The "Date:" line changes with every download, so each download has its own sha256.
// - A row is not one payment: it is the year's total for one vendor in one budget account, budget
//   category and general ledger (object) code. There are no dates, check numbers or counts, so the
//   files give no months and no payment counts.
// - `Department Description` is the department (41 in FY2026); `Function Description` its
//   function of government. `Category Code` is the budget account's spending category (01
//   personnel services, 04 operating, and numbered special-use categories named per account), and
//   `General Ledger Code` the object code (5100 salaries, 7060 contracts, 7419 client medical
//   provider payments, 9807 principal redeemed), which drives the shared categories.
// - The files are the state's whole actual expenditure ledger, not only payments to vendors:
//   payroll, debt service, Medicaid claims and transfers between budget accounts appear as rows
//   with no vendor name (vendor code blank or "ADJ"), about half of the dollars. Those rows are
//   shown as not itemized under one label (NV_NO_VENDOR_LABEL).
// - Vendor codes are masked strings. Those starting with "A" belong to the state's own employees
//   (pay adjustments, travel and per diem reimbursements, uniform allowances) apart from a few
//   public bodies; NV_PRIVACY counts every "A" payee among individuals unless its name reads as a
//   public body. Vendor names are padded to 30 characters in older rows.
// - `Amount` is dollars and cents, sometimes in Java scientific notation ("1.768323801E7");
//   nvAmountCents expands it exactly. Negative amounts are refunds, reversals and corrections and
//   are kept as recorded.
// - The yearly total of each file equals the total of the Statewide Expenditure Summary by
//   Function (ViewActualSummary.aep) for the same year, which is the source_total check.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";

export const NV = {
  st: "nv",
  fips: "32",
  postal: "NV",
  name: "Nevada",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/32",
  host: "https://openbudget.nv.gov",
  page: "https://openbudget.nv.gov/OpenGov/ViewActualSummary.aep?view=Function",
  /**
   * The first and last fiscal years built. FY2025 and FY2026 are published and complete but held
   * back (lead ruling, December 14, 2026; NV_HELD_YEARS_NOTE); FY2027, the current year, is partial.
   */
  firstYear: 2006,
  lastYear: 2024,
  topPayees: 100,
  terms:
    "Public record of the State of Nevada, published by the Department of Administration's Budget Division on Nevada Open Budget (openbudget.nv.gov); no license is stated. The files are plain downloads, with no terms to accept.",
} as const;

export const nvCsvUrl = (fy: number): string =>
  `${NV.host}/OpenGov/DownloadExpenditures.aep?mode=Actual&fiscalYear=${fy}&format=csv`;
export const nvSummaryUrl = (fy: number): string =>
  `${NV.host}/OpenGov/ViewActualSummary.aep?fiscalYear=${fy}&view=Function`;
export const nvCsvPath = (fy: number): string =>
  `${NV.rawDir}/expenditures/Total_Year_to_Date_Expenditures_FY${fy}.csv`;
export const nvSummaryPath = (fy: number): string =>
  `${NV.rawDir}/summary/ViewActualSummary_Function_FY${fy}.html`;

export const NV_HEADER = [
  "Function Description",
  "Department Description",
  "Division Description",
  "Budget Account Code",
  "Budget Account Description",
  "Category Code",
  "Category Description",
  "General Ledger Code",
  "General Ledger Description",
  "Vendor Code",
  "Vendor Name",
  "Amount",
] as const;

/** The label under which rows without a vendor name are shown (not itemized). */
export const NV_NO_VENDOR_LABEL =
  "No vendor named (payroll, Medicaid claims, debt service, transfers and adjustments)";

/** The current fiscal year, published year to date, and why it is left out. */
export const NV_PARTIAL_YEAR_NOTE =
  "FY2027 (July 2026 to June 2027) is published year to date and is left out until it is complete.";

/**
 * Why FY2025 and FY2026 are left out though published (lead ruling, December 14, 2026): their
 * totals jump, mostly in rows coded "ADJ", and nothing outside Open Budget can check them yet.
 */
export const NV_HELD_YEARS_NOTE =
  "FY2025 (July 2024 to June 2025) and FY2026 (July 2025 to June 2026) are published but held back: their totals are about $7 billion higher than FY2024's, mostly in rows with the vendor code \"ADJ\", which Open Budget does not explain. They will be added once the state's audited annual financial report for FY2025 can be compared with them.";

/**
 * Readable names for department labels that readableAgencyName would spell poorly, and spellings of
 * the same department in different years combined under one name (the state's labels are kept in
 * originalNames).
 */
export const NV_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "PUBLIC EMPLOYEES' BENEFITS PROGRAM": "Public Employees' Benefits Program",
  "PUBLIC EMPLOYEES BENEFITS PROGRAM": "Public Employees' Benefits Program",
  "PUBLIC EMPLOYEES BENEFITS": "Public Employees' Benefits Program",
  "NEVADA SYSTEM OF HIGHER EDUCATION (NSHE)": "Nevada System of Higher Education",
  // The University and Community College System of Nevada, NSHE's name before 2005.
  UCCSN: "Nevada System of Higher Education",
  "COMMISSION ON PEACE OFFICERS STANDARDS & TRAINING":
    "Commission on Peace Officer Standards and Training",
  "GOVERNORS OFFICE OF ECONOMIC DEVELOPMENT": "Governor's Office of Economic Development",
  AGRICULTURE: "Department of Agriculture",
  "STATE DEPARTMENT OF AGRICULTURE": "Department of Agriculture",
  "STATE DEPARTMENT OF CONSERVATION AND NATURAL RESOURCES":
    "Department of Conservation and Natural Resources",
  "DEPARTMENT OF EMPLOYMENT, TRAINING & REHAB":
    "Department of Employment, Training and Rehabilitation",
  DEFAULT: "Department not recorded (DEFAULT)",
};

/** Acronyms kept in capitals in agency names. */
export const NV_ACRONYMS: ReadonlySet<string> = new Set(["NSHE", "PERS", "DMV", "DHHS"]);

/**
 * Payees whose names carry no legal form or institutional word, reviewed by hand with
 * `run.ts --review` (December 14, 2026): each is a company, nonprofit or public body, never a
 * person. nameKey form.
 */
export const NV_KNOWN_ORGANIZATIONS: readonly string[] = [
  "WORKFORCE CONNECTIONS", // Southern Nevada's local workforce development board
  "NEVADAWORKS", // Northern Nevada's workforce development board, a nonprofit
  "JONES WEST FORD", // a car dealership
  "CH2M HILL", // the engineering company
  "CATALYST RX", // a pharmacy benefit manager
  "CATAMARAN", // a pharmacy benefit manager
  "CATAMARAN PBM OF MARYLAND",
  "NEVADA CHARTER ACADEMIES DBA", // a charter school operator
  "THREE SQUARE", // Southern Nevada's food bank
  "EASTER SEALS NEVADA", // the disability services nonprofit
  "MCCARTHY BUILDING COMPANIES", // a construction company
  "AMES Q&D CONSTRUCTORS", // a construction joint venture
  "ACCENTURE", // the consulting company
  "WADSWORTH BROTHERS", // a construction company
  "POST, BUCKLEY, SCHUH &", // Post, Buckley, Schuh & Jernigan, an engineering company (PBS&J)
  "POST BUCKLEY SHUH AND JERRIGAN",
  "PBS&J",
  "OPPORTUNITY 180", // an education nonprofit
  "MAGELLAN MEDICAID", // Magellan Medicaid Administration, a pharmacy benefits company
  "DEMOCRACY PREP AGASSI CAMPUS", // a charter school
  "DEMOCRACY PREP AT THE AGASSI",
  "CIVICA NEVADA", // a charter school
  "DEER SPRINGS ASSISTED LIVING", // an assisted living facility
  "BATTLE BORN GROWTH ESCALATOR", // the state's venture capital program company
  "WESTFALL COMMERCIAL FURNITURE", // a furniture company
  "WESTERN TILE & MARBLE", // a construction contractor
  "STEWART TITLE OF NEVADA HLDNS", // a title company
  "SIERRA FREIGHTLINER STERLING", // a truck dealership
  "PHOENIX SETTLEMENT ADMINS", // a claims administration company
  "PETERBILT TRUCK PARTS AND", // truck dealerships
  "PETERBILT OF LAS VEGAS",
  "BERGER KAHN ALC", // a law corporation
  "IMMUNIZE NEVADA", // a public health nonprofit
];

/** Public bodies whose names carry no governmental word. nameKey form. */
export const NV_KNOWN_GOVERNMENTS: readonly string[] = [
  "KINGSBURY GENERAL IMPROVEMENT", // Kingsbury General Improvement District
  "CLERK OF THE EIGHTH JUDICIAL", // the Eighth Judicial District Court's clerk
  "ATTORNEY GENERAL", // the state's Attorney General
];

/**
 * The state type recorded for a payee row, from its masked vendor code: "employee" for codes
 * starting with "A" (the state's employees), unless the name reads as a public body
 * ("STATE OF NEVADA SUPREME COURT"); otherwise the code's first letter, or "" for none.
 */
export function nvVendorType(code: string, name: string): string {
  if (code === "" || code === "ADJ") return code;
  if (code.startsWith("A")) {
    const verdict = classifyName(name);
    return verdict.kind === "organization" && looksGovernmental(name) ? "A-public" : "employee";
  }
  return code.slice(0, 1);
}

/**
 * Generic names the state uses in place of a person: "STATE EMPLOYEE" (FY2006-FY2008, employee
 * reimbursements under vendor code "EMPL"). Counted among payments to individuals.
 */
export const NV_WITHHELD_LABELS: readonly string[] = ["STATE EMPLOYEE"];

/**
 * Accounting-system vendors that pool many payees or none, shown as not itemized under the state's
 * label: charges between agencies ("Intragovernmental"), expenditure offsets and corrections, the
 * Medicaid drug rebate account, payroll overpayment recoveries and refunds.
 */
export const NV_BULK_LABELS: readonly string[] = [
  NV_NO_VENDOR_LABEL,
  "Intragovernmental",
  "EXPENDITURE OFFSET",
  "VENDOR FOR DRUG CO REBATES",
  "VENDOR FOR PAYROLL OVERPAYMENT",
  "Vendor for Refunds",
];

export const NV_PRIVACY: PrivacyConfig = {
  redactedLabels: NV_WITHHELD_LABELS,
  bulkLabels: NV_BULK_LABELS,
  isIndividualType: (t) => t === "employee",
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  knownOrganizations: new Set(NV_KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(NV_KNOWN_GOVERNMENTS.map(nameKey)),
  // Older rows pad names to 30 characters; some carry doubled spaces or tabs.
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};

/**
 * FY2024 Annual Comprehensive Financial Report (Nevada State Controller), statistical section,
 * "Table 4 - Changes in Fund Balances of Governmental Funds, Last Ten Fiscal Years" (dollars in
 * thousands), row "Total expenditures": PDF page 200 (printed page 180).
 */
export const NV_ACFR = {
  url: "https://www.controller.nv.gov/siteassets/content/financialrpts/acfr/fy-2024-acfr.pdf",
  page: "https://www.controller.nv.gov/financial-reports/annual-comprehensive-financial-report-acfr/",
  path: "data/raw/checkbooks/32/acfr/fy-2024-acfr.pdf",
  pdfPage: 200,
  printedPage: 180,
} as const;

/** Total governmental funds expenditures, in thousands, by fiscal year. */
export const NV_ACFR_EXPENDITURES: Readonly<Record<number, number>> = {
  2015: 9_526_371,
  2016: 10_314_813,
  2017: 10_851_098,
  2018: 11_440_786,
  2019: 11_858_978,
  2020: 11_991_234,
  2021: 13_260_441,
  2022: 18_396_773,
  2023: 18_698_936,
  2024: 21_421_631,
};
