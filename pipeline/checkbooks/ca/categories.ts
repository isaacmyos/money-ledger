// California's accounts (FI$Cal's seven-digit expenditure accounts from the Uniform Codes Manual:
// 5100000 salaries, 5150000 staff benefits, 53xxxxx operating expense and equipment, 54xxxxx
// special items of expense, 56xxxxx deductions, 57xxxxx cost recovery, 59xxxxx unappropriated
// expense), mapped to the shared categories. Rows are matched on the account code, the department
// (agency) and "<budget reference category> | <program>" (program), e.g. "Local Assistance |
// Child Care". The first matching rule wins (docs/checkbooks-adding-a-state.md, step 4).
import type { CategoryRule } from "../lib/category-map.ts";

/** Departments that are colleges and universities, or pay them: CSU campuses keep their own
 *  FI$Cal business units; the University of California and community colleges are paid through
 *  their own departments. */
const HIGHER_ED =
  /^(University of California|CSU\b|Board of Trustees-Fiscal|Polytechnic University|Cal-Poly|Community Colleges|UC |Hastings|College of the Law)/i;

/** Departments whose grants go to schools (K-12). */
const SCHOOLS =
  /^(Department of Education|School Facilities Aid|Teacher Credentialing|State Special Schools|CA School for the|Contributions to State Teachers|Commission on Teacher)/i;

/** Programs that pay for people's needs: cash, food, rent, child care, foster care, care at home. */
const AID_PROGRAMS =
  /\b(IHSS|In-Home Supportive|SSI\/?SSP|Ssi\/Ssp|CalWORKs|Calworks|TANF|CalFresh|Food Assist|Child Care|Foster Care|Adoption|Kinship|Assistance Payments|Cash Assist|Refugee|Low Income Home Energy|Rental Assist|Housing Assist|Homeless|Supplemental Payment|Cal Grant|Scholarship|Student Aid|Golden State Stimulus|Victim Comp|Purchase of Services)\b/i;

