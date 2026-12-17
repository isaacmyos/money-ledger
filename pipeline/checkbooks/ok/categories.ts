// Oklahoma's object accounts (the six-digit ACCOUNT of the statewide chart of accounts, with its
// name ACCTDESCR) mapped onto the shared "what they bought" categories. First match wins. The chart
// groups accounts by major class: 510000 personal services, 520000 travel, 530000 administrative
// expenses, 540000 property, furniture, equipment and related debt, 550000 general assistance,
// awards, grants and program payments, 560000 transfers and other disbursements, and 580000
// payroll withholdings paid on to their payees.
// The vendor files record no payee type, so for grant and reimbursement accounts the rules also
// read `payeeType`, a kind worked out from the payee's name by `okPayeeType` below ("withheld",
// "agency", "college", "school", "government", "person", "organization" or "unknown").
import type { CategoryRule } from "../lib/category-map.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";
import { nameKey } from "../../../shared/names.ts";

/** The state's label in place of a withheld payee (from the dataset descriptions). */
export const OK_PROTECTED = "PROTECTED INFORMATION";

/** State agencies and funds that appear as payees: payments to them are moved on and spent again. */
const STATE_AGENCY =
  /^(THE )?(OKLAHOMA |OK |OKLA )?(STATE )?(DEPARTMENT|DEPT|OFFICE) OF |^OKLAHOMA (STATE )?DEPARTMENT OF |HEALTH CARE AUTHORITY|EMPLOYMENT SECURITY COMMISSION|^STATE TREASURER|^OKLAHOMA STATE TREASURER|^TEACHERS RETIREMENT SYSTEM|PUBLIC EMPLOYEES RETIREMENT SYSTEM|^STATE GENERAL REVENUE FUND|^OKLAHOMA CORPORATION COMMISSION|^CORPORATION COMMISSION|^CONSERVATION COMMISSION|^MENTAL HEALTH AND SUBSTANCE ABUSE|^MULTIPLE INJURY TRUST FUND|^OKLAHOMA LOTTERY COMMISSION|^CAPITOL IMPROVEMENT AUTHORITY|^UNIVERSITY HOSPITALS AUTHORITY|^OKLAHOMA TAX COMMISSION|^OKLAHOMA HISTORICAL SOCIETY|^OKLAHOMA WATER RESOURCES BOARD|^COMMISSIONERS OF THE LAND OFFICE|^OK(LAHOMA)? STATE REGENTS FOR HIGHER EDUCATION|^VIRTUAL CHARTER SCHOOL BOARD|^OFFICE OF MANAGEMENT|^DEPT /;

/**
 * The kind of payee a vendor name shows, for the grant rules only (never for privacy, which
 * classifies names on its own in lib/privacy.ts): the state's withheld label, then state agencies
 * and funds (by the pattern above), colleges and
 * universities, school districts, charter schools and technology center districts, then the shared
 * person detector, government words, and any legal form or institutional word.
 */
export function okPayeeType(vendor: string): string {
  const key = nameKey(vendor);
  if (key === "" || key === nameKey(OK_PROTECTED)) return "withheld";
  const v = ` ${vendor.toUpperCase().replace(/[^A-Z0-9#]+/g, " ")} `;
  if (STATE_AGENCY.test(vendor.toUpperCase().trim())) return "agency";
  if (/ (UNIV|UNIVERSITY|COLLEGE|COLLEGES|REGENTS OF THE UNIV|OUHSC) /.test(v)) return "college";
  if (
    / (SCHOOL|SCHOOLS|PUBLIC SCHOOL|SCH|ISD|I \d+|I0\d+|ACADEMY|CHARTER|TECHNOLOGY CENTER|TECHNOLOGY CENTERS|TECH CENTER|BOARD OF EDUCATION) /.test(
      v,
    )
  )
    return "school";
  const verdict = classifyName(vendor);
  if (verdict.kind === "person") return "person";
  if (looksGovernmental(vendor)) return "government";
  return verdict.kind === "organization" ? "organization" : "unknown";
}

/** Grant, aid and reimbursement accounts whose purpose depends on who was paid. */
const BY_PAYEE = [
  "551600", // social services grants
  "554120", // approved program reimbursement
  "554150", // consumer and citizens litigation
  "554170", // district attorneys' approved legal expenses
  "554190", // voter registration services
  "554200", // wildlife habitat improvement program
  "554210", // 911 emergency service program
  "554220", // public health preparedness and response
  "554230", // reimbursement and repayment, other
  "555110", // payments to local governments: general government
  "555140", // ... health and social services
  "555150", // ... law enforcement and safety
  "555160", // ... streets, roads and highways
  "555170", // ... natural resources
  "555180", // ... construction of public facilities
  "555190", // ... research and planning
  "555210", // ... apportionment of funds
  "555250", // Coronavirus Relief Fund payments to local governments
  "561250", // OCAST program awards
  "530300000", // HOPWA (Housing Opportunities for Persons with AIDS) grant expenditures, FY2017-FY2019
];

