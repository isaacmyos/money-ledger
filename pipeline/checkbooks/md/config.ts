// Maryland: the Department of Budget and Management's "State of Maryland Payments Data" on the
// state open data portal (opendata.maryland.gov 7syw-q4cy), the data behind the vendor payments
// site (vendorpayments.maryland.gov). Field meanings were checked against the values, not only the
// column labels (docs/checkbooks-adding-a-state.md, step 2):
// - Each row is one payee's total for a fiscal year from one agency, at one ZIP code: not a single
//   payment. A payee paid by several agencies, or at several ZIP codes, has several rows.
// - Only payees paid $25,000 or more in the fiscal year are listed (the smallest payee totals are
//   exactly $25,000); smaller payees are not in the data at all.
// - `fiscal_period` is 1 on every row and `date` is January 1 of the fiscal year's number, so the
//   data has no months.
// - `category` is "Vendor Payment" on every row through FY2019; from FY2020 it holds the paying
//   agency's budget code ("M00" Health, "R00" Education, "X00" debt service, "6xx" capital
//   programs). There is no object, account or expense code, no payee type and no individual flag.
// - No amount is negative and no payee name is empty; no withheld-name label appears.
// - The dataset's title says "FY2008 to FY2024", but it holds FY2008 to FY2027 (in progress).
import type { PrivacyConfig } from "../lib/privacy.ts";
import { classifyName } from "../lib/person.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";

export const MD = {
  st: "md",
  fips: "24",
  postal: "MD",
  name: "Maryland",
  fiscalYearStartMonth: 7,
  domain: "opendata.maryland.gov",
  /** "State of Maryland Payments Data: FY2008 to FY2024" (holds FY2008 to the current year). */
  dataset: "7syw-q4cy",
  datasetUrl:
    "https://opendata.maryland.gov/Budget/State-of-Maryland-Payments-Data-FY2008-to-FY2024/7syw-q4cy",
  /** The dataset starts in FY2008. */
  firstYear: 2008,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  /** Payees paid less than this in a fiscal year are not published. */
  thresholdDollars: 25_000,
  topPayees: 100,
} as const;

/** The Comptroller of Maryland's FY2025 ACFR, for the state ledger comparison (see run.ts). */
export const MD_ACFR = {
  url: "https://www.marylandcomptroller.gov/content/dam/mdcomp/md/reports/financial/2025-acfr-accessible.pdf",
  path: "data/raw/checkbooks/md/acfr/2025-acfr-accessible.pdf",
  /** PDF page of "Changes in Net Position – Last Ten Fiscal Years" (printed page 223). */
  pdfPage: "239",
} as const;

/**
 * "Governmental activities: Expenses" (accrual basis), in thousands, from the FY2025 ACFR's
 * statistical section, "Changes in Net Position – Last Ten Fiscal Years" (printed page 223, PDF
 * page 239). Business-type activities (unemployment insurance, the Lottery, the Transportation
 * Authority) are left out: their benefits and prizes are not in the payments data.
 * tests/checkbooks/md.test.ts re-reads these from the cached PDF when it is present.
 */
export const MD_ACFR_EXPENSES: Readonly<Record<number, number>> = {
  2016: 34_595_952,
  2017: 36_672_888,
  2018: 37_109_957,
  2019: 41_545_755,
  2020: 42_004_134,
  2021: 47_678_283,
  2022: 49_689_393,
  2023: 49_193_996,
  2024: 54_755_049,
  2025: 59_787_949,
};

/**
 * A payee recorded together with another ("ELLA D BROWN/ALL STATE RENOVATIONS & NEW HOMES": a
 * homeowner and the contractor of a housing rehabilitation loan). When any part before or after a
 * slash reads as a person's name, that part becomes the payee's name, so the whole payee is
 * withheld as a person; otherwise the name is kept as recorded. Spacing is collapsed.
 */
export function mdCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name.includes("/")) return name;
  const person = name
    .split("/")
    .map((part) => part.trim())
    .find((part) => part !== "" && classifyName(part).kind === "person");
  return person ?? name;
}

