// Maryland's payments mapped onto the shared "what they bought" categories. First match wins.
//
// Maryland's payments data has no object, account or expense code: each row is a payee's yearly
// total from one agency (pipeline/checkbooks/md/config.ts). So a row is mapped by two things:
// - the paying agency (`agency`), with its budget code from FY2020 (`code`: "M00", "R00", capital
//   programs "600"-"626"), and
// - the kind of payee, read from the payee's name by `mdPayeeGroup` below and passed as
//   `payeeType` (Maryland records no payee type of its own): a school system, a county or city, a
//   college, a health plan, a bond paying agent, the state retirement system, and so on.
// Categories are therefore approximate within an agency: a health department's payment to a
// county is aid to a local government, its payments to health plans and hospitals medical care.
// The state's own label kept beside each category is the agency's code (or "Vendor Payment",
// which is all the `category` column holds through FY2019) and the agency's name.
import type { CategoryRule, CodedRow } from "../lib/category-map.ts";
import { classifyName } from "../lib/person.ts";
import { nameKey } from "../../../shared/names.ts";
import { MD_RECORDED_SCHOOL_SYSTEMS, mdCleanName } from "./config.ts";

/** Maryland's 23 counties, as their names begin a payee name ("PRINCE GEORGES COUNTY ..."). */
const COUNTY_NAMES =
  "ALLEGANY|ANNE ARUNDEL|BALTIMORE|CALVERT|CAROLINE|CARROLL|CECIL|CHARLES|DORCHESTER|FREDERICK|GARRETT|HARFORD|HOWARD|KENT|MONTGOMERY|PRINCE GEORGE'?S?|QUEEN ANNE'?S?|ST\\.? MARY'?S|SAINT MARY'?S|SOMERSET|TALBOT|WASHINGTON|WICOMICO|WORCESTER";

/** Words that make a county-named payee a private organization ("HARFORD COUNTY CHAMBER"). */
const PRIVATE_WORDS =
  /\b(INC|LLC|LLP|CORP|CORPORATION|COMPANY|ASSOC|ASSN|ASSOCIATION|FOUNDATION|HOSPITAL|NURSING|CHAMBER|ARC|COALITION|UNITED WAY|SOCIETY|CLUB|LEAGUE|PARTNERSHIP|HABITAT|ALLIANCE|HISTORICAL|FAIR|FARM BUREAU|COMMUNITY ACTION|MUSEUM|YMCA|YWCA|BOYS|GIRLS|CHURCH|MINISTRIES|CAB|TAXI|BANK|PRESERVATION|FUND|COOPERATIVE|ELECTRIC)\b/;

