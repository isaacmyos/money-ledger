// Nevada's general ledger (object) codes, as the Open Budget files print them ("General Ledger
// Code" and "General Ledger Description"), mapped onto the shared "what they bought" categories.
// First match wins. Most codes are four digits, grouped by the state's chart of accounts: 5xxx
// personnel services, 6xxx travel, 7xxx operating, 8xxx capital, aid and grants, 9xxx transfers,
// loans and debt service. The Department of Transportation's capital codes and road materials carry
// a letter (813P "STATE CONTRACT PAYMENTS", 814X "HIGHWAY IMPROVEMENTS", 787X "LIQUID ASPHALT").
//
// Rules also read the budget account (`program`: "<category code> <category> / <budget account
// code> <budget account>"): the Treasurer's college savings and prepaid tuition trusts (1093,
// 1083), the Public Employees' Benefits Program (1338) and the Medicaid and Nevada Check Up
// accounts (3243, 3178). The files record no payee type, so the grant accounts are split by what
// the payee's name says it is (nvPayeeKind).
import type { CategoryRule } from "../lib/category-map.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";

/** Payee kinds used by the grant rules; "" when the name says nothing ("none": no vendor named). */
export type NvPayeeKind =
  "none" | "person" | "school" | "college" | "state_agency" | "government" | "";

const SCHOOL = /\bSCHOOL DIST|\bCHARTER\b|\bSCHOOL\b|\bACADEMY\b/;
const COLLEGE =
  /\bBOARD OF REGENTS\b|\bUNIVERSITY\b|\bCOLLEGE\b|\bNSHE\b|\bUNLV\b|\bDESERT RESEARCH INST/;
const STATE_AGENCY =
  /^(?:STATE OF (?:NEVADA|NV)\b|(?:NEVADA|NV) (?:DEPT|DEPARTMENT|DIVISION|DIV)\b|(?:DEPT|DEPARTMENT|DIVISION|DIV) OF\b)/;

