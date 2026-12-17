// Austin's objects (obj_cd, obj_nm) mapped onto the shared "what they bought" categories. The City's
// object categories: 152 Contractuals (52xx consultants, 55xx-58xx services, 61xx rentals and
// utilities, 62xx interdepartmental charges, 63xx insurance, benefits, claims and maintenance, 64xx
// telephone, postage and printing, 65xx travel and training, 66xx memberships, 68xx rebates,
// grants, loans, permits and fees, 69xx capital-project appropriations), 154 Commodities (71xx-78xx
// supplies and inventory, 81xx-83xx debt service), 158 Non-CIP Capital (90xx land, buildings,
// vehicles and equipment) and 0 Transfers (85xx reimbursements, 97xx-99xx transfers). Object numbers
// are stable while some names changed ("Grants to subrecipients", "Grants to others/subrecipients"),
// so the rules match numbers. Rules were checked by hand against each object's largest payees in
// FY2009-FY2026 (run.ts --rules).
//
// Each row passed to the rules: code (obj_cd), name (obj_nm), agency (the readable department),
// program (the payee's name as published, used only to match the patterns below; never published)
// and payeeType ("person", "government", "organization" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;
/** School districts. */
const SCHOOL = /INDEPENDENT SCHOOL DIST|\bI\.? ?S\.? ?D\.?\b|SCHOOL DISTRICT/i;
/** Public colleges and universities. */
const COLLEGE =
  /AUSTIN COMMUNITY COLLEGE|UNIVERSITY OF TEXAS|TEXAS STATE UNIVERSITY|\bUT AUSTIN\b/i;
/** The Austin Transit Partnership, the local government corporation building Project Connect. */
const TRANSIT_PARTNERSHIP = /AUSTIN TRANSIT PARTNERSHIP/i;

/** Grants, contributions and in-kind support (6820-6828). */
const GRANT_CODES = ["6820", "6825", "6826", "6828"];
/** Utility efficiency rebates and recycling and composting rebates (6805-6823). */
const REBATE_RANGE: readonly (readonly [number, number])[] = [
  [6805, 6819],
  [6821, 6823],
];

