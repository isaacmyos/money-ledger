// Oregon's expenditure classes (the four-digit SFMA object codes in `expend_class`, and the
// Lottery's five-digit general ledger accounts) mapped onto the shared "what they bought"
// categories. First match wins. Rows are matched with:
//   code       the expenditure class or Lottery account ("6600", "66020")
//   agency     "<agency number> <agency name>" ("443 OREGON HEALTH AUTHORITY"), so rules hold
//              across the renamings between the historical and current datasets
//   program    the budget class name (FY2019 onward; blank before)
//   payeeType  a kind read from the payee (orPayeeKind below): Oregon records no entity type
// Most of Oregon's distribution classes already name the receiver (school districts, counties,
// non-profits, individuals), so few rules need more than the code.
import type { CategoryRule, CodedRow } from "../lib/category-map.ts";

/** Health, dental, vision and life insurers that run the public employees' benefit plans. */
const HEALTH_PLAN =
  /HEALTH PLAN|KAISER|\bODS\b|DENTAL SERVICE|DENTAL INSURANCE|STANDARD INSURANCE|VISION SERVICE PLAN|UNUM LIFE|\bMODA\b|UNITED HEALTH ?CARE|PACIFICSOURCE|SIERRA HEALTH|CLEAR ONE HEALTH/;
const BANK = /\bBANK\b|NATIONAL ASSO/;

export type OrPayeeKind = "health_plan" | "bank" | "";

/** What kind of payee a row's vendor is, for the few rules that need it. Never a person flag. */
export function orPayeeKind(vendor: string): OrPayeeKind {
  const v = vendor.toUpperCase();
  if (HEALTH_PLAN.test(v)) return "health_plan";
  if (BANK.test(v)) return "bank";
  return "";
}

const range = (lo: number, hi: number) => [lo, hi] as const;

/** Lottery general ledger accounts are five digits; SFMA classes are four. */
const LOTTERY = range(10_000, 99_999);

