// Massachusetts' object codes (MMARS objects, "(R10) MEDICAID", grouped in object classes such as
// "(RR) BENEFIT PROGRAMS") mapped onto the shared "what they bought" categories. First match wins.
// Each row is matched with `name` = "<object class> <object>", e.g.
// "(RR) BENEFIT PROGRAMS (R10) MEDICAID", so a rule can name a whole class (/^\(EE\)/) and the
// class rules at the end catch codes that appear only in some years. Aid objects (class PP) say
// little on their own ("GRANTS TO PUBLIC ENTITIES"), so for them the department and the
// appropriation (`program`) decide, as Connecticut's grant accounts are split by program.
import type { CategoryRule, CodedRow } from "../lib/category-map.ts";
import { splitCoded } from "./config.ts";

export interface MaCodedInput {
  agency: string;
  program: string;
  objectClass: string;
  objectLabel: string;
}

/** The row a rule sees, and the state's own code and name kept beside the shared category. */
export function maCodedRow(r: MaCodedInput): { row: CodedRow; code: string; name: string } {
  const { code, name } = splitCoded(r.objectLabel);
  return {
    row: {
      code,
      name: `${r.objectClass.trim()} ${r.objectLabel.trim()}`,
      agency: r.agency,
      program: r.program,
      payeeType: "",
    },
    code,
    name,
  };
}

const cls = (c: string) => new RegExp(`^\\(${c}\\)`);

const AID_OBJECTS = ["P01", "P02", "P04", "P05", "P06"];
const SCHOOL_PROGRAMS =
  /SCHOOL|CHARTER|CHAPTER 70|SPECIAL EDUC|TITLE I\b|EDUCATION REFORM|PUPIL|STUDENT TRANSPORT/i;

