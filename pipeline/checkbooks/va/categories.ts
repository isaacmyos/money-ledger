// Virginia's expense objects mapped onto the shared "what they bought" categories. First match wins.
// Data Point has no codes, only names, and spells them two ways: the legacy files (FY2003-FY2016)
// use the full object name in capitals ("CATEGORICAL AID TO LOCAL GOVTS & CONST OFFICERS"), and
// Cardinal (FY2017 on) an abbreviated name under its expense category ("TRANSFER PAYMENTS: Cat
// Aid-Local Govts&Const Off"). Rules match the label "<category>: <object>" (the object alone in the
// legacy years), case-insensitive, so each rule covers both spellings.
//
// Order follows the recipe: Medicaid and other medical programs, pensions, insurance, debt, aid
// (by agency and payee kind), grants, transfers, capital, professional services, settlements and
// refunds, then the broad pay and operations ranges. Payroll lines are counted under "Running
// agencies", never by person.
import type { CategoryInput } from "../lib/assemble.ts";
import { mapCategory, type CategoryRule } from "../lib/category-map.ts";
import { PAYEE_KINDS } from "./config.ts";
import type { VaLedgerRow, VaYearData } from "./fetch.ts";

const DMAS = /Med(ical)? Assistance|^DMAS\b/i;
const K12 =
  /Direct Aid to Public Education|Department of Education|Dept of Ed|^Children's Services DOE$/i;
const MEDICAL_SERVICES =
  /Ins(urance)? Prem(iums?)?-Health Serv(ices?|ce)(-| for )Individ|Hospital Services|Nursing Home|Dental Services|Clinic Services|Other Medical Services|(^|: )Medical Services|Physician|Health Maintenance Org|Pharmacy Services|Mental Health Services|Psychiatric|Home Health|Durable Medical|Ambulance/i;
const CAT_AID = /Cat(egorical)? Aid|General Revenue Sharing/i;
const LOCAL_AID =
  /Payments To Substate Entities|Grnt-Intergovernmental Org|GRANTS TO INTERGOVERNMENTAL|Out-Of-State Political|OUT-OF-STATE POLITICAL|Admin(istrative)? Costs\/Local Prog|Grants? And Aids To Local|Special Payments To Localities|Cost Containment\/Local/i;
const SCHOOLS = new RegExp(`^(${PAYEE_KINDS.schoolDivision})$`);

