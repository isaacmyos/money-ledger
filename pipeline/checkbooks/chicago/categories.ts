// Chicago's payments mapped onto the shared "what they bought" categories. The Payments dataset
// has no object or expense code, so each row's code is the contract's type in the City's Contracts
// dataset (rsxa-ify5), "DV" for a direct voucher (a payment without a contract), or
// "CONTRACT NOT LISTED". Contract types say what was bought ("CONSTRUCTION-LARGE", "COMMODITIES",
// "DELEGATE AGENCY"). Two codes need more: ordinance agreements ("COMPTROLLER-OTHER": employee
// health plans, payments to the CTA and the Park District, redevelopment agreements, airline
// agreements, electricity) and direct vouchers (pension contributions, debt service, third-party
// payroll, settlements, refunds). For those the payee decides, by the patterns below, checked by
// hand against the largest payees of fiscal 2022-2025.
//
// Each row passed to the rules: code (the type above), name, agency (the readable department),
// program (the payee's name as recorded, used only to match these patterns; never published) and
// payeeType ("person", "government", "organization" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

export const DV = "DV";
export const NOT_LISTED = "CONTRACT NOT LISTED";
const ORDINANCE = ["COMPTROLLER-OTHER"];

/** City pension funds: the City's contributions and the payroll deductions it forwards. */
const PENSION_FUNDS =
  /PENSION F|ANNUITY (AND|&) BENEFIT|POLICEMENS A ?& ?B|POLICEMEN'?S ANNUITY|FIREMENS ANNUITY|FIREMEN'?S ANNUITY|LABORERS ?(&|AND) RETIREMENT BOARD/i;
/** Employee health, pharmacy and benefit plans, insurers, brokers and claims administrators. */
const INSURANCE =
  /BLUE CROSS|CAREMARK|CONNECTYOURCARE|TELLIGEN|DELTA DENTAL|EYEMED|VISION SERVICE PLAN|\bVSP\b|GALLAGHER|ALLIANT INSURANCE|USI INSURANCE|\bCCMSI\b|ZURICH|INSURANCE COMPANY|INSUR\.|LIFE INSURANCE|MET ?LIFE|PRUDENTIAL|\bAFLAC\b|ASSURANCE COMPANY|DEPARTMENT EMP SECURI/i;
/** Third-party payroll: deferred compensation, credit unions and union dues withheld from pay. */
const PAYROLL_DEDUCTIONS =
  /NATIONWIDE RETIREMENT|CREDIT UNION|\bFCU\b|ASSN CREDIT|FRATERNAL ORDER OF POLICE|\bUNION LOCAL\b|\bLOCAL \d{2,4}\b|AFSCME|TEAMSTERS|FIRE FIGHTERS UNION|FIREFIGHTERS UNION|SERGEANTS ASSOC/i;
/** Bond trustees and paying agents. */
const BANKS =
  /\bBANK\b|BANK0\d|\bBANCORP|TRUST CO\b|ZIONS|AMALGAMATED|WELLS FARGO|\bBNY\b|MELLON|NATIONAL\.?ASSOCIATION|\bN\.? ?A\.?$/i;
/** The City's own departments and accounts. */
const CITY_ITSELF =
  /^DEPARTMENT OF (FINANCE|AVIATION)|^CITY OF CHICAGO|CITY TREASURER|^OFFICE OF INSPECTOR GENERAL/i;
const SCHOOLS = /BOARD OF EDUCATION OF THE CITY OF CHICAGO|CHICAGO PUBLIC SCHOOLS/i;
const UNIVERSITIES =
  /UNIV(ERSITY)?\.? OF ILLINOIS|CITY COLLEGES OF CHICAGO|CHICAGO STATE UNIV|NORTHEASTERN ILLINOIS UNIV/i;
/** Other local governments: transit, parks, the county, water reclamation, housing, elections. */
const LOCAL_GOVERNMENTS =
  /^COOK COUNTY|CHICAGO TRANSI(T|TY) AUTHORITY|REGIONAL TRANSPORTATION AUTH|CHICAGO PARK DISTRICT|WATER RECLAMATION|CHICAGO HOUSING AUTHORITY|BOARD OF ELECTION|CLERK OF THE CIRCUIT COURT/i;
const PUBLIC_BUILDING_COMMISSION = /PUBLIC BUILDING COMMISSION/i;
const UTILITIES =
  /COMMONWEALTH\.? EDISON|\bCOMED\b|PEOPLES GAS|\bNICOR\b|CONSTELLATION|MANSFIELD POWER|\bAT&T\b|VERIZON|T-MOBILE|COMCAST|POSTAL SERVICE|FEDERAL EXPRESS/i;