export const MD_PRIVACY: PrivacyConfig = {
  // Maryland publishes no withheld-name label: payments to people appear under their names, which
  // the detector withholds.
  redactedLabels: [],
  bulkLabels: [],
  // The dataset records no payee types.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (2026-12-12): companies, health plans and nonprofits whose
  // names carry no legal form or institutional word.
  // Two held names were left out as doubtful: a law office named for a person, and an unexplained
  // abbreviation.
  knownOrganizations: new Set(
    [
      "MEDSTAR FAMILY CHOICE",
      "ARC OF BALTIMORE",
      "THE ARC OF THE CENTRAL CHESAPEAKE R",
      "VERIZON",
      "CAREFIRST",
      "CAREFIRST BLUE CROSS BLUESHIELD",
      "WALGREENS #05686",
      "CVS",
      "ICC CONSTRUCTORS JV",
      "INTERCOUNTY CONSTRUCTORS",
      "SKANSKA-CORMAN-MCLEAN JV",
      "KOKOSING MCLEAN JV",
      "404 CORRIDOR SAFETY CONSTRUCTORS",
      "JOHNS HOPKINS",
      "JOHNS HOPKINS BAYVIEW",
      "HOPKINS ELDERPLUS",
      "HOLY CROSS GERMANTOWN",
      "CNMC",
      "UMMS",
      "U M M S",
      "CATONSVILLE COMMONS",
      "CRISP",
      "ACS",
      "SOLUTRAN",
      "BGE",
      "WASHINGTON GAS",
      "WILMINGTON TRUST",
      "PROGRESSIVE TITLE",
      "MOTOROLA",
      "IGT-EASTERN OPERATING #774028",
      "ASSOCIATED CATHOLIC CHARITIES",
      // Organizations that the shared detector reads as governments by a word in their names
      // ("COUNTY", "STATE & LOCAL", "DEPT"); listed here so they stay organizations once a
      // reviewed organization keeps its kind (docs/checkbooks-requests.md, Massachusetts 1).
      "ARC OF WASHINGTON COUNTY INC",
      "THE ARC OF WASHINGTON COUNTY INC",
      "THE ARC OF PRINCE GEORGE'S COUNTY INC",
      "XEROX STATE & LOCAL SOLUTIONS INC",
      "CONDUENT STATE & LOCAL SOLUTIONS INC",
      "UMMC DEPT OF PATHOLOGY",
      "FRANKLIN SQUARE HOSPITAL-PEDIATRICS DEPARTMENT",
    ].map(nameKey),
  ),
  // Public bodies that the shared detector does not read as governments: the Washington
  // Metropolitan Area Transit Authority, county school systems and county programs written with
  // "CO" (read as a company), community colleges, the federal Medicaid agency, the state
  // retirement system and the Maryland Environmental Service (a state agency).
  knownGovernments: new Set(
    [
      "WMATA",
      "HCPPS",
      "CCPS",
      "OVERLEA HIGHSCHOOL",
      "CRISFIELD HIGH SCHOOL",
      "WORCESTER TECHNICAL HIGH SCHOOL",
      "ALLEGANY CO PUBLIC SCHOOLS",
      "ANNE ARUNDEL CTY PUBLIC SCHOOLS",
      "BALTIMORE CO PUBLIC SCHOOLS",
      "BD OF EDUCATION OF PG CO",
      "CALVERT CO PUBLIC SCHOOLS",
      "CAROLINE CO PUBLIC SCHOOLS",
      "CHARLES CO PUBLIC SCHOOLS",
      "DORCHESTER CO PUB SCHOOLS",
      "FREDERICK CO PUBLIC SCHOOLS",
      "FREDERICK CO. PUBLIC SCHOOL",
      "FREDERICK CO. PUBLIC SCHOOLS",
      "HARFORD CO PUBLIC SCHOOLS",
      "HARFORD CO PUBLIC SCHOOLS THIRD PARTY",
      "HARFORD CO PUBLIC SCHOOLS THIRD PARTY BILLING OFC",
      "MONTGOMERY CO PUBLIC SCHOOLS",
      "PRINCE GEORGES PUBLIC SCHOOLS",
      "SOMERSET CO PUBLIC SCHOOL",
      "ST MARY'S CO PUBLIC SCHOO",
      "WICOMICO CO PUBLIC SCHOOLS",
      "CECIL CO INFANT AND TODDLER PROGRAM",
      "DORCHESTER CO INFANT & TODDLER PRGM",
      "QUEEN ANNES CO INFANTS & TODDLERS",
      "SOMERSET CO INFANT & TODDLER PRG",
      "MONTGOMERY CO FAMILY SERVICES DIVIS",
      "PRINCE GEORGES CO WIC PROGRAM",
      "HOWARD CO,MD DIRECTOR OF FINANCE",
      "ST MARYS CO COMMISSIONER",
      "DIRECTOR OF FINANCE",
      "PRINCE GEORGE'S COMM COLLG",
      "PRINCE GEORGES COMM COLLEGE",
      "PRINCE GEORGES COMMUNITY COLLEGE",
      "ANNE ARUNDEL COMMUNITY COLLEGE",
      "ANNE ARUNDEL COMM COLLEGE CONTRACT EDUCATION",
      "CHESAPEAKE COLLEGE",
      "COLLEGE OF SOUTHERN MARYLAND-BUR",
      "COLLEGE SOUTHERN MD",
      "COMMUNITY COLLEGES OF BALTIMORE",
      "THE COMMUNITY COLLEGE OF BALTO C0",
      "HAGERSTOWN COMMUNITY COLLEGE",
      "HARFORD COMMUNITY COLLEGE",
      "HOWARD COMMUNITY COLLEGE",
      "MONTGOMERY COLLEGE",
      "CENTER FOR MEDICARE & MEDICAID SERVICES",
      "HEALTH CARE FINANCING ADM",
      "MD ST RETIREMENT WORKING FUND",
      "MARYLAND ENVIRONMENTAL SERVICE",
    ].map(nameKey),
  ),
  cleanName: mdCleanName,
};

