// New Jersey's expenditure objects mapped onto the shared "what they bought" categories. First
// match wins. The data has no numeric object codes: each row carries an EXPENDITURE_CATEGORY (8
// broad classes) and an EXPENDITURE_DESC (about 210 objects within them), which are matched as
// "<category>: <desc>" in `name`. Grant objects ("GRANTS-IN-AID NON-CONTRACT SER") say little on
// their own, so the paying agency and its division ("<agency> / <organization>", in `agency`) decide
// for them: Medicaid's division buys medical care, the Education department aids schools.
// Reimbursement objects ("STATE AID PAYTMENTS REIMBURSE") are negative entries that offset charges
// of the same kind, so they follow the same rules as the charges they offset.
import type { CategoryRule, CodedRow } from "../lib/category-map.ts";
import type { NjLedgerRow } from "./fetch.ts";

/** The row the rules see, and the code and name kept with each mapped row. */
export function njCodedRow(r: NjLedgerRow): { row: CodedRow; code: string; name: string } {
  const desc = r.expenditureDesc.trim() || "(no description)";
  const category = r.expenditureCategory.trim() || "(no category)";
  const name = `${category}: ${desc}`;
  return {
    row: {
      code: desc,
      name,
      agency: `${r.agency.trim()} / ${r.organization.trim()}`,
      program: `${r.program.trim()} / ${r.funding.trim()}`,
      payeeType: "",
    },
    code: desc,
    name,
  };
}

const AID = /^STATE AID\/GRANTS\/LOANS: /;
const SPECIAL = /^SPECIAL PURPOSE: /;

/** Divisions that pay Medicaid and other public health coverage. */
const MEDICAL_DIVISIONS =
  /\/ (DIV OF MED ASST HEALTH SERV|DIVISION OF MEDICAL ASSISTANCE|HEALTH CARE FINANCING|DIVISION OF SENIOR SERVICES|DIVISION OF AGING SERVICES|DIV OF AGING SERVICES|DIV OF SENIOR AFFAIRS)\b/;