/** Payee kinds read from the name, in order: the first that matches decides. */
const PAYEE_GROUPS: readonly (readonly [string, RegExp])[] = [
  [
    "retirement_system",
    /RETIREMENT (WORKING FUND|SYS\b|SYSTEM)|PENSION TRUST|RETIREMENT AGENCY|RETIREMENT & PENSION/,
  ],
  [
    "bond_trustee",
    /DEPOSITORY TRUST|ZB NATIONAL ASSOC|U ?S BANK TRUST|U ?S BANK NATIONAL ASSOC|BANK OF NEW YORK|BNY MELLON|^WILMINGTON TRUST$/,
  ],
  ["purchasing_card", /CORPORATE PAYMENT SYSTEM/],
  [
    "child_care",
    /CHILD ?CARE|DAY ?CARE|KINDER ?CARE|LA PETITE|GODDARD SCHOOL|LEARNING CENT(ER|RE)|EARLY LEARNING|MONTESSORI|PRE-?SCHOOL|NURSERY|PRIMROSE|CHILD DEVELOPMENT|LEARNING ACADEMY|\bKIDS?\b|KIDSCO|CHILDRENS? CENT(ER|RE)|CHILDREN'S CENT(ER|RE)|JOY OF LEARNING|AFTER ?SCHOOL|AFTER HOURS/,
  ],
  [
    "school_system",
    new RegExp(
      `BOARD OF EDUC|BD OF EDUC|BOARD OF ED\\b|BD OF ED\\b|\\bBOE\\b|PUBLIC SCHOOLS?\\b|PUB SCHOOLS|SCHOOL SYSTEM|BOARD OF SCHOOL COMMISSIONERS|CITY SCHOOLS|COUNTY SCHOOLS?\\b|CO SCHOOLS\\b|^(HCPPS|CCPS|BCPS|MCPS|AACPS|PGCPS|FCPS|WCPS|SMCPS)$|CAREER (&|AND) TECHNOLOGY CENTER|SCHOOL DISTRICT|HIGH ?SCHOOL|PUBLIC SCHS\\b|^(${COUNTY_NAMES}) (COUNTY |CO )?SCHOOL`,
    ),
  ],
  [
    "health_plan",
    /\bMCO\b|MANAGED CARE|HEALTH PLAN|HEALTH PARTNERS|PRIORITY PARTNERS|AMERIGROUP|WELLPOINT|MARYLAND CARE INC|MARYLAND PHYSICIANS CARE|MEDSTAR FAMILY CHOICE|JAI MEDICAL SYSTEMS|RIVERSIDE HEALTH OF MARYLAND|UNITED ?HEALTH ?CARE|CAREFIRST|KAISER|AETNA|CIGNA|COVENTRY|DELTA DENTAL|EXPRESS SCRIPTS|CAREMARK|OPTUM|BLUE CROSS/,
  ],
  [
    "hospital",
    /HOSPITAL|MEDICAL CENT(ER|RE)|MEDICAL SYSTEM|HEALTH ?SYSTEM|HEALTH ?CARE|MEDSTAR|LUMINIS|TIDAL ?HEALTH|ADVENTIST|FREDERICK HEALTH/,
  ],
  [
    "federal",
    /^(CENTERS? FOR MEDICARE|HEALTH CARE FINANCING ADM|UNITED STATES (POSTAL|GEOLOG|DEPARTMENT|TREASURY|PARK)|U ?S DEP(ARTMEN)?T|US DEPT|INTERNAL REVENUE|FEDERAL (AVIATION|HIGHWAY) ADMIN|DEPARTMENT OF (THE (TREASURY|NAVY|ARMY|INTERIOR)|HEALTH AND HUM)|DEPT OF (THE NAVY|HOMELAND))/,
  ],
  [
    "state_unit",
    /^(STATE HIGHWAY ADMIN|MARYLAND ENVIRONMENTAL SERVICE|MARYLAND TRANSPORTATION AUTHORITY|MARYLAND STADIUM AUTHORITY|MARYLAND (TRANSIT|AVIATION|PORT) ADMIN|COMPTROLLER OF MARYLAND|(MARYLAND )?STATE TREASURER|MARYLAND STATE POLICE|MARYLAND DEPARTMENT OF|MD DEPT OF|DEPT OF (INFORMATION TECHNOLOGY|EMERGENCY)|DEPARTMENT OF INFORMATION TECHNOLOGY|MARYLAND STATE LOTTERY|MARYLAND HEALTH BENEFIT EXCHANGE)/,
  ],
  ["college", /COLLEGE|COMM COLLG|UNIVERSITY|\bUNIV\b|SEMINARY|INSTITUTE OF TECHNOLOGY/],
  [
    "local_government",
    new RegExp(
      [
        `^(THE )?(${COUNTY_NAMES}) (COUNTY|CO)\\b`,
        "^BALTIMORE CITY\\b",
        "^(THE )?(CITY|TOWN|VILLAGE) OF\\b",
        "\\b(CITY|TOWN) OF [A-Z]",
        "DIRECTOR OF FINANCE",
        "MAYOR AND (CITY|COMMON|TOWN) COUNCIL",
        "COUNTY COMMISSIONERS",
        "COMMISSIONERS OF ",
        "BOARD OF (COUNTY )?COMMISSIONERS",
        "TREASURER,? (OF )?[A-Z' ]+ COUNTY",
        "CO-TREASURY|TREASURY DIV",
        "HEALTH DEP(ARTMEN)?T|HEALTH DEPT",
        "DEP(ARTMEN)?T OF SOCIAL SERVICES",
        "SANITARY (COMMISSION|DISTRICT)",
        "^WMATA$|WASHINGTON METRO(POLITAN)? AREA TRANSIT",
        "HOUSING (AUTHORITY|COMMISSION)|HOUSING OPPORTUNIT",
        "PUBLIC LIBRARY|FREE LIBRARY|LIBRARY SYSTEM",
        "SOIL CONSERVATION DISTRICT",
        "REVENUE AUTHORITY|PARKING AUTHORITY",
        "PARK (&|AND) PLANNING|MNCPPC",
        "COUNCIL OF GOVERNMENTS|BALTIMORE METROPOLITAN COUNCIL|TRI-COUNTY COUNCIL",
        "RIVER BASIN COMMISSION",
        "POLICE DEP(ARTMEN)?T|\\bPOLICE$",
        "SHERIFF|STATE'?S ATTORNEY",
        "AREA AGENCY ON AGING",
        "INFANT (&|AND) TODDLER",
      ].join("|"),
    ),
  ],
  [
    "contractor_it",
    /CONSULT|TECHNOLOG|SOFTWARE|COMPUTER|\bDATA\b|DELOITTE|ACCENTURE|\bIBM\b|MAXIMUS|CONDUENT|XEROX|GUIDEHOUSE|KPMG|ERNST & YOUNG|PRICEWATERHOUSE|GARTNER|ORACLE|MICROSOFT|SALESFORCE|SHI INTERNATIONAL|CARAHSOFT|TERADATA|PEARSON|PARCC|EDUCATIONAL TESTING|COGNIA|ENGINEER|ARCHITECT|AECOM|JACOBS|\bWSP\b|RK ?& ?K|\bSTV\b|HNTB|PARSONS|REVENUE SOLUTIONS|SAGITEC|\bSOLUTIONS\b|SYSTEMS (INC|LLC|CORP)|MOTOROLA|CENTURION|WEXFORD|CORIZON|YESCARE|CORRECTIONAL (MEDICAL|DENTAL)|CORRECT RX|ARAMARK|PRUITTHEALTH/,
  ],
  [
    "construction_firm",
    /CONSTRUCT|CONTRACTING|PAVING|BUILDERS|EXCAVAT|ASPHALT|JOINT VENTURE|\bJV\b|CONCRETE|ALLAN MYERS|WHITING.?TURNER|KIEWIT|SKANSKA|BARTON MALOW|PURPLE LINE TRANSIT PARTNERS|NEW FLYER|NOVA BUS|GILLIG|BOMBARDIER|HITACHI/,
  ],
  [
    "insurance",
    /INSURANCE|\bAON\b|WILLIS|RISK SERVICES|ALLIANT|GALLAGHER|UNDERWRIT|ASSURANCE|INDEMNITY/,
  ],
  [
    "utility",
    /GAS (&|AND) ELECTRIC|ELECTRIC (COMPANY|COOPERATIVE|POWER)|POWER (&|AND) LIGHT|POTOMAC EDISON|PEPCO|DELMARVA|VERIZON|COMCAST|\bAT ?& ?T\b|\bWGL\b|WASHINGTON GAS|ENERGY SERVICES|CONSTELLATION|VICINITY ENERGY/,
  ],
  ["other_school", /\bSCHOOL\b|ACADEMY|YESHIVA|\bBNOS\b|\bBAIS\b|TORAH|HEBREW|CHEDER/],
];

