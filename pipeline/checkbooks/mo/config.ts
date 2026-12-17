// Missouri: the Missouri Accountability Portal (MAP), run by the Office of Administration's
// Division of Accounting, mapyourtaxes.mo.gov. Field meanings were checked against the values, not
// only the column labels (docs/checkbooks-adding-a-state.md, step 2):
// - Each line of a year file is one vendor's total for the fiscal year within one agency, category
//   and detail: not a single payment. There are no payment dates, payment counts or vendor types.
// - Fiscal Year is the state fiscal year (July to June) of the payments; every line of a year's
//   file carries that year.
// - Agency Name is the department or statewide elected office that processed the payments (16
//   executive departments, 6 elected offices, the Legislature and the Judiciary).
// - Category Description is the class of goods, services or program disbursements ("PROGRAM
//   DISBURSEMENTS", "FUEL AND UTILITIES"); Detail Description is the finer object within it.
// - Vendor Name is the name on the check, cut to 30 characters. Procurement-card purchases appear
//   as "PROCUREMENT CARD PAYMENT"; the site says some individuals' names are withheld.
// - Payroll and fringe benefits are not in the files (MAP's site information).
// - Amounts are dollars and cents; negative lines are refunds and corrections within the year.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const MO = {
  st: "mo",
  fips: "29",
  postal: "MO",
  name: "Missouri",
  fiscalYearStartMonth: 7,
  rawDir: "data/raw/checkbooks/29",
  downloadPage: "https://mapyourtaxes.mo.gov/MAP/Download/Default.aspx",
  agencyPage: "https://mapyourtaxes.mo.gov/MAP/Expenditures/Agencies/Default.aspx",
  helpPage: "https://mapyourtaxes.mo.gov/MAP/Help/MapExpendituresHelp.htm",
  /** MAP's files start in FY2000. */
  firstYear: 2000,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  topPayees: 100,
} as const;

/**
 * MAP's labels in place of payee names for program payments made for people. MAP's site
 * information: "In some instances names of individuals have been withheld to protect their
 * confidentiality."
 */
export const MO_WITHHELD_LABELS = [
  "RECIPIENTS OF PUBLIC ASST",
  "RECIPIENTS OF SECOND INJ PAY",
  "RECIPIENTS OF OTHER ASSISTANCE",
  "RECIPIENTS OF UNEMPLOYMNT ASST",
  "RECIPIENTS WORKER COMPENSATION",
  "RECIPIENTS OF CRIME VICTIM PAY",
  "RECIPIENTS OF CLIENT ASST",
  "RECIPIENTS OF HEALTH ASSIST",
] as const;

/**
 * Lines MAP records under a program or account label instead of a payee: Medicaid (MO HealthNet)
 * claims and the Department of Mental Health's purchases for its clients, both paid to providers
 * through their own claims systems; payments routed through the State Treasurer's accounts of the
 * Departments of Social Services and of Health and Senior Services ("STO DSS", and "MO
 * STATE-TREASURER MEDICAL SER" and the like in earlier years); procurement-card bills
 * (the bank, not the merchants: MAP's site information); and a miscellaneous-vendors line.
 */
export const MO_BULK_LABELS = [
  "RECIPIENTS OF MEDICAL ASST",
  "RECIPIENTS OF MENTAL HLTH ASST",
  "STO DSS",
  "STO DSS EBT",
  "STO DHSS",
  "STO DHSS WIC",
  "STO DMS BUY IN",
  "STO WFD EBT",
  "MO STATE-TREASURER MEDICAL SER",
  "MO STATE TREASURER-MED SERV",
  "MO STATE-TREASURER SOCIAL SERV",
  "MO STATE-TREASURER FAMILY SER",
  "MO STATE TREASURER-DOSS EBT",
  "MO STATE TREASURER-DOSS FOOD",
  "MO STATE-TREASURER REVOLVING",
  "PROCUREMENT CARD PAYMENT",
  "MISCELLANEOUS VENDOR PAYMENTS",
] as const;

/** Every "RECIPIENTS ..." label, withheld or bulk (for the category rules' payee kind). */
export const MO_RECIPIENT_LABELS: readonly string[] = [
  ...MO_WITHHELD_LABELS,
  ...MO_BULK_LABELS.filter((l) => l.startsWith("RECIPIENTS")),
];

/** Strip the line breaks and tabs MAP leaves in a few names, and squeeze spaces. */
export function moCleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Reviewed with `run.ts --review` (2026-12-12): organizations whose names carry no legal form or
 *  institutional word. Each was checked against the agencies and details that paid it. */