export const AUSTIN_CATEGORY_RULES: readonly CategoryRule[] = [
  // Grants, split by who was paid.
  {
    id: "austin-grants-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_CODES, payeeType: PERSON },
    note: "Grants and contributions paid to people (or to firms for a named person)",
  },
  {
    id: "austin-grants-schools",
    category: "aid_to_schools",
    when: { codes: GRANT_CODES, program: SCHOOL },
    note: "Grants to school districts (Austin, Del Valle, Manor and other independent school districts)",
  },
  {
    id: "austin-grants-colleges",
    category: "higher_education",
    when: { codes: GRANT_CODES, program: COLLEGE },
    note: "Grants to Austin Community College and the University of Texas",
  },
  {
    id: "austin-grants-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_CODES, payeeType: GOVERNMENT },
    note: "Grants to public bodies (the Housing Authority of the City of Austin, Travis County, Central Health)",
  },
  {
    id: "austin-grants",
    category: "grants_to_organizations",
    when: { codes: GRANT_CODES },
    note: "Grants to subrecipients and others: nonprofits (health and social services, housing, arts), and economic development incentive payments to companies (Chapter 380 agreements)",
  },
  {
    id: "austin-rebates-people",
    category: "aid_to_individuals",
    when: { codeRanges: REBATE_RANGE, payeeType: PERSON },
    note: "Water, energy, recycling and composting rebates paid to residents",
  },
  {
    id: "austin-rebates",
    category: "grants_to_organizations",
    when: { codeRanges: REBATE_RANGE },
    note: "Water, energy and recycling rebates and incentives paid to businesses and other customers",
  },
  {
    id: "austin-customer-assistance",
    category: "aid_to_individuals",
    when: { codes: ["6824", "6829"] },
    note: "Customer assistance programs: utility and housing assistance paid for residents (often to their mortgage servicer or landlord)",
  },

  // The transit partnership and the hospital district, whatever object they were paid from.
  {
    id: "austin-transit-partnership",
    category: "aid_to_local_governments",
    when: { program: TRANSIT_PARTNERSHIP },
    note: "Payments to the Austin Transit Partnership, the local government corporation the City and Capital Metro created for Project Connect, from the City's voter-approved transit tax rate",
  },
  {
    id: "austin-residual-equity-transfer",
    category: "aid_to_local_governments",
    when: { codes: ["9999"] },
    note: "Residual equity transfer out to the Travis County Healthcare District (Central Health)",
  },

  // Debt service and loans.
  {
    id: "austin-debt",
    category: "debt_payments",
    when: {
      codes: [
        "5580",
        "6232",
        "8103",
        "8110",
        "8115",
        "8125",
        "8142",
        "8312",
        "8316",
        "8330",
        "8350",
        "8351",
        "8390",
        "9720",
        "9775",
        "9885",
        "9892",
        "9893",
      ],
    },
    note: "Bond, note and commercial-paper principal and interest paid to paying agents and trustees, defeasance and escrow deposits, issuance and administration costs, and capital lease principal",
  },
  {
    id: "austin-loans",
    category: "debt_payments",
    when: { codes: ["6830"] },
    note: "Loan Proceeds Disbursements: housing and development loans the City made, paid through title companies and to developers",
  },

  // Employee benefits, insurance and claims.
  {
    id: "austin-insurance",
    category: "insurance_and_claims",
    when: {
      codes: [
        "5550",
        "5575",
        "5622",
        "5640",
        "5643",
        "6322",
        "6323",
        "6324",
        "6325",
        "6327",
        "6328",
        "6329",
        "6334",
        "6335",
        "6336",
        "6338",
        "6339",
        "6340",
        "6342",
        "6343",
        "6344",
        "6345",
        "6348",
        "6349",
        "6350",
        "6358",
        "6364",
        "6365",
        "6366",
        "6871",
        "6872",
      ],
    },
    note: "Property, liability and other insurance premiums; employee and retiree health administration, stop-loss, Medicare Advantage, dental, vision, life and disability premiums; employee assistance, legal plan and wellness programs; payments to survivors; auto and general liability claims; unemployment tax and health care reform fees",
  },

  // Medicaid.
  {
    id: "austin-medicaid-tax",
    category: "medical_care",
    when: { codes: ["5645"] },
    note: "State Medicaid tax: Austin Public Health's payments to the Texas Comptroller for the State's Medicaid waiver program",
  },

  // Construction, land and capital equipment.
  {
    id: "austin-construction-services",
    category: "construction",
    when: { codes: ["5560", "5562", "5563"] },
    note: "Construction, renovation and demolition contracts",
  },
  {
    id: "austin-cip-appropriations",
    category: "construction",
    when: { name: /^CIP (appr|project appropriations)/i },
    note: "Payments charged to capital-project appropriations (CIP), by funding source",
  },
  {
    id: "austin-capital-outlay",
    category: "construction",
    when: { codeRanges: [[9001, 9075]] },
    note: "Non-CIP capital: land, relocation, earnest money, grounds, buildings, vehicles, computers, radios and other equipment",
  },

  // Professional, technical and contracted services and IT.
  {
    id: "austin-consultants",
    category: "contractors_and_it",
    when: { codeRanges: [[5220, 5280]] },
    note: "Consultants (engineering, financial, information technology, benefits and others)",
  },
  {
    id: "austin-services",
    category: "contractors_and_it",
    when: { codeRanges: [[5505, 5867]] },
    note: "Contracted services: engineering, architecture, appraisal, legal, auditing, IT staffing and software as a service, security, janitorial, landfill and recycling, medical and veterinary, translation, public improvement district contracts, the convention and visitors bureau, and other services",
  },
  {
    id: "austin-it-maintenance",
    category: "contractors_and_it",
    when: { codes: ["6387", "6388"] },
    note: "Computer hardware and software maintenance and licenses",
  },
  {
    id: "austin-contractual-trades",
    category: "contractors_and_it",
    when: { codes: ["6370", "6371", "6372", "6373", "6236", "6237", "6238"] },
    note: "Contracted HVAC, electrical, general and fire-alarm services, and capital project management charges paid to contractors",
  },

  // Settlements, awards and other.
  {
    id: "austin-settlements",
    category: "other",
    when: { codes: ["6355", "6359", "6363"] },
    note: "Legal claims and damages, compromise settlement agreements and structured settlements",
  },
  {
    id: "austin-other",
    category: "other",
    when: { codes: ["6752", "6833", "6898", "7815", "8000", "8092"] },
    note: "Interest on invoices, unclaimed property disbursements, bad debt, cash over and short, indirect costs and losses on disposal of assets",
  },
  {
    id: "austin-reimbursements",
    category: "other",
    when: { codeRanges: [[8500, 8509]] },
    note: "Expense refunds and reimbursements recorded as transfers (object category 0)",
  },

  // Running the City.
  {
    id: "austin-operations-contractuals",
    category: "agency_operations",
    when: { codeRanges: [[6121, 6854]] },
    note: "Rentals, utilities, interdepartmental and fleet charges, maintenance and repairs, telephone, postage, advertising and printing, travel, training and reimbursements, memberships and subscriptions, awards, power plant operating shares, government permits, franchise and other fees",
  },
  {
    id: "austin-commodities",
    category: "agency_operations",
    when: { codeRanges: [[7100, 7815]] },
    note: "Commodities: purchasing card payments to the card bank, fuel and parts inventory, chemicals, asphalt, transformers and other utility materials, meters, raw water, medical and police supplies, books, software, computers and minor equipment, freight and taxes",
  },
];
