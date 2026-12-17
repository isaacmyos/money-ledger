// Houston's GL accounts mapped onto the shared "what they bought" categories. The City's chart of
// accounts (SAP): 1xxxxx assets (inventory, capital assets, receivables), 2xxxxx liabilities (vendor,
// payroll and benefit payables, deposits, amounts collected for others), 4xxxxx revenue (refunds of
// fees and permits), 503xxx OPEB contributions, 511xxx supplies, 520xxx services, 521xxx
// maintenance, utilities, telecom and rentals, 522xxx other charges and benefits, 531xxx debt
// service, 532xxx transfers, 551xxx non-capital equipment, 560xxx capital outlay. Rules were checked
// by hand against each account's largest payees in FY2018-FY2026 (run.ts --rules).
//
// Each row passed to the rules: code (the GL account), name (its description), agency (the readable
// department), program (the payee's name as recorded, used only to match the patterns below; never
// published) and payeeType ("person", "government", "organization" or "unknown", from
// lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

/** Grant and subrecipient accounts: split by who was paid. */
const GRANT_CODES = [
  "520103", // Subrecipient Contract Services
  "520159", // Non-Sub-Recipient Grant Contract
  "520140", // Civic Arts
  "520736", // Chp380 - PropertyTax Refund (economic development agreements)
  "520737", // Chp380 - Sales Tax Refund
];

/** Tax increment reinvestment zones and their redevelopment authorities. */
const TIRZ =
  /REDEV|REDEVL|TIRTZ|TIRZ|REINVESTMENT ZONE|DEVELOPMENT AUTH|GREATER GREENSPOINT|OST\/ALMEDA|HIRAM CLARKE|MEDICAL CENTER RA/i;
const SCHOOL_DISTRICT = /\bI ?S ?D\b|INDEPENDENT SCHOOL|SCHOOL DIST/i;
/** The City's collective labels for one-time payees recorded without a name. */
const ONE_TIME = /ONE.?TIME|^COURTS REFUNDS$|^PARKING MANAGEMENT REFUNDS$/i;
const HOUSTON_FIRST = /^HOUSTON FIRST CORP/i;
const BANK = /\bBANK\b/i;

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;
const MAYOR = /^Mayor's Office$/;
const HOUSING = /^Housing and Community Development$/;

/** The three ways a grant account is split by payee, for the given accounts and agency. */
function grantSplit(
  id: string,
  when: { codes: readonly string[]; agency?: RegExp },
  what: string,
): CategoryRule[] {
  return [
    {
      id: `${id}-one-time`,
      category: "aid_to_individuals",
      when: { ...when, program: ONE_TIME },
      note: `${what} paid to one-time payees, whose names the City does not publish (its homeowner assistance programs among them)`,
    },
    {
      id: `${id}-people`,
      category: "aid_to_individuals",
      when: { ...when, payeeType: PERSON },
      note: `${what} paid to people`,
    },
    {
      id: `${id}-governments`,
      category: "aid_to_local_governments",
      when: { ...when, payeeType: GOVERNMENT },
      note: `${what} paid to public bodies (housing authority, management districts, counties)`,
    },
    {
      id: `${id}-organizations`,
      category: "grants_to_organizations",
      when,
      note: `${what} paid to nonprofits, developers and other organizations`,
    },
  ];
}

