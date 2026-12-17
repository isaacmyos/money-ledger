// New York: the Office of the State Comptroller's Open Book New York State Payments, read from its
// "Entire Fiscal Year" tab-delimited exports. The fiscal year runs April 1 to March 31.
//
// Fields, checked against the values (docs/checkbooks-adding-a-state.md, step 2):
// - "Agency/Business Unit" is the paying agency. Some payment types (the unemployment benefit run,
//   some school aid, refunds) spell it in capitals ("LABOR, DEPARTMENT OF"); both spellings are one
//   agency, combined by name.
// - "Purpose" is the Statewide Financial System account description ("Local Grants And Public
//   Assist", "Highway/Roads"). It has no code. A voucher charged to several accounts lists them all,
//   joined by "; " (4-10% of dollars a year).
// - "Vendor ID" is a ten-character id whose first two characters mark the kind of payee: 10 and 11
//   are registered vendors (companies, nonprofits, governments and people); 01 pools of one-time
//   payees named for the pool ("UCS JURORS - ONLY", "SUNY STUDENT CLAIMS"); 02 refund accounts
//   ("RFND DTF PASS THROUGH ENTITY TAX"); 03 debt service, trustee and dedicated bank accounts
//   ("DS024 JPMORGAN CHASE BANK", "NYS ERS"); 04 state agencies and state accounts ("NYS DEPT OF
//   LABOR UI CLEARING ACCOUNT"); 05 other states' unemployment agencies; 06 property owners paid
//   for land; 0R zero-dollar refund-of-appropriation entries.
// - "CONFIDENTIAL" is the Comptroller's label for a payee whose name is withheld.
// - There are no canceled or voided payments in the export; negative amounts (about 9,000 a year,
//   under 0.1% of dollars) are corrections and are kept, as the Comptroller's own totals keep them.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { classifyName } from "../lib/person.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";

export const NY = {
  st: "ny",
  fips: "36",
  postal: "NY",
  name: "New York",
  fiscalYearStartMonth: 4,
  checkbookUrl: "https://wwe2.osc.state.ny.us/transparency/checkbook/chkbkMain.cfm",
  exportUrl: "https://wwe2.osc.state.ny.us/transparency/checkbook/exportData.cfm",
  reportUrl: "https://wwe2.osc.state.ny.us/transparency/checkbook/checkBookRpt.cfm",
  acfrIndexUrl: "https://www.osc.ny.gov/reports/finance",
  rawDir: "data/raw/checkbooks/36",
  /** The first fiscal year Open Book publishes (payments since April 1, 2012). */
  firstYear: 2013,
  /** The latest complete fiscal year (FY2026 ended March 31, 2026). */
  lastYear: 2026,
  topPayees: 100,
} as const;

/** The ACFR's file name on osc.ny.gov for a fiscal year (the name changed with the FY2022 report). */
export function nyAcfrUrl(fy: number): string {
  const name =
    fy <= 2021
      ? `comprehensive-annual-financial-report-${fy}.pdf`
      : `annual-comprehensive-financial-report-${fy}.pdf`;
  return `https://www.osc.ny.gov/files/reports/finance/pdf/${name}`;
}

/** The payee kinds the rules and the privacy config use, from the Vendor ID and the name. */
export const PAYEE_KINDS = {
  pooled: "Pooled one-time payees (Vendor ID 01)",
  refund: "Refund account (Vendor ID 02)",
  refundOfAppropriation: "Refund of appropriation entry (Vendor ID 0R)",
  stateAccount: "State agency, account or trustee (Vendor ID 03, 04)",
  otherState: "Other state's agency (Vendor ID 05)",
  withheld: "Name withheld by the Comptroller",
  stateAuthority: "State public authority",
  schoolDistrict: "School district or BOCES",
  charterSchool: "Charter school",
  localGovernment: "Local government",
  college: "College or university",
  person: "Name reads as a person's",
  benefitRun: "Unemployment benefit run",
  vendor: "Registered vendor",
} as const;
export type PayeeKind = (typeof PAYEE_KINDS)[keyof typeof PAYEE_KINDS];

