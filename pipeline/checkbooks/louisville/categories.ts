// Louisville Metro's expenditure categories mapped onto the shared "what they bought" categories.
// The tables have no account numbers: each line carries a broad category and a spend category by
// name. FY2015-FY2017 (Category, Sub_Category) and FY2018-FY2022 (expenditure_category,
// spend_category) use the former financial system's names ("Contractual Services" / "Road
// Construction/ Repair Services"); from FY2023 the new system leaves the broad category empty on
// almost every line and names only the spend category ("Paving Expense"), with the budget type
// (expenditure_type: "Operating" or "Capital"). About 1,060 pairs in FY2015-FY2026. Rules match the
// spend category's name, so the same purchase maps the same way in both systems; they were checked
// by hand against each large category's paying agencies and payees (run.ts --rules prints dollars
// by rule and pair).
//
// Each row passed to the rules: code (the broad category, or the budget type when the line has
// none), name (the spend category, as published), agency (the readable agency), program (the
// budget type, then a tab, then the payee's name as recorded: used only to match the patterns
// below, never published) and payeeType ("person", "government", "organization" or "unknown",
// from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;
/** The budget type (Capital), at the start of `program`. */
const CAPITAL = /^(Metro Government )?Capital\t/;
const SCHOOLS = /\tJEFFERSON COUNTY (PUBLIC SCHOOLS|BOARD OF EDUCATION)\b|\tSCHOOL DIST/i;
const COLLEGES =
  /\tUNIVERSITY OF (LOUISVILLE|KENTUCKY)\b|\tJEFFERSON COMMUNITY (AND|&) TECHNICAL COLLEGE\b|\tKENTUCKY STATE UNIVERSITY\b/i;

/** Spend categories that pay outside bodies to run programs (grant-like): split by payee. */
const GRANT_LIKE =
  /external agency|^grant (payments to contractors|support services|matching|administration)|^prevention external|discretionary\/contingency grant|small business grants|mini grants|^lmg supportive services|^emergency shelter|^rapid rehousing|kw pmts|kyworks foundation|^incentive|rebate|^voucher(\/| or )refund/i;

function grantSplit(): CategoryRule[] {
  const when = { name: GRANT_LIKE };
  const what =
    "Grant-like spend categories (external agency contracts, prevention and supportive services, economic development incentives)";
  return [
    {
      id: "lou-grants-people",
      category: "aid_to_individuals",
      when: { ...when, payeeType: PERSON },
      note: `${what} paid to people`,
    },
    {
      id: "lou-grants-schools",
      category: "aid_to_schools",
      when: { ...when, program: SCHOOLS },
      note: `${what} paid to Jefferson County Public Schools`,
    },
    {
      id: "lou-grants-colleges",
      category: "higher_education",
      when: { ...when, program: COLLEGES },
      note: `${what} paid to public universities and colleges`,
    },
    {
      id: "lou-grants-governments",
      category: "aid_to_local_governments",
      when: { ...when, payeeType: GOVERNMENT },
      note: `${what} paid to public bodies (the County Clerk, authorities, the State and others)`,
    },
    {
      id: "lou-grants-organizations",
      category: "grants_to_organizations",
      when,
      note: `${what} paid to nonprofits and other organizations`,
    },
  ];
}

