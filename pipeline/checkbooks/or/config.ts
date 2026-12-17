// Oregon: the Department of Administrative Services' expenditure reports on data.oregon.gov.
// Field meanings were checked against the values: `agency_1` is the paying agency's name (and
// `agency` its number), `expend_class` the expenditure object ("6600 DISTRIBUTION TO LOCAL SCHOOL
// DISTRICTS"), `budget_class` the budget line it was charged to, `vendor` the payee's legal name,
// `vendor_st` the payee's mailing state (blank for a state employee, per the column description),
// and `expense` the year's cash paid to that vendor within the row, net of overpayments and refunds.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../../../shared/names.ts";

export const OR = {
  st: "or",
  fips: "41",
  postal: "OR",
  name: "Oregon",
  fiscalYearStartMonth: 7,
  domain: "data.oregon.gov",
  /** "Agency Expenditures – Multi-Year Report": FY2019 onward, state agencies on SFMA. */
  currentDataset: "y9g9-xsxs",
  currentUrl:
    "https://data.oregon.gov/Revenue-Expense/Agency-Expenditures-Multi-Year-Report/y9g9-xsxs",
  /** "Historical Agency Expenditures – Multi-Year Report (2014 - 2018)": the same report, earlier
   *  years, which still include the Oregon State Lottery. */
  historicalDataset: "38au-apzn",
  historicalUrl: "https://data.oregon.gov/d/38au-apzn",
  /** "Lottery Expenditures - Multi-Year Report": the Lottery's own system, FY2019 onward. */
  lotteryDataset: "anxj-teqh",
  lotteryUrl: "https://data.oregon.gov/d/anxj-teqh",
  /** First fiscal year in the current dataset; earlier years come from the historical one. */
  currentFirstYear: 2019,
  /** First fiscal year of the Lottery's separate dataset. */
  lotteryFirstYear: 2019,
  firstYear: 2014,
  /** The latest complete fiscal year (FY2026 ended June 30, 2026). */
  lastYear: 2026,
  topPayees: 100,
  terms: "Public domain (Public Domain U.S. Government, as marked on data.oregon.gov)",
} as const;

export const orSfmaDataset = (fy: number): string =>
  fy < OR.currentFirstYear ? OR.historicalDataset : OR.currentDataset;

/** The state type given to a payee recorded with a blank mailing state in the state agencies'
 *  datasets: the column's own description says blank means a state employee. */
export const OR_EMPLOYEE_TYPE = "State employee (blank vendor state)";

/**
 * Expenditure classes whose own name says the payee is a public body (school districts, counties,
 * cities, community college districts, public universities). A payee paid under one of them is
 * given this state type, so it can be listed as a government; person-like names are still withheld.
 */
export const OR_GOVERNMENT_CLASSES: ReadonlySet<string> = new Set([
  "6300", // DISTRIBUTION TO COUNTIES
  "6400", // DISTRIBUTION TO CITIES
  "6450", // DISTRIBUTION TO UNIVERSITY OF OREGON
  "6451", // DISTRIBUTION TO OREGON STATE UNIVERSITY
  "6452", // DISTRIBUTION TO PORTLAND STATE UNIVERSITY
  "6453", // DISTRIBUTION TO SOUTHERN OR UNIVERSITY
  "6454", // DISTRIBUTION TO EASTERN OR UNIVERSITY
  "6455", // DISTRIBUTION TO WESTERN OR UNIVERSITY
  "6456", // DISTRIBUTION TO OREGON INST OF TECH
  "6500", // DISTRIBUTION TO COMM COLLEGE DISTRICTS
  "6600", // DISTRIBUTION TO LOCAL SCHOOL DISTRICTS
  "6820", // PAYMENTS TO COUNTIES
  "6821", // PAYMENTS TO CITIES
  "6822", // PAYMENTS TO COMM COLLEGE DISTRICTS
  "6823", // PAYMENTS TO LOCAL SCHOOL DISTRICTS
]);
export const OR_GOVERNMENT_TYPE = "Public body (paid under a distribution class to governments)";
/** Names paid under those classes that are not the public body itself: banks, title and escrow
 *  companies acting as agents, companies and community action agencies (non-profits). */