export const OR_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions
  {
    id: "or-pers-distributions",
    category: "pensions",
    when: { codes: ["6800"], agency: /^459\b/ },
    note: "The Public Employees Retirement System's distributions to individuals: recorded as payments to one benefit-payment vendor, not by retiree",
  },
  {
    id: "or-pension-benefits",
    category: "pensions",
    when: { codes: ["4001", "4030"] },
    note: "Annuity and disability benefits, PERS benefit equalization",
  },
  {
    id: "or-pension-contributions",
    category: "pensions",
    when: { codeRanges: [range(3210, 3217)] },
    note: "PERS contributions, pension bond assessments and pension expense charged on vendor payments",
  },
  {
    id: "or-pension-contributions-other-governments",
    category: "pensions",
    when: { codes: ["6750"] },
    note: "Retirement contributions paid on behalf of other governments",
  },
  // Insurance and claims
  {
    id: "or-employee-health-plans",
    category: "insurance_and_claims",
    when: { agency: /^443\b/, codes: ["4975", "6900", "6725", "6826"], payeeType: /^health_plan$/ },
    note: "Oregon Health Authority payments to insurers: the public and school employees' benefit plans (PEBB, OEBB)",
  },
  {
    id: "or-pers-retiree-health",
    category: "insurance_and_claims",
    when: { agency: /^459\b/, codes: ["6725", "6826"] },
    note: "PERS payments to insurers for retirees' health plans",
  },
  {
    id: "or-employee-insurance",
    category: "insurance_and_claims",
    when: {
      codes: ["3163", "3231", "3241", "3251", "3260", "3261", "3262", "3263", "3264", "3273"],
    },
    note: "Employee health insurance, unemployment and workers' compensation assessments, Paid Leave Oregon contributions",
  },
  {
    id: "or-liability-insurance",
    category: "insurance_and_claims",
    when: { codes: ["4680", "7511"] },
  },
  // Pay recorded on vendor payments (counted, never by person)
  {
    id: "or-personal-services",
    category: "agency_operations",
    when: { codeRanges: [range(3100, 3999)] },
    note: "Personal services classes charged on vendor payments (often one agency reimbursing another for staff); payroll itself is not in the data",
  },
  {
    id: "or-lottery-payroll",
    category: "agency_operations",
    when: { codeRanges: [range(63_000, 63_999)] },
  },
  // Debt and loans
  {
    id: "or-debt-service",
    category: "debt_payments",
    when: {
      codes: ["7050", "7401", "7402", "4040", "4045", "4050", "4051", "4055", "91020"],
    },
  },
  {
    id: "or-bond-principal-interest",
    category: "debt_payments",
    when: { codeRanges: [range(7100, 7300), range(7400, 7415)] },
    note: "Principal and interest on bonds, certificates of participation, tax anticipation notes and loans",
  },
  {
    id: "or-loans-made",
    category: "debt_payments",
    when: { codes: ["6727", "6825", "6850", "6870", "6875", "6905"] },
    note: "Loans made to individuals, organizations and agencies, and loans repaid",
  },
  // Colleges and universities
  {
    id: "or-universities",
    category: "higher_education",
    when: { codes: ["6093", "6169", "6893"] },
    note: "Distributions to Oregon Health & Science University and the higher education system",
  },
  {
    id: "or-public-universities",
    category: "higher_education",
    when: { codeRanges: [range(6450, 6459)] },
    note: "Distributions to the seven public universities",
  },
  {
    id: "or-community-colleges",
    category: "higher_education",
    when: { codes: ["6500", "6822"] },
  },
  // Transfers between state accounts
  {
    id: "or-general-fund-transfers",
    category: "transfers_within_government",
    when: { codes: ["6200"] },
    note: "Intra-agency General Fund transfers (the Department of Education's transfer to the State School Fund, which is then paid out to school districts)",
  },
  {
    id: "or-distributions-to-agencies",
    category: "transfers_within_government",
    when: { codeRanges: [range(6080, 6199)] },
    note: "Distributions from one state agency to another ('DISTRIBUTION TO DHS AGY 100'), which spends the money again",
  },
  {
    id: "or-interagency-charges",
    category: "transfers_within_government",
    when: { codes: ["4402", "4550", "4600", "4625", "4650", "4720"] },
    note: "State government service charges, Attorney General legal fees, inter-agency charges and training, Department of Revenue collection fees: payments to other state agencies",
  },
  {
    id: "or-lottery-agency-charges",
    category: "transfers_within_government",
    when: { codes: ["26020", "75010", "75020", "75030", "77010", "77030"] },
    note: "Lottery payments to the Department of Revenue, DAS, the Secretary of State, the Treasurer, the Attorney General and the State Police",
  },
  // People's medical care
  {
    id: "or-oha-distributions-to-individuals",
    category: "medical_care",
    when: { agency: /^443\b/, codes: ["6800"] },
    note: "Oregon Health Authority distributions to individuals: mostly the state's payments to the federal Department of Health and Human Services and CMS",
  },
  {
    id: "or-dhs-special-payments",
    category: "medical_care",
    when: { agency: /^100\b/, codes: ["6900"] },
    note: "Department of Human Services special payments to in-home care, developmental disability and long-term care providers",
  },
  {
    id: "or-oha-special-payments",
    category: "medical_care",
    when: { agency: /^443\b/, codes: ["6900"] },
    note: "Oregon Health Authority special payments other than to insurers: behavioral health and treatment providers",
  },
  {
    id: "or-medical-services",
    category: "medical_care",
    when: { codes: ["4901", "6950"] },
    note: "Medical services bought for people in state care and custody",
  },
  // Aid to schools and local governments
  {
    id: "or-school-districts",
    category: "aid_to_schools",
    when: { codes: ["6600", "6823"] },
  },
  {
    id: "or-local-governments",
    category: "aid_to_local_governments",
    when: { codes: ["6300", "6400", "6700", "6820", "6821", "6824"] },
    note: "Distributions and payments to counties, cities and other governments",
  },
  // Aid to individuals
  {
    id: "or-youth-residential-care",
    category: "aid_to_individuals",
    when: { agency: /^415\b/, codes: ["6900"] },
    note: "Oregon Youth Authority special payments: residential and foster care for youth",
  },
  {
    id: "or-distributions-to-individuals",
    category: "aid_to_individuals",
    when: { codes: ["3830", "4950", "4952", "6800", "6805", "6808", "6810"] },
    note: "Distributions to individuals, client and benefit payments, rental assistance, care of residents",
  },
  // Grants to organizations
  {
    id: "or-bank-distributions",
    category: "other",
    when: { codes: ["6725", "6826", "6900"], payeeType: /^bank$/ },
    note: "Distributions recorded as paid to a bank; the data does not say what they paid for",
  },
  {
    id: "or-non-government-distributions",
    category: "grants_to_organizations",
    when: { codes: ["6725", "6726", "6730", "6735", "6740", "6826", "6910"] },
    note: "Distributions to non-profits, for-profit subrecipients and contracted service providers",
  },
  {
    id: "or-other-special-payments",
    category: "grants_to_organizations",
    when: { codes: ["6900"] },
    note: "Other special payments by the remaining agencies (housing, emergency management, energy and others)",
  },
  // Roads, bridges and buildings
  {
    id: "or-odot-program-services",
    category: "construction",
    when: { agency: /^730\b/, codes: ["4975"] },
    note: "Department of Transportation program services: highway and bridge construction contracts",
  },
  {
    id: "or-capital-outlay",
    category: "construction",
    when: { codeRanges: [range(5000, 5999)] },
    note: "Capital outlay: buildings, land, roads, bridges, vehicles and equipment of $5,000 or more",
  },
  {
    id: "or-lottery-capital-assets",
    category: "construction",
    when: { codeRanges: [range(19_000, 19_999)] },
    note: "Lottery capital assets: equipment, hardware, software and building improvements",
  },
  {
    id: "or-lottery-gamesets",
    category: "construction",
    when: { codes: ["87070"] },
    note: "Video lottery game terminals (capital equipment)",
  },
  // Contractors and IT
  {
    id: "or-professional-services",
    category: "contractors_and_it",
    when: { codeRanges: [range(4500, 4526)] },
    note: "Professional services, IT professional services and managed service providers",
  },
  {
    id: "or-computer-technology",
    category: "contractors_and_it",
    when: { codeRanges: [range(4350, 4377)] },
    note: "Computer technology: processing, support, software and equipment under $5,000",
  },
  {
    id: "or-program-services",
    category: "contractors_and_it",
    when: { codes: ["4975", "4725", "4740"] },
    note: "Agency program related services, private collection agents, investment expense",
  },
  {
    id: "or-lottery-contracts-it",
    category: "contractors_and_it",
    when: {
      codes: ["28000", "66020", "77020", "77040", "77050", "84500", "84600"],
    },
    note: "Lottery central gaming system, contract payments, research",
  },
  {
    id: "or-lottery-technology",
    category: "contractors_and_it",
    when: { codeRanges: [range(73_000, 73_999), range(76_000, 76_999)] },
  },
  // Other
  {
    id: "or-settlements",
    category: "other",
    when: { codes: ["4675", "4685"] },
    note: "Liability settlements and delinquent claims interest",
  },
  {
    id: "or-lottery-other",
    category: "other",
    when: { codes: ["11045", "14011", "14030", "44010", "45010", "49000", "61030"] },
    note: "Lottery entries recorded against receivables, income, asset disposal and prize accounts",
  },
  // Running agencies
  {
    id: "or-goods-for-resale",
    category: "agency_operations",
    when: { codes: ["4061", "4062", "4063"] },
    note: "Goods bought for resale, chiefly the Liquor and Cannabis Commission's liquor",
  },
  {
    id: "or-services-and-supplies",
    category: "agency_operations",
    when: { codeRanges: [range(4000, 4999)] },
    note: "Travel, training, supplies, rent, utilities, telecommunications, advertising, fees and other services and supplies",
  },
  {
    id: "or-lease-payments",
    category: "agency_operations",
    when: { codeRanges: [range(7000, 7009)] },
    note: "Lease and subscription payments for buildings, equipment and IT",
  },
  {
    id: "or-lottery-operations",
    category: "agency_operations",
    when: { codeRanges: [LOTTERY] },
    note: "Lottery operating accounts: prepaid expenses, purchase-order clearing, ticket inventory, advertising, travel, rent and supplies",
  },
];

/** The coded row the rules read, from one source row's fields. */
export function orCodedRow(r: {
  expendClass: string;
  expendClassName: string;
  agencyCode: string;
  agency: string;
  budgetClassName: string;
  vendor: string;
}): CodedRow {
  return {
    code: r.expendClass,
    name: r.expendClassName,
    agency: `${r.agencyCode} ${r.agency}`,
    program: r.budgetClassName,
    payeeType: orPayeeKind(r.vendor),
  };
}