/** Attorneys: claimants' lawyers paid settlements, and outside counsel. */
const LAW_FIRMS =
  /\bLAW\b(?! ENFORCEMENT)|\bLLP\b|ATTORNEY|\bP\.? ?C\.?$|\bP\.C\.|ROCK FUSCO|REAVIS & POGUE|TALAN & KTSANES|NEAL & LEROY|MCNABOLA|\bLTD\b|\bLIMITED\b|LAW GROUP|LEGAL|CLERK, U\.?S\.? DISTRICT COURT/i;
/** Construction managers on the O'Hare terminal program, contracted as aviation professional services. */
const AVIATION_BUILDERS =
  /TURNER PASCHEN|AECOM HUNT|CLAYCO|CLARK-?\s?W\.?E\.? ?O'?NEIL|AUSTIN POWER PARTNERS/i;
/** Structured-settlement annuity companies paid to fund court and legal settlements. */
const STRUCTURED_SETTLEMENTS = /SETTLEMENT CORPORATION|ANNUITY SERVICES|USAA LIFE/i;
const BUILDERS = /CONSTRUCTION|BUILDERS/i;

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

export const CHI_CATEGORY_RULES: readonly CategoryRule[] = [
  // Any contract or voucher: the payee says what it is.
  {
    id: "chi-pension-funds",
    category: "pensions",
    when: { program: PENSION_FUNDS },
    note: "Payments to the City's four pension funds (Municipal Employees', Laborers', Policemen's and Firemen's Annuity and Benefit Funds): employer contributions and employee contributions withheld from pay",
  },
  {
    id: "chi-payroll-deductions",
    category: "agency_operations",
    when: { codes: [DV], program: PAYROLL_DEDUCTIONS },
    note: "Third-party payroll: deferred compensation, credit union and union dues withheld from employees' pay and forwarded",
  },
  {
    id: "chi-structured-settlements",
    category: "other",
    when: { program: STRUCTURED_SETTLEMENTS },
    note: "Annuity companies paid to fund structured legal settlements",
  },
  {
    id: "chi-parking-meter-concession",
    category: "other",
    when: { program: /CHICAGO PARKING METERS/i },
    note: "Payments to the parking meter concessionaire under the 2008 concession agreement",
  },
  {
    id: "chi-insurance",
    category: "insurance_and_claims",
    when: { program: INSURANCE },
    note: "Employee and retiree health and pharmacy plans, life insurance, unemployment insurance, insurance brokers and claims administrators",
  },
  {
    id: "chi-schools",
    category: "aid_to_schools",
    when: { program: SCHOOLS },
    note: "Payments to the Chicago Board of Education (Chicago Public Schools), a separate government",
  },
  {
    id: "chi-universities",
    category: "higher_education",
    when: { program: UNIVERSITIES },
  },
  {
    id: "chi-public-building-commission",
    category: "construction",
    when: { program: PUBLIC_BUILDING_COMMISSION },
    note: "The Public Building Commission builds and renovates City facilities",
  },
  {
    id: "chi-city-accounts",
    category: "transfers_within_government",
    when: { codes: [DV], program: CITY_ITSELF },
    note: "Direct vouchers to the City's own departments and accounts",
  },
  {
    id: "chi-local-governments",
    category: "aid_to_local_governments",
    when: { program: LOCAL_GOVERNMENTS },
    note: "Payments to other local governments: Cook County's offices, the CTA, the Park District, the Water Reclamation District, the Housing Authority, the Board of Elections; the records carry no description of what for",
  },

  // Direct vouchers (no contract).
  {
    id: "chi-dv-debt-service",
    category: "debt_payments",
    when: { codes: [DV], program: BANKS },
    note: "Direct vouchers to banks acting as bond trustees and paying agents: debt service",
  },
  {
    id: "chi-dv-utilities",
    category: "agency_operations",
    when: { codes: [DV], program: UTILITIES },
    note: "Electricity, gas, telephone and postage",
  },
  {
    id: "chi-dv-legal",
    category: "other",
    when: { codes: [DV], program: LAW_FIRMS },
    note: "Direct vouchers to attorneys and courts: court and legal settlements, and fees to outside counsel; the records do not tell them apart",
  },
  {
    id: "chi-dv-people",
    category: "other",
    when: { codes: [DV], payeeType: PERSON },
    note: "Direct vouchers to people: refunds, settlements and reimbursements",
  },
  {
    id: "chi-dv-governments",
    category: "other",
    when: { codes: [DV], payeeType: GOVERNMENT },
    note: "Direct vouchers to the State of Illinois, federal agencies and other public bodies not listed above, recorded without a description",
  },
  {
    id: "chi-dv-purchases",
    category: "agency_operations",
    when: { codes: [DV] },
    note: "Other direct vouchers: miscellaneous products and services bought without a contract (library materials, chemicals, supplies, small services)",
  },

  // Ordinance agreements ("COMPTROLLER-OTHER").
  {
    id: "chi-ordinance-utilities",
    category: "agency_operations",
    when: { codes: ORDINANCE, program: UTILITIES },
    note: "Electricity and natural gas supply agreements",
  },
  {
    id: "chi-ordinance-aviation",
    category: "other",
    when: { codes: ORDINANCE, agency: /Aviation/i },
    note: "Payments under the airports' use-and-lease agreements (airlines, terminal consortia, the FAA)",
  },
  {
    id: "chi-ordinance-builders",
    category: "construction",
    when: { codes: ORDINANCE, program: BUILDERS },
  },
  {
    id: "chi-ordinance-development",
    category: "grants_to_organizations",
    when: { codes: ORDINANCE, agency: /Planning|Housing/i },
    note: "Redevelopment agreements, affordable housing and small-business assistance paid to developers and organizations; some are loans, which the records do not separate",
  },
  {
    id: "chi-ordinance-grants",
    category: "grants_to_organizations",
    when: { codes: ORDINANCE, agency: /Family and Support|Cultural Affairs/i },
  },
  {
    id: "chi-ordinance-governments",
    category: "aid_to_local_governments",
    when: { codes: ORDINANCE, payeeType: GOVERNMENT },
  },
  {
    id: "chi-ordinance-services",
    category: "contractors_and_it",
    when: { codes: ORDINANCE },
    note: "Other ordinance agreements for services (emergency radio systems, public health campaigns, vehicle leasing)",
  },

  // Contract types.
  {
    id: "chi-delegate-agencies",
    category: "grants_to_organizations",
    when: { codes: ["DELEGATE AGENCY", "DPS DELEGATE AGENCY"] },
    note: "Delegate agencies: nonprofits the City funds to run services (homeless, youth, senior, workforce programs)",
  },
  {
    id: "chi-aviation-builders",
    category: "construction",
    when: { codes: ["PRO SERV-AVIATION"], program: AVIATION_BUILDERS },
    note: "Construction managers at risk for the O'Hare terminal program",
  },
  {
    id: "chi-construction",
    category: "construction",
    when: {
      codes: [
        "CONSTRUCTION-LARGE $3MILLIONORABOVE",
        "CONSTRUCTION-LARGE $5MILLIONORABOVE",
        "CONSTRUCTION-AVIATION",
        "CONSTRUCTION-GENERAL",
        "CONSTRUCTION",
        "CONSTRUCTION SERVICES",
        "JOC",
        "DEMOLITION",
        "DEMOLITION-SMALL ORDERS",
        "ROOFING",
        "VEHICLES/HEAVY EQUIPMENT (CAPITAL)",
      ],
    },
    note: "Construction, job-order construction, demolition, and vehicles and heavy equipment bought as capital",
  },
  {
    id: "chi-professional-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "PRO SERV-AVIATION",
        "PRO SERV CONSULTING $250,000ORABOVE",
        "PRO SERV CONSULTING UNDER $250,000",
        "PRO SERV",
        "PROFESSIONAL SERVICES",
        "PRO SERV-SMALL ORDERS",
        "PRO SERV-SOFTWARE/HARDWARE",
        "PRO SERV-BUSINESS CONSULTING",
        "ARCH/ENGINEERING",
        "ARCH/ENGINEERING-AVIATION",
        "SOFTWARE",
        "HARDWARE",
        "HIRED TRUCK",
      ],
    },
    note: "Professional, consulting, architecture and engineering, software and IT services",
  },
  {
    id: "chi-work-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "WORK SERVICES / FACILITIES MAINT.",
        "WORK SERV-AVIATION",
        "WORK SERVICES-SMALL ORDERS",
        "SERVICE CONTRACT",
      ],
    },
    note: "Contracted operations: waste hauling and recycling, security, janitorial, facility maintenance",
  },
  {
    id: "chi-commodities",
    category: "agency_operations",
    when: {
      codes: [
        "COMMODITIES",
        "COMMODITIES-AVIATION",
        "COMMODITIES-SMALL ORDERS",
        "RELEASE REQUISITION",
        "TELECOMMUNICATIONS",
        "UTILITIES-ELECTRICITY",
        "PROPERTY LEASE",
      ],
    },
    note: "Supplies, fuel, materials, telecommunications, electricity and leased space",
  },
  {
    id: "chi-contract-not-listed",
    category: "other",
    when: { codes: [NOT_LISTED] },
    note: "Contract payments whose contract number is not in the Contracts dataset, so their type is unknown",
  },
];
