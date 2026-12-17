// Vermont's VISION expense accounts ("acctno", "account") mapped onto the shared "what they
// bought" categories. First match wins. The accounts are specific for most purchases (604250
// "Medical Services Grants" is Medicaid paid through the fiscal agent; 550020 "Grants to School
// Districts"), but a few mix recipients: "Other Grants", "Grants", the scholarship and award
// accounts, and "Agency Fund Payments" (payroll deductions passed on, and money held for others).
// Those are summed by payee too (VT_PAYEE_ACCOUNTS), and the payee's kind, read from its name,
// decides the category: a school, a town, a college, a retirement system, a state account, a
// person or an organization. The dataset records no payee type.
import type { CategoryRule } from "../lib/category-map.ts";
import { nameKey } from "../../../shared/names.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";
import {
  PUBLIC_BODY_TYPE,
  VISION_PERSON_TYPE,
  VT_PAYEE_ACCOUNTS,
  visionPersonForm,
} from "./config.ts";

const SCHOOL =
  /\b(SCHOOL|SCHOOLS|SUPERVISORY UNION|UNIFIED UNION|MODIFIED UNIFIED|UNION HIGH|UNION ELEMENTARY|UNION MIDDLE|UNIFIED SCHOOL|USD|UUSD|UHS|U H S|SU|ESSEX WESTFORD EDUCATIONAL|ESSEX COMMUNITY EDUCATIONAL|TECHNICAL CENTER|CAREER CENTER)\b/;
const NOT_SCHOOL = /\b(INC|LLC|CORP|CORPORATION|FOUNDATION|ASSOCIATION|ACADEMY INC)\b/;
const COLLEGE =
  /\b(UNIVERSITY OF VERMONT|VERMONT STATE COLLEGES|VERMONT STATE UNIVERSITY|COMMUNITY COLLEGE OF VERMONT|VERMONT TECHNICAL COLLEGE|CASTLETON (STATE COLLEGE|UNIVERSITY)|NORTHERN VERMONT UNIVERSITY|LYNDON STATE COLLEGE|JOHNSON STATE COLLEGE|VERMONT STUDENT ASSISTANCE|NORWICH UNIVERSITY|MIDDLEBURY COLLEGE|SAINT MICHAEL S COLLEGE|CHAMPLAIN COLLEGE|BENNINGTON COLLEGE|UVM)\b/;
const NOT_COLLEGE = /\b(MEDICAL CENTER|HEALTH NETWORK|MEDICAL GROUP|HOSPITAL)\b/;
const RETIREMENT =
  /^(VERMONT STATE (EMPLOYEES|TEACHERS) RETIREMENT|VERMONT MUNICIPAL EMPLOYEES RETIREMENT|STATE RETIREMENT DEFINED CONTRIBUTION|VERMONT DEFINED CONTRIBUTION PLAN)/;
/** The state's own accounts and departments, paid as payees. */
const STATE_UNIT =
  /^(VERMONT STATE TREASURER|STATE TREASURER|VERMONT STATE TAX DEPT|TAX DEPARTMENT|VERMONT STATE (DEPT|DEPARTMENT) OF|VERMONT DEPARTMENT OF|STATE OF VERMONT|AHS |PATH |AGENCY OF |BUILDINGS AND GENERAL|VISION |EMPLOYEE BENEFITS AND WELLNESS|AOA |INFORMATION AND INNOVATION|CHILD SUPPORT |VERMONT HOUSING AND CONSERVATION BOARD|VERMONT AGENCY OF|DEPARTMENT OF)/;
const FEDERAL =
  /^(UNITED STATES TREASURY|US TREASURY|INTERNAL REVENUE SERVICE|SOCIAL SECURITY ADMINISTRATION|CENTERS FOR MEDICARE)/;
const PUBLIC_BODY = /\b(COMMUNICATIONS UNION|CUD|FIRE DISTRICT|WATER DISTRICT)\b/;