export const OR_NOT_PUBLIC_BODY =
  /\bBANK\b|NATIONAL ASSO|\bTITLE\b|ESCROW|\bTRUST\b|\bINC\b|\bLLC\b|COMPANY|\bCORP|COMMUNITY ACTION/;

/** Readable agency names by agency number; the datasets abbreviate and renamed them in FY2019. */
export const OR_AGENCY_NAMES: Readonly<Record<string, string>> = {
  "100": "Department of Human Services",
  "104": "Office of the Public Records Advocate",
  "107": "Department of Administrative Services",
  "108": "Mental Health Regulatory Agency",
  "109": "Department of Aviation",
  "114": "Long Term Care Ombudsman",
  "115": "Employment Relations Board",
  "119": "State Board of Tax Practitioners",
  "120": "Oregon Board of Accountancy",
  "121": "Office of the Governor",
  "122": "State Board of Psychologist Examiners",
  "123": "Business Oregon",
  "124": "State Board of Licensed Social Workers",
  "131": "Oregon Advocacy Commissions Office",
  "137": "Department of Justice",
  "141": "Department of State Lands",
  "142": "Office of the Legislative Counsel",
  "143": "Legislative Policy and Research Committee",
  "144": "Legislative Revenue Office",
  "145": "Legislative Fiscal Office",
  "150": "Department of Revenue",
  "155": "Legislative Assembly",
  "156": "Legislative Administration Committee",
  "161": "Citizens' Initiative Review Commission",
  "165": "Secretary of State",
  "170": "Oregon State Treasury",
  "172": "Oregon Facilities Authority",
  "175": "Commission on Judicial Fitness and Disability",
  "177": "Oregon State Lottery",
  "196": "District Attorneys and Their Deputies",
  "198": "Judicial Department",
  "199": "Oregon Government Ethics Commission",
  "213": "Oregon Criminal Justice Commission",
  "248": "Oregon Military Department",
  "250": "Oregon State Marine Board",
  "255": "Board of Parole and Post-Prison Supervision",
  "257": "Oregon State Police",
  "258": "Oregon Department of Emergency Management",
  "259": "Department of Public Safety Standards and Training",
  "260": "Oregon State Fire Marshal",
  "274": "Oregon Department of Veterans' Affairs",
  "291": "Department of Corrections",
  "330": "Oregon Department of Energy",
  "340": "Department of Environmental Quality",
  "350": "Columbia River Gorge Commission",
  "399": "Psychiatric Security Review Board",
  "404": "Office of Public Defense Services",
  "415": "Oregon Youth Authority",
  "425": "Commission on Indian Services",
  "440": "Department of Consumer and Business Services",
  "443": "Oregon Health Authority",
  "459": "Public Employees Retirement System",
  "471": "Oregon Employment Department",
  "524": "Chief Education Office",
  "525": "Higher Education Coordinating Commission",
  "543": "Oregon State Library",
  "575": "Office of Student Access and Completion",
  "581": "Oregon Department of Education",
  "584": "Teacher Standards and Practices Commission",
  "585": "Commission for the Blind",
  "586": "Department of Community Colleges and Workforce Development",
  "588": "Department of Early Learning and Care",
  "603": "Oregon Department of Agriculture",
  "628": "Oregon Forest Resources Institute",
  "629": "Oregon Department of Forestry",
  "632": "Department of Geology and Mineral Industries",
  "634": "Oregon Parks and Recreation Department",
  "635": "Oregon Department of Fish and Wildlife",
  "660": "Department of Land Conservation and Development",
  "662": "Land Use Board of Appeals",
  "690": "Water Resources Department",
  "691": "Oregon Watershed Enhancement Board",
  "730": "Oregon Department of Transportation",
  "811": "Board of Chiropractic Examiners",
  "831": "Oregon Health Licensing Agency",
  "833": "Health Related Licensing Boards",
  "834": "Oregon Board of Dentistry",
  "839": "Bureau of Labor and Industries",
  "845": "Oregon Liquor and Cannabis Commission",
  "847": "Oregon Medical Board",
  "851": "Oregon State Board of Nursing",
  "855": "Oregon Board of Pharmacy",
  "860": "Public Utility Commission",
  "862": "Oregon Racing Commission",
  "914": "Oregon Housing and Community Services",
  "915": "Construction Contractors Board",
  "919": "Oregon Real Estate Agency",
  "999": "Central agency (State General Fund)",
};

