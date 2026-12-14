// City and County of San Francisco: the Controller's Vendor Payments (Vouchers) dataset on DataSF
// (data.sfgov.org, which serves from data.sf.gov; Socrata n9pm-xkyq). Field meanings were checked
// against the values on 2026-12-14 (docs/checkbooks-adding-a-state.md, step 2):
//
// - One row per voucher (a payment request) line, with the City's fiscal year (July to June, named
//   for the year it ends, as text "2025"), the paying department (department_code "AIR" and
//   department "AIR Airport Commission"), program, the type hierarchy (character, object,
//   sub-object), the fund hierarchy, the purchase order and contract, the vendor, and three amounts:
//   vouchers_paid (completed payments), vouchers_pending and vouchers_pending_retainage (requested
//   and not yet paid). The checkbook counts vouchers_paid only.
// - No payment date: fiscal year is the only time field (data_as_of and data_loaded_at are load
//   times), so months are not reported.
// - FY2007-FY2017 come from the City's former accounting system and hold expenditure characters
//   only (Non Personnel Services, Materials & Supplies, Capital Outlay, City Grant Programs, Debt
//   Service, Other Support&Care Of Persons). From FY2018 (the City's current financial system) the
//   records also hold payments charged to balance-sheet accounts (payroll taxes and deferred
//   compensation withheld and passed on, money held for others and passed on), refunds charged to
//   revenue accounts, the Retirement System's and Health Service System's fiduciary payments and
//   aid payments, so FY2017 totals $6.04 billion and FY2018 $9.18 billion. Only FY2018 onward is
//   used, so every year counts the same kinds of records.
// - related_govt_units "YES" marks fiduciary funds and component units included in the City's
//   financial statements (the Retirement System, Health Service System, Community College
//   District, County Education Office, Successor Agency), $3.6-5.7 billion a year from FY2018.
// - The description says payments to employees (reimbursements, garnishments), jury members,
//   witnesses, revenue refunds, judgments and claims, relocation and rehousing, and a variety of
//   human services payments were removed to protect individuals. One-time payees are published as
//   "Single Payment Payees" ($0.2-0.4 billion a year: tax refunds, claims, poll workers and other
//   one-time payments), with no name.
// - non_profit_indicator "X" marks a supplier the IRS lists as a nonprofit (as of the report date).
// - Amounts are dollars with up to four decimals (about 1,000-4,400 rows a year carry fractions of
//   a cent); a few rows a year are negative (corrections), $16-74 million a year.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const SF = {
  /** Code for file names (data/sources/checkbooks-sf.json and the raw manifest). */
  code: "sf",
  placeId: "0667000",
  state: "CA",
  name: "San Francisco",
  /** The City's fiscal year runs July to June and is named for the year it ends. */
  fiscalYearStartMonth: 7,
  /** data.sfgov.org redirects every request to data.sf.gov, which serves the portal. */
  domain: "data.sf.gov",
  dataset: "n9pm-xkyq",
  datasetUrl: "https://data.sfgov.org/d/n9pm-xkyq",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/0667000",
  /** The first year of the City's current financial system in the dataset. */
  firstYear: 2018,
  /** The latest complete fiscal year: FY2027 (July 2026 to June 2027) is in progress. */
  lastYear: 2026,
  topPayees: 100,
  /** data.sf.gov's robots.txt asks for one request a second; requests are spaced a bit more. */
  crawlDelayMs: 1500,
  terms:
    "Open Data Commons Public Domain Dedication and License (PDDL) 1.0 (http://opendatacommons.org/licenses/pddl/1.0/), as the dataset's license field says. Attribution given by the publisher: SF Controller's Office (http://openbook.sfgov.org).",
} as const;

/**
 * The City's audited totals: the FY2024 ACFR's statistical section, "Changes in Net Position, Last
 * Ten Fiscal Years" (accrual basis), Total primary government expenses (governmental and
 * business-type activities: the Airport, the Municipal Transportation Agency, the Port, the water,
 * power and sewer utilities and the hospitals), in thousands of dollars. FY2025 and FY2026 ACFRs
 * are linked only through api.sf.gov, whose robots.txt disallows all agents, so they are not used.
 */
export const SF_ACFR = {
  url: "https://www.sf.gov/sites/default/files/2024-12/CCSF%20ACFR%20FY2024%20%28Final%20-%20Upload%20v2%29.pdf",
  pageUrl: "https://www.sf.gov/annual-comprehensive-financial-reports-acfr",
  file: "ccsf-acfr-fy2024.pdf",
  pages: "PDF page 291, printed page 275",
  /** The figure printed for each year, as the PDF's text shows it. */
  totalExpensesThousands: {
    2018: 10_194_133,
    2019: 10_630_132,
    2020: 12_023_583,
    2021: 12_585_731,
    2022: 11_211_694,
    2023: 13_428_337,
    2024: 14_915_333,
  } as Readonly<Record<number, number>>,
} as const;