export const CA_CATEGORY_RULES: readonly CategoryRule[] = [
  // Colleges and universities: everything their departments record.
  {
    id: "ca-higher-education-departments",
    category: "higher_education",
    when: { agency: HIGHER_ED },
    note: "Spending recorded by the University of California, CSU campuses, community colleges and other public colleges, whatever the account.",
  },
  {
    id: "ca-student-aid",
    category: "aid_to_individuals",
    when: { agency: /Student Aid Commission/i, codeRanges: [[5400000, 5499999]] },
    note: "Cal Grants and other student aid paid for students.",
  },

  // Medical care for people (Medi-Cal and other public health coverage).
  {
    id: "ca-5442000-medical-payments",
    category: "medical_care",
    when: { codes: ["5442000"] },
    note: "Medical & Health Care Payments: Medi-Cal claims and managed-care payments, almost all by Health Care Services.",
  },
  {
    id: "ca-dhcs-medical-benefits",
    category: "medical_care",
    when: {
      agency: /Hlth Care Services|Health Care Services/i,
      program: /Benefits \(Medical|Medical Care/i,
    },
    note: "Health Care Services' Medi-Cal benefits program, in any account.",
  },

  // Pensions and insurance.
  {
    id: "ca-5610210-benefits-paid",
    category: "pensions",
    when: { codes: ["5610210"] },
    note: "Benefit Paid to Participants & Beneficiaries.",
  },
  {
    id: "ca-scif-claims",
    category: "insurance_and_claims",
    when: { agency: /State Compensation Insur/i },
    note: "The State Compensation Insurance Fund, the state's workers' compensation insurer: its claims and costs.",
  },
  {
    id: "ca-staff-insurance",
    category: "insurance_and_claims",
    when: { codes: ["5150350", "5150400", "5150800", "5150820", "5150810", "5150830"] },
    note: "Staff benefits that are insurance: health, dental and vision insurance, workers' compensation and retiree health (OPEB) contributions.",
  },
  {
    id: "ca-insurance-accounts",
    category: "insurance_and_claims",
    when: {
      name: /insurance|workers'? comp|claims? (payment|paid)/i,
      codeRanges: [[5300000, 5399999]],
    },
    note: "Insurance premiums and claims among operating expenses.",
  },

  // Pay and payroll costs: counted by department and account, never by person.
  {
    id: "ca-personal-services",
    category: "agency_operations",
    when: { codeRanges: [[5100000, 5199999]] },
    note: "Salaries, wages and other staff benefits (retirement contributions, Social Security, Medicare): totals by department, never by person.",
  },

  // Debt.
  {
    id: "ca-debt-service",
    category: "debt_payments",
    when: { codeRanges: [[5420000, 5429999]] },
    note: "Debt service: principal and interest on general obligation and revenue bonds and other borrowing.",
  },

  // Transfers between state accounts and agencies.
  {
    id: "ca-expense-transfers",
    category: "transfers_within_government",
    when: { codes: ["5438000", "5436000"] },
    note: "Expense transfers and interagency pass-through disbursements: money moved between state funds and departments, mostly negative entries that undo spending recorded elsewhere.",
  },
  {
    id: "ca-expense-transfer-budget",
    category: "transfers_within_government",
    when: { program: /^Expense Transfer \|/ },
    note: "Entries under the budget reference 'Expense Transfer', in any account.",
  },
  {
    id: "ca-internal-cost-recovery",
    category: "transfers_within_government",
    when: { codeRanges: [[5700000, 5799999]] },
    note: "Internal cost recovery: charges one part of the state recovers from another (negative).",
  },
  {
    id: "ca-interdepartmental-services",
    category: "transfers_within_government",
    when: { codeRanges: [[5340200, 5340399]] },
    note: "Consulting and professional services bought from other state departments (interdepartmental), such as the Attorney General's legal work.",
  },
  {
    id: "ca-central-administrative",
    category: "transfers_within_government",
    when: { codeRanges: [[5348000, 5348999]] },
    note: "Central administrative services: the statewide cost allocation plan and pro rata charges paid to the General Fund.",
  },

  // Aid to schools, local governments and people.
  {
    id: "ca-education-child-care",
    category: "aid_to_individuals",
    when: {
      agency: /^Department of Education/i,
      program:
        /CALWORKS STAGE|ALTERNATIVE PAYMENT|CHILD CARE|GENERAL CHILD DEVELOPMENT|MIGRANT CHILD CARE/i,
    },
    note: "Child care the Department of Education pays for families (CalWORKs stages 2 and 3, alternative payment, general child care).",
  },
  {
    id: "ca-edd-benefits",
    category: "aid_to_individuals",
    when: {
      agency: /Employment Development/i,
      program: /^Local Assistance \|/,
      codes: ["5490000", "5390950", "5540000"],
    },
    note: "Employment Development Department local assistance recorded as 'Other Special Items of Expense', entries from the State Controller's systems and unallocated entries: benefit payments to workers (unemployment and disability insurance).",
  },
  {
    id: "ca-schools-grants",
    category: "aid_to_schools",
    when: { agency: SCHOOLS, codeRanges: [[5430000, 5459999]] },
    note: "Grants, subventions and apportionments from the Department of Education and other school departments to school districts, county offices of education and charter schools.",
  },
  {
    id: "ca-schools-apportionments",
    category: "aid_to_schools",
    when: { agency: SCHOOLS, program: /^Local Assistance \|/ },
    note: "School apportionments and other Local Assistance of the school departments recorded in other accounts (including entries from the State Controller's systems).",
  },
  {
    id: "ca-aid-programs",
    category: "aid_to_individuals",
    when: {
      program: AID_PROGRAMS,
      codeRanges: [
        [5340500, 5340599],
        [5390000, 5390999],
        [5430000, 5499999],
      ],
    },
    note: "Programs that pay for people: CalWORKs, SSI/SSP, In-Home Supportive Services, child care, foster care, food and energy aid, services bought for people with developmental disabilities.",
  },
  {
    id: "ca-5452000-scholarships",
    category: "aid_to_individuals",
    when: { codes: ["5452000"] },
    note: "Scholarships, grants and fellowships.",
  },
  {
    id: "ca-grants-to-governments",
    category: "aid_to_local_governments",
    when: { codes: ["5432000", "5440000", "5458000", "5434000"] },
    note: "Grants and subventions to governments, local administration and state mandates: payments to counties, cities and special districts.",
  },
  {
    id: "ca-grants-non-government",
    category: "grants_to_organizations",
    when: { codeRanges: [[5430000, 5439999]] },
    note: "Grants and subventions to non-government recipients and other grant accounts.",
  },
  {
    id: "ca-client-services",
    category: "aid_to_individuals",
    when: { codes: ["5390500"] },
    note: "Miscellaneous client services: care bought for people in state programs.",
  },

  // Construction and capital.
  {
    id: "ca-capital-construction",
    category: "construction",
    when: { codeRanges: [[5360000, 5363999]] },
    note: "Capital asset construction (design, building, land acquisition) and capital asset purchases (equipment, vehicles).",
  },
  {
    id: "ca-capital-outlay",
    category: "construction",
    when: { program: /^Capital Outlay \|/ },
    note: "Other spending under the budget reference 'Capital Outlay'.",
  },

  // Professional services and IT.
  {
    id: "ca-consulting-external",
    category: "contractors_and_it",
    when: { codeRanges: [[5340400, 5340999]] },
    note: "External consulting and professional services: legal, engineering, health and medical, IT and other contracts.",
  },
  {
    id: "ca-consulting-other",
    category: "contractors_and_it",
    when: { codeRanges: [[5340000, 5340199]] },
    note: "Consulting and professional services, other.",
  },
  {
    id: "ca-information-technology",
    category: "contractors_and_it",
    when: { codeRanges: [[5344000, 5347999]] },
    note: "Information technology and consolidated data centers.",
  },

  // Settlements, refunds and money held for others.
  {
    id: "ca-attorney-payments",
    category: "other",
    when: { codeRanges: [[5410000, 5419999]] },
    note: "Payments to attorneys without services provided (settlements paid through attorneys).",
  },
  {
    id: "ca-deductions-trust",
    category: "other",
    when: { codeRanges: [[5600000, 5699999]] },
    note: "Deductions (trust, agency, fee): money the state holds for others and pays out, such as child support collections passed to families and deposits returned.",
  },
  {
    id: "ca-unappropriated",
    category: "other",
    when: { codeRanges: [[5900000, 5999999]] },
    note: "Unappropriated expenses: refunds to reverted appropriations and similar entries.",
  },
  {
    id: "ca-trial-courts",
    category: "agency_operations",
    when: { agency: /^Judicial Branch/i, codes: ["5490000"] },
    note: "The Judicial Branch's support for the trial courts' operations, which the courts spend from their own books.",
  },
  {
    id: "ca-other-special-items",
    category: "other",
    when: { codeRanges: [[5400000, 5499999]] },
    note: "Other special items of expense not placed above (for example the trial courts' support and recycling payments).",
  },
  {
    id: "ca-adjustments",
    category: "other",
    when: {
      codeRanges: [
        [5500000, 5599999],
        [5800000, 5899999],
      ],
    },
    note: "Unclassified expenses, special adjustments and prior-year appropriation adjustments.",
  },
  {
    id: "ca-unclassified",
    category: "other",
    when: { name: /unclassified|unspecified|prior year adj/i },
    note: "Other unclassified, unspecified and prior-year adjustment entries.",
  },

  // Running agencies.
  {
    id: "ca-operating-expense",
    category: "agency_operations",
    when: { codeRanges: [[5300000, 5399999]] },
    note: "Operating expense and equipment: supplies, rent, utilities, travel, training, communications, vehicles, departmental services and other items.",
  },
];
