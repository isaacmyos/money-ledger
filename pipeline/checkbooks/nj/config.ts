// New Jersey: YourMoney Agency Expenditures on data.nj.gov (apet-rp2i), published by the Office of
// Management and Budget in Treasury. Field meanings were checked against the values, not only the
// column labels (docs/checkbooks-adding-a-state.md, step 2):
// - Each row is one payee's year-to-date total within one agency, organization, statewide program,
//   funding category, expenditure category and expenditure description: not a single payment.
// - BUDGET_FISCAL_YEAR is the fiscal year (July to June). Each completed year appears once, as of
//   FY_THROUGH_DATE June 30 of that year; the year in progress appears as of its latest quarter.
// - EXPENDED_AMT is money spent; OBLIGATION_AMT is money promised (encumbered) and not yet spent,
//   and YTD_AMT is their sum. Only EXPENDED_AMT is used.
// - IBNO_AGENCY is the department ("HUMAN SERVICES"); ORGANIZATION_NAME is the division or
//   appropriation unit inside it ("DIV OF MED ASST HEALTH SERV"); EXPENDITURE_CATEGORY is one of 8
//   broad classes ("STATE AID/GRANTS/LOANS") and EXPENDITURE_DESC the finer object within it
//   ("GRANTS-IN-AID PAY TO COUNTIES"); FUNDING_CATEGORY is the kind of appropriation ("FEDERAL").
// - PAYEE_NAME is cut to 30 characters. "*" marks lines recorded without a payee (payroll, state
//   aid paid in bulk to school districts, pension contributions, interfund transfers and the
//   reimbursement entries below). There is no payee type and no individual flag.
// - Reimbursement entries ("STATE AID PAYTMENTS REIMBURSE", "SAL WAG OTH RELATED PAY REIMB") are
//   negative amounts that offset charges recorded elsewhere in the same year, $9-18 billion a year.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { readableAgencyName } from "../lib/normalize.ts";
import { nameKey } from "../../../shared/names.ts";

export const NJ = {
  st: "nj",
  fips: "34",
  postal: "NJ",
  name: "New Jersey",
  fiscalYearStartMonth: 7,
  domain: "data.nj.gov",
  /** "YourMoney Agency Expenditures": FY2003 to the year in progress, updated quarterly. */
  dataset: "apet-rp2i",
  datasetUrl:
    "https://data.nj.gov/Governor-s-Transparency-Data/YourMoney-Agency-Expenditures/apet-rp2i",
  rawDir: "data/raw/checkbooks/34",
  /** The dataset starts in FY2003. */
  firstYear: 2003,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026; FY2027 is in progress). */
  lastYear: 2026,
  topPayees: 100,
} as const;

/** The State's FY2025 Annual Comprehensive Financial Report (complete), for the ACFR comparison. */
export const NJ_ACFR = {
  url: "https://www.nj.gov/treasury/omb/publications/25fr/NJFY2025Complete.pdf",
  path: "data/raw/checkbooks/34/acfr/NJFY2025Complete.pdf",
  /** PDF pages of "Changes in Net Position (Continued)" (printed pages 378-379): FY2025-FY2023
   *  on the first, FY2022-FY2016 on the second. */
  pdfPages: ["386", "387"],
} as const;

/**
 * "Total Primary Government: Expenses" (governmental and business-type activities, accrual
 * basis), in millions with one decimal, from the FY2025 ACFR's statistical section, "Changes in
 * Net Position (Continued)" (printed pages 378-379, PDF pages 386-387). The primary government
 * total is used, not governmental activities alone, because the checkbook holds the unemployment
 * benefits and lottery payments that the ACFR reports as business-type activities.
 * tests/checkbooks/nj.test.ts re-reads these from the cached PDF when it is present.
 */
export const NJ_ACFR_EXPENSES_MILLIONS: Readonly<Record<number, number>> = {
  2016: 66_605.6,
  2017: 71_674.2,
  2018: 69_137.7,
  2019: 66_712.9,
  2020: 75_529.0,
  2021: 93_346.3,
  2022: 81_703.2,
  2023: 82_539.6,
  2024: 86_228.4,
  2025: 90_966.7,
};

/** Acronyms kept uppercase in agency names. */
export const NJ_ACRONYMS = new Set(["UEZ", "NJ"]);

