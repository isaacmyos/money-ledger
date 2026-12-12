// Washington's sub-objects of expenditure mapped onto the shared "what they bought" categories.
// First match wins. Each checkbook row carries OFM's object (one letter: C personal service
// contracts, E goods and services, G travel, J capital outlays, N grants, benefits and client
// services, P debt service, S and T reimbursements between and within agencies, F cost of goods
// sold) and sub-object (two letters, "NB" direct payments to providers), defined in OFM's
// "Spending Object & SubObject Definitions" (fiscal.wa.gov/Spending/ObjectSubObjectDefinitions.pdf).
// Rules match `code` (the sub-object), `program` (the object), `agency` (the three-digit agency
// code) and, for grants, `payeeType`: a kind worked out from the vendor by `waPayeeType` below.
// LEAP records no payee type of its own.
import type { CategoryRule } from "../lib/category-map.ts";
import { classifyName } from "../lib/person.ts";
import { afrsPersonForm, waCleanName } from "./config.ts";

/** Washington's 39 counties, as AFRS writes them before "CO" or "COUNTY". */
const COUNTIES = [
  "ADAMS",
  "ASOTIN",
  "BENTON",
  "CHELAN",
  "CLALLAM",
  "CLARK",
  "COLUMBIA",
  "COWLITZ",
  "DOUGLAS",
  "FERRY",
  "FRANKLIN",
  "GARFIELD",
  "GRANT",
  "GRAYS HARBOR",
  "ISLAND",
  "JEFFERSON",
  "KING",
  "KITSAP",
  "KITTITAS",
  "KLICKITAT",
  "LEWIS",
  "LINCOLN",
  "MASON",
  "OKANOGAN",
  "PACIFIC",
  "PEND OREILLE",
  "PIERCE",
  "SAN JUAN",
  "SKAGIT",
  "SKAMANIA",
  "SNOHOMISH",
  "SPOKANE",
  "STEVENS",
  "THURSTON",
  "WAHKIAKUM",
  "WALLA WALLA",
  "WHATCOM",
  "WHITMAN",
  "YAKIMA",
];
const COUNTY = new RegExp(`^(${COUNTIES.join("|")})(\\s+CO\\b|\\s+COUNTY\\b)`);

/** Legal forms: a name carrying one is a company, never a public body by the patterns below. */
const LEGAL_FORM = /\b(INC|LLC|L L C|CORP|CORPORATION|CO INC|COMPANY|LTD|LLP|LP|PLLC|PS|PC|USA)\b/;

/**
 * Washington state agencies and their accounts, as AFRS names them when one agency pays another:
 * an abbreviation first ("DES OFFICE FACILITIES", "ATG LEGAL SVCS", "DOH GRANTS", "CTS SERVICES",
 * "COM GENERAL ACCT") or "WA STATE"/"WASH ST" and an agency word. Associations and nonprofits that
 * start with "WASHINGTON STATE" ("WASHINGTON STATE HOSPITAL ASSOC") do not match.
 */
const STATE_AGENCY = [
  /^(DES|DSHS|DCYF|DOH|DOC|DOR|DNR|DFW|DOT|ESD|OFM|OST|ATG|CTS|HCA|COM|SEC|SAO|WSP|L&I|LNI|OSPI|RCFB|RCO|ECY|AGR|DVA|AOC|DOL|LCB|PARKS|WSDOT|OCIO|WATECH)( |-|$)/,
  /^(WA|WASH|WASHINGTON)( STATE| ST)? (DEPT|DEPARTMENT|DSHS|DNR|DOC|L&I|LNI|ECY|DOH|DOT|CONSOLIDATED TECH|OFFICE OF|TREASURER|AUDITOR|STATE PATROL|PATROL|PARKS|CONSERVATION COMMISSION|ARTS COMMISSION|CRIMINAL JUST|HOUSING FINANCE|HEALTH CARE AUTH|LOTTERY|MILITARY|INVESTMENT BOARD|GAMBLING|LIQUOR|HISTORICAL SOCIETY|SCHOOL FOR THE|STATE PATROL|WALLA WALLA VET|VETERANS HOME|SOLDIERS HOME)/,
  /^STATE OF (WASHINGTON|WA)\b/,
  /^(OFFICE OF FINANCIAL MANAGEMENT|OFFICE OF ADMIN HEARINGS|OFFICE OF ADMINISTRATIVE HEARINGS|OFFICE OF CIVIL LEGAL AID|OFFICE OF PUBLIC DEFENSE|OFFICE OF THE WA STATE AUDITOR|OFFICE OF MINORITY & WOMEN BUS|OFFICE OF THE ATTORNEY GENERAL|MILITARY DEPARTMENT|DEPARTMENT OF VETERANS AFFAIRS [SW]$|STATE TREASURER|DEPT OF ENTERPRISE SERVICES|DEPARTMENT OF ENTERPRISE SERVICES)/,
];
/** Agency abbreviations that open a few other payees' names. */
const NOT_STATE_AGENCY = /^(DES MOINES|DOT FOODS|COM DEV)\b/;