/** Reviewed payees (checked with run.ts --review) whose names carry no legal form or
 *  institutional word: organizations and public bodies, never people. */
const KNOWN_ORGANIZATIONS: readonly string[] = [
  // Recorded with a blank vendor state in some rows (which would mark a state employee):
  "ADAPT", // addiction treatment provider
  "CATHOLIC CHARITIES",
  "JULIETTES HOUSE CHILD ABUSE ASSESS CNTR", // child abuse assessment center
  "LIBERTY HOUSE", // child abuse assessment center
  "LIFEWORKS NW", // behavioral health provider
  "MCMENAMINS EDGEFIELD", // hotel and event venue
  "OUTSIDE IN", // youth services nonprofit
  "PEACEHEALTH", // hospital system
  "PEACEHEALTH OREGON REGION",
  "PLANNED PARENTHOOD OF COLUMBIA WILLAMETTE",
  // Held as unverified top payees:
  "CITISTREET", // retirement plan services company
  "GRAINGER", // industrial supply company
  "GTECH CANADA ULC", // lottery systems company (unlimited liability corporation)
  "IMPACT OF OREGON", // developmental disability services provider
  "KAISER PERMANENTE", // health plan
  "OHSU FAMILY MEDICINE AT RICHMOND", // Oregon Health & Science University clinic
  "OREGON HOMECARE WORKERS SUPPLEMENTAL TRUST", // home care workers' benefit trust
  "QWEST", // telecommunications company
  "REGENCE BLUECROSS BLUESHIELD OF OREGON", // health plan
];
const KNOWN_GOVERNMENTS: readonly string[] = [
  "CONFEDERATED TRIBES OF GRAND RONDE", // tribal government (blank vendor state in some rows)
  "DEBT & QUANTITATIVE ANALYSIS MS 21", // a Department of Transportation unit
  "HCFA DHHS", // federal Health Care Financing Administration (now CMS)
  "HOME FORWARD", // Portland's public housing authority
  "ODOT-REVENUE & EXPENDITURE ACCNTNG MS 21", // a Department of Transportation unit
  "OMAP", // the state's Office of Medical Assistance Programs
  "PERS", // the Public Employees Retirement System
  "TRIMET", // Tri-County Metropolitan Transportation District
];

export const OR_PRIVACY: PrivacyConfig = {
  // Oregon publishes every vendor's legal name; it withholds none and has no bulk lines.
  redactedLabels: [],
  bulkLabels: [],
  isIndividualType: (t) => t === OR_EMPLOYEE_TYPE,
  // Oregon records no entity type: organizations are recognized by their names or the lists, and
  // public bodies also by the expenditure class they were paid under (OR_GOVERNMENT_CLASSES).
  isOrganizationType: () => false,
  isGovernmentType: (t) => t === OR_GOVERNMENT_TYPE,
  knownOrganizations: new Set(KNOWN_ORGANIZATIONS.map(nameKey)),
  knownGovernments: new Set(KNOWN_GOVERNMENTS.map(nameKey)),
  cleanName: (raw) => raw.replace(/\s+/g, " ").trim(),
};

/** The State's FY2025 ACFR, for the state ledger comparison (see run.ts). */
export const OR_ACFR = {
  url: "https://www.oregon.gov/das/Financial/Acctng/Documents/2025.ACFR.pdf",
  path: "data/raw/checkbooks/or/acfr/2025.ACFR.pdf",
  pdfPages: "259–260",
  printedPages: "250–251",
} as const;

/**
 * "Total primary government expenses" (governmental and business-type activities, accrual basis),
 * in thousands, from the FY2025 ACFR's statistical section, Schedule 2 "Changes in Net Position,
 * Last Ten Fiscal Years" (PDF pages 259–260). tests/checkbooks/or.test.ts re-reads these from the
 * cached PDF when it is present.
 */
export const OR_ACFR_EXPENSES: Readonly<Record<number, number>> = {
  2016: 26_765_260,
  2017: 26_591_224,
  2018: 27_865_045,
  2019: 29_465_886,
  2020: 35_844_029,
  2021: 41_902_530,
  2022: 42_044_408,
  2023: 43_919_417,
  2024: 46_686_181,
  2025: 49_984_930,
};