export function njAgencyName(raw: string): string {
  const fixed = NJ_AGENCY_NAMES[raw.trim()];
  if (fixed) return fixed;
  return readableAgencyName(raw.trim(), NJ_ACRONYMS);
}

/** Readable names where the label is cut down or needs "Department of". */
export const NJ_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "HUMAN SERVICES": "Department of Human Services",
  EDUCATION: "Department of Education",
  TREASURY: "Department of the Treasury",
  LABOR: "Department of Labor and Workforce Development",
  "INTER-DEPARTMENTAL ACCOUNTS": "Interdepartmental Accounts",
  TRANSPORTATION: "Department of Transportation",
  HEALTH: "Department of Health",
  "COMMUNITY AFFAIRS": "Department of Community Affairs",
  "CHILDREN AND FAMILIES": "Department of Children and Families",
  "LAW AND PUBLIC SAFETY": "Department of Law and Public Safety",
  CORRECTIONS: "Department of Corrections",
  "ENVIRONMENTAL PROTECTION": "Department of Environmental Protection",
  STATE: "Department of State",
  AGRICULTURE: "Department of Agriculture",
  "BANKING AND INSURANCE": "Department of Banking and Insurance",
  "MILITARY AND VETERANS AFFAIRS": "Department of Military and Veterans Affairs",
  "MILITARY AFFAIRS": "Department of Military Affairs",
  "VETERANS AFFAIRS": "Department of Veterans Affairs",
  PERSONNEL: "Department of Personnel",
  "PUBLIC ADVOCATE": "Department of the Public Advocate",
  "URBAN ENTERPRISE ZONE - UEZ": "Urban Enterprise Zone Program",
  "DIVISION OF PAROLE BOARD": "State Parole Board",
  "HOMELAND SECURITY AND PREPAREDNESS": "Office of Homeland Security and Preparedness",
  "ELECTION LAW ENFORCEMENT": "Election Law Enforcement Commission",
  "CHIEF EXECUTIVE": "Chief Executive (Office of the Governor)",
  "PALISADES INTERSTATE": "Palisades Interstate Park Commission",
  PERC: "Public Employment Relations Commission",
  "MISC EXECUTIVE COMM": "Miscellaneous Executive Commissions",
  "GOVERNORS COUNCIL ON ALCOHOLISM AND DRUG ABUSE":
    "Governor's Council on Alcoholism and Drug Abuse",
  "CHILD ADVOCATE": "Office of the Child Advocate",
  "DIVISION OF RATE COUNSEL": "Division of Rate Counsel",
};

// Reviewed with run.ts --review (2026-12-12): payees among a year's top 100 whose names carry no
// legal form or institutional word the detector knows. Names that could be a person's, or a
// business named for one, were left out and stay held.

/** Companies, joint ventures and nonprofits. */
const NJ_REVIEWED_ORGANIZATIONS: readonly string[] = [
  "PSE&G",
  "JCP&L",
  "BANK OF AMERICA N A",
  "NORTHSTAR NEW JERSEY LOTTERY G",
  "NORTHSTAR NEW JERSEY LOTTERY",
  "ROUTE 52 CONSTRUCTORS",
  "CCA CIVIL DAIDONE ELECTRICA A",
  "FERREIRA AND TUTOR PERINI A JO",
  "EASTER SEALS NEW JERSEY",
  "VERIZON NEW JERSEY",
  "VERIZON",
  "PARSONS COMMERICAL TCHNLGY GRP",
  "PARSONS INFRASTRUCTURE & TECHN",
  "CROWDER GULF",
  "BANCROFT NEUROHEALTH",
  "BANCROFT",
  "NAVA PBC",
  "NEW PRINCE CONCRETE CONSTRUCTI",
  "ACCSES NJ",
  "CATHOLIC CHARITIES",
  "ELWYN NEW JERSEY",
  // Companies and nonprofits whose names hold "STATE", "CITY" or "FEDERAL", which the shared
  // detector reads as governments (docs/checkbooks-requests.md, Massachusetts 1).
  "ACS STATE & LOCAL SOLUTIONS",
  "CGI FEDERAL INC",
  "CB&I GOVERNMENT SOLUTIONS INC",
  "CONDUENT STATE HEALTHCARE LLC",
  "XEROX STATE HEALTHCARE LLC",
  "STATE STREET BANK & TRUST CO",
  "SOUTH STATE INC",
  "SOUTH STATE INC.",
  "PIERSON SOUTH STATE",
  "JERSEY CITY MEDICAL CTR",
];

