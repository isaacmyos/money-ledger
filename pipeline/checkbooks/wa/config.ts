// Washington: the Legislature's Fiscal Information site (fiscal.wa.gov), run by the LEAP Committee
// with the Office of Financial Management (OFM), publishes the Open Checkbook's vendor payments as
// one Excel workbook per biennium (VendorPayments1315.xlsx to VendorPayments2527.xlsx), linked
// from https://fiscal.wa.gov/Spending/Checkbook. Field meanings were checked against the values,
// not only the column labels (docs/checkbooks-adding-a-state.md, step 2):
// - Columns (labels differ by biennium, so columns are found by name): Bien ("2025-27"), FY
//   ("2026"), FMonth (the month of the biennium, "01" for July of its first year to "24" for June
//   of its second; written "1" without padding in 2015-17), Agy (three-digit agency code),
//   Agency, Object (one letter: C, E, G, J, N, P, S, T, F), Category (the object's name), Subobj
//   (two letters, "NB"), SubCategory (the sub-object's name), Vendor, Amount.
// - Each row is a sum of payments by month, agency, sub-object and vendor (the workbook's query is
//   "BI_VendorSummaryExtract"), not one payment, so there are no payment counts.
// - One sheet per fiscal year; every row carries the sheet's fiscal year and a month inside it.
//   The workbook for the current biennium (2025-27) also holds FY2027 to date, which is left out.
// - Vendor is the payee, as AFRS (the state's accounting system) names it, cut at 32 characters.
//   People are written "LAST  FIRST M" (two spaces) or "LAST, FIRST"; public bodies are often
//   written the same way ("GIG HARBOR  CITY OF"). Some adult family homes carry asterisks or "#"
//   before their names. No payee name is withheld or replaced by a label: per LEAP's disclaimer,
//   payments exempt from disclosure are left out of the checkbook altogether.
// - Amounts are dollars with float noise ("4663.1499999999996"); about 400-1,500 lines a biennium
//   are negative (refunds and corrections), kept as published.
// - The disclaimer (DisclaimerWAVendorCB.pdf) lists what is excluded: state employee salaries and
//   benefits, payments exempt from disclosure, state apportionment payments to school districts,
//   state debt service payments, payments made through other state payment systems (lottery
//   prizes, workers' compensation, higher education institutions' payments, some DSHS client
//   payments), and revenue refunds.
import { classifyName } from "../lib/person.ts";
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const WA = {
  st: "wa",
  fips: "53",
  postal: "WA",
  name: "Washington",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/53",
  page: "https://fiscal.wa.gov/Spending/Checkbook",
  disclaimer: "https://fiscal.wa.gov/Spending/DisclaimerWAVendorCB.pdf",
  /** FY2014 is the first year of the first published biennium (2013-15). */
  firstYear: 2014,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  topPayees: 100,
} as const;

export const WA_TERMS =
  "Public record of the State of Washington, published by the Legislative Evaluation and Accountability Program (LEAP) Committee with the Office of Financial Management on the Fiscal Information website under RCW 44.48.150; no license is stated. LEAP's disclaimer says the checkbook data have not been audited.";

/** Biennia published (first fiscal year of each): 2013-15 (FY2014-FY2015) to 2025-27. */
export const BIENNIA = [2014, 2016, 2018, 2020, 2022, 2024, 2026] as const;

/** "1315" for the biennium whose first fiscal year is 2014 (July 2013 to June 2015). */
export function bienniumCode(firstFy: number): string {
  const a = String((firstFy - 1) % 100).padStart(2, "0");
  const b = String((firstFy + 1) % 100).padStart(2, "0");
  return `${a}${b}`;
}

export const workbookUrl = (firstFy: number) =>
  `https://fiscal.wa.gov/Spending/VendorPayments${bienniumCode(firstFy)}.xlsx`;

export const workbookPath = (firstFy: number) =>
  `${WA.rawDir}/VendorPayments${bienniumCode(firstFy)}.xlsx`;

/** The biennium (its first fiscal year) holding a fiscal year. */
export const bienniumOf = (fy: number) => (fy % 2 === 0 ? fy : fy - 1);