/** Public colleges and universities, and the community and technical college system. */
const COLLEGE =
  /(^UNIVERSITY OF WASHINGTON|^UNIV OF WA|^UW\b|^WASHINGTON STATE UNIV|^WA STATE UNIV|^WSU\b|^CENTRAL WASHINGTON UNIV|^CENTRAL WA UNIV|^EASTERN WASHINGTON UNIV|^EASTERN WA UNIV|^WESTERN WASHINGTON UNIV|^WESTERN WA UNIV|^EVERGREEN STATE COLLEGE|^THE EVERGREEN STATE COLLEGE|COMMUNITY COLLEGE|COMM COLLEGE|COMMUNITY COLL|TECHNICAL COLLEGE|^SBCTC\b|^STATE BOARD FOR COMMUNITY)/;

/** School districts and educational service districts. */
const SCHOOL =
  /(SCHOOL DIST|SCH DIST|PUBLIC SCHOOLS?\b|\bSD NO\b|EDUC(ATIONAL)? (SVC|SERVICE|SERVICES) DIST|^ESD ?\d{3}\b|\bESD ?\d{3}$)/;

/** Local governments, tribes and federal agencies. */
const GOVERNMENT =
  /(\b(CITY|TOWN|PORT|COUNTY) OF\b|\bCOUNTY\b|\bTRIBES?\b|\bTRIBAL\b|\bINDIAN NATION\b|\bINDIAN COMMUNITY\b|\bINDIAN BUSINESS COUNCIL\b|\bCONFEDERATED\b|\bNATION$|\bPUD\b|PUBLIC UTILITY DIST|HOSPITAL DIST|FIRE (PROTECTION )?DIST|FIRE DEPT|HOUSING AUTH|HEALTH DIST|HEALTH DEPT|PUBLIC HEALTH|TRANSIT AUTH|CONSERVATION DIST|WATER DIST|SEWER DIST|IRRIGATION DIST|COUNC GOVTS|COUNCIL OF GOVERNMENTS|^(US|U S|UNITED STATES) (DEPT|DEPARTMENT|DISTRICT COURT|TREASURY|POSTAL|GEOLOGICAL|FISH|ARMY|NAVY|FOREST|BUREAU|COAST GUARD|ENVIRONMENTAL PROTECTION)|^USDA\b)/;

/** Words of nonprofits and companies that carry a county's or city's name ("ARC OF KING COUNTY"). */
const PRIVATE =
  /\b(ARC|ASSOC|ASSOCIATION|ASSN|FOUNDATION|ALLIANCE|COALITION|CHAMBER|SOCIETY|YMCA|YWCA|BOYS|GIRLS|CHARITIES|CATHOLIC|LUTHERAN|HABITAT|UNITED WAY|FOOD BANK|MUSEUM|LAND TRUST|CONSERVANCY|HEALTH PLAN|LEGAL SERVICES|LEGAL AID|BAR)\b/;

/**
 * The kind of payee a row shows, for the grant rules (and for listing public bodies as
 * governments): "person" for the AFRS person form, then "college", "school", "state_agency" and
 * "government" by the patterns above, then "person" for a name that reads as a person's, then
 * "organization" or "unknown". Privacy does not depend on this: lib/privacy.ts withholds every
 * name that reads as a person's, whatever kind it is given here.
 */
export function waPayeeType(rawVendor: string): string {
  if (afrsPersonForm(rawVendor)) return "person";
  const name = waCleanName(rawVendor).toUpperCase();
  if (COLLEGE.test(name)) return "college";
  if (SCHOOL.test(name)) return "school";
  if (
    !LEGAL_FORM.test(name) &&
    !NOT_STATE_AGENCY.test(name) &&
    STATE_AGENCY.some((r) => r.test(name))
  )
    return "state_agency";
  if (!LEGAL_FORM.test(name) && !PRIVATE.test(name) && (COUNTY.test(name) || GOVERNMENT.test(name)))
    return "government";
  const verdict = classifyName(name);
  if (verdict.kind === "person") return "person";
  return verdict.kind === "organization" ? "organization" : "unknown";
}

const HEALTH_CARE_AUTHORITY = /^107$/;
const STUDENT_ACHIEVEMENT_COUNCIL = /^340$/;
const PUBLIC_SCHOOLS = /^(350|359)$/; // Superintendent of Public Instruction; Charter School Commission
const GRANT_CODES = ["NA", "NB", "NX", "NZ"];