/**
 * Payee names under which the education agencies recorded a county school system's state aid in
 * some years: the ZIP code is the school system's, and the amounts are its yearly aid. FY2019
 * "NORTH COUNTY HIGH SCHOOL" (ZIP 21401, Anne Arundel County's school system, $417 million from
 * the Education Department); FY2023 "MOUNT RAINIER POLICE DEPARTMENT" (ZIP 20772, Prince George's
 * County's, $1.67 billion) and "OVERLEA HIGHSCHOOL" (ZIP 21204, Baltimore County's, $1.06
 * billion). Their payments from the education agencies are counted as aid to schools; the names
 * stay as recorded.
 */
export const MD_RECORDED_SCHOOL_SYSTEMS: ReadonlySet<string> = new Set(
  ["NORTH COUNTY HIGH SCHOOL", "MOUNT RAINIER POLICE DEPARTMENT", "OVERLEA HIGHSCHOOL"].map(
    nameKey,
  ),
);

/** Notes for single years, shown with the year. */
export const MD_YEAR_NOTES: Readonly<Record<number, string>> = {
  2019: "The Education Department's state aid to Anne Arundel County's school system ($417 million) is recorded under the payee name 'NORTH COUNTY HIGH SCHOOL' (at the school system's ZIP code); it is counted as aid to schools and the name is kept as recorded.",
  2023: "The Education Department's state aid to the Prince George's County and Baltimore County school systems ($1.67 billion and $1.06 billion) is recorded under the payee names 'MOUNT RAINIER POLICE DEPARTMENT' and 'OVERLEA HIGHSCHOOL' (at the school systems' ZIP codes); it is counted as aid to schools and the names are kept as recorded.",
};

/** Acronyms kept uppercase in agency names. */
export const MD_ACRONYMS = new Set(["MDOT", "IAC", "DHCD", "MDH", "OCO", "II"]);

/** Readable names where the accounting label is cut short or reads poorly (keys with spacing
 *  collapsed). */