/** The kind of payee, from its name; "person" when the name reads as a person's; "" otherwise. */
export function mdPayeeGroup(vendor: string): string {
  const name = mdCleanName(vendor).toUpperCase();
  for (const [group, pattern] of PAYEE_GROUPS) {
    if (!pattern.test(name)) continue;
    if (group === "local_government" && PRIVATE_WORDS.test(name)) continue;
    return group;
  }
  return classifyName(name).kind === "person" ? "person" : "";
}

export interface MdCodedInput {
  agency: string;
  agencyCode: string;
  vendor: string;
}

/** The row a rule sees, and the state's own code and name kept beside the shared category. */
export function mdCodedRow(r: MdCodedInput): { row: CodedRow; code: string; name: string } {
  const code = r.agencyCode.trim() || "Vendor Payment";
  const agency = r.agency.replace(/\s+/g, " ").trim();
  const recordedSchoolSystem =
    /EDUCATION|SCHOOL CONSTR|^IAC /.test(agency) &&
    MD_RECORDED_SCHOOL_SYSTEMS.has(nameKey(r.vendor));
  return {
    row: {
      code,
      name: agency,
      agency,
      payeeType: recordedSchoolSystem ? "school_system" : mdPayeeGroup(r.vendor),
    },
    code,
    name: agency,
  };
}