export const WA_CATEGORY_RULES: readonly CategoryRule[] = [
  // Reimbursements between and within agencies (objects S and T).
  {
    id: "wa-reimbursements-between-agencies",
    category: "transfers_within_government",
    when: { program: /^[ST]$/ },
    note: "Interagency (S) and intra-agency (T) reimbursements recorded against a vendor",
  },
  // Pensions.
  {
    id: "wa-pension-payments",
    category: "pensions",
    when: { codes: ["NT", "NU", "NY"] },
    note: "Pension refunds, pension benefits and participant withdrawals",
  },
  // Insurance and claims.
  {
    id: "wa-insurance",
    category: "insurance_and_claims",
    when: { codes: ["EP"] },
    note: "Insurance, including premiums agencies pay into the state's self-insurance liability program (DES Risk Management)",
  },
  {
    id: "wa-workers-compensation",
    category: "insurance_and_claims",
    when: { codes: ["NF"] },
  },
  {
    id: "wa-public-employee-benefits",
    category: "insurance_and_claims",
    when: { codes: ["NH"] },
    note: "Public employee benefit (PEBB) health and dental plan payments by the Health Care Authority",
  },
  // Debt service and loans.
  {
    id: "wa-debt-service",
    category: "debt_payments",
    when: { program: /^P$/ },
    note: "Principal, interest and other debt costs, including certificates of participation",
  },
  {
    id: "wa-loan-disbursements",
    category: "debt_payments",
    when: { codes: ["NR"] },
    note: "Loans made (mostly Ecology's water quality and Commerce's public works loans to local governments)",
  },
  // People's medical care: the Health Care Authority's Medicaid (Apple Health) payments.
  {
    id: "wa-hca-medical-assistance",
    category: "medical_care",
    when: { agency: HEALTH_CARE_AUTHORITY, codes: GRANT_CODES },
    note: "Health Care Authority payments to managed-care plans, hospitals, clinics and other providers",
  },
  // Student aid: the Student Achievement Council's grants (Washington College Grant and others).
  {
    id: "wa-student-aid",
    category: "aid_to_individuals",
    when: { agency: STUDENT_ACHIEVEMENT_COUNCIL, codes: GRANT_CODES },
    note: "Financial aid paid to colleges for students",
  },
  // Colleges and universities.
  {
    id: "wa-public-colleges",
    category: "higher_education",
    when: { program: /^[NCE]$/, payeeType: /^college$/ },
    note: "Grants, contracts and services paid to public universities and community and technical colleges",
  },
  // Money passed to other state agencies: the interagency service charges by definition, then any
  // payment to a state agency or account.
  {
    id: "wa-interagency-service-charges",
    category: "transfers_within_government",
    when: { codes: ["EK", "EL", "EM", "EN", "ET", "EV", "EW", "EX", "GN"] },
    note: "Central service charges paid to other state agencies: facilities (DES), data processing (WaTech, OFM), Attorney General, personnel, State Auditor, administrative hearings, archives, minority and women's business enterprises, motor pool",
  },
  {
    id: "wa-payments-to-state-agencies",
    category: "transfers_within_government",
    when: { payeeType: /^state_agency$/ },
    note: "Payments to another Washington state agency or account, which spends the money again",
  },
  // Grants by payee.
  {
    id: "wa-grants-schools",
    category: "aid_to_schools",
    when: { codes: GRANT_CODES, payeeType: /^school$/ },
  },
  {
    id: "wa-grants-public-instruction",
    category: "aid_to_schools",
    when: { codes: GRANT_CODES, agency: PUBLIC_SCHOOLS },
    note: "Grants paid by the Superintendent of Public Instruction (state apportionment itself is not in the checkbook)",
  },
  {
    id: "wa-grants-local-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_CODES, payeeType: /^government$/ },
    note: "Grants to counties, cities, ports, special districts, tribes and other public bodies",
  },
  {
    id: "wa-grants-individuals",
    category: "aid_to_individuals",
    when: { codes: GRANT_CODES, payeeType: /^person$/ },
  },
  {
    id: "wa-client-services",
    category: "aid_to_individuals",
    when: { codes: ["NA", "NB"] },
    note: "Direct payments to clients and payments to providers for services to clients (in-home and residential long-term care, developmental disability services, child care, foster care), much of it Medicaid-funded",
  },
  {
    id: "wa-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: ["NX", "NZ"] },
  },
  {
    id: "wa-special-employment-compensation",
    category: "agency_operations",
    when: { codes: ["NW"] },
  },
  {
    id: "wa-lottery-prizes",
    category: "other",
    when: { codes: ["NL"] },
  },
  // Construction and capital.
  {
    id: "wa-capital-outlays",
    category: "construction",
    when: { codes: ["JC", "JE", "JF", "JG", "JH", "JJ", "JK", "JL", "JM", "JN", "JQ", "JR", "JZ"] },
    note: "Highways, buildings, land, architecture and engineering, capitalized equipment and software",
  },
  {
    id: "wa-noncapitalized-assets",
    category: "agency_operations",
    when: { codes: ["JA", "JB", "JD"] },
    note: "Noncapitalized equipment and software, library resources",
  },
  // Contractors and IT.
  {
    id: "wa-personal-service-contracts",
    category: "contractors_and_it",
    when: { program: /^C$/ },
  },
  {
    id: "wa-contracted-services-and-software",
    category: "contractors_and_it",
    when: { codes: ["ER", "EY"] },
    note: "Other contractual services; software licenses and maintenance",
  },
  // Running agencies: the rest of goods and services, travel and cost of goods sold.
  {
    id: "wa-goods-and-services",
    category: "agency_operations",
    when: { program: /^[EGF]$/ },
  },
];
