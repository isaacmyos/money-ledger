// Delaware's account names (the checkbook's "category" field) mapped onto the shared "what they
// bought" categories. First match wins. The dataset carries no account codes, so rules match the
// account name (row.code and row.name are both the name), the paying department (agency) and its
// division (program). Two kinds of payer are mapped whole, before any account rule:
// - Delaware's school districts and charter schools pay through the state's accounting system, as
//   divisions of the Department of Education, so everything they pay (teachers, buses, buildings)
//   is "aid to schools";
// - the "Higher Education" department (Delaware Technical Community College's campuses, and money
//   sent to the University of Delaware and Delaware State University) is "colleges and universities".
// Grant accounts are split by who received them (rows from the grants query carry a payee type).
import type { CategoryRule } from "../lib/category-map.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";
import { nameKey } from "../../../shared/names.ts";
import { DE_GRANT_CATEGORIES } from "./config.ts";

const EDUCATION = /^DEPT OF EDUCATION/;

/** Divisions of the Department of Education that are school districts, charter or special schools,
 *  or statewide programs run by a district (the Autism, REACH and Sterck programs). */
export const SCHOOL_DIVISIONS =
  /SCHOOL DISTRICT|SCH DIST|SCHL DISTRICT|VO-TECH|CHARTER|ACADEMY|ACADEMIA|ASPIRA|MONTESSORI|SCHOOL$|SCH OF|HIGH SCHOOL|DESIGN-LAB|DELAWARE MET|\bILC$|^NCCDSC$|OFFICE ADMINISTRATION|SCOPE DISCIPLINE SCHOOLS/;

/** Payees that are units of the State of Delaware or its public corporations (by their names in
 *  the checkbook): grants to them are money passed between state accounts. */
const STATE_UNIT =
  /^(DHSS|DSCYF|DELDOT|DNREC|OMB|DTI|DSP|DOE|DOC|DOL|DIV OF|DIVISION OF|DEPT OF|DEPARTMENT OF (?!HEALTH AND HUMAN)|STATE TREASURER|STATE OF DELAWARE|DELAWARE STATE HOUSING AUTHORITY|DIAMOND STATE PORT CORP(ORATION)?|DELAWARE TRANSIT CORP(ORATION)?|DELAWARE ECONOMIC DEVELOPMENT|DE ECONOMIC DEVELOPMENT|DELAWARE STATE POLICE|DE STATE POLICE|DELAWARE NATIONAL GUARD)\b/;
const UNIVERSITY =
  /^(UNIVERSITY OF DELAWARE|DEL(AWARE)? STATE UNIV|DTCC|DELAWARE TECHNICAL (AND|&) COMMUNITY COLLEGE)/;

const NOT_PUBLIC =
  /\b(INC|INCORPORATED|LLC|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|FOUNDATION|ASSOCIATION|ASSN|PARTNERS|PARTNERSHIP|SOCIETY|CHURCH|FUND|TRUST|CENTER|INSTITUTE|ALLIANCE|COALITION|CLUB|LEAGUE|NETWORK)\b/;

/** Payee type for a grant row, from the payee's name (the dataset records none). */
export function dePayeeType(vendor: string): string {
  const name = vendor.replace(/\s+/g, " ").trim();
  if (name === "") return "withheld";
  if (UNIVERSITY.test(name.toUpperCase())) return "university";
  if (STATE_UNIT.test(name.toUpperCase())) return "state";
  const verdict = classifyName(name);
  if (verdict.kind === "person") return "person";
  // Public bodies by their words, unless the name also carries a business or nonprofit form
  // ("TRI-STATE COMMUNITY PARTNERS INC" is not a state).
  if (looksGovernmental(name) && !NOT_PUBLIC.test(nameKey(name))) return "government";
  return verdict.kind;
}

const GRANTS = [...DE_GRANT_CATEGORIES];

const names = (...list: string[]) => list;

