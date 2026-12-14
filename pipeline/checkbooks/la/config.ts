// City of Los Angeles: the Controller's "Checkbook L.A. Data" dataset on the City's Socrata portal
// (controllerdata.lacity.org, pggv-e4fn; data.lacity.org/d/pggv-e4fn redirects there), which powers
// the Controller's Checkbook LA application. Field meanings were checked against the values on
// 2026-12-14 (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per payment line: fiscal_year (the City's fiscal year, July to June, named for the year
//   it ends), fiscal_month_number (1 = July ... 12 = June; it agrees with transaction_date except
//   for under $0.3 million of Harbor lines), transaction_date, department_name, vendor_name,
//   dollar_amount, fund, account_code and account_name, expenditure_type, payment_status and
//   data_source, the system the line comes from.
// - data_source names four payment systems: FMS (the City's Financial Management System: the
//   Council-controlled departments, the pension departments and the City's trust funds), LADWP
//   (Water and Power), HARBOR-ERP (the Port of Los Angeles; a new system from FY2025, which writes
//   "Paid" and leaves expenditure_type blank on its lines, and names the account instead) and
//   LAWA-SAP (Los Angeles World Airports). Airports lines stop at October 28, 2021: FY2022 holds
//   four months of them and later years none.
// - payment_status is PAID or CANCELLED. A cancelled payment is a second, negative line with the
//   same transaction id, invoice and account as the paid line (checked on FY2024 lines), so every
//   figure nets the two.
// - expenditure_type is the City's class of the account (Supplies & Other Services, Contributions
//   to Other Agencies, Improvements Other Than Buildings, ...). For FMS, account_code and
//   account_name name the appropriation account ("003040 CONTRACTUAL SERVICES", "009792 POLICE
//   LIABILITY PAYOUTS", "43WC82 LAHSA INSIDE SAFE"); for LADWP they name the fund ("51 POWER
//   REVENUE FUND"); LAWA records one class and one account for every line.
// - Balance-sheet classes carry money the City passes on: amounts withheld from pay (federal and
//   state income tax, deferred compensation, dues and insurance; "Accrued Wages & Related Lia
//   Pay"), the pension departments' transfers to their investment custodian ("Short-Term
//   Investments"), school fees collected for the school district and refundable deposits
//   ("Deposits Payable"), and refunds recorded against revenue classes.
// - Withheld names: the City writes "PRIVACY-<department>" in place of a payee's name
//   ("PRIVACY-LOS ANGELES HOUSING", "PRIVACY-POLICE"), 1-3% of a year's dollars. Other people are
//   listed by name (refunds, reimbursements, settlements), so the name detector decides. There is
//   no entity type.
// - LADWP names carry " C/O OFFICE OF THE TREASURER" and some a vendor number in parentheses
//   ("HENKELS & MC COY WEST, LLC (47653-2)"); both are stripped before grouping.
// - Amounts are dollars and cents (a few with a third decimal).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const LA = {
  /** Code for file names (data/sources/checkbooks-la.json and the raw manifest). */
  code: "la",
  placeId: "0644000",
  state: "CA",
  name: "Los Angeles",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  domain: "controllerdata.lacity.org",
  dataset: "pggv-e4fn",
  datasetUrl: "https://controllerdata.lacity.org/d/pggv-e4fn",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0644000",
  /** FY2018 (July 2017), the dataset's first fiscal year ("Data since fiscal year 2018"). */
  firstYear: 2018,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress. */
  lastYear: 2026,
  topPayees: 100,
  /** robots.txt of controllerdata.lacity.org: "Crawl-delay: 1". Requests are kept further apart. */
  crawlDelayMs: 1500,
  terms:
    "Creative Commons Attribution 4.0 International (http://creativecommons.org/licenses/by/4.0/legalcode), the license attached to the dataset on the portal; attribution: Controller (City of Los Angeles Controller's Office, Checkbook L.A. Data). The license was read on the dataset's metadata on December 14, 2026.",
} as const;