/** Statewide public authorities and public benefit corporations created by the state. */
const STATE_AUTHORITY =
  /URBAN DEVELOPMENT CORP|EMPIRE STATE DEVELOPMENT|DORMITORY AUTHORITY|^DASNY$|METROPOLITAN TRANSPORTATION AUTH|METRO TRANS AUTH|HOUSING FINANCE AGENCY|HOUSING TRUST FUND CORP|ENVIRONMENTAL FACILITIES|ENERGY RESEARCH AND|THRUWAY AUTHORITY|POWER AUTHORITY|STATE BRIDGE AUTHORITY|BATTERY PARK CITY|MORTGAGE AGENCY|JOB DEVELOPMENT AUTH|OLYMPIC REGIONAL DEV|HUDSON RIVER PARK TRUST|ROSWELL PARK CANCER INSTITUTE|STATE OF NEW YORK MUNICIPAL BOND|NEW YORK CONVENTION CENTER|LONG ISLAND POWER AUTH|NATURAL HERITAGE TRUST|CITY UNIVERSITY CONSTRUCTION FUND|STATE UNIVERSITY CONSTRUCTION FUND/;
const SCHOOL_DISTRICT =
  /SCHOOL DISTRICT|SCHOOL DIST\b|\bSCH DIST\b|\bU ?F ?S ?D\b|\bC ?S ?D\b|CENTRAL SCHOOL|\bBOCES\b|BOARD OF COOPERATIVE|\bBD OF COOP/;
const CHARTER_SCHOOL = /CHARTER SCHOOL|CHARTER SCH\b|\bCS\b.*\bCHARTER\b/;
const LOCAL_GOVERNMENT =
  /\b(COUNTY|CITY|TOWN|VILLAGE) OF\b|^(COUNTY|CITY|TOWN|VILLAGE) |\bFIRE DISTRICT\b|\bFIRE DIST\b|\bAUTHORITY\b|\bWIB - |WORKFORCE (INVESTMENT|DEVELOPMENT) BOARD|SOIL (AND|&) WATER CONSERVATION|PUBLIC LIBRARY|LIBRARY SYSTEM|\b(SEWER|WATER|IMPROVEMENT) DISTRICT\b|\bCOUNTY (TREASURER|COMMISSIONER|DEPARTMENT|DEPT|CLERK|SHERIFF)\b|\bCOUNTY\b.*\bDEPT\b|INDUSTRIAL DEVELOPMENT AGENCY|\bIDA\b/;
const COLLEGE =
  /UNIVERSITY|COLLEGE|INSTITUTE OF TECHNOLOGY|FASHION INST|POLYTECHNIC|SEMINARY|MESIVTA|YESHIVA/;

/** What kind of payee this is, from the first two characters of its Vendor ID and its name. */
export function nyPayeeKind(vendorId: string, name: string): PayeeKind {
  const prefix = vendorId.slice(0, 2);
  const n = name.trim().toUpperCase();
  if (prefix === "01") return PAYEE_KINDS.pooled;
  if (prefix === "02") return PAYEE_KINDS.refund;
  if (prefix === "0R") return PAYEE_KINDS.refundOfAppropriation;
  if (n === "CONFIDENTIAL" || n === "") return PAYEE_KINDS.withheld;
  if (prefix === "03" || prefix === "04") return PAYEE_KINDS.stateAccount;
  if (prefix === "05") return PAYEE_KINDS.otherState;
  if (NY_BULK_PAYEES.includes(n)) return PAYEE_KINDS.benefitRun;
  if (STATE_AUTHORITY.test(n)) return PAYEE_KINDS.stateAuthority;
  if (CHARTER_SCHOOL.test(n)) return PAYEE_KINDS.charterSchool;
  if (SCHOOL_DISTRICT.test(n)) return PAYEE_KINDS.schoolDistrict;
  if (LOCAL_GOVERNMENT.test(n)) return PAYEE_KINDS.localGovernment;
  if (classifyName(n).kind === "person") return PAYEE_KINDS.person;
  if (COLLEGE.test(n)) return PAYEE_KINDS.college;
  return PAYEE_KINDS.vendor;
}