export const MA_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "ma-campus-accounts",
    category: "higher_education",
    when: { name: /CASH WITH CAMPUS/ },
    note: "Spending by the University of Massachusetts, the state universities and the community colleges from their own campus accounts, recorded as summary trust payments ('Cash with campus', objects ending in 87)",
  },
  {
    id: "ma-campus-accounts-unlabeled",
    category: "higher_education",
    when: { codes: ["A87", "B87", "C87", "D87"] },
    note: "Campus account lines whose object class CTHRU leaves unassigned",
  },
  {
    id: "ma-operating-transfers",
    category: "transfers_within_government",
    when: { name: /OPERATING TRANSFER/ },
    note: "Money moved to another state department or fund, which spends it again",
  },
  {
    id: "ma-chargebacks",
    category: "transfers_within_government",
    when: {
      codes: ["D09", "E04", "E05", "E07", "E16", "E18", "E20", "E56", "EE9", "F23", "U04"],
    },
    note: "Chargebacks and cost recoupments paid to other state departments (fringe benefits, indirect costs, postage, telephone, vehicles, printing, IT, central services, building maintenance)",
  },
  {
    id: "ma-pension-benefits",
    category: "pensions",
    when: { codes: ["D01", "D04", "D05"] },
    note: "Retirement allowances paid to retired teachers and state employees, as monthly summary lines",
  },
  {
    id: "ma-employee-insurance",
    category: "insurance_and_claims",
    when: {
      codes: [
        "D06",
        "D08",
        "D10",
        "D12",
        "D14",
        "D15",
        "D19",
        "D20",
        "D21",
        "D23",
        "D24",
        "N79",
        "T17",
      ],
    },
    note: "Group Insurance Commission health and life insurance, workers' compensation, unemployment insurance premiums, Medicare tax, surety",
  },
  {
    id: "ma-pension-insurance-other",
    category: "insurance_and_claims",
    when: { name: cls("DD") },
  },
  {
    id: "ma-settlements",
    category: "other",
    when: { codes: ["A11", "E24", "E50", "E51", "E52", "E53"] },
    note: "Settlements and judgments, donations and memorials",
  },
  {
    id: "ma-contracted-services",
    category: "contractors_and_it",
    when: {
      codes: ["C21", "C22", "C23", "C24", "C25", "C26", "C27", "C28", "C29", "C30", "C31", "C32"],
    },
    note: "Contracted professional services paid as special employees",
  },
  {
    id: "ma-employee-pay",
    category: "agency_operations",
    when: { name: /^\((AA|BB|CC|99)\)/ },
    note: "Payroll (recorded as department summary lines, never by person), payroll rejects, travel and training, contracted and seasonal employees",
  },
  {
    id: "ma-debt-service",
    category: "debt_payments",
    when: { name: cls("SS") },
    note: "Bond principal and interest, refunding escrow payments and other debt service",
  },
  {
    id: "ma-loans",
    category: "debt_payments",
    when: { codes: ["T01", "T02"] },
    note: "Loans made",
  },
  {
    id: "ma-higher-education-payments",
    category: "higher_education",
    when: { codes: ["T18", "TT9"] },
    note: "Assessments to the college building authorities and federal program money for higher education",
  },
  {
    id: "ma-medicaid",
    category: "medical_care",
    when: { codes: ["R10", "R22", "M2M", "MM1"] },
    note: "MassHealth (Medicaid) payments to managed-care plans, hospitals and providers; health insurance programs; medical services bought from individual providers",
  },
  {
    id: "ma-unemployment-benefits",
    category: "aid_to_individuals",
    when: { codes: ["R17"] },
    note: "Unemployment benefits, recorded as summary trust payments from the unemployment trust fund",
  },
  {
    id: "ma-public-counsel",
    category: "contractors_and_it",
    when: { codes: ["R24"] },
    note: "Private attorneys paid to represent people who cannot afford counsel",
  },
  {
    id: "ma-subrecipient-grants",
    category: "grants_to_organizations",
    when: { codes: ["H78", "M78", "R14"] },
    note: "Federal grant money passed on to sub-recipients",
  },
  {
    id: "ma-benefits-for-people",
    category: "aid_to_individuals",
    when: { name: cls("RR") },
    note: "Cash and emergency assistance, child support, scholarships and student aid, veterans' benefits, nutrition",
  },
  {
    id: "ma-client-services",
    category: "aid_to_individuals",
    when: { name: cls("MM"), codes: ["M01", "M03", "M04", "M07", "M3M", "MM3"] },
    note: "Human and social services bought for clients: residential and day programs, home care for elders, child care, mental health and addiction services",
  },
  {
    id: "ma-program-contracts",
    category: "contractors_and_it",
    when: { name: cls("MM") },
    note: "Cooperative and other program service contracts",
  },
  {
    id: "ma-school-aid",
    category: "aid_to_schools",
    when: { codes: AID_OBJECTS, agency: /ELEMENTARY & SECONDARY/ },
  },
  {
    id: "ma-school-aid-programs",
    category: "aid_to_schools",
    when: { codes: AID_OBJECTS, program: SCHOOL_PROGRAMS },
    note: "Chapter 70 school aid and charter school payments distributed on the cherry sheet, school construction grants through the School Building Authority",
  },
  {
    id: "ma-health-coverage-aid",
    category: "medical_care",
    when: { codes: AID_OBJECTS, program: /COMMONWEALTH CARE|HEALTH SAFETY NET|CONNECTOR/i },
    note: "State money for the Health Connector's subsidized coverage",
  },
  {
    id: "ma-rental-assistance",
    category: "aid_to_individuals",
    when: { codes: ["P02"], program: /RENTAL|VOUCHER/i },
  },
  {
    id: "ma-local-aid",
    category: "aid_to_local_governments",
    when: { codes: AID_OBJECTS },
    note: "Local aid on the cherry sheet, local option taxes passed to cities and towns, grants to public entities, and assistance to state authorities and transit districts such as the MBTA, which keep their own books",
  },
  {
    id: "ma-grants-to-organizations",
    category: "grants_to_organizations",
    when: { codes: ["PP1"] },
    note: "Grants to non-public entities",
  },
  {
    id: "ma-other-aid",
    category: "aid_to_local_governments",
    when: { name: cls("PP") },
  },
  {
    id: "ma-contingent-fees",
    category: "contractors_and_it",
    when: { codes: ["T09", "T19"] },
    note: "Contingent-fee contracts for revenue maximization and cost savings",
  },
  {
    id: "ma-dues",
    category: "agency_operations",
    when: { codes: ["T16"] },
  },
  {
    id: "ma-special-payments",
    category: "other",
    when: { name: cls("TT") },
    note: "Lottery prizes and annuities, refunds, unclaimed property, inmate funds, escrow and interstate compact payments",
  },
  {
    id: "ma-facility-maintenance",
    category: "agency_operations",
    when: {
      codes: [
        "N50",
        "N51",
        "N52",
        "N60",
        "N61",
        "N62",
        "N63",
        "N64",
        "N70",
        "N71",
        "N72",
        "N73",
        "N74",
        "N80",
      ],
    },
    note: "Facility and grounds maintenance, cleaning, waste removal, snow and ice",
  },
  {
    id: "ma-capital",
    category: "construction",
    when: { name: /^\((NN|KK)\)/ },
    note: "Highway, bridge and building construction, design and engineering of capital projects, land, and equipment purchases",
  },
  {
    id: "ma-client-wages",
    category: "aid_to_individuals",
    when: { codes: ["J22"] },
  },
  { id: "ma-jury-fees", category: "other", when: { codes: ["J24"] } },
  {
    id: "ma-telecommunications",
    category: "agency_operations",
    when: { codes: ["U01", "U02"] },
  },
  {
    id: "ma-professional-and-it",
    category: "contractors_and_it",
    when: { name: /^\((HH|JJ|UU)\)/ },
    note: "Consultants, operational services, IT contracts, licenses, staff augmentation and equipment",
  },
  {
    id: "ma-operations",
    category: "agency_operations",
    when: { name: /^\((EE|FF|GG|LL)\)/ },
    note: "Supplies, printing, postage, fees, food, drugs, space rental, energy, equipment leases and repairs",
  },
  {
    id: "ma-no-object",
    category: "other",
    when: { codes: ["UNASSIGNED"] },
    note: "Lines CTHRU records with no object class or object",
  },
];