const HEALTH =
  /^(MARYLAND DEPARTMENT OF HEALTH|DEPARTMENT OF HEALTH AND MENTAL HYGIENE|DHMH-GENERAL ACCOUNTING|MARYLAND HEALTH INSURANCE PLAN)/;
const EDUCATION = /^(MARYLAND STATE|STATE) DEPARTMENT OF EDUCATION$/;
const HUMAN_SERVICES =
  /^(DEPARTMENT OF HUMAN (RESOURCES|SERVICES)|MD DEPARTMENT OF HUMAN SERVICES|DEPARTMENT OF SOCIAL & ECONOMIC MOBILITY)$/;
const GRANT_AGENCIES =
  /^(DEPT OF HOUSING & COMMUNITY DEVELOPMENT|DHCD-|DEPARTMENT OF COMMERCE|DEPT OF COMMERCE|DEPT OF BUSINESS & ECONOMIC DEVELOPMENT|BUSINESS & ECONOMIC DEVELOPMENT|MD TECHNOLOGY DEVELOPMENT|(MARYLAND )?ENERGY ADMINISTRATION|GOV OFFICE CRIME|CRIME PREVENTION|GOVERNOR'S OFFICE FOR CHILDREN|MARYLAND DEPARTMENT OF AGING|MARYLAND DEPT\. OF AGING|MD DEPARTMENT OF AGING|DEPARTMENT OF EMERGENCY MANAGEMENT|DEPARTMENT OF THE ENVIRONMENT|MISCELLANEOUS GRANTS|MARYLAND STATE LIBRARY AGENCY$|DEPARTMENT OF LABOR|MARYLAND DEPARTMENT OF LABOR|DEPARTMENT OF SERVICE & CIVIC INNOVATION|AID TO UNIVERSITY OF MD MEDICAL SYSTEM|MD\. AFRICAN AMERICAN MUSEUM)/;
/** Agencies whose payments to people are aid (scholarships, client care, housing assistance). */
const PEOPLE_AID_AGENCIES =
  /HIGHER EDUCATION COMMISSION|DEPARTMENT OF EDUCATION$|HUMAN (RESOURCES|SERVICES)|SOCIAL & ECONOMIC MOBILITY|HOUSING & COMMUNITY DEVELOPMENT|DHCD-|AGING|JUVENILE SERVICES|VETERANS|DISABILITIES|GOVERNOR'S OFFICE FOR CHILDREN/;
const g = (...groups: string[]) => new RegExp(`^(${groups.join("|")})$`);

export const MD_CATEGORY_RULES: readonly CategoryRule[] = [
  // Payee kinds that decide the category whoever pays.
  {
    id: "md-debt-service",
    category: "debt_payments",
    when: { agency: /^REDEMPTION AND INTEREST ON STATE BONDS/ },
    note: "Principal and interest on the state's general obligation bonds (agency code X00)",
  },
  {
    id: "md-bond-paying-agents",
    category: "debt_payments",
    when: { payeeType: g("bond_trustee") },
    note: "Payments to bond paying agents and trustees (Depository Trust Company, ZB, U.S. Bank, Bank of New York): debt service of the Transportation Department, the Stadium Authority and others",
  },
  {
    id: "md-retirement-contributions",
    category: "pensions",
    when: { payeeType: g("retirement_system") },
    note: "Payments to the State Retirement and Pension System, which pays the pensions; mostly the state's contributions, including teachers' pensions paid for the county school systems by the Education Department",
  },
  {
    id: "md-purchasing-card",
    category: "agency_operations",
    when: { payeeType: g("purchasing_card") },
    note: "The Comptroller's payments to the bank behind the state's corporate purchasing cards (small purchases by every agency)",
  },
  // School construction and capital programs.
  {
    id: "md-school-construction",
    category: "aid_to_schools",
    when: { agency: /IAC|SCHOOL CONSTRUCTION/ },
    note: "The Interagency Commission on School Construction's grants for county school buildings, paid to school systems or to their builders",
  },
  {
    id: "md-library-capital",
    category: "aid_to_local_governments",
    when: { agency: /PUBLIC LIBRARY-CAPITAL|STATE LIBRARY AGENCY - CAPITAL/ },
    note: "Capital grants for county public library buildings",
  },
  // Health.
  {
    id: "md-health-local",
    category: "aid_to_local_governments",
    when: { agency: HEALTH, payeeType: g("local_government") },
    note: "The health department's payments to county health departments, counties and Baltimore City",
  },
  {
    id: "md-health-capital",
    category: "construction",
    when: {
      agency: /^(MARYLAND DEPARTMENT OF HEALTH|DEPT OF HEALTH & MENTAL HYGIENE)/,
      codes: ["610"],
    },
    note: "The health department's capital program (code 610)",
  },
  {
    id: "md-health-care",
    category: "medical_care",
    when: { agency: HEALTH },
    note: "Medicaid and the health department's other care programs: managed care organizations, hospitals, pharmacies, community providers for people with developmental disabilities or mental illness, and the federal Medicare Part D payment",
  },
  {
    id: "md-health-exchange-plans",
    category: "medical_care",
    when: { agency: /HEALTH BENEFIT EXCHANGE/, payeeType: g("health_plan") },
    note: "The Health Benefit Exchange's reinsurance and premium payments to health insurers",
  },
  {
    id: "md-emergency-hospitals",
    category: "medical_care",
    when: { agency: /EMERGENCY MANAGEMENT/, payeeType: g("hospital", "health_plan") },
    note: "The Department of Emergency Management's payments to hospitals and health systems (pandemic and hospital surge funds)",
  },
  // Education.
  {
    id: "md-education-schools",
    category: "aid_to_schools",
    when: { agency: EDUCATION, payeeType: g("school_system", "other_school") },
    note: "State aid to county school systems and Baltimore City schools, and aid to other schools (nonpublic school aid, schools for the blind and deaf, charter and residential schools)",
  },
  {
    id: "md-education-child-care",
    category: "aid_to_individuals",
    when: { agency: EDUCATION, payeeType: g("child_care") },
    note: "Child care scholarships paid to child care providers for families",
  },
  {
    id: "md-public-colleges",
    category: "higher_education",
    when: {
      agency:
        /^(BALTIMORE CITY COMMUNITY COLLEGE|UNIVERSITIES AT SHADY GROVE|MARYLAND HIGHER EDUCATION COMMISSION)$/,
      payeeType: g("college", "retirement_system", ""),
    },
    note: "Aid to community colleges and private colleges from the Higher Education Commission, and the spending of the state's own Baltimore City Community College and Universities at Shady Grove",
  },
  // Social services.
  {
    id: "md-human-services-energy",
    category: "aid_to_individuals",
    when: { agency: HUMAN_SERVICES, payeeType: g("utility") },
    note: "Energy assistance paid to utilities for households",
  },
  {
    id: "md-aid-to-people",
    category: "aid_to_individuals",
    when: { agency: PEOPLE_AID_AGENCIES, payeeType: g("person") },
    note: "Payments to people from agencies that pay aid: scholarships, family child care, housing assistance, foster and client care",
  },
  {
    id: "md-local-aid-agencies",
    category: "aid_to_local_governments",
    when: { agency: /PAYMENTS TO CIVIL DIVISIONS|DISPARITY GRANTS|PROPERTY TAX GRANT/ },
    note: "Aid to counties and Baltimore City paid through the state's local aid programs",
  },
  // Payee kinds, for every other agency.
  {
    id: "md-state-units",
    category: "transfers_within_government",
    when: { payeeType: g("state_unit") },
    note: "Payments to another state agency or authority (the State Highway Administration, the Maryland Environmental Service, the Transportation Authority), which spends the money again",
  },
  {
    id: "md-school-systems",
    category: "aid_to_schools",
    when: { payeeType: g("school_system") },
    note: "Payments to county school systems from other agencies",
  },
  {
    id: "md-local-governments",
    category: "aid_to_local_governments",
    when: { payeeType: g("local_government") },
    note: "Payments to counties, cities, towns, local health and social services departments, public libraries, sanitary districts and regional bodies such as WMATA, including highway user revenues and transit aid",
  },
  {
    id: "md-colleges",
    category: "higher_education",
    when: { payeeType: g("college") },
    note: "Payments to colleges and universities",
  },
  {
    id: "md-housing-capital",
    category: "grants_to_organizations",
    when: { agency: /^DHCD-/ },
    note: "The housing department's capital programs: loans and grants for rental housing, community development and historic preservation",
  },
  {
    id: "md-capital-programs",
    category: "construction",
    when: { agency: /CAPITAL/ },
    note: "Capital programs (agencies named '... Capital', budget codes 600-626 from FY2020): buildings, land and equipment",
  },
  {
    id: "md-capital-codes",
    category: "construction",
    when: { codeRanges: [[600, 699]] },
    note: "Capital program codes 600-699 under agencies whose names do not say capital (the Maryland Environmental Service's 609, the Office of Planning's 624)",
  },
  {
    id: "md-highways-toll-facilities",
    category: "construction",
    when: {
      agency: /^(STATE HIGHWAY ADMIN|MARYLAND TRANSPORTATION AUTHORITY|DEPT OF TRANS\. - CAPITAL)/,
    },
    note: "Road, bridge and toll facility work by the State Highway Administration and the Transportation Authority",
  },
  {
    id: "md-builders",
    category: "construction",
    when: { payeeType: g("construction_firm") },
    note: "Payments to builders, paving and construction companies and their joint ventures, and makers of buses and rail cars",
  },
  {
    id: "md-contractors-it",
    category: "contractors_and_it",
    when: { payeeType: g("contractor_it") },
    note: "Consulting, engineering, testing and IT companies",
  },
  {
    id: "md-employee-health-plans",
    category: "insurance_and_claims",
    when: { payeeType: g("health_plan") },
    note: "Health plans paid by agencies other than the health department and the exchange (the Transit Administration's employee health plan)",
  },
  {
    id: "md-insurance",
    category: "insurance_and_claims",
    when: { payeeType: g("insurance") },
    note: "Insurance brokers and insurers (the Treasurer's property and liability insurance)",
  },
  {
    id: "md-insurance-funds",
    category: "insurance_and_claims",
    when: {
      agency: /SUBSEQUENT INJURY FUND|UNINSURED EMPLOYERS FUND/,
    },
    note: "Claim payments of the workers' compensation funds for injured workers",
  },
  {
    id: "md-utilities",
    category: "agency_operations",
    when: { payeeType: g("utility") },
    note: "Electricity, gas and telecommunications",
  },
  // Agency defaults.
  {
    id: "md-human-services",
    category: "aid_to_individuals",
    when: { agency: HUMAN_SERVICES },
    note: "The human services department's payments to foster care, child care, food and shelter providers and other services for people",
  },
  {
    id: "md-juvenile-services",
    category: "aid_to_individuals",
    when: { agency: /JUVENILE SERVICES/ },
    note: "Residential and community care for young people, paid to providers",
  },
  {
    id: "md-education-other",
    category: "grants_to_organizations",
    when: { agency: EDUCATION },
    note: "The Education Department's other payments: grants to nonprofits and programs",
  },
  {
    id: "md-grant-agencies",
    category: "grants_to_organizations",
    when: { agency: GRANT_AGENCIES },
    note: "Agencies that mostly make grants and loans (housing, commerce, energy, crime victims, aging, emergency management, environment, workforce): the data does not separate loans from grants",
  },
  {
    id: "md-transit-contracts",
    category: "contractors_and_it",
    when: { agency: /^(MARYLAND TRANSIT ADMINISTRATION|MDOT THE SECRETARY'S OFFICE)$/ },
    note: "Contracted transit operations (MARC, commuter and paratransit buses) and other transportation services",
  },
  {
    id: "md-information-technology",
    category: "contractors_and_it",
    when: { agency: /^DEPARTMENT OF INFORMATION TECHNOLOGY$|LOTTERY/ },
    note: "The Department of Information Technology's and the Lottery's vendors",
  },
  {
    id: "md-agency-purchases",
    category: "agency_operations",
    when: { agency: /./ },
    note: "Every other payment by an agency: supplies, rent, fuel, services and equipment",
  },
];