/** The kind of payee for a grant or agency fund row, read from its name. */
export function vtPayeeType(payee: string): string {
  const name = payee.replace(/\s+/g, " ").trim();
  const key = nameKey(name);
  if (key === "") return "withheld";
  if (RETIREMENT.test(key)) return "state_retirement";
  if (STATE_UNIT.test(key)) return "state";
  if (FEDERAL.test(key)) return "federal";
  if (visionPersonForm(name)) return "person";
  const verdict = classifyName(name);
  if (verdict.kind === "person") return "person";
  if (COLLEGE.test(key) && !NOT_COLLEGE.test(key)) return "college";
  if (SCHOOL.test(key) && !NOT_SCHOOL.test(key)) return "school";
  if (PUBLIC_BODY.test(key) || looksGovernmental(name)) return "government";
  return verdict.kind;
}

/**
 * The type recorded with a payee for the privacy rules: VISION's person form marks a person; a
 * name that reads as a school, town, state account, retirement system or federal agency marks a
 * public body (listed with kind "government").
 */
export function vtPayeeStateType(name: string): string | null {
  if (visionPersonForm(name)) return VISION_PERSON_TYPE;
  const kind = vtPayeeType(name);
  return ["school", "state", "state_retirement", "federal", "government"].includes(kind)
    ? PUBLIC_BODY_TYPE
    : null;
}

const PAYEE_ACCOUNTS = [...VT_PAYEE_ACCOUNTS];
const AGENCY_FUND = ["551400", "551410", "551420"];
const GRANT_ACCOUNTS = PAYEE_ACCOUNTS.filter((c) => !AGENCY_FUND.includes(c));

/** Child care, foster care and benefit programs that pay for people (or to providers for them). */
const INDIVIDUAL_PROGRAMS =
  /Child Care Subsidy|Child Care Transportation|Child Care Incapacity|Extraordinary Financial Relief|Sub ?Care|SubCare|PRTF|Foster|Adoption|AABD|SNAP|EBT|Food Stamp|Fuel|Heating|WIC|Rental Assist|ERAP|Emerg(ency)? Rental|Housing Stability|Emergency Housing|Transitional Housing|Temp Housing|Perm Housing|Groceries|Advance Account|Child Support|Reach Up|RU-|Respite|Homeless|Dental|Woodside|Regular Grants|Support Services|ASP employees|Burial|General Assistance|Essential Person|Refugee/i;
/** Child care programs paid to providers and organizations rather than for one family. */
const CHILD_CARE_ORGS =
  /Quality|Referral|Resource|Eligibility|Readiness|Capacity|Stabiliz|Workforce|Restart|SAG Award|Building Bright|Alliance|CCDF/i;