export const VA_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "va-medicaid",
    category: "medical_care",
    when: {
      agency: DMAS,
      name: /^(?!.*(Employer|Group Life|Retire)).*(Medical|Hospital|Nursing|Dental|Clinic|Health (Serv|Care)|Health Servce|Health Maint|Premiums|Pharm|Drugs|Payments To Individuals|Paym(e)?nt On Behalf|Behalf Of Individ|Supplements & Aid|Mental Health|Physician|Home Health|Psychiatric|Rehabilitat|Hospice|Transportation Services)/i,
    },
    note: "Department of Medical Assistance Services (Medicaid and FAMIS): managed care premiums, hospital, nursing home, physician, dental and other claims, Medicare premiums paid for members and transportation to care; recorded from FY2017 as Cardinal lines without a payee ('MISCELLANEOUS ADJUSTMENT')",
  },
  {
    id: "va-medical-services",
    category: "medical_care",
    when: { name: MEDICAL_SERVICES },
    note: "Medical, hospital, dental and other health services bought for people in the state's care (Medicaid's own lines are above), such as inmates, patients of the state hospitals and clients of rehabilitation and children's services",
  },
  {
    id: "va-pensions",
    category: "pensions",
    when: {
      name: /Employer Retire|Teachers Insurance (And )?Annuity|TEACHERS INSURANCE ANNUITY|Deferred Comp(ensation)? Match|Retiree Health Ins Cr|Defined Contribution|Early Retire|RETIREE MEDICAL\/HOSPITALIZATION INSURANCE CREDIT|Retirement Benefits|PENSION/i,
    },
    note: "The State's retirement contributions for its employees (Virginia Retirement System, TIAA and other defined contribution plans, deferred compensation match) and the retiree health insurance credit",
  },
  {
    id: "va-lottery-prizes",
    category: "other",
    when: { agency: /Lottery/i, name: /Premiums|Prizes/i },
    note: "Prizes paid by the Virginia Lottery, recorded under the object 'Premiums'",
  },
  {
    id: "va-employee-insurance",
    category: "insurance_and_claims",
    when: {
      name: /Employer Health Ins|EMPLOYER HEALTH INSURANCE|Group Life|GROUP LIFE|Disability|VSDB|Workers' Comp|WORKERS' COMP|Liability Ins|LIABILITY INSURANCE|Property Insurance|PROPERTY INSURANCE|Health Care Claims|Health Cre Claim|HEALTH CARE CLAIMS|(^|: )Premiums$|Insurance-|INSURANCE-|Surety Bonds|SURETY BONDS|Unemployment Comp(ensation)? Reimb|Medical Malpractice|Auto(mobile)? Insurance|Insurance Premium/i,
    },
    note: "Health insurance for state and participating local employees (premiums and the Commonwealth's self-insured claims), group life, disability, workers' compensation and the State's property and liability insurance",
  },
  {
    id: "va-debt-service",
    category: "debt_payments",
    when: {
      name: /Bond|Bnd|Loan Int|LOAN INTEREST|Principal|Prin Retire|Int(erest)? Retire|Installment|Cap(ital)? Leases|Lease Purchase|Debt Service|OBLIGATIONS: (?!Local Funds)/i,
    },
    note: "Principal and interest on revenue and general obligation bonds, anticipation notes, capital leases and installment purchases",
  },
  {
    id: "va-aid-k12",
    category: "aid_to_schools",
    when: {
      agency: K12,
      name: /TRANSFER PAYMENTS|CAT|AID|GRANTS|PAYMENTS TO|SUBSTATE|REVENUE SHARING/i,
    },
    note: "The Department of Education's Direct Aid to Public Education: Standards of Quality and other aid to the school divisions",
  },
  {
    id: "va-aid-schools-by-payee",
    category: "aid_to_schools",
    when: { name: new RegExp(`${CAT_AID.source}|${LOCAL_AID.source}`, "i"), payeeType: SCHOOLS },
    note: "Categorical aid and grants paid by other agencies to school divisions",
  },
  {
    id: "va-aid-localities",
    category: "aid_to_local_governments",
    when: { name: new RegExp(`${CAT_AID.source}|${LOCAL_AID.source}`, "i") },
    note: "Categorical aid to localities and their constitutional officers (sheriffs, clerks, treasurers, commissioners of the revenue, through the Compensation Board), local social services and public health aid, general revenue sharing (car tax relief, recordation and other shared taxes), and payments to regional bodies such as community services boards, transportation authorities and planning districts",
  },
  {
    id: "va-aid-individuals",
    category: "aid_to_individuals",
    when: {
      name: /Payments To Individuals|PAYMENTS TO INDIVIDUALS|Paym(e)?nt On Behalf Of Individ|PAYMENTS ON BEHALF OF INDIVIDUALS|Scholarships|SCHOLARSHIPS|Fellwships|FELLOWSHIPS|Tuition & Training Aid|TUITION & TRAINING AIDS|Unemployment Compensatn Awards|UNEMPLOYMENT COMPENSATION AWARDS|Public Assistance|Foster Care|Child Care|Day Care|Housing Assistance|Student Loans|Loans To Students|Awards To Individuals|Crime Victim|Food Stamp|TANF|Auxiliary Grant|Income Assistance|Tuition Waiver/i,
    },
    note: "Cash, food and housing assistance, foster and child care, unemployment benefits, scholarships, fellowships and tuition aid, paid to or for people",
  },
  {
    id: "va-grants-organizations",
    category: "grants_to_organizations",
    when: {
      name: /Grnt-Nongovernmental|GRANTS TO NONGOVERNMENTAL|Grants To Nongov|Grnt-Other|Grants? To Others|Economic Development Grants|Grnt-Econ/i,
    },
    note: "Grants to nonprofits and other non-government organizations",
  },
  {
    id: "va-workers-comp-awards",
    category: "insurance_and_claims",
    when: { name: /Workers' Compensation Awards|WORKERS COMPENSATION AWARDS/i },
  },
  {
    id: "va-transfers",
    category: "transfers_within_government",
    when: {
      name: /Indirect Cost Recover|INDIRECT COST RECOVER|Ind Cost Recovery|Statewide Ind|Transfer.*(Other|State) (Agenc|Fund)|Intra-?Agency Transfers|Interagency Transfers|Transfers? To (Other )?(State|Agencies|Funds)|To Other State Agencies/i,
    },
    note: "Indirect cost recoveries and other charges paid from one state agency or fund to another, which spends the money again",
  },
  {
    id: "va-recoveries",
    category: "agency_operations",
    when: {
      name: /Intra-?Agy Rec|Intra-?Agency Recoveries|Inter-?Agency Recoveries|Ind Cst Rc|Ind Cst Rec|INDIRECT COST RCVRY/i,
    },
    note: "Recoveries an agency books against its own charges (negative amounts), netted against its operations",
  },
  {
    id: "va-construction",
    category: "construction",
    when: {
      name: /^(PLANT AND IMPROVEMENTS|PROPERTY IMPROVEMENTS|EQUIPMENT|UNALLOTTED CAPITAL AMOUNT):|Construct|Highway Repair & Maint Serv|HIGHWAY REPAIR & MAINTENANCE SERVICES|Acquisition|ACQUISITION|Site Improvement|SITE IMPROVEMENT|Unallotted Capital|UNALLOTTED CAPITAL|Site Preparation|Fixtures|Equipment(?! Rental| Repair| Install)|EQUIPMENT(?! RENTAL| REPAIR| INSTALL)|Furniture|FURNITURE|Library Books|LIBRARY BOOKS|Network Components|NETWORK COMPONENTS|NETWORK SERVERS|Computer Hardware|COMPUTER HARDWARE|Motor Vehicle|MOTOR VEHICLE|Improvements|IMPROVEMENTS|Plant And Improvements|PLANT AND IMPROVEMENTS/i,
    },
    note: "Highway, bridge, port and building construction, contracted highway repair and maintenance, land and rights of way, and equipment (vehicles, computers, furniture, library books)",
  },
  {
    id: "va-pay",
    category: "agency_operations",
    when: {
      name: /^PERSONAL SERVICES:|Salar|SALAR|Wage|WAGE|Overtime|OVERTIME|Bonus|BONUS|Social Securty|SOCIAL SECURITY|Leave Balance|LEAVE BALANCE|NonProductive|NONPRODUCTIVE|Shift Differential|SHIFT DIFFERENTIAL|Employee|EMPLOYEE|Personal Services|PERSONAL SERVICES|Incentive|Special Payments For Academic|Per Diem|Severance|^WTA\b/i,
    },
    note: "Salaries, wages and payroll taxes, recorded as payroll lines without a payee; counted here, never by person",
  },
  {
    id: "va-professional-it",
    category: "contractors_and_it",
    when: {
      name: /Architect|Engineer|Management Services|MANAGEMENT SERVICES|Skilled Services|SKILLED SERVICES|Info(rmation)? Mgmt|INFO MGMT|Computer|COMPUTER|VITA|Attorney|ATTORNEY|Legal Services|LEGAL SERVICES|Clerical|CLERICAL|Fiscal Services|FISCAL SERVICES|Media Services|MEDIA SERVICES|Public Info|PUBLIC INFORMATION|Production Services|PRODUCTION SERVICES|Manual Labor|MANUAL LABOR|Custodial Services|CUSTODIAL SERVICES|Food & Dietary Services|FOOD & DIETARY SERVICES|Laboratory Services|LABORATORY SERVICES|Personal Services Contract|Professional|PROFESSIONAL|Consult|CONSULT|Auditing|AUDITING|Collection Services|COLLECTION SERVICES|Translation|Interpret|INTERPRET|Court Reporting|COURT REPORTING|Security Services|SECURITY SERVICES|Temporary|TEMPORARY|Instruction Services|INSTRUCTION|Employment Services|Specialized Services|Environmental Services|Other Services|OTHER SERVICES|Support Services|SUPPORT SERVICES|Medical Examiner|Health Services|HEALTH SERVICES|Social Services|Psychological|Recreational Services|Building Services|Ext\.? Instructional|Extension|Research|Development Tools|Aviation Services/i,
    },
    note: "Professional, technical and IT services (VITA's charges included), engineering and architecture, legal, clerical, custodial and food services under contract",
  },
  {
    id: "va-settlements-refunds",
    category: "other",
    when: {
      name: /Claims & Settle|CLAIMS & SETTLE|Settlement|SETTLEMENT|Refund|REFUND|Payout-State 529|PAYOUTS TO STATE 529|Unclaimed|Judgments|JUDGMENTS|Restitution|Awards(?! To Individuals)|Local Funds - Transfer Payments|TRANSFER PAYMENTS - LOCAL FUNDS|^TRANSFER PAYMENTS$|Prizes|PRIZES|Lottery/i,
    },
    note: "Claims and settlements, refunds, payouts from the Commonwealth Savers 529 plans to account owners, lottery prizes, and the universities' local-fund transfer payments, whose recipients are not recorded by type",
  },
  {
    id: "va-local-funds",
    category: "agency_operations",
    when: { name: /Local Funds|LOCAL FUNDS/i },
    note: "The universities' local (non-state) funds, recorded as one line per expense category",
  },
  {
    id: "va-operations",
    category: "agency_operations",
    when: {
      name: /^(CONTINUOUS CHARGES|SUPPLIES AND MATERIALS|CONTRACTUAL SERVICES|TRANSFER PAYMENTS|INDIRECT COSTS):|Suppl|SUPPL|Material|MATERIAL|Rent|RENT|Service Charge|SERVICE CHARGE|Utilit|UTILIT|Electric|ELECTRIC|\bGas\b|\bGAS\b|Gasoline|GASOLINE|Fuel|FUEL|Water|WATER|Travel|TRAVEL|Training|TRAINING|Postal|POSTAL|Telecom|TELECOM|Printing|PRINTING|Repair|REPAIR|Maint|MAINT|Membership|MEMBERSHIP|Fees|FEES|Merchandise|MERCHANDISE|Alcoholic Beverages|ALCOHOLIC BEVERAGES|Stationery|STATIONARY|STATIONERY|Freight|FREIGHT|Express|EXPRESS|Delivery|Subscriptions|SUBSCRIPTIONS|Admin(istrative)? Costs|ADMINISTRATIVE COSTS|Agency Service|AGENCY SERVICE|Charges|CHARGES|Costs|COSTS|Food|FOOD|Clothing|CLOTHING|Drugs|DRUGS|Books|BOOKS|Parking|PARKING|Insurance|INSURANCE|Taxes|TAXES|Advertising|ADVERTISING|Photograph|Laundry|LAUNDRY|Linen|Uniform|Medical & Dental|MEDICAL & DENTAL|Laboratory|LABORATORY|Educational|EDUCATIONAL|Office|OFFICE|Recreational|RECREATIONAL|Agricultural|AGRICULTURAL|Highway Emergency|HIGHWAY EMERGENCY|Highway Repair|HIGHWAY REPAIR|Steam|\bOil\b|\bCoal\b|License Tags|Moving|Messenger|Extermination|Reclamation|Charge Card|Plants|Animals|Minerals|Work Programs|Penalt|Unallotted/i,
    },
    note: "Rent, utilities, supplies, fuel, travel, training, postage, telecommunications, printing, repairs and maintenance, fees, goods bought for resale by the Alcoholic Beverage Control Authority, and other running costs",
  },
];

/** The state's own category for a ledger row: the object, and its label with the expense category. */
export function vaLabel(category: string, expense: string): string {
  return category ? `${category}: ${expense}` : expense;
}

function vaMapped(r: VaLedgerRow) {
  return mapCategory(VA_CATEGORY_RULES, {
    code: r.expense || "(none)",
    name: vaLabel(r.category, r.expense),
    agency: r.agency,
    payeeType: r.payeeKind,
  });
}

const grantKeys = new WeakMap<VaLedgerRow, boolean>();
/** Whether a ledger row maps to Grants to organizations, asked once per row. */
export function isVaGrant(r: VaLedgerRow): boolean {
  let g = grantKeys.get(r);
  if (g === undefined) {
    g = vaMapped(r).category === "grants_to_organizations";
    grantKeys.set(r, g);
  }
  return g;
}

/** The ledger's rows by expense object, its grant rows split by payee (lib/grant-rows.ts). */
export function vaCategories(d: VaYearData): CategoryInput[] {
  return d.grants.split(
    d.ledger.map((r) => ({
      key: r.key,
      row: {
        code: r.expense || "(none)",
        name: vaLabel(r.category, r.expense),
        ...vaMapped(r),
        cents: r.cents,
      },
    })),
  );
}