export const LOU_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "lou-pensions",
    category: "pensions",
    when: { name: /retire|pension/i },
    note: "Employer retirement contributions (small amounts; pension contributions are normally paid through payroll)",
  },
  {
    id: "lou-insurance",
    category: "insurance_and_claims",
    when: { name: /insurance|claims|workers comp|^health admin/i },
    note: "Health plan administration fees, property, liability and other insurance, workers' compensation premium tax, prescription and auto claims",
  },
  {
    id: "lou-pay",
    category: "agency_operations",
    when: {
      name: /^salar|wages|additional pay|retroactive pay|sick leave purchase|permanent part-time employees|tuition reimbursement|certification reimbursement/i,
    },
    note: "Pay-like lines (few: payroll is paid outside these tables); payments to people are counted only as payments to individuals",
  },
  {
    id: "lou-debt",
    category: "debt_payments",
    when: { name: /bond principal|interest|debt service/i },
    note: "Bond principal and transfers to debt service (rare in these tables)",
  },
  {
    id: "lou-loans",
    category: "debt_payments",
    when: { name: /\bloans?\b/i },
    note: "Loans made: forgivable and non-forgivable housing and development loans, long-term loans",
  },
  {
    id: "lou-lease-purchase",
    category: "debt_payments",
    when: { name: /lease\/purchase/i },
    note: "Lease-purchase payments (financing of buildings and equipment)",
  },
  {
    id: "lou-housing-trust-fund",
    category: "grants_to_organizations",
    when: { program: /\tLOUISVILLE (METRO )?AFFORDABLE HOUSING TRUST FUND/i },
    note: "Payments to the Louisville Affordable Housing Trust Fund, recorded under several spend categories (Miscellaneous Services among them)",
  },
  {
    id: "lou-aid-to-individuals",
    category: "aid_to_individuals",
    when: {
      name: /^prevention$|rental assistance|utility assistance|^grant (utility|community|other|emergency relief|rent subsidy|tbra|strmu|transportation|educational|health)|motel vouchers|emergency vouchers|tenant rent|landlord rent|stipend|workaid|jobs training assistance|supportive care goods/i,
    },
    note: 'Eviction prevention ("Prevention": payments to landlords, FY2015-FY2022), rent, utility, emergency, transportation and training assistance paid for people (often to their landlords or utilities), stipends and prisoners\' work allowances',
  },
  ...grantSplit(),
  {
    id: "lou-taxes",
    category: "other",
    when: { name: /taxes/i },
    note: "Taxes remitted to the State (EMS taxes)",
  },
  {
    id: "lou-refunds",
    category: "other",
    when: { name: /refund|court fees and costs/i },
    note: "Refunds of receipts, donations and sponsorships, and court fees and costs",
  },
  {
    id: "lou-transfers",
    category: "transfers_within_government",
    when: { name: /inter-?department|inter-?agency|replacement fund charge|transfer/i },
    note: "Charges between Metro departments and funds (small amounts)",
  },
  {
    id: "lou-transfer-codes",
    category: "transfers_within_government",
    when: { codes: ["Interdepartment Charges", "Interagency Charges"] },
    note: "Other lines of the former system's interdepartment and interagency charge categories (small amounts)",
  },
  {
    id: "lou-personnel-codes",
    category: "agency_operations",
    when: { codes: ["Personnel Services"] },
    note: "Other lines of the former system's Personnel Services category (seasonal staff, board members' per diem; small amounts)",
  },
  {
    id: "lou-construction",
    category: "construction",
    when: {
      name: /construction|paving|road|bridge|sidewalk|demolition|renovat|rehab|roofing|infrastructure|\bland\b|right of way|guardrail|building acquisition|buildings and garages|lighting improvements|utility relocation|striping|asbestos|project expenditure|land improvements|energy management system|exterior repairs|flooring|glacier run/i,
    },
    note: "Construction, paving, repair of roads, bridges, sidewalks and buildings, demolition, land and right of way",
  },
  {
    id: "lou-capital-contractors",
    category: "construction",
    when: { name: /payments to contractors/i, program: CAPITAL },
    note: "Payments to contractors from the capital budget (library, zoo, parks and building projects)",
  },
  {
    id: "lou-vehicles",
    category: "construction",
    when: { name: /vehicles|trucks|ambulances|apparatus|^cars\b|mid-year vehicle/i },
    note: "Vehicles and capital equipment bought",
  },
  {
    id: "lou-capital-equipment",
    category: "construction",
    when: { codes: ["Equipment/Capital Outlay"] },
    note: "Equipment and capital outlay (computers, radios, police and fire equipment, furniture) in the former system's broad category",
  },
  {
    id: "lou-utilities",
    category: "agency_operations",
    when: {
      name: /utility services|electric|telephone|cellular|air cards|data communication|water|sewer|streetlight|traffic signals utility|gas\b/i,
    },
    note: "Gas, electric, streetlight, water and telephone services",
  },
  {
    id: "lou-services",
    category: "contractors_and_it",
    when: {
      name: /professional|consult|engineering|architect|software|computer (technical|software)|cloud|database|technical|temporary|security (services|system|monitor)|legal services|medical services|physician|nursing|mental health|laboratory|veterinarian|language services|family planning|cancer screening|appraisal|relations|advertising|food services|custodial services|cleaning and custodial|mowing|landscaping services|grounds maintenance services|tree removal|landfill|sanitation services|waste|recycling|hazardous|environmental services|contr non prof|non professional service|miscellaneous services|service contract|probation services|day reporting|home incarceration|ematerial|subscriptions|payments to contractors/i,
    },
    note: "Professional, technical and IT services, consultants, contracted medical care for people in jail and youth detention, temporary staff, security, waste collection and landfill, operating-budget payments to contractors, and other contracted services",
  },
  {
    id: "lou-operations",
    category: "agency_operations",
    when: { codes: ["Supplies", "Direct Reimbursements", "Utility Services", "Other Expenses"] },
    note: "Supplies, fleet fuel and parts, utilities and other running costs in the former system's broad categories",
  },
  {
    id: "lou-travel",
    category: "agency_operations",
    when: { codes: ["Travel Expense", "Local Travel Expense", "Non Travel Expense"] },
    note: "Travel and training",
  },
  {
    id: "lou-contractual-other",
    category: "agency_operations",
    when: {
      codes: ["Contractual Services"],
      name: /rent|lease|rental|repair|maintenance|mail|shipping|printing|dues|training|fees|uniform|elevator|hvac|plumbing|fire suppression|towing|wrecker|storage|moving|permits?|inspection|electrical/i,
    },
    note: "Rent, leases, repairs and maintenance, mail, printing, dues, training and fees in the former system's Contractual Services",
  },
  {
    id: "lou-contractual-services",
    category: "contractors_and_it",
    when: { codes: ["Contractual Services"] },
    note: "Other contracted services in the former system's Contractual Services",
  },
  {
    id: "lou-capital-other",
    category: "construction",
    when: { program: CAPITAL },
    note: "Other capital-budget lines of the new system (spend categories not matched above)",
  },
  {
    id: "lou-operating-other",
    category: "agency_operations",
    when: { codes: ["Operating"] },
    note: "Other operating-budget lines of the new system: supplies, fuel, parts, rent, repairs, dues, fees, equipment and similar running costs",
  },
];