/** School boards ("BD OF ED"), counties' welfare agencies, state authorities and universities,
 *  regional commissions and federal agencies. */
const NJ_REVIEWED_GOVERNMENTS: readonly string[] = [
  "UMDNJ",
  "UMDNJ MONTHLY APPROPRIATION",
  "UMDNJ QUARTERLY APPROPRIATION",
  "NJIT",
  "NJHMFA",
  "C.R.D.A.",
  "NJ WASTEWATER",
  "NEW JERSEY SPORTS AND EXPOSITI",
  "NJ SPORTS & EXPOSITION",
  "NEW JERSEY ECONOMIC DEVELOPMEN",
  "NJEDA MV SURCHARGES (2)",
  "NJEDA MV SURCHARGE",
  "NJEDA MV SURCHARGE (2)",
  "NJEDA MOTOR VEHICLE SURCHARGES",
  "PASSAIC VALLEY SEWERAGE COMM",
  "PALISADES INTERSTATE PARK COMM",
  "MIDDLESEX CTY UA",
  "MIDDLESEX CTY WELFARE ADMIN",
  "ESSEX CTY WELFARE ADMIN",
  "US ARMY CORPS OF ENG",
  "INTERNAL REVENUE SERVICE",
  "FED SMI TRUST FUND",
  "COMMUNITY AFFAIRS",
  "CAMDEN CO",
  "CAMDEN CO TREAS",
  "CAMDEN CO WELFARE ADMIN",
  "ESSEX CO HOSPITAL CENTER",
  "ESSEX CO WELFARE ADMIN",
  "HUDSON CO",
  "HUDSON CO WELFARE ADMIN",
  "MONMOUTH CO",
  "MORRIS CO",
  "OCEAN CO",
  "OCEAN CO TREASURERS",
  "PASSAIC CO",
  "PASSAIC CO WELFARE ADMIN",
  "PASSAIC CO VOC BD OF ED",
  "SOMERSET CO",
  "BERGEN CO UTILITIES",
  "MIDDLESEX CO UTILITIES AUTH",
  "BAYSHORE REGIONAL SEWERAGE",
  "JOINT MEETING OF ESSEX AND UNI",
  "CHERRY HILL PUBLIC SCHOOLS",
  "UNION BD OF ED",
  "NJ SCHOOLS DEVELOPMENT",
  "NEW JERSEY HOUSING & MORTGAGE",
  "NJ TRANSIT",
  "NJ TRANSIT OPER ASSIST",
  "NEW JERSEY TRANSIT OPER ASSIST",
  "NJ TRANSPORT TRUST FUND AUTH",
  "NJEDA MARKET TRANS REV FD",
  "NJEDA MARKET TRANS REV FUND",
  "NEW JERSEY ENVIRONMENTAL",
  "NJ ENVIRONMENTAL",
  "SOUTH JERSEY PORT CORPORATION",
  "COLLEGE OF NEW JERSEY MTLY APP",
  "KEAN COLLEGE MONTHLY APPROP",
  "KEAN UNIV MONTHLY APPROP",
  "MONTCLAIR COLLEGE MTHLY APPROP",
  "MONTCLAIR ST UNIV MTHLY APPROP",
  "NJ INSTITUTE OF TECH APPROP",
  "ROWAN UNIVERSITY MTHLY APPROP",
  "ROWAN UNIVERSITY",
  "RUTGERS COLLEGE WEEKLY APPROP",
  "RUTGERS-UNIVERSITY BEHAVIORAL",
  "UNIV MEDICINE & DENTISTRY NJ",
  "UNIV OF MEDIC DENTIST MO APPRO",
  "UNIVERSITY OF MEDICINE & DENTI",
  "UNIVERSITY HOSPITAL",
  "WM PATERSON UNIV MTLY APPROP",
  "NEWARK BD OF ED",
  "PATERSON BD OF ED",
  "PLAINFIELD BD OF ED",
  "LAKEWOOD BD OF ED",
  "EAST ORANGE BD OF ED",
  "PERTH AMBOY BD OF ED",
  "NEW BRUNSWICK BD OF ED",
  "VINELAND BD OF ED",
  "BAYONNE BD OF ED",
  "ORANGE BD OF ED",
  "WOODBRIDGE BD OF ED",
  "NORTH BERGEN BD OF ED",
  "TOMS RIVER BD OF ED",
  "MILLVILLE BD OF ED",
  "KEARNY BD OF ED",
  "PLEASANTVILLE BD OF ED",
  "LONG BRANCH BD OF ED",
  "BELLEVILLE BD OF ED",
  "LINDEN BD OF ED",
  "ASBURY PARK BD OF ED",
  "N PLAINFIELD BD OF ED",
  "LINDENWOLD BD OF ED",
  "DOVER BD OF ED",
  "NORTH BRUNSWICK BD OF ED",
  "CARTERET BD OF ED",
  "SAYREVILLE BD OF ED",
  "WILLINGBORO BD OF ED",
  "PHILLIPSBURG BD OF ED",
  "RAHWAY BD OF ED",
  "FREEHOLD REG BD OF ED",
  "BLOOMFIELD BD OF ED",
  "OLD BRIDGE BD OF ED",
  "WEST ORANGE BD OF ED",
  "EAST WINDSOR REG BD OF ED",
  "EAST BRUNSWICK BD OF ED",
  "HACKENSACK BD OF ED",
  "LODI BD OF ED",
  "WEST NEW YORK BD OF ED",
  "HILLSIDE BD OF ED",
  "BLACK HORSE PIKE RD BD OF ED",
  "FAIRVIEW BD OF ED",
  "G EGG HARBOR REG BD OF ED",
  "DEPTFORD BD OF ED",
  "BOUND BROOK BD OF ED",
  "S RIVER BD OF ED",
  "SOUTH BRUNSWICK BD OF ED",
  "LENAPE REG BD OF ED",
  "KEANSBURG BD OF ED",
];