/** Calendar month ("2025-07") of a biennium month (1 = July of the biennium's first year). */
export function calendarMonth(bienniumFirstFy: number, fmonth: number): string {
  if (!Number.isInteger(fmonth) || fmonth < 1 || fmonth > 24)
    throw new Error(`Biennium month out of range: ${fmonth}`);
  const index = fmonth - 1 + 6; // months since January of the year before the first fiscal year
  const year = bienniumFirstFy - 1 + Math.floor(index / 12);
  return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Fiscal year of a biennium month: months 1-12 are the first fiscal year, 13-24 the second. */
export const fiscalYearOfMonth = (bienniumFirstFy: number, fmonth: number) =>
  fmonth <= 12 ? bienniumFirstFy : bienniumFirstFy + 1;

/**
 * One label per agency code: six agencies kept their code and changed their label (renamed, or
 * relabeled by LEAP) between biennia. Their earlier labels are combined under the latest one.
 */
const AGENCY_LABELS: Readonly<Record<string, string>> = {
  "Legislative Support Svcs": "Office of Legislative Support Svcs",
  "Consolidated Technology Services": "Washington Technology Solutions",
  "Liquor Control Board": "Liquor and Cannabis Board",
  "Council for Higher Education": "Student Achievement Council",
  "Childhood Deafness & Hearing Loss": "Deaf and Hard of Hearing Youth",
  "Rec and Conservation Funding Board": "Recreation and Conservation Office",
};

export function waAgencyName(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim();
  return AGENCY_LABELS[t] ?? t;
}

/** Asterisks and "#" (adult family homes' markers), padding and repeated spaces removed. */
export function waCleanName(raw: string): string {
  return raw.replace(/[*#]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * AFRS writes people as "LAST  FIRST M" (two spaces between the parts) or "LAST, FIRST". A raw
 * name in either form with no organization signal (legal form or institution word) is taken as a
 * person. Public bodies written the same way ("GIG HARBOR  CITY OF") have institution words.
 */
export function afrsPersonForm(raw: string): boolean {
  const n = raw.replace(/[*#]+/g, " ").trim();
  const part = "[A-Za-z][A-Za-z'.-]*(?: [A-Za-z][A-Za-z'.-]*){0,3}";
  const twoSpace = new RegExp(`^${part} {2,}${part}$`);
  const comma = new RegExp(`^${part}, ?${part}$`);
  if (!twoSpace.test(n) && !comma.test(n)) return false;
  if (/\b(CITY|TOWN|PORT|COUNTY|STATE) OF\b/i.test(n)) return false;
  return classifyName(n.replace(/,/g, " ").replace(/\s+/g, " ")).kind !== "organization";
}

/** The state type given to payees in the AFRS person form: counted with payments to individuals. */
export const PERSON_FORM_TYPE = "AFRS person name form (LAST  FIRST or LAST, FIRST)";
/** Public bodies by name (counties written "KING CO", cities, school and other districts, tribes,
 *  Washington state agencies and colleges): set from `waPayeeType` in categories.ts, so such
 *  payees are listed as governments. Read only after every person check. */
export const PUBLIC_BODY_TYPE = "public body by name";

/** "GIG HARBOR  CITY OF" → "CITY OF GIG HARBOR"; "SEATTLE  CITY OF HUMAN SERVICES" → "CITY OF
 *  SEATTLE HUMAN SERVICES". Other names have their spaces squeezed. */
export function waDisplayName(spelling: string): string {
  const m = /^(.+?)\s{2,}(CITY|TOWN|PORT|COUNTY|STATE) OF\b\s*(.*)$/.exec(spelling);
  const out = m ? `${m[2]} OF ${m[1]}${m[3] ? ` ${m[3]}` : ""}` : spelling;
  return out.replace(/\s+/g, " ").trim();
}

/**
 * Reviewed with `run.ts --review` (2026-12-12): organizations whose names carry no legal form or
 * institutional word. Each was checked against the agencies and sub-objects that paid it.
 */
const KNOWN_ORGANIZATIONS: string[] = [
  "YAKIMA VALLEY FARM WORKERS CLINI", // community health center (nonprofit), paid by HCA
  "REGENCE BLUESHIELD", // health insurer, public employee benefit plans (HCA)
  "HOPELINK", // social services nonprofit, Medicaid transportation broker (HCA)
  "COORDINATED CARE OF WASHINGTON I", // Medicaid managed-care plan (HCA)
  "UNITEDHEALTHCARE OF WASHINGTON", // Medicaid managed-care plan (HCA)
  "AMBITIONS OF WASHINGTON", // supported living provider (DSHS)
  "SISTER'S OF PROVIDENCE - PROVIDE", // Providence hospital system (HCA)
  "PEACEHEALTH", // hospital system (HCA)
  "BLOODWORKS", // blood bank nonprofit (HCA)
  "HEALTHPOINT", // community health centers (HCA)
  "EASTSIDE CORRIDOR CONSTRUCTORS", // highway construction contractor (WSDOT, highway construction)
  "NORTHUP CONSTRUCTORS", // highway construction contractor (WSDOT, highway construction)
  // Companies and nonprofits whose words read as a public body's (DIST, FEDERAL, STATE):
  "SKANSKA USA CIVIL WEST CA DIST", // highway construction contractor (WSDOT)
  "ACI FEDERAL", // contractor
  "WASHINGTON STATE CHILD CARE RES", // Child Care Resources, nonprofit (DCYF)
  "WASHINGTON STATE CHILD CARE", // the same nonprofit, shorter spelling
];

/** Reviewed public bodies whose names carry no government word. */
const KNOWN_GOVERNMENTS: string[] = [
  "SEATTLE KING CTY DPT OF HEALTH", // Public Health - Seattle & King County
  "TACOMA PUBLIC UTILITIES", // City of Tacoma's utilities
];

export const WA_PRIVACY: PrivacyConfig = {
  // LEAP leaves out payments exempt from disclosure rather than labeling them, so there are no
  // withheld-name labels and no lines without a payee.
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: (t) => t === PERSON_FORM_TYPE,
  isOrganizationType: () => false,
  isGovernmentType: (t) => t === PUBLIC_BODY_TYPE,
  knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
  cleanName: waCleanName,
};