/** What the payee's name (and the vendor type from its code) says it is, for the grant rules only. */
export function nvPayeeKind(rawName: string, vendorType: string): NvPayeeKind {
  const name = rawName.replace(/\s+/g, " ").trim().toUpperCase();
  if (name === "") return "none";
  if (vendorType === "employee" || classifyName(name).kind === "person") return "person";
  if (COLLEGE.test(name)) return "college";
  if (SCHOOL.test(name)) return "school";
  if (STATE_AGENCY.test(name)) return "state_agency";
  if (looksGovernmental(name)) return "government";
  return "";
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/** The lettered codes under a three-digit prefix ("813" → 813A ... 813Z). */
const lettered = (prefix: string): string[] => LETTERS.map((l) => `${prefix}${l}`);

/** Single numeric codes as ranges, so they combine with other ranges in one rule (a rule's
 *  `codes` and `codeRanges` must both match). */
const single = (...codes: number[]): [number, number][] => codes.map((c) => [c, c]);

const COLLEGE_SAVINGS = /\/ 1093 /;
const TUITION_TRUST = /\/ 1083 /;
const PEBP = /\/ 1338 /;
const MEDICAID = /\/ (?:3243|3178) /;

export const NV_CATEGORY_RULES: readonly CategoryRule[] = [
  // Trust funds the Treasurer runs for account owners: not spending on public programs.
  {
    id: "nv-college-savings-trust",
    category: "other",
    when: { program: COLLEGE_SAVINGS },
    note: "Budget account 1093, the Nevada College Savings Program: redemptions paid out of savings plan accounts (9807 PRINCIPAL REDEEMED) and plan administration fees.",
  },
  {
    id: "nv-prepaid-tuition-trust",
    category: "other",
    when: { program: TUITION_TRUST },
    note: "Budget account 1083, the Higher Education Tuition Trust (Nevada Prepaid Tuition): tuition paid for contract beneficiaries.",
  },
  // Pensions are paid by PERS, which is not in the files; employer contributions stay with pay.
  // Insurance and claims.
  {
    id: "nv-pebp-claims",
    category: "insurance_and_claims",
    when: { program: PEBP, codeRanges: [[7000, 7999]] },
    note: "The Public Employees' Benefits Program's self-funded health plan: medical, dental and pharmacy claims and premiums.",
  },
  {
    id: "nv-employee-insurance-transfers",
    category: "transfers_within_government",
    when: { codes: ["9172", "9186"] },
    note: "DISB OF ACTIVE / RETIRED EMPLOYEE INS: PEBP's group insurance accounts passing agencies' contributions on to the benefits program's own account, which pays the claims.",
  },
  {
    id: "nv-insurance",
    category: "insurance_and_claims",
    when: {
      codeRanges: [...single(5200, 5500, 5750, 5800, 7178, 8819, 9171), [7050, 7059], [7265, 7269]],
    },
    note: "Employer group health insurance, retiree group insurance, workers' compensation and unemployment compensation, HSA contributions, insurance premiums, claims and claims administration.",
  },
  // Medical care.
  {
    id: "nv-medicaid",
    category: "medical_care",
    when: {
      program: MEDICAID,
      codeRanges: [
        [7075, 7076],
        [7180, 7189],
        [7400, 7429],
        [7442, 7444],
      ],
    },
    note: "Medicaid (Title XIX) and Nevada Check Up payments to providers: client service, medical and material provider payments in budget accounts 3243 and 3178.",
  },
  {
    id: "nv-client-medical",
    category: "medical_care",
    when: {
      codeRanges: [
        [7075, 7076],
        [7180, 7189],
        [7410, 7419],
      ],
    },
    note: "Medical and health care contracts, pharmaceuticals, non-contract medical and dental services and supplies, and client medical provider payments (prison, hospital and public health clients).",
  },
  // Debt and loans.
  {
    id: "nv-debt-service",
    category: "debt_payments",
    when: {
      codeRanges: [
        ...single(7272, 7273, 7832, 7833, 7835, 8430, 8470, 9744, 9800, 9807),
        [8410, 8412],
      ],
    },
    note: "Bond principal and interest, deposits with the trust agent for debt service, refunding payments, arbitrage, interest expense and lease-purchase principal.",
  },
  {
    id: "nv-loans",
    category: "debt_payments",
    when: { codeRanges: [[9713, 9733]] },
    note: "Loans made: clean water and safe drinking water revolving fund loans, other loan disbursements and higher education tuition advances.",
  },
  // Higher education.
  {
    id: "nv-higher-education",
    category: "higher_education",
    when: { codeRanges: [...single(7360, 7365, 9031, 9032, 9061, 9067), [8640, 8649]] },
    note: "UNIVERSITY OPERATIONS (the state's payments to the Nevada System of Higher Education's institutions), payments and transfers to universities and community colleges.",
  },
  // Schools.
  {
    id: "nv-schools",
    category: "aid_to_schools",
    when: {
      codeRanges: [
        [8600, 8639],
        [8652, 8699],
        [9240, 9259],
      ],
    },
    note: "Payments to school districts (8601-8617) and charter schools (CHARTER-...), and other aid to schools.",
  },
  // Local governments.
  {
    id: "nv-local-governments",
    category: "aid_to_local_governments",
    when: {
      codeRanges: [...single(8651, 9640), [8500, 8599], [9200, 9239]],
    },
    note: "Expenditures and aid paid to counties, cities and boards (EXPENDITURES CLARK CO, AID TO GOVERNMENTAL UNITS), intergovernmental payments and fair-share distributions.",
  },
  // Aid to individuals and client care.
  {
    id: "nv-aid-to-individuals",
    category: "aid_to_individuals",
    when: {
      codeRanges: [...single(7077, 7078, 7445, 7446, 7448, 7950), [8700, 8749], [8770, 8779]],
    },
    note: "Aid to individuals (cash assistance, WIC food, energy assistance, work training), foster care and respite care providers, client rent, scholarships and rent subsidies.",
  },
  {
    id: "nv-client-care",
    category: "aid_to_individuals",
    when: {
      codeRanges: [
        [7400, 7409],
        [7420, 7429],
        [7442, 7444],
      ],
    },
    note: "Client service and client material provider payments outside Medicaid: residential supports, job and day training, child welfare, disability and aging services paid for people.",
  },
  // Grants.
  {
    id: "nv-grants-to-organizations",
    category: "grants_to_organizations",
    when: {
      codeRanges: [
        [8750, 8769],
        [8780, 8789],
      ],
    },
    note: "AID TO PRIVATE ORGANIZATIONS and AID TO NON-PROFIT ORGS.",
  },
  {
    id: "nv-grants-schools",
    category: "aid_to_schools",
    when: {
      codeRanges: [
        [8790, 8799],
        [8800, 8818],
      ],
      payeeType: /^school$/,
    },
  },
  {
    id: "nv-grants-colleges",
    category: "higher_education",
    when: {
      codeRanges: [
        [8790, 8799],
        [8800, 8818],
      ],
      payeeType: /^college$/,
    },
  },
  {
    id: "nv-grants-state-agencies",
    category: "transfers_within_government",
    when: {
      codeRanges: [
        [8790, 8799],
        [8800, 8818],
      ],
      payeeType: /^state_agency$/,
    },
  },
  {
    id: "nv-grants-local-governments",
    category: "aid_to_local_governments",
    when: {
      codeRanges: [
        [8790, 8799],
        [8800, 8818],
      ],
      payeeType: /^government$/,
    },
  },
  {
    id: "nv-grants-individuals",
    category: "aid_to_individuals",
    when: {
      codeRanges: [
        [8790, 8799],
        [8800, 8818],
      ],
      payeeType: /^person$/,
    },
  },
  {
    id: "nv-grants-other",
    category: "grants_to_organizations",
    when: {
      codeRanges: [
        [8790, 8799],
        [8800, 8818],
      ],
    },
    note: "GRANTS, NON-TAXABLE GRANTS and the grants management unit's sub-grants (8800-8818) to payees that are not schools, colleges, public bodies or people, or with no vendor named.",
  },
  {
    id: "nv-inmate-trust",
    category: "other",
    when: { codeRanges: single(9180) },
    note: "INMATE DISBURSEMENTS: money paid out of inmates' own trust accounts.",
  },
  // Transfers and charges between state accounts.
  {
    id: "nv-transfers",
    category: "transfers_within_government",
    when: {
      codeRanges: [
        ...single(4757, 5400, 5420, 5430, 5440, 5700),
        [7384, 7389],
        [7391, 7399],
        [7503, 7559],
        [9000, 9199],
        [9760, 9769],
      ],
    },
    note: "Transfers to other budget accounts and funds, intrafund transfers, appropriation transfers, cost allocations, the Attorney General's and other agencies' charges, personnel and payroll assessments, and the Enterprise IT Services (DoIT) charges.",
  },
  // Construction and capital.
  {
    id: "nv-highway-capital",
    category: "construction",
    when: { codes: [...lettered("813"), ...lettered("814")] },
    note: "The Department of Transportation's lettered capital codes: STATE CONTRACT PAYMENTS (813P), highway construction and improvements, consultants for design, construction and right of way, utility relocation and right-of-way costs.",
  },
  {
    id: "nv-construction",
    category: "construction",
    when: { codeRanges: [[8100, 8199], ...single(8401)] },
    note: "Land, easements, buildings, capital improvement program (CIP) construction, engineering, inspection and furnishings, and major equipment repair.",
  },
  {
    id: "nv-equipment-small",
    category: "agency_operations",
    when: { codeRanges: [[8200, 8399]], name: /<\s*\$\s*5,?000/ },
    note: "Equipment, furnishings and computer hardware under $5,000.",
  },
  {
    id: "nv-capital-equipment",
    category: "construction",
    when: { codeRanges: [[8200, 8399]] },
    note: "Capital equipment: vehicles, aircraft, heavy trucks, major equipment and hardware over $5,000.",
  },
  // Contractors and IT.
  {
    id: "nv-contractors",
    category: "contractors_and_it",
    when: {
      codeRanges: [
        ...single(7330),
        [7340, 7349],
        [7060, 7074],
        [7079, 7088],
        [7220, 7227],
        [7430, 7439],
        [7500, 7502],
        [7770, 7772],
      ],
    },
    note: "Contracts, software and hardware maintenance, legal and court services, professional services, special reports, inspections, data processing outside EITS, computer software and payments to individuals for services.",
  },
  // Settlements, refunds and other.
  {
    id: "nv-settlements-refunds",
    category: "other",
    when: {
      codeRanges: [
        ...single(7271, 7600, 8499, 8826, 8842),
        [7350, 7357],
        [7580, 7599],
        [7650, 7659],
        [9300, 9699],
        [9740, 9745],
      ],
    },
    note: "Court awards and settlements, refunds (including the senior citizens' property tax refund), recoveries and offsets, deposit returns, remittances to the federal government and other states, restitution, surety bond forfeitures, collateral and outside bank account disbursements, and prior-year adjustments.",
  },
  // Running agencies.
  {
    id: "nv-personnel",
    category: "agency_operations",
    when: { codeRanges: [[5000, 5999]] },
    note: "Personnel services: salaries, leave, overtime, retirement contributions and Medicare, counted only as totals (payroll appears without employees' names in the files, and any named payee in these codes is counted among individuals).",
  },
  {
    id: "nv-travel",
    category: "agency_operations",
    when: { codeRanges: [[6000, 6999]] },
  },
  {
    id: "nv-road-materials-and-supplies",
    category: "agency_operations",
    when: { codes: [...lettered("702"), ...lettered("715"), ...lettered("787")] },
    note: "Lettered operating codes: road materials (asphalt, aggregate, salt, guardrail, traffic paint and signs), operating supplies and vehicle propane.",
  },
  {
    id: "nv-operating",
    category: "agency_operations",
    when: {
      codeRanges: [
        [7000, 7999],
        [8800, 8899],
      ],
    },
    note: "Operating costs: supplies, rent, utilities, vehicles and fuel, food, postage, telecommunications, printing, power purchases for resale by the Colorado River Commission, road materials, cost of goods sold and other operating expenses.",
  },
];