/** The label shown for lines recorded with "*" in place of a payee. */
export const NO_PAYEE_LABEL = "* (no payee recorded: payroll, bulk aid and internal entries)";
/** The label shown for the few lines with an empty payee name (all $0). */
export const BLANK_PAYEE_LABEL = "(blank payee name)";

/** "*" and an empty name become readable labels; spacing is collapsed. */
export function njCleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name === "*") return NO_PAYEE_LABEL;
  if (name === "") return BLANK_PAYEE_LABEL;
  return name;
}

export const NJ_PRIVACY: PrivacyConfig = {
  // New Jersey publishes no withheld-name label: payments to people appear under their names,
  // which the detector withholds.
  redactedLabels: [],
  // Lines recorded without a single payee: "*" (payroll, state aid paid in bulk, pension
  // contributions, transfers and reimbursement entries), the Medicaid fiscal agent's claims
  // payments, and the accounting system's catch-all vendors.
  bulkLabels: [
    NO_PAYEE_LABEL,
    BLANK_PAYEE_LABEL,
    "FISCAL AGENT VENDOR",
    "VARIOUS",
    "VARIOUS-NJ TAXATION",
    "NJCFS MISCELLANEOUS VENDOR",
    "MISCELLANEOUS VENDOR",
    "BLANKET ORDER**VARIOUS VENDORS",
  ],
  // The dataset records no payee types.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  cleanName: njCleanName,
  knownOrganizations: new Set(NJ_REVIEWED_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(NJ_REVIEWED_GOVERNMENTS.map(nameKey)),
};

/** What the checkbook holds and leaves out (coverage.scope), from the dataset's own description
 *  and its values. */
export const NJ_COVERAGE_SCOPE = {
  includes: [
    "Amounts expended by the departments of the Executive branch, the Legislature and the Judiciary in the state's accounting system, as each payee's year-to-date total by agency, division, statewide program, funding source and expenditure object, as of June 30 of each fiscal year.",
    "State payroll: salaries, wages and employee benefits, recorded by agency without a payee name.",
    "Medicaid (NJ FamilyCare), paid through the fiscal agent ('FISCAL AGENT VENDOR') and to managed care plans and providers.",
    "State aid to school districts, municipalities and counties, grants to providers and nonprofits, and the state's payments to its colleges and universities and to independent authorities such as NJ Transit.",
    "The state's contributions to its pension funds, including the Teachers' Pension and Annuity Fund for local school districts, and debt service.",
    "Unemployment, temporary disability and family leave insurance benefits paid from the state's trust funds, and the State Lottery's prize payments and commissions.",
    "Money moved between state funds, and reimbursement entries (negative amounts) that offset charges recorded elsewhere in the same year.",
  ],
  excludes: [
    "Obligations (encumbrances): money promised but not yet spent.",
    "Single payments and their dates: each row is a payee's total for the year within an agency, program and object.",
    "Spending by the independent authorities (NJ Transit, the Turnpike Authority, the Economic Development Authority and others) from their own accounts, which the state publishes in a separate dataset (YourMoney Authority Expenditures, data.nj.gov s7ep-27n7); the state's payments to them are included.",
    "Spending by the state colleges and universities from their own funds; the state's appropriations and federal fund drawdowns paid to them are included.",
    "Pension checks to retirees, which the pension funds pay from their own trust funds.",
    "Payee names on lines recorded with '*' (payroll, bulk aid, pension contributions, transfers and reimbursement entries).",
  ],
};

/** Notes for single years. */
export const NJ_YEAR_NOTES: Readonly<Record<number, string>> = {
  2013: "Superstorm Sandy recovery: $3.3 billion is recorded under the Department of Community Affairs' Community Development Block Grant Disaster Recovery program, and grants to municipalities and counties paid through the State Police were $1.8 billion (against $0.2 billion in FY2012).",
  2020: "Unemployment insurance benefits paid from the state's trust fund rose to $11.3 billion with the start of the pandemic (from $1.9 billion in FY2019).",
  2021: "Unemployment insurance benefits paid from the state's trust fund were $21.4 billion, with the federal pandemic programs (against $1.9 billion in FY2019); they are counted as aid to individuals.",
};

export const NJ_NOTES: string[] = [
  "New Jersey publishes each payee's year-to-date total within an agency, division, program, funding source and expenditure object, not single payments. Each completed year is the data as of June 30 (FY_THROUGH_DATE). Only amounts expended are counted: obligations (money promised but not yet spent) are left out.",
  "The year is the budget fiscal year (July to June) under which the money was spent.",
  "Payroll is in the data: salaries, wages and employee benefits are recorded by agency, with '*' in place of a payee, and counted under running agencies and insurance and benefits, never by person.",
  "'*' marks lines recorded without a payee: payroll, state aid paid in bulk to school districts, the state's pension contributions, interfund transfers and reimbursement entries. These, the Medicaid fiscal agent's claims payments ('FISCAL AGENT VENDOR') and the accounting system's catch-all vendors ('VARIOUS', 'NJCFS MISCELLANEOUS VENDOR') are shown as not itemized.",
  "Reimbursement entries are negative amounts that offset charges recorded elsewhere in the same year (for example 'STATE AID PAYTMENTS REIMBURSE' against school aid charged with '*', or 'SAL WAG OTH RELATED PAY REIMB' against salaries charged to another account). They total $6.8 billion to $17.9 billion a year; every figure here is net of them, so a payee or category can be negative.",
  "Payee names are cut to 30 characters in the source ('NEW JERSEY SPORTS AND EXPOSITI').",
  "New Jersey records no payee type and withholds no names, so payments to people (including lottery prize winners and individual vendors) are found by the name detector and counted only in the individuals total.",
  "Unemployment, temporary disability and family leave insurance benefits are recorded as payments from the state's trust funds to the Department of Labor's benefit accounts ('STATE OF NJ LABOR'), and counted as aid to individuals.",
  "The state's contributions to its pension funds, including the Teachers' Pension and Annuity Fund contributions it pays for local school districts, are counted as pensions; pension checks to retirees are paid by the funds and are not in the data.",
  "Payments to NJ Transit, a state corporation, and money moved between state funds are shown as transfers between state accounts: the receiving body spends the money again. NJ Transit's own payments are not in this data.",
  "The data has no numeric object codes: categories are assigned from the expenditure object (EXPENDITURE_DESC within EXPENDITURE_CATEGORY) and, for grant objects, the paying agency and division, with the rules in pipeline/checkbooks/nj/categories.ts.",
  "FY2027 (July 2026 to June 2027) is in the data as of September 30, 2026, still in progress, so it is left out.",
];