export const VT_CATEGORY_RULES: readonly CategoryRule[] = [
  // Agency fund payments: payroll deductions and employer payroll taxes passed on, and money the
  // state holds for others.
  {
    id: "vt-retirement-contributions",
    category: "pensions",
    when: { codes: AGENCY_FUND, payeeType: /^state_retirement$/ },
    note: "Employee and employer retirement contributions sent to the state's retirement systems",
  },
  {
    id: "vt-agency-fund-to-state",
    category: "transfers_within_government",
    when: { codes: AGENCY_FUND, payeeType: /^state$/ },
    note: "State income tax withheld from pay and other deductions sent to the Department of Taxes or another state account",
  },
  {
    id: "vt-payroll-withholdings",
    category: "agency_operations",
    when: {
      codes: AGENCY_FUND,
      program:
        /Withh|W-H|Union Dues|Deferred|Defined Contribution|Credit Union|Child Care Contribution|Soc Security|Flexible|Dependent Care|Insurance|Life|Savings|Bond/i,
    },
    note: "Payroll taxes, income tax withheld, deferred compensation, union dues and credit union deductions sent on for employees; part of the cost of pay",
  },
  {
    id: "vt-federal-tax-account",
    category: "agency_operations",
    when: { codes: ["551410", "551430", "551440", "551460"] },
    note: "Federal tax withheld from pay, credit union, health and life deductions",
  },
  {
    id: "vt-agency-fund-other",
    category: "other",
    when: { codes: AGENCY_FUND },
    note: "Money the state holds for others and pays out: refunds of unidentified receipts, court pass-throughs, deposits",
  },

  // Grants and awards that mix recipients: split by who was paid.
  {
    id: "vt-grants-rental-assistance",
    category: "aid_to_individuals",
    when: {
      codes: GRANT_ACCOUNTS,
      program: /Emergency Rental|Homeowner Assist|Rental Assist/i,
    },
    note: "Emergency rental and homeowner assistance, paid through housing agencies for households",
  },
  {
    id: "vt-grants-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^(person|withheld)$/ },
  },
  {
    id: "vt-grants-schools",
    category: "aid_to_schools",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^school$/ },
  },
  {
    id: "vt-grants-colleges",
    category: "higher_education",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^college$/ },
    note: "Appropriations and grants to the University of Vermont, the Vermont State Colleges and University, other colleges, and the Vermont Student Assistance Corporation (student aid)",
  },
  {
    id: "vt-grants-retirement",
    category: "pensions",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^state_retirement$/ },
    note: "The state's contributions to the Vermont State Teachers' Retirement System and other retirement systems",
  },
  {
    id: "vt-grants-state",
    category: "transfers_within_government",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^state$/ },
    note: "Grants paid to the State Treasurer and other state accounts, which spend them again",
  },
  {
    id: "vt-grants-federal",
    category: "other",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^federal$/ },
    note: "Grant money paid to federal agencies (returns of federal funds)",
  },
  {
    id: "vt-grants-local-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^government$/ },
  },
  {
    id: "vt-grants-medicaid",
    category: "medical_care",
    when: { codes: GRANT_ACCOUNTS, program: /Global Commitment/i },
    note: "Grants from the Global Commitment Fund, Vermont's Medicaid waiver fund, to mental health and developmental services agencies",
  },
  {
    id: "vt-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: GRANT_ACCOUNTS },
  },

  // Medical care.
  {
    id: "vt-medicaid",
    category: "medical_care",
    when: {
      codes: ["604250", "607260", "608575", "550040", "550050", "550055", "605040", "604990"],
    },
    note: "Medicaid paid through the fiscal agent (Gainwell; earlier EDS, HP Enterprise Services and DXC), payments to the Centers for Medicare & Medicaid Services, the long-term care waiver, mental health bundles",
  },
  {
    id: "vt-mental-health-dd-programs",
    category: "medical_care",
    when: { codeRanges: [[607000, 607999]], name: /^(?!.*Homeless)/ },
    note: "Mental health and developmental services programs of the Departments of Mental Health and Disabilities, Aging and Independent Living, mostly Medicaid",
  },
  {
    id: "vt-medical-programs",
    category: "medical_care",
    when: {
      codeRanges: [[600000, 610999]],
      name: /Medical Program|Physical Therapy|Treatment|Opiate|Substance Abuse Recovery|Substance Abuse Intervention|Immunization/i,
    },
    note: "Substance use treatment, vaccines bought for the immunization program, medical programs for individuals",
  },
  {
    id: "vt-child-care-organizations",
    category: "grants_to_organizations",
    when: { codeRanges: [[603000, 603999]], name: CHILD_CARE_ORGS },
  },
  {
    id: "vt-aid-to-individuals",
    category: "aid_to_individuals",
    when: { codeRanges: [[600000, 610999]], name: INDIVIDUAL_PROGRAMS },
    note: "Child care subsidies, foster and residential care, AABD and Reach Up cash, SNAP cash-out, fuel and housing assistance, child support passed on to families",
  },
  {
    id: "vt-program-grants",
    category: "grants_to_organizations",
    when: { codeRanges: [[600000, 610999]] },
    note: "Program grants of the Agency of Human Services and others, mostly to community agencies and nonprofits",
  },

  // Schools, local governments, debt.
  {
    id: "vt-school-districts",
    category: "aid_to_schools",
    when: { codes: ["550020"] },
    note: "Grants to School Districts: education payments and other aid from the Education Fund",
  },
  {
    id: "vt-municipalities",
    category: "aid_to_local_governments",
    when: { codes: ["550000", "523885"] },
    note: "Grants to municipalities, and the local option taxes the state collects and pays to towns",
  },
  {
    id: "vt-property-tax-credits",
    category: "aid_to_individuals",
    when: { codes: ["523860"] },
    note: "Property tax credits for homeowners, paid to towns, which apply them to homeowners' bills",
  },
  {
    id: "vt-loans",
    category: "debt_payments",
    when: { codes: ["550240"] },
    note: "Loans made",
  },
  {
    id: "vt-debt-service",
    category: "debt_payments",
    when: { codes: ["551000", "551100", "551200", "551210", "551300", "551320", "551060"] },
    note: "Bond principal and interest, issuance costs, lease interest",
  },

  // Insurance and employee benefits.
  {
    id: "vt-insurance-and-claims",
    category: "insurance_and_claims",
    when: {
      codeRanges: [
        [501000, 501999],
        [505000, 505999],
        [526000, 526999],
        [516000, 516099],
      ],
    },
    note: "Employee and retiree health plans (claims, drug claims, premiums), workers' compensation, unemployment compensation, liability insurance",
  },
  {
    id: "vt-cost-of-insurance",
    category: "insurance_and_claims",
    when: { codes: ["525180"] },
  },

  // Charges between state units.
  {
    id: "vt-internal-service-charges",
    category: "transfers_within_government",
    when: {
      codes: ["515010", "519006", "519010", "517205", "517005", "517055", "523620", "523820"],
    },
    note: "Charges paid to other state units: space fees to Buildings and General Services, human resources services, statewide audit and accounting system charges",
  },
  {
    id: "vt-it-service-charges",
    category: "transfers_within_government",
    when: { codeRanges: [[516660, 516699]] },
    note: "Charges paid to the Agency of Digital Services and for VISION",
  },
  {
    id: "vt-transfers-out",
    category: "transfers_within_government",
    when: { codeRanges: [[720000, 720999]] },
    note: "Transfers out to other funds and to component units (Vermont Housing and Conservation Board)",
  },

  // Capital.
  {
    id: "vt-capital",
    category: "construction",
    when: { codes: ["522100", "522150"] },
    note: "Land, buildings and improvements",
  },
  {
    id: "vt-infrastructure",
    category: "construction",
    when: { codeRanges: [[522800, 522999]], name: /^(?!Computer Equipment)/ },
    note: "Buildings and infrastructure (highways, bridges, railroads, airports, fiber)",
  },

  // Services.
  {
    id: "vt-contracts",
    category: "contractors_and_it",
    when: { codeRanges: [[507000, 507999]] },
    note: "Contractual and third-party services: engineering, IT, legal and assigned counsel, health care for people in custody, consultants",
  },
  {
    id: "vt-cloud-services",
    category: "contractors_and_it",
    when: { codes: ["519081", "519085", "519150"] },
    note: "Infrastructure and software as a service; environmental site work",
  },

  // Settlements, refunds and the like.
  {
    id: "vt-other-payments",
    category: "other",
    when: {
      codes: [
        "524020",
        "523840",
        "551055",
        "551500",
        "551065",
        "551020",
        "551030",
        "551040",
        "551050",
        "551090",
      ],
    },
    note: "Abandoned property claims, small claims, Universal Service Fund pay-outs, deposit refunds, penalties",
  },
  {
    id: "vt-incentives-and-restitution",
    category: "other",
    when: { codes: ["550270", "550276", "550280", "550400"] },
    note: "Court incentives, school vaccine and wellness incentives, restitution to individuals (small accounts with mixed recipients)",
  },
  {
    id: "vt-assisted-living",
    category: "aid_to_individuals",
    when: { codes: ["550025"] },
    note: "Supervised and assisted living paid for people",
  },
  {
    id: "vt-energy-incentives",
    category: "grants_to_organizations",
    when: { codes: ["523830"] },
  },

  // Pay outside payroll, and running agencies.
  {
    id: "vt-personal-services",
    category: "agency_operations",
    when: {
      codeRanges: [
        [500000, 500999],
        [502000, 504999],
        [506000, 506999],
      ],
    },
    note: "Pay and per diems outside the payroll system, sheriffs, transcripts, tuition; any payment to a person is only counted among individuals",
  },
  {
    id: "vt-operations",
    category: "agency_operations",
    when: { codeRanges: [[510000, 525999]] },
    note: "Rent, utilities, repairs, supplies, equipment, vehicles, telecommunications, postage, fees and the costs of the state's own service funds",
  },
];