const GOVERNMENT_KINDS = new Set<string>([
  PAYEE_KINDS.stateAccount,
  PAYEE_KINDS.otherState,
  PAYEE_KINDS.stateAuthority,
  PAYEE_KINDS.schoolDistrict,
  PAYEE_KINDS.localGovernment,
]);
const ORGANIZATION_KINDS = new Set<string>([PAYEE_KINDS.charterSchool, PAYEE_KINDS.college]);

/** The unemployment benefit run: one payee line for all claimants, paid by the Labor Department. */
export const NY_BULK_PAYEES = ["UNEMPLOYMENT INSURANCE BENEFITS"];

/**
 * The privacy config for one year. Pools of one-time payees (Vendor ID 01) stand for the people
 * paid, so they are withheld like "CONFIDENTIAL"; refund accounts (02, 0R) and the unemployment
 * benefit run are bulk lines without a payee, shown as not itemized under their own labels.
 */
export function nyPrivacy(
  pooledNames: readonly string[],
  bulkNames: readonly string[],
): PrivacyConfig {
  return {
    redactedLabels: ["CONFIDENTIAL", ...pooledNames],
    bulkLabels: [...NY_BULK_PAYEES, ...bulkNames],
    // The export has no entity type for people; people are found by name (person.ts).
    isIndividualType: () => false,
    isOrganizationType: (t) => ORGANIZATION_KINDS.has(t),
    isGovernmentType: (t) => GOVERNMENT_KINDS.has(t),
    knownOrganizations: new Set(NY_KNOWN_ORGANIZATIONS.map(nameKey)),
    knownGovernments: new Set(NY_KNOWN_GOVERNMENTS.map(nameKey)),
  };
}

/** Reviewed with `run.ts --review`: top payees whose names carry no legal form or institutional
 *  word, each checked to be an organization (never a person). */
export const NY_KNOWN_ORGANIZATIONS: string[] = [
  // Health insurers paid premiums for the State Health Insurance Program and health programs.
  "EMPIRE BLUE CROSS BLUE SHIELD",
  "EXCELLUS - DSH- BLUE CROSS BLUE SHIELD",
  "EXCELLUS -PGP- BLUE CROSS BLUE SHIELD",
  "HIGHMARK WESTERN & NORTHEASTERN NEW YORK",
  // Construction joint ventures of contracting companies (El Sol Contracting, Defoe Corp,
  // Posillico Civil), paid for highway and bridge work.
  "EL SOL DEFOE JV",
  "POSILLICO EL SOL JV",
];
/** Reviewed public bodies whose names carry no evidence. */
export const NY_KNOWN_GOVERNMENTS: string[] = [
  "NYS TEACHERS RETIREMENT SYSTEM",
  "US SOCIAL SECURITY ADMINISTRATION",
  "NYS THRUWAY STABILIZATION ESCROW ACCOUNT",
];

/** Acronyms kept uppercase in agency names. */
export const NY_ACRONYMS = new Set(["CUNY", "SUNY", "NYS", "MTA"]);

/**
 * "Addiction Services and Supports, Office of" → "Office of Addiction Services and Supports";
 * "AGING, STATE OFFICE FOR THE" → "State Office for the Aging". Capitalized spellings are title
 * cased first, so both spellings of an agency get the same name and combine.
 */
export function nyAgencyName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  const m = /^(.+?), ((?:.+ )?(?:of|for|on)(?: the)?)( \(.+\))?$/i.exec(trimmed);
  const flipped = m ? `${m[2]} ${m[1]}${m[3] ?? ""}` : trimmed;
  if (flipped !== flipped.toUpperCase()) return flipped.charAt(0).toUpperCase() + flipped.slice(1);
  return readableAgencyName(flipped, NY_ACRONYMS);
}