export const DE_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "de-school-districts",
    category: "aid_to_schools",
    when: { agency: EDUCATION, program: SCHOOL_DIVISIONS },
    note: "Everything paid by Delaware's school districts, charter schools and special schools, which pay through the state's accounting system as divisions of the Department of Education: staff pay and benefits, buses, supplies, buildings",
  },
  {
    id: "de-higher-education",
    category: "higher_education",
    when: { agency: /^HIGHER EDUCATION$/ },
    note: "Delaware Technical Community College's own payments, and money sent to the University of Delaware and Delaware State University",
  },
  {
    id: "de-medicaid",
    category: "medical_care",
    when: { codes: names("MEDFAC EXPENSES", "LOW INCOME MEDICARE SUBSIDY PR") },
    note: "Medicaid and CHIP payments (managed-care capitation and claims, paid through the fiscal agent)",
  },
  {
    id: "de-health-services-for-clients",
    category: "medical_care",
    when: {
      codes: names(
        "HEALTH CARE SERVICES",
        "MEDICAL SERVICES",
        "MEDICAL SERVICES & SUPPLIE",
        "DRUGS",
      ),
      agency: /HEALTH & SOCIAL|CHILDREN,YOUTH/,
    },
    note: "Health and behavioral health services bought for clients of Health and Social Services and of Services for Children, Youth and Their Families",
  },
  {
    id: "de-pension-contributions",
    category: "pensions",
    when: {
      codes: names(
        "PENSIONS/EMPLOYER'S SHARE",
        "JUDICIAL PENSIONS EMPLR",
        "PENSION STATE ER",
        "PENSION DUE",
        "PENSION PAYABLE",
        "PENSION PAYMENTS",
        "PAYMENTS TO PENSIONERS",
        "PENSION ERROR REFUNDS",
        "PENSION REFDS-PRIN/LIBR/ED",
        "REFUND-CONTRIBUTION TO MEMBERS",
      ),
    },
    note: "Employer pension contributions, recorded as payments to 'OTHER EMPLOYMENT COSTS BENEFITS'; pension benefits themselves are not recorded in the checkbook",
  },
  {
    id: "de-local-pension-plans",
    category: "pensions",
    when: { codes: names("RENT SUBSIDIES-PARTNER/INDIVID"), agency: /^OTHER ELECTIVE OFFICES$/ },
    note: "Recorded under this account name by the elective offices: payments to county, municipal and police pension plans",
  },
  {
    id: "de-employee-insurance",
    category: "insurance_and_claims",
    when: {
      codes: names(
        "MEDICAL - EMPLOYER",
        "MEDICAL - EMPLOYEE",
        "HEALTH INS/EMPLOYERS' SH",
        "HEALTH INSURANCE",
        "PENSION RETIREES HLTH INS",
        "PRESCRIPTION PLAN",
        "DENTAL PLAN",
        "SCHOOL DENTAL ER SHARE",
        "VISION CARE INSURANCE",
        "VISION PLAN - SBO",
        "SCHOOL VISION EE SHARE",
        "FLEX CREDIT VISION",
        "GROUP LIFE INSURANCE",
        "LONG TERM DISABILITY PREMIUMS",
        "SCHOOL LTD ER",
        "DISABILITY INSURANCE",
        "SEPP SHORT TERM DISABILITY",
        "SHORT TERM DISABILITY ADMIN FE",
        "WORKMEN'S COMPENSATION",
        "WORKER'S COMP",
        "UNEMPLOYMENT INS BENEFITS",
        "UNEMPLOYMENT INSURANCE",
        "PAID FAMILY MEDICAL LEAVE ER",
        "FMLY CARE LVE BNFTS EMPLR SHR",
        "ACA PENALTY",
        "CLAIMS PROCESSING",
        "CLAIM PAYMENTS",
        "INSURANCE",
        "DO NOT USE - INSURANCE",
        "SUPPLEMENTAL BENEFITS",
        "OTHER EMPLOYEE BENEFITS",
        "EMPLOYEE BENEFITS REFUNDS",
      ),
    },
    note: "The state employee and retiree health plan's claims and premiums, other employee insurance, workers' compensation, unemployment benefits for state workers, property and liability insurance and claims",
  },
  {
    id: "de-flex-credits",
    category: "insurance_and_claims",
    when: { name: /FLEX CREDIT/ },
    note: "Benefit credits of employees who decline state health coverage",
  },
  {
    id: "de-pay",
    category: "agency_operations",
    when: {
      name: /SALAR|SALS\b|WAGES|OVERTIME|TEACHERS?\b|PARAEDUCATOR|PARAPROFESSIONAL|CUSTODIAN|NURSES|BUS DRIVERS|BUS AIDES|PRINCIPALS|SUPERINTENDENT|SECRETARIES|CLERICAL|CLERKS|SUPERVISORS?\b|DIRECTORS?\b|SPECIALISTS|COORDINATORS|PSYCHOLOGISTS|THERAPISTS|COUNSELORS|SOCIAL WORKERS|JUDGES|CHIEF JUDGE|ELECTED OFFICIALS|APPOINTED OFFICIALS|FACULTY|ADJUNCTS|RESEARCH STAFF|SUBSTITUTE|STIPENDS|HOLIDAY PAY|CALLBACK PAY|STANDBY PAY|SHIFT DIFFERENTIAL|TERMINATION SALS|SICK LEAVE|SUPPLEMENTAL EARNINGS|RELEASE TIME|ELECTION WORKERS|JURY SERVICE|BOARDS & COMMISSIONS|EMPLYR SH|EMPLOYER'S SHARE-MEDICARE|FICA DUE|EMPLOYEE |PAYROLL|PAYDUE|IMPUTED INCOME|WAGES-IN-KIND|ADMIN ASSISTANTS|CLINICIANS|ATHLETIC TRAINER|DEPARTMENT CHAIRS|FOOD SERVICE (COOKS|MANAGERS|GENERAL WORKERS|SUPERVISORS)|HAZARDOUS DUTY|UNIFORM |LUNCH ROOM|ONE-TIME SUPPLEMENTAL|OVERLOADS|CRITICAL PAYMENT LIABILITY|EXPENSE ALLOW|EPER|E\.P\.E\.R\.|SUPV & SPEC|CHIEF SCHOOL OFFICER|SUMMER SCHOOL|ACADEMIC EXCELLENCE|CRITICAL CURRICULAR/,
    },
    note: "Pay and payroll taxes of state employees (recorded as one bulk line, 'EMPLOYEE COMPENSATION'), and employees' own deductions passed on to deferred-compensation plans, unions and others; no person is named",
  },
  {
    id: "de-debt-service",
    category: "debt_payments",
    when: {
      codes: names(
        "PRINCIPAL PAYMENT",
        "INTEREST PAYMENT",
        "DEBT SRVCE/INT & OTHER CHARGE",
        "DEBT SERVICE/PRINCIPAL IT SUBS",
        "EXPENSE-ISSUE BONDS ST TRES",
        "ISSUANCE GENRL OBLIGATION BOND",
        "ARBITRAGE PAYMENTS",
        "IT SUBSCRIPTION BASED ARRANGEM",
      ),
    },
    note: "Principal, interest and issuance costs recorded in the checkbook; most general obligation debt service is not",
  },
  { id: "de-capital-leases", category: "debt_payments", when: { name: /^CAPITAL LEASE/ } },
  {
    id: "de-loans",
    category: "debt_payments",
    when: { codes: names("LOANS") },
    note: "Loans made, mostly from the clean water and drinking water revolving funds to counties, towns and utilities",
  },
  {
    id: "de-investments",
    category: "transfers_within_government",
    when: { codes: names("INVESTMENTS", "INVESTMENT ADMINISTRATIVE EXP") },
    note: "Money of the pension and retiree health (OPEB) trust funds sent to the trusts' custodian bank for investment: not a purchase",
  },
  {
    id: "de-transfers",
    category: "transfers_within_government",
    when: {
      codes: names(
        "TRANSFER OUT",
        "SUBSIDIES",
        "INDIRECT COST",
        "STATE PERSONNEL CHARGES",
        "REIMBURSE TRUST FUNDS",
        "GF REIMB - ADV DRAW",
        "TRANS ASSETS O/S SYSTEM",
        "DUE TO ACCOUNT CAFR ADJUSTMENT",
        "ACCOUNTS PAYABLE - TTF",
        "OTHER ACCRUED LIABILITIES",
        "DEFERRED FEES",
        "SURPLUS",
      ),
    },
    note: "Money passed to another state account or state body (the State Housing Authority, the Transportation Trust Fund, the Delaware Transit Corporation's operating subsidy, indirect-cost and personnel charges)",
  },
  {
    id: "de-grants-schools",
    category: "aid_to_schools",
    when: { codes: GRANTS, agency: EDUCATION },
  },
  {
    id: "de-grants-universities",
    category: "higher_education",
    when: { codes: GRANTS, payeeType: /^university$/ },
  },
  {
    id: "de-grants-state-units",
    category: "transfers_within_government",
    when: { codes: GRANTS, payeeType: /^state$/ },
    note: "Grants paid to another state agency or state public corporation (the Diamond State Port Corporation, DelDOT, the Housing Authority)",
  },
  {
    id: "de-grants-local",
    category: "aid_to_local_governments",
    when: { codes: GRANTS, payeeType: /^government$/ },
    note: "Grants whose payee is a county, city, town or other public body",
  },
  {
    id: "de-grants-people",
    category: "aid_to_individuals",
    when: { codes: GRANTS, payeeType: /^(person|withheld)$/ },
    note: "Grants whose payee is a person or withheld",
  },
  {
    id: "de-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: GRANTS },
    note: "Grants to nonprofits, fire companies and other organizations",
  },
  {
    id: "de-medical-education",
    category: "higher_education",
    when: {
      codes: names(
        "UNIVERSITY OF DELAWARE",
        "DEL INST OF MED EDUC & RSRCH",
        "DEL INST OF DENTAL EDUC & RSRC",
      ),
    },
    note: "Payments for medical and dental education places (DIMER, DIDER) and to the University of Delaware outside the Higher Education department",
  },
  {
    id: "de-other-grant-programs",
    category: "grants_to_organizations",
    when: { codes: names("GOV'S WORKFORCE DEVEL GRANTS", "EDCI GRANTS (DNREC)") },
  },
  {
    id: "de-passthrough-local",
    category: "aid_to_local_governments",
    when: {
      codes: names(
        "CORP RECORDING PASSTHRU",
        "TOWNS-COURT FINE PASSTHRU",
        "SHERIFF-COURT FINE PASSTHRU",
        "E911 PASSTHRU",
        "REGISTER IN CHANCERY/COUNTY SA",
        "SCHOOL DISTRICT ACCOMMODATION",
      ),
    },
    note: "Fees and fines the state collects and passes to counties and towns, and 911 money for the counties' dispatch centers",
  },
  {
    id: "de-aid-to-people",
    category: "aid_to_individuals",
    when: {
      name: /DAY CARE|CHILD CARE|PURCHASE OF CARE|FOSTER|ADOPTION|GUARDIANSHIP|SCHOLAR|SCHLRSHP|SCHOLORSHIP|LOAN FORGIVENESS|DIMER LOANS|TUITION OUT|TUITION INSTATE|CLIENT ASSISTANCE|WELFR|^S S I$|AID TO DISABLED|RESIDENTIAL GROUP CARE|RESIDENTAL GROUP CARE|RES GROUP HOMES|RES GRP HOMES|SPECIAL PLACEMENTS|PURCHASE COMMUNITY BASE|INDEPENDENT LIVING|DIFFICULTY OF CARE|RESPITE CARE|FAMILY SUPPORT|JOBS SUPPORTIVE|EMERGENCY SHELTER|RENT SUPP|RENT SUBSIDIES|HOUSING SUPP|DISASTER ASSISTANC|CLOTHING & INCIDENTALS|INDIGENT BURIAL|VIOLENT CRIMES|EDUCATIONAL ASSISTANCE|EDUCATIONAL BENEFITS|WORK STUDY|PARENT AIDE|FC REIMB|ADULT DEPENDANT|SUBSTITUTE CARE|CASEWORK|SPECIAL NEED ADOPTION|PRIVATE PLACEMENT|DIAGNOSTIC EVALUATION|COUNSELING|SCHOOL SHOPPING BASKET|TERMINATE PARENTAL|GATE MONEY|ADALEIGH|DELAWARE TEACHER CORPS|EDUCATOR SUPPORT SCHOLARSHIP|CAREER BASED|ARTIST IN EDUCATION|HOME OWNERSHIP|CREP PAYMENTS|BORROWER REBATES|INTEREST SUBSIDY|PYMT-PROP OWNR|REPLCMT HOUSING|DAY CARE REIM|ROBERT C\. BYRD|CHRISTA MCAULIF/,
    },
    note: "Child care, foster care, adoption and guardianship subsidies, residential and community care, rent and emergency help, scholarships and placements paid for people",
  },
  {
    id: "de-capital",
    category: "construction",
    when: {
      name: /HGWY|HIGHWAY|BRIDGE|^BUILDINGS$|BUILDING IMPROVEMENT|CONSTRUCTION\/BUILDING|^LAND$|LAND IMPROVEMENT|REAL EST PURCH|EASEMENT|HEAVY EQUIPMENT|TRANSPORTATION EQUIPMENT|INSTITUTIONAL EQUIPMENT$|PUB WRK|RELOC & ADJ|ENERGY SERVICES COMPANY|PROPERTY MGMT SVCS-DOT|TRAFFIC CONTROLS/,
    },
    note: "Highways and bridges, buildings, land and rights of way, vehicles and heavy equipment",
  },
  {
    id: "de-professional-services",
    category: "contractors_and_it",
    when: {
      name: /PROFESSIONAL|CONSULT|COMPUTER SERVICES|TEMPORARY EMPLOYMENT|LEGAL SERVICES|SOFTWARE|CLOUD|DATA STORAGE|IT SECURITY|IT HARDWARE MAINT|LABORATORY SERVICES|ENVIRONMENTAL SERVICES|^SECURITY$|SCHOOL SECURITY|TRANSPORTATION SERVICES|INSTRUCTIONAL SERVICES|RELATED SERVICES|INSTR SUPPORT SERVICES|STUDENT SUPPORT SERVICES|ATHLETIC SERVICES|CENTRAL ADMIN SERVICES|FOOD SERVICE$|FOOD SERVICE OPERATIONS|FOOD SERVICE SUPPORT|MEDICAL SERVICES|HEALTH CARE SERVICES|VETERINARIAN SERVICES|ANIMAL SERVICES|LANDSCAPING SERVICES|CUSTODIAL SVC|LAUNDRY SERVICE|BACKGROUND CHECKS|SPEECH PATHOLOGY$|DRIVER ED SERVICES|GEN ADMIN SUPT SERVICES|SCHOOL ADMIN SUPT SERVICES|OTHER SERVICES TRAINING|SPCA CONTRACT|OTHER TRANSPORTATION SUPPORT|TRANSPRT INMATES/,
    },
    note: "Professional, technical, legal and IT services, temporary staff, contracted health care for people in prison, and contracted pupil transportation and food service",
  },
  {
    id: "de-lottery",
    category: "other",
    when: {
      codes: names(
        "VIDEO LOTTERY",
        "SPORTS LOTTERY",
        "I - GAMING",
        "INSTANT GAMES",
        "ONLINE GAMES",
        "TABLE GAMES",
      ),
    },
    note: "Lottery and casino gaming: the racetrack casinos' and horse racing's shares of video lottery proceeds, and payments to gaming system vendors",
  },
  {
    id: "de-refunds-settlements",
    category: "other",
    when: {
      name: /REFUND|REFD|SETTLEMENT|ABANDONED PROPERTY|PERSONAL INCOME TAX|CORP\. FRANCHISE TAX|CORP\. INCOME TAX|GROSS RECEIPTS|WITHHOLDING TAX|PAYBACK OF UNUSED|GRANT REVERSIONS|FEDERAL GRANT RETURNS|COURT FINE PASS|RESTITUTION|COURT INTEREST|CONSTABLE SALE|GARAGEMAN LIEN|PASSTHRU|PASTHRU|LITIGATION|FINES AND\/OR COSTS|NON-APPROPRIATED EXP|MISCELLANEOUS EXPENSES|GENERAL EXPENSES|ADMINISTRATIVE EXPENSES|EPER MISCELLANEOUS|E\.P\.E\.R\. MISCELLANEOUS|ONE TIME SPECIAL RECODES|COST SHARE|DEL STATE DRAW|UNRESTRICTED PAYMENTS-CHARTERS|PETTY CASH/,
    },
    note: "Tax and fee refunds, unclaimed property paid to owners, settlements, court-collected money passed to others, and payments the state records without a purpose",
  },
  {
    id: "de-operations",
    category: "agency_operations",
    when: {
      name: /REPAIR|RENTAL|^BUILDINGS - OFFICE SPACE$|^LEASES?\b|LEASE PAYMENTS|TELECOMM|SUPPLIES|^FOOD$|FEED|MAINTENANCE|MAINT MAT|TRAINING|ADVERTISING|ENERGY|FUEL|ELECTRIC|^OIL$|PROPANE|NATURAL GAS|POSTAGE|POST OFFICE|TOLL FEES|UTILITIES|LATE CHG|COMMUNICATION|PERMIT|DUES|MATERIALS?\b|PRINTING|EQUIP|CLOTHING|ENVIRONMENTAL$|TUITION REIMB|LICENSURE REIMB|PERSONNEL REIMB|SANITARY|BOOKS|MERCHANDISE|COMPUTERS|FEES|TAXES-REAL ESTATE|COMMON CARRIER|EXPRESS CHARGES|FREIGHT|MOVING COSTS|LODG|MEALS|MILEAGE|TRAVEL|TRAVE$|PER DIEM|IT HARDWARE PURCHASES|AGRICULTURE|LIVESTOCK|REFRIG|^TRANSPORTATION$|NAT'L GUARD|LEGAL NOTICES|^DRUGS$|HONORARIUMS|STUDENT BODY ACTIVITY|CULTURAL|BLOOD BANK|TENANT SERVICES|OPTOMETRIC/,
    },
    note: "Supplies, food, fuel, utilities, rent, telecommunications, travel, training, equipment, repairs, fees and dues",
  },
];