const KNOWN_ORGANIZATIONS = [
  "VOLUNTARY INTERDISTRICT CHOICE", // Voluntary Interdistrict Choice Corporation (St. Louis transfers)
  "REDISCOVER", // community mental health center, Kansas City
  "AMEREN MISSOURI", // electric and gas utility
  "MUSL", // Multi-State Lottery Association: Powerball and other multi-state prizes
  "PASEO CORRIDOR CONSTRUCTORS", // highway construction joint venture
  "KTU CONSTRUCTORS", // highway construction joint venture
  "GATEWAY CONSTRUCTORS", // highway construction joint venture
  "MISSOURI PRIMARY CARE", // Missouri Primary Care Association
  "LESTER E COX MEDICAL CENTERS", // CoxHealth hospitals, Springfield
  "CTB/MCGRAW-HILL", // school assessment publisher
  "ARCHS", // Area Resources for Community and Human Services, St. Louis
  "SPRINT", // telecommunications
  "SCHNUCKS-ST LOUIS #714", // grocery store
  "ROBINSON MECHANICAL", // mechanical contractor, paid for building construction
  "GRAINGER", // industrial supplies
  "ENGAGEPOINT", // IT services
  "DOMINION TITLE AND ESCROW", // title company
  "ACS", // Affiliated Computer Services, program consultant to Social Services
  "MULTI STATE LOTTERY ASSOC", // the Multi-State Lottery Association, as MUSL above
];

/** Reviewed public bodies whose names carry no government word: school districts written with
 *  MAP's district numbers only, a community college, and state accounts. */
const KNOWN_GOVERNMENTS = [
  "TROY R-III SCHOOL",
  "ST CHARLES R-VI",
  "RIVERVIEW GARDENS", // Riverview Gardens School District, paid state school aid
  "POPLAR BLUFF R-1",
  "FOX C 6",
  "RAYMORE-PECULIAR REORGANIZED",
  "HICKMAN MILLS C 1",
  "HICKMAN MILLS C-1",
  "GRANDVIEW C 4",
  "WILLARD R-II SCHOOL DISTRICT",
  "CARL JUNCTION R 1",
  "KIRKSVILLE R-3",
  "OZARKS TECHNICAL", // Ozarks Technical Community College
  "OZARKS TECHINICAL",
  "MISSOURI LOTTERY GAME ACCT", // the Missouri Lottery's prize account
  "DMH ADMINISTRATION", // Department of Mental Health
  "DOR REVENUE", // Department of Revenue
  // Public colleges, universities and school districts whose names carry no government word.
  "UNIVERSITY OF CENTRAL MISSOURI",
  "UNIVERSITY OF MO-COLUMBIA",
  "CURATORS UNIV OF MISSOURI",
  "CURATORS UNIV OF MISSOURI-ACH",
  "CURATORS OF THE UNIVERSITY OF",
  "THE CURATORS OF THE UNIVERSITY",
  "LINCOLN UNIVERSITY",
  "LINCOLN UNIVERSITY-CONTROLLER",
  "ST LOUIS COMMUNITY COLLEGE",
  "METROPOLITAN COMMUNITY COLLEGE",
  "OZARKS TECHNICAL COMM COLLEGE",
  "OZARKS TECHNICAL COMMUNITY",
  "ST CHARLES COMMUNITY COLLEGE",
  "COLUMBIA PUBLIC SCHOOL",
  "COLUMBIA PUBLIC SCHOOLS",
  "BLUE SPRINGS R-IV SCHOOL",
  "CAMDENTON R-III SCHOOLS",
  "CENTRAL RIII SCHOOLS",
  "EXCELSIOR SPRINGS SCHOOL",
  "FERGUSON FLORISSANT SCHOOL",
  "FERGUSON REORGANIZED SCHOOL",
  "HICKMAN MILLS C-1 SCHOOL",
  "LEBANON RIII SCHOOLS",
  "MARSHFIELD R I SCHOOL",
  "NIXA PUBLIC SCHOOLS",
  "NORMANDY SCHOOLS",
  "NORMANDY SCHOOLS COLLABORATIVE",
  "POPLAR BLUFF R-I SCHOOL",
  "RAYTOWN C-2 SCHOOL",
  "RIVERVIEW GARDENS SCHOOL",
  "ROLLA PUBLIC SCHOOLS",
  "SIKESTON R-6 SCHOOLS",
  "SIKESTON RVI SCHOOLS",
  "ST LOUIS BD OF EDUCATION",
  "ST LOUIS PUBLIC SCHOOLS",
  "WAYNESVILLE R-VI SCHOOL",
  "WENTZVILLE R-IV SCHOOL",
  "HANNIBAL CAREER & TECH CENTER", // Hannibal Public Schools' career center
  // State and local public bodies and accounts.
  "MISSOURI HEALTH & EDUCATIONAL", // Missouri Health and Educational Facilities Authority
  "MISSOURI HEALTH & ED FAC",
  "MISSOURI HIGHER EDUCATION", // Missouri Higher Education Loan Authority
  "MISSOURI HOUSING DEVELOPMENT", // Missouri Housing Development Commission
  "MO DOR CSE TRUST FUND", // Department of Revenue trust fund
  "DOLIR EMPLOYMENT SECURITY", // Division of Employment Security
  "HIGHWAY COMMISSION INSURANCE", // Highways and Transportation Commission's self-insurance
  "MHTC SELF INS PLAN",
  "METROPOLITAN ST LOUIS SEWER", // Metropolitan St. Louis Sewer District
  "LITTLE BLUE VALLEY SEWER 01401", // Little Blue Valley Sewer District
  "MID-AMERICA REGIONAL COUNCIL", // council of local governments, Kansas City
  "MID AMERICA REGIONAL COUNCIL",
  "EAST-WEST GATEWAY COUNCIL", // council of local governments, St. Louis
  "CENTERS MEDICAID MEDICARE SERV", // federal Centers for Medicare and Medicaid Services
];