export const HOU_CATEGORY_RULES: readonly CategoryRule[] = [
  // Vendor-account lines left over after run.ts folds them into their invoices' expense lines.
  {
    id: "hou-vendor-account-unmatched",
    category: "other",
    when: { codes: ["211010", "101061"] },
    note: "Vendor-account lines (211010, 101061) of a payment with no expense line to fold them into: balances paid on earlier invoices (mostly retainage released to contractors)",
  },

  // Pensions and benefits.
  {
    id: "hou-pension-contributions",
    category: "pensions",
    when: { codes: ["239092", "239093", "239094", "239095", "239096", "239097"] },
    note: "Employer and employee contributions to the Houston Municipal Employees Pension System",
  },
  {
    id: "hou-public-safety-pension-contributions",
    category: "pensions",
    when: { codes: ["239102", "239104", "239112", "239114"] },
    note: "Employer and employee contributions to the firefighters' and police officers' pension systems",
  },
  {
    id: "hou-opeb-trust",
    category: "insurance_and_claims",
    when: { codes: ["503045", "503055"] },
    note: "Contributions to the trust for retiree health benefits (OPEB)",
  },
  {
    id: "hou-health-benefits",
    category: "insurance_and_claims",
    when: {
      codes: [
        "246040", // Employee Claims Payable (health plan claims)
        "246045",
        "246540",
        "247590", // life insurance premiums payable
        "247600", // dental
        "247610", // vision
        "239345",
        "239347",
        "239348",
        "520771", // Cigna administration fees
        "520772",
        "522505", // Employee Premiums
        "522510", // Retiree Premiums
        "522605", // Active Employee Incurred Claims
        "522610", // Retiree Incurred Claims
      ],
    },
    note: "Employee and retiree health, dental, vision and life plans: claims, premiums and administration",
  },
  {
    id: "hou-workers-comp-insurance",
    category: "insurance_and_claims",
    when: { codes: ["246020", "520104", "520705"] },
    note: "Workers' compensation claims and their administration, and property and liability insurance",
  },
  {
    id: "hou-unemployment",
    category: "insurance_and_claims",
    when: { codes: ["220590"], program: /WORKFORCE COMMISSION/i },
    note: "Unemployment benefits reimbursed to the Texas Workforce Commission",
  },
  {
    id: "hou-benefit-accounts",
    category: "insurance_and_claims",
    when: { codeRanges: [[503000, 504999]] },
    note: "Benefit expense accounts used on a few payments: health insurance, workers' compensation and unemployment claims",
  },
  {
    id: "hou-pay-accounts",
    category: "agency_operations",
    when: { codeRanges: [[500000, 502999]] },
    note: "Pay expense accounts used on a few payments (base pay, overtime, premiums, awards, allowances); counted, never by person",
  },
  {
    id: "hou-benefit-refunds",
    category: "insurance_and_claims",
    when: { codeRanges: [[429000, 429999]] },
    note: "Refunds of employee and retiree insurance contributions",
  },

  // Payroll deductions and employee reimbursements (pay is never shown by person).
  {
    id: "hou-payroll-deductions",
    category: "agency_operations",
    when: {
      codes: [
        "211030", // Payroll - 3rd Party Vendor Reconciliation Account
        "211040", // CMC (charitable campaign) vendor reconciliation
        "211050", // Garnishments
        "220210",
        "220550", // deceased employees' unclaimed wages
        "239400",
        "239440",
        "239450",
        "239451",
        "239470",
      ],
    },
    note: "Amounts withheld from employees' pay and passed on (taxes, deferred compensation, insurance, union dues, garnishments, charitable campaign), and unclaimed wages",
  },
  {
    id: "hou-employee-reimbursements",
    category: "agency_operations",
    when: { codes: ["211020", "131210"] },
    note: "Reimbursements and travel advances to employees",
  },

  // Debt.
  {
    id: "hou-short-term-notes",
    category: "debt_payments",
    when: { codes: ["220590"], program: BANK },
    note: "Tax and revenue anticipation notes repaid from the TRANS Debt Service fund (recorded as a miscellaneous payable)",
  },
  {
    id: "hou-debt-service",
    category: "debt_payments",
    when: {
      codeRanges: [[531000, 531999]],
    },
    note: "Bond, commercial paper, pension bond and note principal and interest, swap payments, agent fees, costs of issuance and refunding escrow",
  },
  {
    id: "hou-debt-payables",
    category: "debt_payments",
    when: {
      codes: [
        "212010",
        "242010",
        "242020", // CWA contract payable
        "243020", // tax revenue anticipation notes payable
        "247010",
        "247070", // arbitrage
        "248050",
        "142080",
        "520131", // Water Authority Contracts Debt Service
        "532080", // System Debt Service Transfers
      ],
    },
    note: "Debt-related payables: contract debt of the Coastal Water Authority, anticipation notes, arbitrage rebates, issuance costs",
  },
  {
    id: "hou-loans",
    category: "debt_payments",
    when: { codes: ["131560"] },
    note: "Loans made (notes receivable)",
  },

  // Transfers to the City's own corporations, which spend the money again.
  {
    id: "hou-component-units",
    category: "transfers_within_government",
    when: { codes: ["532020", "532025", "532040"] },
    note: "Transfers to capital project and special revenue funds and to the City's local government corporations (Houston Forensic Science Center, Houston Recovery Center)",
  },
  {
    id: "hou-houston-first",
    category: "transfers_within_government",
    when: { codes: ["141100", "265280"], program: HOUSTON_FIRST },
    note: "Payments to Houston First Corporation, the City's local government corporation that runs its convention and arts facilities, recorded as amounts due",
  },

  // Medical care.
  {
    id: "hou-1115-waiver",
    category: "medical_care",
    when: { codes: ["520763"] },
    note: "Intergovernmental contributions to the Texas Health and Human Services Commission under the Medicaid 1115 waiver",
  },

  // Payments to other governments.
  {
    id: "hou-tirz-schools",
    category: "aid_to_schools",
    when: { codes: ["520110"], agency: MAYOR, program: SCHOOL_DISTRICT },
    note: "Payments to school districts from the Mayor's Office, recorded under Management Consulting Services with the tax increment zone payments",
  },
  {
    id: "hou-tirz",
    category: "aid_to_local_governments",
    when: { codes: ["520110"], agency: MAYOR, program: TIRZ },
    note: "Payments to tax increment reinvestment zones and their redevelopment authorities, recorded under Management Consulting Services",
  },
  {
    id: "hou-annexation-mud",
    category: "aid_to_local_governments",
    when: { codes: ["520144", "453116", "454116", "520725", "520761"] },
    note: "Payments to municipal utility districts and other public bodies: limited-purpose annexation payments, in-city MUD water and sewer rebates, assessments and joint projects",
  },

  // Grants, split by payee.
  ...grantSplit(
    "hou-grants",
    { codes: GRANT_CODES },
    "Grants, subrecipient contracts and economic development (Chapter 380) payments",
  ),
  ...grantSplit(
    "hou-mayor-support-grants",
    { codes: ["520114", "520132"], agency: MAYOR },
    "Support services and sponsorships from the Mayor's Office (arts and cultural organizations among them)",
  ),
  ...grantSplit(
    "hou-housing-other-charges",
    { codes: ["522430"], agency: HOUSING },
    "Other charges of the housing department (housing development and assistance)",
  ),

  // Capital.
  {
    id: "hou-construction",
    category: "construction",
    when: {
      codes: [
        "520125", // Demolition Services
        "520126", // Construction Site Work Services
        "520127", // Structural Construction Work Services
        "520128", // Other Construction Work Services
        "520155", // Construction Management - External Contractor
        "520755", // Contingency (capital projects)
        "520900", // CIP-Capital Equipment Acquisition
        "520160", // CIP-Software
        "150100", // Assets under construction - stored materials
      ],
    },
    note: "Construction contracts, construction management, contingency and capital-project equipment",
  },
  {
    id: "hou-capital-assets",
    category: "construction",
    when: {
      codeRanges: [
        [560000, 569999],
        [170000, 179999],
      ],
    },
    note: "Land, buildings, infrastructure, vehicles, furniture, computer and communication equipment bought as capital assets",
  },

  // Professional and contracted services.
  {
    id: "hou-legal-settlements",
    category: "other",
    when: { codes: ["521935", "521945", "522620", "520270"] },
    note: "Claims, settlements, judgments and consent-decree penalties",
  },
  {
    id: "hou-legal-services",
    category: "contractors_and_it",
    when: { codes: ["521905", "521925", "220045", "247140", "247340"] },
    note: "Outside legal services, expert witnesses, and fees of the delinquent-tax collection firm",
  },
  {
    id: "hou-authority-contracts",
    category: "contractors_and_it",
    when: { codes: ["520129", "520130", "520721"] },
    note: "Contracted water, wastewater and prisoner processing operations run by river, water and sewer authorities and Harris County",
  },
  {
    id: "hou-repairs-and-equipment-services",
    category: "agency_operations",
    when: { codes: ["520122", "520123", "520124", "520115", "520730", "520765"] },
    note: "Vehicle, office and other equipment repair services, office rent, appraisal district fees and memberships",
  },
  {
    id: "hou-services",
    category: "contractors_and_it",
    when: { codeRanges: [[520100, 520199]] },
    note: "Professional, technical, IT, engineering, architectural, consulting, temporary staffing, security, janitorial, parking, refuse and other contracted services",
  },

  // Running departments.
  {
    id: "hou-supplies",
    category: "agency_operations",
    when: {
      codeRanges: [
        [511000, 511999],
        [551000, 551999],
        [161000, 161999],
      ],
    },
    note: "Supplies, fuel, chemicals, parts, inventory and non-capital equipment",
  },
  {
    id: "hou-operations",
    category: "agency_operations",
    when: {
      codeRanges: [
        [520200, 520999],
        [521000, 522999],
      ],
    },
    note: "Maintenance, utilities, telecommunications, rentals, printing, postage, advertising, training, fees and other charges",
  },
  {
    id: "hou-prepaid-and-cards",
    category: "agency_operations",
    when: { codes: ["150020", "150050", "247050", "247701", "220120"] },
    note: "Prepaid appraisal district fees, purchasing-card bills paid to the card bank, and water plant cost true-ups",
  },

  // Refunds and money collected for others.
  {
    id: "hou-cash-and-clearing",
    category: "other",
    when: {
      codeRanges: [
        [100000, 100999],
        [200050, 200050],
      ],
    },
    note: "Change funds (petty cash) replenished, and the goods-receipt clearing account",
  },
  {
    id: "hou-revenue-refunds",
    category: "other",
    when: { codeRanges: [[400000, 499999]] },
    note: "Refunds of fees, permits, fines, taxes and charges, and grant money returned",
  },
  {
    id: "hou-receivable-refunds",
    category: "other",
    when: { codeRanges: [[131000, 141999]] },
    note: "Refunds of water bills and other receivables, and other amounts due",
  },
  {
    id: "hou-collected-for-others",
    category: "other",
    when: {
      codeRanges: [
        [220000, 220999],
        [247000, 247999],
        [250000, 250999],
        [265000, 265999],
      ],
    },
    note: "Deposits returned, unclaimed money, revenue refunds, deferred revenue returned, and taxes and court costs collected for the state and other bodies and passed on",
  },
];