export const MD_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "MARYLAND DEPARTMENT OF HEALTH, MDH": "Maryland Department of Health",
  "DHMH-GENERAL ACCOUNTING": "Department of Health and Mental Hygiene",
  "DEPT OF HEALTH & MENTAL HYGIENE-CAPITAL": "Department of Health and Mental Hygiene (Capital)",
  "MDOT THE SECRETARY'S OFFICE": "Maryland Department of Transportation, Secretary's Office",
  "STATE HIGHWAY ADMIN": "State Highway Administration",
  "MOTOR VEHICLE ADMINSTRATION": "Motor Vehicle Administration",
  "DEPT OF TRANS. - CAPITAL ACCOUNT": "Department of Transportation, Capital Account",
  "DEPT OF PUBLIC SAFETY & CORRECTIONAL SVC":
    "Department of Public Safety and Correctional Services",
  "DEPARTMENT OF PUBLIC SAFETY - CAPITAL": "Department of Public Safety (Capital)",
  "DEPARTMENT OF INFORM TECHNOLOGY - CAP": "Department of Information Technology (Capital)",
  "DEPARTMENT OF LABOR, LICENSING & REG.": "Department of Labor, Licensing and Regulation",
  "IAC PUBLIC SCHOOL CONSTRUCTION -CAPITAL":
    "Interagency Commission on School Construction (Capital)",
  "IAC ON SCHOOL CONSTRUCTION - CAPITAL": "Interagency Commission on School Construction (Capital)",
  "INTERAGENCY COMM. (IAC) ON SCHOOL CONSTR": "Interagency Commission on School Construction",
  "GOV OFFICE CRIME PREVENTION AND POLICY": "Governor's Office of Crime Prevention and Policy",
  "CRIME PREVENTION, YOUTH & VICTIM SRVCS":
    "Governor's Office of Crime Prevention, Youth and Victim Services",
  "MARYLAND LOTTERY AND GAMING CONTROL AGY": "Maryland Lottery and Gaming Control Agency",
  "MD INST EMERG MEDICAL SERVICE SYSTEMS":
    "Maryland Institute for Emergency Medical Services Systems",
  "MD INST EMERG MED SERVICE SYS - CAPITAL":
    "Maryland Institute for Emergency Medical Services Systems (Capital)",
  "MD COMMISSION ON AFRI AMERI HIST & CULT":
    "Maryland Commission on African American History and Culture",
  "MD. AFRICAN AMERICAN MUSEUM CORPORATION": "Maryland African American Museum Corporation",
  "MD OFFICE OF INSPECTOR GEN FOR EDUCATION":
    "Maryland Office of the Inspector General for Education",
  "MD THOROUGHBRED RACETRACK OPERATING AUTH": "Maryland Thoroughbred Racetrack Operating Authority",
  "CANAL PLACE PRESERVATION AUTH-CAP PROJS": "Canal Place Preservation Authority (Capital)",
  "DEPT OF EDUCATION-PUBLIC LIBRARY-CAPITAL": "Department of Education, Public Library Capital",
  "DHCD-COMMUNITY DEVELOPMENT ADM- CAPITAL":
    "Department of Housing and Community Development, Community Development Administration (Capital)",
  "DHCD-MARYLAND HISTORICAL TRUST -CAPITAL":
    "Department of Housing and Community Development, Maryland Historical Trust (Capital)",
  "ENVIRONMENTAL SERVICES-CAPITAL 000000000": "Maryland Environmental Service (Capital)",
  "MARYLAND ENVIRONMENTAL SERVICES-CAPITAL": "Maryland Environmental Service (Capital)",
  "ELEC. GEN. PROPERTY TAX GRANT": "Electric Generating Property Tax Grant",
  "SUBSEQUENT INJURY FUND EFFECTIVE 9/1/12": "Subsequent Injury Fund",
  "OFFICE OF THE CORRECTIONAL OMBUDSMAN OCO": "Office of the Correctional Ombudsman",
  "EXECUTIVE DEPT OFFICE OF THE GOVERNOR": "Executive Department, Office of the Governor",
  "OFFICE OF PEOPLES COUNSEL": "Office of People's Counsel",
  "MARYLAND DEPT. OF AGING": "Maryland Department of Aging",
  "MARYLAND DEPT. OF VETERANS AFFAIRS": "Maryland Department of Veterans Affairs",
  "MD DEPARTMENT OF AGING-CAPITAL PROJECTS": "Maryland Department of Aging (Capital)",
  "DEPT OF AGRICULTURE - CAPITAL PROJECTS": "Department of Agriculture (Capital)",
  "MD TECHNOLOGY DEVELOPMENT CORPORATION": "Maryland Technology Development Corporation",
  "STATE DEPT OF ASSESSMENTS & TAXATION": "State Department of Assessments and Taxation",
  "DEPT OF VETERANS & MILITARY FAMILIES": "Department of Veterans and Military Families",
  "AID TO UNIVERSITY OF MD MEDICAL SYSTEM": "Aid to University of Maryland Medical System",
  "HISTORIC ST. MARY'S CITY COMMISSION": "Historic St. Mary's City Commission",
  "ST. MARY'S COLLEGE OF MARYLAND -CAPITAL": "St. Mary's College of Maryland (Capital)",
  "DEPARTMENT OF JUVENILE SERVICES-HQ": "Department of Juvenile Services, Headquarters",
  // The same department under the label it carries in later years.
  "STATE DEPARTMENT OF EDUCATION": "Maryland State Department of Education",
  "DEPARTMENT OF HUMAN SERVICES": "Maryland Department of Human Services",
  "DEPARTMENT OF LABOR": "Maryland Department of Labor",
  "DEPARTMENT OF AGRICULTURE": "Maryland Department of Agriculture",
};

/** "DEPARTMENT OF NATURAL RESOURCES-CAPITAL" → "DEPARTMENT OF NATURAL RESOURCES (Capital)". */
export function mdAgencyLabel(raw: string): string {
  return raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*-\s*CAPITAL(?: PROJECTS?| PROJ)?$/i, " (Capital)")
    .replace(/^CAPITAL PROJECTS\s*-\s*(.+)$/i, "$1 (Capital)")
    .replace(/^MD\.? /, "MARYLAND ");
}

/** A readable agency name: the override when there is one, else the label expanded by rule. */
export function mdAgencyName(raw: string): string {
  const key = raw.replace(/\s+/g, " ").trim();
  return MD_AGENCY_NAMES[key] ?? readableAgencyName(mdAgencyLabel(key), MD_ACRONYMS);
}