/** What the checkbook holds and leaves out, from the datasets' descriptions and the values. */
export const OR_COVERAGE_SCOPE = {
  includes: [
    "Cash paid to vendors by the state agencies on the Statewide Financial Management system, as each vendor's total for the fiscal year within an agency, budget class and expenditure class, net of overpayments and refunds.",
    "The Oregon State Lottery's payments to vendors: inside the historical report for FY2014-FY2018, and from the Lottery's own report (its Microsoft Dynamics 365 system) from FY2019.",
    "State aid to school districts, counties, cities and other governments, distributions to the public universities and community colleges, and grants and loans to organizations and individuals.",
    "The Oregon Health Authority's payments to the insurers of the public and school employees' benefit plans, and the Department of Human Services' payments to in-home care and developmental disability providers.",
    "Debt principal and interest, and money moved between state agencies, including the Department of Education's transfer to the State School Fund (about $3.2-5.7 billion a year), which is paid out again to school districts.",
  ],
  excludes: [
    "State payroll, which is paid through the separate payroll system.",
    "Medicaid claims and payments to the coordinated care organizations (Medicaid managed-care plans), which the dataset lists at no more than a few million dollars a year.",
    "Pension benefits paid from the PERS trust fund, other than the PERS distributions recorded as payments to one vendor.",
    "Unemployment benefits, and what the public universities spend from their own accounts.",
    "Single payments and their dates: each row is a vendor's total for the year.",
    "Names of people: payments to them are counted together as payments to individuals.",
  ],
};

export const OR_NOTES: string[] = [
  "Oregon publishes each vendor's total for the fiscal year within an agency, budget class and expenditure class, not single payments, so there are no payment counts or months. Amounts are cash paid during the fiscal year (July to June), net of overpayments and refunds.",
  "FY2014-FY2018 come from the historical report (data.oregon.gov 38au-apzn), which has no budget classes and includes the Oregon State Lottery; FY2019 onward come from the current report (y9g9-xsxs), which leaves the Lottery out, and the Lottery's own report (anxj-teqh) is added for those years so the coverage stays the same. The Lottery's five-digit accounts are general ledger accounts of its own system.",
  "The Department of Education's intra-agency General Fund transfer (about $3.2-5.7 billion a year) moves money to the State School Fund, which is then paid to school districts under 'distribution to local school districts'; both appear, and the transfer is shown as a transfer between state accounts. Distributions from one agency to another ('DISTRIBUTION TO DHS AGY 100'), state government service charges and Attorney General legal fees are shown the same way.",
  "The Oregon Health Authority's payments to health, dental, vision and life insurers (Providence Health Plan, Kaiser Permanente, ODS and others) pay for the public and school employees' benefit plans and are counted as insurance; PERS payments to insurers for retirees' health plans likewise.",
  "The Public Employees Retirement System's 'distribution to individuals' is recorded as payments to one benefit-payment vendor ($0.3-0.9 billion a year) and counted as pensions; the rest of the benefits PERS pays from its trust fund are not in the data.",
  "The Department of Human Services' 'other special payments' (in-home care through its fiscal intermediaries, developmental disability and long-term care providers) and the Oregon Health Authority's 'distribution to individuals' (mostly its payments to the federal Department of Health and Human Services and CMS) are counted as people's medical care.",
  "The Department of Education's distributions to non-governments in FY2014-FY2019 include $0.2-0.26 billion a year recorded as paid to a bank; the data does not say what they paid for, so they are counted as other.",
  "The tax anticipation notes the State repaid in FY2015 and FY2017 ($1.2 billion each) are recorded under 'Central agency (State General Fund)' and counted as debt payments.",
  "Oregon withholds no names and records no entity type. Its column description says a blank vendor state marks a state employee: from FY2018 such payees are counted as individuals unless the name is plainly an organization's (hospitals and agencies also appear with a blank state); in FY2014-FY2017 employees carry the state 'OR', so people are found by the name detector alone. Payees paid under a distribution class to school districts, counties, cities, community colleges or universities are listed as public bodies.",
];