export const OK_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions: contributions to retirement systems and retirement benefits paid outside payroll.
  {
    id: "ok-retirement-benefits",
    category: "pensions",
    when: { codes: ["514410", "514420", "514430", "514440", "514510"] },
    note: "Retirement, disability and death benefits paid to retirees outside the payroll system",
  },
  {
    id: "ok-retirement-contributions",
    category: "pensions",
    when: {
      codes: [
        "513230",
        "513240",
        "513250",
        "513320",
        "585200",
        "585205",
        "585230",
        "585235",
        "585325",
      ],
    },
    note: "Contributions to the state's retirement systems (OPERS, the Teachers' Retirement System, the Law Enforcement Retirement System and others): the employer's share, the state's payments for local governments, and employees' contributions withheld from pay and paid on",
  },
  // Insurance and claims.
  {
    id: "ok-employee-insurance",
    category: "insurance_and_claims",
    when: {
      codes: [
        "511370",
        "511390",
        "512110",
        "512120",
        "512130",
        "512140",
        "512150",
        "512210",
        "512230",
        "512310",
        "512330",
        "519130",
        "585310",
        "585315",
        "585320",
        "585350",
        "585999",
      ],
    },
    note: "Health, life and other insurance premiums for employees and retirees (including premiums withheld from pay through the cafeteria plan), unemployment and workers' compensation premiums and reimbursements, and payroll liabilities paid to benefit administrators",
  },
  {
    id: "ok-claims",
    category: "insurance_and_claims",
    when: { codes: ["514110", "514210", "514360", "514370"] },
    note: "Unemployment and workers' compensation claims and the self-insured plan's claims paid through its administrator",
  },
  {
    id: "ok-property-liability-insurance",
    category: "insurance_and_claims",
    when: { codes: ["531310", "531520"] },
  },
  // Pay and payroll deductions: counted by agency, never by person.
  {
    id: "ok-pay-and-deductions",
    category: "agency_operations",
    when: {
      codeRanges: [
        [511100, 511330],
        [511400, 511999],
        [513100, 513130],
        [513260, 513300],
        [517100, 517999],
        [563100, 563199],
        [585000, 585199],
        [585220, 585225],
        [585330, 585345],
        [585360, 585999],
      ],
    },
    note: "Pay outside the payroll system, the employer's payroll taxes, deferred-compensation plans, and deductions withheld from employees' pay and paid on (income tax, 401(a), 403(b) and 457 plans, credit unions, garnishments); any payment to a person is only counted among individuals",
  },
  {
    id: "ok-travel",
    category: "agency_operations",
    when: { codeRanges: [[520000, 529999]] },
  },
  // Debt.
  {
    id: "ok-bond-debt",
    category: "debt_payments",
    when: { codes: ["548110", "548120", "548130", "561300"] },
    note: "Bond principal, interest and other bond expenses, and arbitrage rebates",
  },
  {
    id: "ok-lease-purchase",
    category: "debt_payments",
    when: { codeRanges: [[543100, 543199]] },
    note: "Lease-purchase payments and interest on capital leases",
  },
  { id: "ok-loans", category: "debt_payments", when: { codes: ["561170"] }, note: "Loans made" },
  // Medical care.
  {
    id: "ok-medical-assistance",
    category: "medical_care",
    when: { codes: ["551120", "551130", "551230", "551240", "551250"] },
    note: "Medicaid (Title XIX) and other medical assistance paid for people",
  },
  // Schools.
  {
    id: "ok-aid-schools",
    category: "aid_to_schools",
    when: { codes: ["555120", "555130", "555230"] },
    note: "Payments to public school districts, charter schools and their operators, and technology center (career-tech) districts",
  },
  // Aid to individuals.
  {
    id: "ok-assistance-people",
    category: "aid_to_individuals",
    when: {
      codes: [
        "551110",
        "551140",
        "551150",
        "551160",
        "551260",
        "551270",
        "551280",
        "551290",
        "551320",
        "551350",
      ],
    },
    note: "Assistance paid for people: child welfare and foster care, day care, vocational rehabilitation, veterans' assistance, payments to patients, wards and inmates, WIC",
  },
  {
    id: "ok-scholarships-stipends",
    category: "aid_to_individuals",
    when: { codes: ["552100", "552110", "552120", "552130"] },
    note: "Scholarships and stipends, often paid to the college a student attends",
  },
  // Incentives and awards to businesses.
  {
    id: "ok-incentives-people",
    category: "aid_to_individuals",
    when: { codeRanges: [[552140, 552180]], payeeType: /^(withheld|person)$/ },
  },
  {
    id: "ok-incentives",
    category: "grants_to_organizations",
    when: { codeRanges: [[552140, 552180]] },
    note: "Incentive awards and rebates (Quality Jobs and other business incentives, film rebates, horse-breeding incentives, racetrack commissions)",
  },
  // Grant, aid and reimbursement accounts, by payee.
  {
    id: "ok-grants-agencies",
    category: "transfers_within_government",
    when: { codes: BY_PAYEE, payeeType: /^agency$/ },
    note: "Grants and reimbursements paid to other state agencies, which spend them again",
  },
  {
    id: "ok-grants-colleges",
    category: "higher_education",
    when: { codes: BY_PAYEE, payeeType: /^college$/ },
  },
  {
    id: "ok-grants-schools",
    category: "aid_to_schools",
    when: { codes: BY_PAYEE, payeeType: /^school$/ },
  },
  {
    id: "ok-grants-local",
    category: "aid_to_local_governments",
    when: { codes: BY_PAYEE, payeeType: /^government$/ },
    note: "Grants and payments to counties, cities, towns, conservation districts and other local bodies",
  },
  {
    id: "ok-grants-people",
    category: "aid_to_individuals",
    when: { codes: BY_PAYEE, payeeType: /^(withheld|person)$/ },
    note: "Grants whose payee is a person or withheld",
  },
  {
    id: "ok-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: BY_PAYEE },
    note: "Grants and reimbursements to nonprofits, community mental health centers, electric cooperatives and other organizations",
  },
  {
    id: "ok-assistance-to-agencies-colleges",
    category: "higher_education",
    when: { codes: ["559110"], payeeType: /^college$/ },
    note: "Assistance payments to public colleges and universities (the University of Oklahoma Health Sciences Center and others)",
  },
  {
    id: "ok-assistance-to-agencies",
    category: "transfers_within_government",
    when: { codes: ["559110"] },
    note: "Assistance payments to other state agencies (for example the Health Care Authority's share of Medicaid programs), which spend them again",
  },
  // Transfers between state agencies and funds.
  {
    id: "ok-transfers",
    category: "transfers_within_government",
    when: { codeRanges: [[562100, 562299]] },
    note: "Transfers to the State Treasury, special-account, clearing and investment funds",
  },
  {
    id: "ok-interagency",
    category: "transfers_within_government",
    when: { codes: ["549110", "561190"] },
  },
  // Other: investments, refunds, settlements, prizes, trust money, taxes passed on.
  {
    id: "ok-investments",
    category: "other",
    when: { codes: ["561230", "561240"] },
    note: "Purchases of securities and other investments, not purchases of goods or services",
  },
  {
    id: "ok-refunds-settlements",
    category: "other",
    when: { codeRanges: [[553100, 553299]] },
    note: "Refunds of overpayments and taxes, indemnities, restitution and legal settlements, royalties, collections paid to others, unclaimed property",
  },
  {
    id: "ok-lottery-prizes",
    category: "other",
    when: { codes: ["552210", "552220"] },
  },
  {
    id: "ok-trust-withdrawals",
    category: "other",
    when: { codes: ["554110"] },
    note: "Money held in trust for inmates, veterans and others, paid out at their request",
  },
  {
    id: "ok-taxes-deposits",
    category: "other",
    when: { codes: ["561180", "561210", "561220"] },
    note: "Taxes and fees remitted to the federal government and the Tax Commission, and deposits held for local governments",
  },
  // Contractors, construction and running agencies.
  {
    id: "ok-professional-services",
    category: "contractors_and_it",
    when: { codeRanges: [[515000, 515999]] },
    note: "Professional, technical, IT, medical, educational and contracted correctional services",
  },
  {
    id: "ok-it-rent-maintenance",
    category: "contractors_and_it",
    when: { codes: ["532160", "532170", "533140", "533150", "561140"] },
    note: "Rent and maintenance of data-processing equipment and software, and pollution remediation work",
  },
  {
    id: "ok-capital",
    category: "construction",
    when: {
      codeRanges: [
        [541000, 542119],
        [545000, 547999],
      ],
    },
    note: "Highway and bridge construction and maintenance contracts, buildings, land, rights of way and capital equipment",
  },
  {
    id: "ok-operations",
    category: "agency_operations",
    when: {
      codeRanges: [
        [530000, 539999],
        [542120, 542999],
        [544000, 544999],
        [561130, 561130],
        [561150, 561150],
        [561260, 561260],
        [564000, 565999],
      ],
    },
    note: "Rent, utilities, supplies, repairs, telecommunications, printing, fees, library materials, merchandise for resale, purchase-card payments and employees' reimbursements",
  },
];