const OLD_SYSTEM =
  "Published from the City's former accounting system, whose records hold expenditure accounts only: none of the payments charged to balance-sheet or revenue accounts (payroll taxes and deferred compensation withheld and passed on, money held for others, refunds), fiduciary benefit payments or aid payments that the dataset holds from FY2018, $3.1 billion of FY2018's $9.2 billion. A total for this year would not be comparable with FY2018 onward.";

export const SF_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [2015, 2016, 2017].map(
  (fiscalYear) => ({ fiscalYear, reason: OLD_SYSTEM }),
);

/** The label the City publishes in place of a one-time payee's name. */
export const SINGLE_PAYMENT_LABEL = "Single Payment Payees";

/** The dataset's nonprofit flag ("X"), used as the payee's entity type. */
export const NONPROFIT_TYPE = "IRS-listed nonprofit";
export const payeeTypeOf = (flag: string): string | null =>
  flag.trim().toUpperCase() === "X" ? NONPROFIT_TYPE : null;

export const SF_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [SINGLE_PAYMENT_LABEL],
  isIndividualType: () => false,
  isOrganizationType: (t) => t === NONPROFIT_TYPE,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies and joint ventures whose names
  // carry no legal form or institution word. Left out as doubtful: a one-word name ("CONNECTION"),
  // an abbreviation ("ACJV"), a housing partnership's short name and a claims administrator's
  // account named for the City.
  knownOrganizations: new Set(
    [
      "BLUE SHIELD OF CALIF",
      "XTECH",
      "GOLDEN GATE CONSTRUCTORS",
      "NEW SOUTH PARKING-CALIFORNIA GP",
      "GOLDEN GATE PETROLEUM",
      "BROWN & CALDWELL",
      "IMPARK",
      "COMPLETE COACH WORKS",
      "A T & T",
      "SKANSKA CONSTRUCTORS",
      "GENFARE",
    ].map(nameKey),
  ),
  // Public bodies: the California Public Employees' Retirement System, the City's own workers'
  // compensation divisions and the In-Home Supportive Services Public Authority.
  knownGovernments: new Set(
    [
      "CALPERS",
      "CCSF TPA WORKERS COMP DIVISION",
      "CCSF HRD WORKERS COMP DIVISION",
      "SF IN-HOME SPPRTIV SVCS (IHSS) PUBL AUTH",
    ].map(nameKey),
  ),
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};

/** Readable names for the department labels the dataset abbreviates (after its code prefix). */
export const SF_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "GSA - City Administrator": "General Services Agency - City Administrator",
  "GSA - Technology": "General Services Agency - Technology",
  "SF Communtiy College Dist": "San Francisco Community College District",
  "Children & Families Commsn": "Children and Families Commission",
  "Children;Youth & Families": "Children, Youth and Their Families",
  "Commty Invest & Infrstrctr": "Office of Community Investment and Infrastructure",
  "SF County Transprtn Auth": "San Francisco County Transportation Authority",
  "Dept of Early Childhood": "Department of Early Childhood",
  "Police Accountabilty": "Department of Police Accountability",
  "Economic & Wrkfrce Dvlpmnt": "Economic and Workforce Development",
  "General City - Unallocated": "General City Responsibilities",
  "General City -Data Cleanup": "General City Responsibilities",
  "Municipal Transprtn Agncy": "Municipal Transportation Agency",
  "Public Utilities Commsn": "Public Utilities Commission",
  "Recreation & Park Commsn": "Recreation and Park Commission",
  "Dept of Sanitation & Sts": "Department of Sanitation and Streets",
  "Shrf Dept Ofc Inspctr Genl": "Sheriff's Department Office of Inspector General",
  "Transbay Joint Power Auth": "Transbay Joint Powers Authority",
  "Status of Women": "Department on the Status of Women",
  "Assessor - Recorder": "Assessor-Recorder",
};

/** Agency label for records published without a department. */
export const NO_DEPARTMENT = "Department not recorded";

/** "AIR Airport Commission" → "Airport Commission"; "DT  GSA - Technology" → its readable name. */
export function sfAgencyName(raw: string): string {
  const name = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[A-Z]{2,3} (?=\S)/, "");
  if (name === "") return NO_DEPARTMENT;
  return SF_AGENCY_NAMES[name] ?? name;
}