export const MO_PRIVACY: PrivacyConfig = {
  redactedLabels: MO_WITHHELD_LABELS,
  bulkLabels: MO_BULK_LABELS,
  // MAP records no payee type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  cleanName: moCleanName,
  knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
};

/** Readable names for MAP's agency labels (16 executive departments, 6 elected offices, the
 *  Legislature and the Judiciary). */
export const MO_AGENCY_NAMES: Readonly<Record<string, string>> = {
  AGRICULTURE: "Department of Agriculture",
  "COMMERCE AND INSURANCE": "Department of Commerce and Insurance",
  CONSERVATION: "Department of Conservation",
  CORRECTIONS: "Department of Corrections",
  "ECONOMIC DEVELOPMENT": "Department of Economic Development",
  "ELEMENTARY AND SECONDARY EDUCATION": "Department of Elementary and Secondary Education",
  "HEALTH AND SENIOR SERVICES": "Department of Health and Senior Services",
  "HIGHER EDUCATION AND WORKFORCE DEV": "Department of Higher Education and Workforce Development",
  JUDICIARY: "Judiciary",
  "LABOR AND INDUSTRIAL RELATIONS": "Department of Labor and Industrial Relations",
  LEGISLATURE: "Legislature",
  "MENTAL HEALTH": "Department of Mental Health",
  "NATIONAL GUARD": "National Guard",
  "NATURAL RESOURCES": "Department of Natural Resources",
  "OFFICE OF ADMINISTRATION": "Office of Administration",
  "OFFICE OF ATTORNEY GENERAL": "Office of the Attorney General",
  "OFFICE OF GOVERNOR": "Office of the Governor",
  "OFFICE OF LIEUTENANT GOVERNOR": "Office of the Lieutenant Governor",
  "OFFICE OF SECRETARY OF STATE": "Office of the Secretary of State",
  "OFFICE OF STATE AUDITOR": "Office of the State Auditor",
  "OFFICE OF STATE TREASURER": "Office of the State Treasurer",
  "PUBLIC SAFETY": "Department of Public Safety",
  REVENUE: "Department of Revenue",
  "SOCIAL SERVICES": "Department of Social Services",
  TRANSPORTATION: "Department of Transportation",
};

export function moAgencyName(raw: string): string {
  const name = MO_AGENCY_NAMES[raw.trim()];
  if (!name) throw new Error(`No readable name for MAP agency "${raw}"`);
  return name;
}

/** The State's FY2025 Annual Comprehensive Financial Report (Office of Administration, Division
 *  of Accounting), for the ACFR comparison (see run.ts). */
export const MO_ACFR = {
  url: "https://acct.oa.mo.gov/sites/g/files/zuston241/files/2026-02/2025%20ACFR%20Final.pdf",
  path: "data/raw/checkbooks/29/acfr/2025-ACFR-Final.pdf",
  pdfPages: "250-251",
  printedPages: "229-230",
} as const;

/**
 * Governmental activities "Total Expenses" (accrual basis), in thousands, from the FY2025 ACFR's
 * statistical section, "Changes in Net Position, Fiscal Years 2016-2025" (printed pages 229-230,
 * PDF pages 250-251); FY2024 as restated there. Governmental activities, not the primary
 * government: the business-type activities are mostly the Lottery's expenses ($1.3-1.4 billion a
 * year from FY2022) and unemployment benefits ($3.7 billion in FY2021), which are mostly not in
 * MAP's files (lottery prizes there are about $0.2 billion a year; unemployment lines at most $0.3
 * billion a year).
 * tests/checkbooks/mo.test.ts re-reads these from the cached PDF when it is present.
 */
export const MO_ACFR_EXPENSES: Readonly<Record<number, number>> = {
  2016: 24_162_170,
  2017: 25_305_276,
  2018: 25_833_162,
  2019: 26_014_177,
  2020: 26_818_554,
  2021: 30_041_120,
  2022: 31_786_050,
  2023: 36_339_064,
  2024: 38_322_109,
  2025: 39_047_989,
};