/** The FY2025 ACFR, published by the Controller (linked from controller.lacity.gov/reports). */
export const LA_ACFR = {
  url: "https://pafr25.lacontroller.app/documents/City_of_LA_-_FY25_ACFR_Final.pdf",
  pageUrl: "https://controller.lacity.gov/reports",
  file: "City_of_LA_-_FY25_ACFR_Final.pdf",
  /** Statistical section, "Changes in Fund Balances - Governmental Funds, Modified Accrual Basis
   *  of Accounting, Last Ten Fiscal Years", printed pages 377-378. */
  pages: "Statistical Section, printed pages 377-378",
  /** TOTAL EXPENDITURES of the governmental funds, in thousands of dollars. */
  totalExpendituresThousands: {
    2016: 7_520_693,
    2017: 7_626_332,
    2018: 7_916_630,
    2019: 8_621_170,
    2020: 9_102_911,
    2021: 9_464_613,
    2022: 9_695_563,
    2023: 9_939_996,
    2024: 12_021_529,
    2025: 11_686_528,
  } as Readonly<Record<number, number>>,
} as const;

/** Fiscal years before FY2018 are not in the dataset (a handful of stray older rows aside). */
export const LA_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [2015, 2016, 2017].map(
  (fiscalYear) => ({
    fiscalYear,
    reason:
      "Checkbook L.A. Data starts with FY2018 (July 2017); its description says it holds data since fiscal year 2018. The six lines it holds for earlier years (FY2006, FY2007 and FY2011, $0.1 million) are not a year of payments.",
  }),
);

/** The City's prefix for a withheld payee name ("PRIVACY-LOS ANGELES HOUSING"). */
export const PRIVACY_PREFIX = /^\s*PRIVACY\s*-/i;
/** Every "PRIVACY-<department>" spelling is read as this one label. */
export const PRIVACY_LABEL = "PRIVACY";

/**
 * Strip what the payment systems add to a name: the "PRIVACY-<department>" label becomes
 * "PRIVACY"; LADWP's " C/O OFFICE OF THE TREASURER" and a trailing vendor number in parentheses
 * ("(47653-2)", "(3880480)") are removed.
 */
export function laCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (PRIVACY_PREFIX.test(name)) return PRIVACY_LABEL;
  return name
    .replace(/\s*C\/O OFFICE OF THE TREASURER$/i, "")
    .replace(/\s*\(\d[\d-]*\)$/, "")
    .replace(/\s*\(\d[\d-]*\)(?=\s)/, "")
    .trim();
}

export const LA_PRIVACY: PrivacyConfig = {
  redactedLabels: [PRIVACY_LABEL],
  bulkLabels: [],
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies, nonprofits and banks whose
  // names carry no legal form or institution word. Left out as doubtful: law firms named for their
  // partners ("Law Offices of ...", "Engstrom, Lipscomb & Lack APC", "Edelson PC") and names that
  // could be a person's.
  knownOrganizations: new Set(
    [
      "BLUE CROSS OF CALIFORNIA",
      "WEBCOR/OBAYASHI/LYLES AJV",
      "MYERS AND SONS - GRIFFITH",
      "ONESOURCE DISTRIBUTORS",
      "SPINIELLO COMPANIES",
      "LAX INTEGRATED EXPRESS",
      "GRAINGER",
      "DESTINATION CRENSHAW",
      "ABM AVIATION",
      "QUANTA INFRASTRUCTURE",
      "POWEREX",
      "MCCARTHY-CDM SMITH",
      "HOPE THE MISSION",
      "GENERAL DYNAMICS INFORMATION",
      "EVERYTABLE, PBC",
      "EMPIRE BROKERAGE & REAL ESTATE",
      "CURATIVE-KORVA",
      "AIRBUS HELICOPTERS",
    ].map(nameKey),
  ),
  // Public bodies with no institution word in their names: the Southern California Public Power
  // Authority, the Los Angeles County Metropolitan Transportation Authority and the Los Angeles
  // Regional Interoperable Communications System authority.
  knownGovernments: new Set(["SCPPA", "LACMTA", "LA-RICS"].map(nameKey)),
  cleanName: laCleanName,
};

/** Readable names for department labels the dataset abbreviates or spells two ways. */
export const LA_AGENCY_NAMES: Readonly<Record<string, string>> = {
  NON_DEPARTMENTAL: "Non-Departmental",
  PENSION: "Fire and Police Pensions",
  HARBOR: "Harbor (Port of Los Angeles)",
};

/** Label for lines published without a department. */
export const NO_DEPARTMENT = "Department not recorded";