/** Divisions whose aid buys care, cash, food or child care for people. */
const INDIVIDUAL_DIVISIONS =
  /\/ (DIV OF DEV DISABILITIES|DIVISION OF DEVELOPMENTAL DISABILITIES|DIV CHILD PROTECTION&PERMANCY|DIV CHILDREN'S SYSTEM OF CARE|DIVISION OF CHILD BEHAVIORAL|DIVISION OF YOUTH & FAMILY SER|DIV OF YOUTH & FAMILY SERVICES|DIVISION OF FAMILY DEVELOPMENT|DIV OF DISABILITIES SERVICES|DIV OF FOOD & NUTRITION|ENERGY ASSIST PROG - BPU|COMMISSION FOR THE BLIND|DIV OF VETERANS PROG & SPEC SVC)\b/;

/** Public colleges and universities (paid through the Department of State) and the higher
 *  education offices of State, the former Commission on Higher Education and Treasury. */
const COLLEGES =
  /^(STATE \/ .*(RUTGERS|UNIV|COLLEGE|INSTITUTE OF TECHNOLOGY|AGRICULTURAL EXPERIMENT|HIGHER EDUC|EDUC OPPORTUNITY FUND)|COMMISSION ON HIGHER EDUCATION \/|TREASURY \/ HIGHER EDUCATION ADMIN)/;

export const NJ_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions: the state's contributions to its pension funds, including the teachers' fund it pays
  // for local school districts.
  {
    id: "nj-pension-contributions",
    category: "pensions",
    when: { name: /: (STATE CONTRIBUTIONS PENS FUNDS|EMPLOYEE PENSION CONT ARREAR)$/ },
    note: "The state's contributions to the pension funds, which pay retirees' pensions",
  },
  {
    id: "nj-teachers-pension",
    category: "pensions",
    when: {
      agency: /\/ TEACHERS PENSION&ANNUITY ASST$/,
      name: /^STATE AID\/GRANTS\/LOANS: (?!.*SCHOOL DISTRICT)/,
    },
    note: "Teachers' Pension and Annuity Fund: the state pays the employer's pension and retiree benefit contributions for teachers of local school districts",
  },
  // Insurance and benefits.
  {
    id: "nj-employee-benefits",
    category: "insurance_and_claims",
    when: {
      name: /^PERSONAL SERVICES: (EMPLOYEE BENEFITS|MEDICARE PREMIUM|VISION CARE|S\. L\. I\.|COMPENSATION AWARDS)/,
    },
    note: "Employee benefits charged to agencies: health and other insurance, the employer's social security tax and pension costs for state employees",
  },
  {
    id: "nj-benefits-on-behalf",
    category: "insurance_and_claims",
    when: {
      name: /: EMPB (ON BEHALF OF SPCUS|PMTS ON BEHALF OF CO COLL|PMTS ON BEHALF OF MUNIS)$/,
    },
    note: "Employee benefits the state pays on behalf of state colleges and universities, county colleges and local governments",
  },
  {
    id: "nj-claims",
    category: "insurance_and_claims",
    when: {
      name: /: (WORKER COMPENSATION AWDS&PYMTS|WORK COMP AWDS&PYMTS REIMBURSE|UNSATISFIED CLAIMS-AUTO INSUR|FIRE AND CASUALITY LOSS|FIRE CASUALTY LOSS REIMBURSE|INSURANCE|INSURANCE REIMBURSEMENT)$/,
    },
    note: "Workers' compensation awards, the Unsatisfied Claim and Judgment Fund, property losses and insurance premiums",
  },
  {
    id: "nj-health-reinsurance",
    category: "insurance_and_claims",
    when: { agency: /^BANKING AND INSURANCE \/ DIV OF ACTUARIAL SERVICES$/, name: SPECIAL },
    note: "Payments to health insurers from the state's health insurance programs (for example the reinsurance of individual health plans)",
  },
  // Debt.
  {
    id: "nj-debt-service",
    category: "debt_payments",
    when: {
      name: /: (BOND REDEMPTION|BOND REDEMPTION REIMBURSEMENTS|INTEREST ON BONDS|INTEREST ON BONDS REIMBURSEMEN|MASTER LEASE PRIN & INT|MASTER LEASE PRIN&INT REIMBURS|ARBITRAGE|ARBITRAGE INTEREST PAYMENT|BOND ISSUANCE EXPENSE|OMB USE ONLY-INT EXP FISCAL)$/,
    },
    note: "Bond principal and interest, lease-purchase payments, arbitrage rebates",
  },
  {
    id: "nj-qualified-bonds",
    category: "debt_payments",
    when: { name: /: STATE AID - QUALIFIED BOND$/ },
    note: "Qualified bonds: the state pays school districts' and municipalities' bond principal and interest to the bond trustee out of their state aid",
  },
  {
    id: "nj-bond-trustee-payments",
    category: "debt_payments",
    when: {
      agency:
        /^(TREASURY \/ DIVISION OF ADMINISTRATION|INTER-DEPARTMENTAL ACCOUNTS \/ AID TO INDEPENDENT AUTH)$/,
      name: AID,
    },
    note: "Payments to bond trustees: Treasury's debt service paid from trust funds, and the state's support of independent authorities' bonds",
  },
  {
    id: "nj-loans",
    category: "debt_payments",
    when: { name: /: LOANS$/ },
    note: "Loans made",
  },
  // Transfers between state funds and to NJ Transit, a state corporation.
  {
    id: "nj-interfund-transfers",
    category: "transfers_within_government",
    when: { name: /: (INTERFUND TRANSFERS (GEN FUND|OTHER)|MISCELLANEOUS-OMB USE ONLY)$/ },
    note: "Money moved from one state fund to another, which spends it again",
  },
  {
    id: "nj-transit",
    category: "transfers_within_government",
    when: { agency: /^NEW JERSEY TRANSIT CORPORATION \// },
    note: "Operating and capital support paid to NJ Transit, a state corporation, which spends it again; its own payments are not in this data",
  },
  {
    id: "nj-transit-capital",
    category: "transfers_within_government",
    when: {
      agency: /^TRANSPORTATION \/ CONST OF PUBLIC TRANS FAC$/,
      name: /: PUBLIC TRANPORATION$/,
    },
    note: "Capital support for public transportation paid to NJ Transit, a state corporation",
  },
  // Medicaid and other public health coverage.
  {
    id: "nj-medicaid",
    category: "medical_care",
    when: { agency: MEDICAL_DIVISIONS, name: /^(STATE AID\/GRANTS\/LOANS|SPECIAL PURPOSE): / },
    note: "Medicaid (NJ FamilyCare) payments through the fiscal agent and managed care, charity care and hospital subsidies, nursing home and long-term care",
  },
  // Schools.
  {
    id: "nj-school-aid",
    category: "aid_to_schools",
    when: { agency: /^EDUCATION \//, name: AID },
    note: "State aid to school districts, charter schools and county vocational and special services districts, paid by the Department of Education",
  },
  {
    id: "nj-school-district-payments",
    category: "aid_to_schools",
    when: { name: /: (ST AID PYMT TO SCHOOL DISTRICT|G-I-A- PYMT TO SCHOOL DISTRICT)$/ },
    note: "Aid paid to school districts by other departments",
  },
  // Colleges and universities.
  {
    id: "nj-colleges-objects",
    category: "higher_education",
    when: { name: /: G-I-A PYMT STATE COLLS & UNIVS$/ },
  },
  {
    id: "nj-colleges",
    category: "higher_education",
    when: {
      agency: COLLEGES,
      name: /^(STATE AID\/GRANTS\/LOANS|SPECIAL PURPOSE|CAPITAL): /,
    },
    note: "Appropriations and federal fund drawdowns of Rutgers, the other state colleges and universities and county colleges, and the higher education offices' aid",
  },
  // Benefits paid to people.
  {
    id: "nj-labor-benefits",
    category: "aid_to_individuals",
    when: {
      agency:
        /^LABOR \/ (UNEMPLOYMENT INSURANCE|MANAGEMENT AND ADMINISTRATION|SPECIAL COMPENSATION|DISABILITY INSURANCE|FAMILY LEAVE INSURANCE|PRIVATE DISABILITY PLAN)/,
      name: /: OTHER SPECIAL PURPOSE$/,
    },
    note: "Unemployment, temporary disability and family leave insurance benefits, paid from the state's trust funds to the Department of Labor's benefit accounts",
  },
  {
    id: "nj-aid-to-people-objects",
    category: "aid_to_individuals",
    when: {
      name: /: (GRANTS-IN-AID TO INDIVIDUALS|G-I-A TO INDIVIDUALS - TAXABLE|ST AID PAYMT-INDIV\/NON-TAXABLE|G-I-A 3RD PAR PROV\/NON-TAXABLE|NON-ST AID\/GIA PYMTS-IND,COMP)$/,
    },
    note: "Aid paid to or for people: rental assistance, cash assistance, self-directed care, scholarships",
  },
  {
    id: "nj-aid-to-people-divisions",
    category: "aid_to_individuals",
    when: {
      agency: INDIVIDUAL_DIVISIONS,
      name: /^(STATE AID\/GRANTS\/LOANS|SERVICES OTHER THAN PERSONAL: MISCELLANEOUS SERVICES|SPECIAL PURPOSE: OTHER SPECIAL PURPOSE)/,
    },
    note: "Care for people with developmental disabilities, foster and residential care for children, cash assistance and child care, food programs (school meals and food banks), energy assistance",
  },
  // Local governments.
  {
    id: "nj-local-aid",
    category: "aid_to_local_governments",
    when: {
      name: /: (ST AID PAYMENTS TO MUNICIPAL|GRANTS-IN-AID PAY TO MUNICIPAL|STATE AID PAYMENTS TO COUNTIES|GRANTS-IN-AID PAY TO COUNTIES|G-I-A PAY TO NON-NJ COUNTIES)$/,
    },
    note: "Aid to municipalities and counties, including taxes the state collects and distributes to them",
  },
  // Remaining grants: providers and other organizations.
  {
    id: "nj-grants",
    category: "grants_to_organizations",
    when: {
      name: /: (GRANTS-IN-AID THIRD PARTY PROV|ST AID TO THIRD PARTY PROVIDER|GRANTS-IN-AID NON-CONTRACT SER|ST AID PAYMT NON-CONTRACT SERV)$/,
    },
    note: "Grants and contracts with community providers, nonprofits and other organizations",
  },
  {
    id: "nj-aid-reimbursements",
    category: "grants_to_organizations",
    when: { name: /: (GRANTS-IN-AID PAYMTS REIMBURSE|STATE AID PAYTMENTS REIMBURSE)$/ },
    note: "Reimbursement entries offsetting grants charged elsewhere in the year",
  },
  // Capital.
  {
    id: "nj-highway-drawdowns",
    category: "construction",
    when: {
      agency: /^TRANSPORTATION \//,
      name: /: (DRAWDOWNS|EXTRAORDINARY - PRIOR YEAR|EXTRAORD-PRIOR YR REIMBURSEMNT|OTHER REIMBURSEMENTS)$/,
    },
    note: "Federal highway fund drawdowns and prior-year highway construction bills of the Department of Transportation",
  },
  {
    id: "nj-capital",
    category: "construction",
    when: { name: /^CAPITAL: / },
    note: "Land, buildings, highways and bridges, vehicles and other equipment",
  },
  // Contracted and professional services.
  {
    id: "nj-professional-services",
    category: "contractors_and_it",
    when: {
      name: /^SERVICES OTHER THAN PERSONAL: (CONSULTANT\/ADVISORY PROF SERV|TECHNICAL PROF SERV MANDATORY|PROFESSIONAL SERV REIMBURSEMEN|INFORMATION|INF PROC|SOFTWARE|MAINTENCE OF COMP SOFTWARE EQ|LEGAL SERVICES|LAWYERS\/POOL ATTORNEYS|TEMP PERSONNEL\/EMPLOY SERV|AUDITING SERVICES|EXPERT WITNESS|MED DOCS\/NURSES\/HOSPS\/THERAPTS|RATE SETTERS|TRANSCRIP SERV|OFFICE OF ADMIN LAW SERVICES|SECURITY|NON-STATE EMPLOYEES)/,
    },
    note: "Consultants, technical and professional services, IT services and software, lawyers, contracted medical care, temporary staff, security",
  },
  // Settlements, prizes, unclaimed property.
  {
    id: "nj-settlements",
    category: "other",
    when: {
      name: /: (LAWSUIT AWRDS|INTEREST PAYMENT-SETTLEMENT|PROMPT PAYMT INTEREST EXPENSE|PROCUREMENT CARD LATE FEE)/,
    },
    note: "Lawsuit awards and settlements, interest on settlements and late payments",
  },
  {
    id: "nj-lottery",
    category: "other",
    when: { agency: /^TREASURY \/ NEW JERSEY LOTTERY$/, name: SPECIAL },
    note: "The State Lottery's prize payments, agent commissions and operator fees",
  },
  {
    id: "nj-unclaimed-property",
    category: "other",
    when: { agency: /^TREASURY \/ UNCLAIMED PROPERTY/, name: SPECIAL },
    note: "Unclaimed property returned to its owners",
  },
  // Running agencies.
  {
    id: "nj-pay",
    category: "agency_operations",
    when: { name: /^PERSONAL SERVICES: / },
    note: "Salaries, wages and other pay of state employees, counted by agency and never by person",
  },
  {
    id: "nj-operations",
    category: "agency_operations",
    when: {
      name: /^(MATERIALS AND SUPPLIES|MAINTENANCE AND FIXED CHARGES|SERVICES OTHER THAN PERSONAL): /,
    },
    note: "Rent, utilities, fuel, food for institutions, supplies, maintenance, telephone, postage, travel and other operating costs",
  },
  {
    id: "nj-overhead",
    category: "agency_operations",
    when: { name: /: DEPARTMENTAL ADMIN OVERHEAD$/ },
  },
  {
    id: "nj-special-purpose",
    category: "other",
    when: { name: SPECIAL },
    note: "Other special-purpose appropriations, which the data does not describe further",
  },
];
