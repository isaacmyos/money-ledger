// Denver's expense categories mapped onto the shared "what they bought" categories. The checkbook
// has no account numbers: each line carries the City's ExpenseCategory and ExpenseSubCategory
// names (93 categories and about 500 pairs in 2018-2024, both cut to 30 characters as published,
// e.g. "Repair and Maintenance of Buil"). Rules were checked by hand against each pair's largest
// payees and departments in 2018-2024 (run.ts --rules prints dollars by rule and pair).
//
// Each row passed to the rules: code (ExpenseCategory, as published), name (ExpenseSubCategory),
// agency (the readable department), program (the payee's name as recorded, used only to match the
// patterns below; never published) and payeeType ("person", "government", "organization" or
// "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const SCHOOL_DISTRICT = /\bDENVER PUBLIC SCHOOLS\b|\bSCHOOL DIST/i;
const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

/** Payees of programs funded by dedicated City taxes and run by nonprofits. */
const DEDICATED_TAX_NONPROFITS =
  /^CARING FOR DENVER FOUNDATION$|^DENVER PRESCHOOL PROGRAM\b|^DENVER COLLEGE SUCCESS CORP/i;
const HOTEL_AUTHORITY = /^DENVER CONVENTION CENTER HOTEL AUTHORITY$/i;
const TITLE_COMPANY = /\bTITLE\b/i;

/** The ways a grant-like category is split by payee. */
function grantSplit(
  id: string,
  when: { codes: readonly string[]; name?: RegExp },
  what: string,
): CategoryRule[] {
  return [
    {
      id: `${id}-people`,
      category: "aid_to_individuals",
      when: { ...when, payeeType: PERSON },
      note: `${what} paid to people`,
    },
    {
      id: `${id}-schools`,
      category: "aid_to_schools",
      when: { ...when, program: SCHOOL_DISTRICT },
      note: `${what} paid to Denver Public Schools and other school districts`,
    },
    {
      id: `${id}-governments`,
      category: "aid_to_local_governments",
      when: { ...when, payeeType: GOVERNMENT },
      note: `${what} paid to public bodies (the housing authority, Denver Health, the State and others)`,
    },
    {
      id: `${id}-organizations`,
      category: "grants_to_organizations",
      when,
      note: `${what} paid to nonprofits and other organizations`,
    },
  ];
}

export const DEN_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions and benefits.
  {
    id: "den-pension-contributions",
    category: "pensions",
    when: {
      codes: ["Payroll Liabilities"],
      name: /^DERP\b|^Police-Fire Pension|^PERA\b/,
    },
    note: "Employer and employee contributions passed on to the Denver Employees Retirement Plan, the Fire and Police Pension Association and PERA",
  },
  {
    id: "den-retirement-pension",
    category: "pensions",
    when: { codes: ["Retirement Pension", "Retirement Pension - Uniform"] },
    note: "Payments to the Denver Employees Retirement Plan and the uniformed pension plans",
  },
  {
    id: "den-benefit-plans",
    category: "insurance_and_claims",
    when: { codes: ["Payroll Liabilities"] },
    note: "Health, dental, vision, life and disability plan premiums and health savings account deposits withheld or paid for employees and passed on to insurers and plans (and a few small deductions)",
  },
  {
    id: "den-benefit-claims",
    category: "insurance_and_claims",
    when: {
      codes: [
        "Benefit Claims",
        "Dental Claims",
        "Employer Paid Health Insurance",
        "Unemployment Insurance",
        "Workmans Compensation",
        "Workers' Compensation Premium",
        "Insurance and Claims",
      ],
    },
    note: "Self-insured health and dental claims, unemployment and workers' compensation, and property and liability insurance",
  },
  {
    id: "den-prepaid-insurance",
    category: "insurance_and_claims",
    when: { codes: ["Prepaid Expense"], name: /^Insurance and retirement servi/ },
    note: "Insurance premiums paid in advance",
  },
  {
    id: "den-pay",
    category: "agency_operations",
    when: { codes: ["Overtime Compensation", "Settlement Pay - City Personne"] },
    note: "Pay and personnel settlements recorded in the checkbook; counted, never by person",
  },

  // Debt.
  {
    id: "den-debt",
    category: "debt_payments",
    when: {
      codes: [
        "Capital Lease Principal",
        "Capital Lease Interest",
        "Financed Lease Principal",
        "Financed Lease Interest",
        "Interest Expense",
        "Principal Retirement",
        "Bond Issuance Costs Expense",
        "Loan Services Agreement Cost",
      ],
    },
    note: "Lease-purchase principal and interest, bond issuance costs and other debt payments recorded in the checkbook",
  },

  // Dedicated-tax programs run by nonprofits, then medical care.
  {
    id: "den-dedicated-tax-programs",
    category: "grants_to_organizations",
    when: { codes: ["Professional Services"], program: DEDICATED_TAX_NONPROFITS },
    note: "Dedicated City tax revenue paid to the nonprofits that run the programs: the Caring for Denver Foundation (mental health and substance use), the Denver Preschool Program and the Denver College Success Corporation",
  },
  {
    id: "den-health-services",
    category: "medical_care",
    when: { codes: ["Professional Services"], name: /^Comprehensive health services/ },
    note: "Health care for people: payments to Denver Health for care of the medically indigent, jail and public health clinics, and other contracted health services",
  },

  // Payments to the City's own authority and to schools.
  {
    id: "den-hotel-authority",
    category: "transfers_within_government",
    when: { program: HOTEL_AUTHORITY },
    note: "Payments to the Denver Convention Center Hotel Authority, a component unit of the City",
  },
  {
    id: "den-school-mill-levy",
    category: "aid_to_schools",
    when: { agency: /^DPS-Stapleton Mill Levy Payment$/ },
    note: "Mill levy revenue passed on to Denver Public Schools",
  },

  // Grants and aid, split by payee.
  ...grantSplit(
    "den-subrecipient-grants",
    { codes: ["Grant Award To Subrecipient", "Incentive Rebates"] },
    "Grant sub-awards and incentive rebates",
  ),
  ...grantSplit(
    "den-social-services",
    {
      codes: ["Professional Services"],
      name: /^Community and social services|^Subsidies Mini-grants/,
    },
    "Community and social services contracts (shelters, homeless and housing services, developmental disability services) and mini-grants",
  ),
  ...grantSplit(
    "den-housing-development",
    { codes: ["Business Housing and Construct"] },
    "Affordable housing development financing from the Department of Housing Stability",
  ),
  {
    id: "den-aid-to-individuals",
    category: "aid_to_individuals",
    when: {
      codes: [
        "Temporary Housing Assistance",
        "Mortgage Assistance",
        "Social Service Payments",
        "Housing & Transportation Assis",
        "Other Participant Benefit",
      ],
    },
    note: "Rental, shelter and mortgage assistance and social service payments made for people (often paid to the shelter, landlord or provider)",
  },

  // Capital.
  {
    id: "den-construction",
    category: "construction",
    when: {
      codes: [
        "Construction Services",
        "Buildings and Improvements Exp",
        "Infrastructure Expense",
        "Land",
        "Land Expense",
        "Intangible Expenses",
        "Acquisition Costs",
      ],
    },
    note: "Construction contracts, land, easements, buildings and infrastructure",
  },
  {
    id: "den-road-construction",
    category: "construction",
    when: { codes: ["Repair and Maintenance of Road"], name: /^Highway and road construction/ },
    note: "Highway and road construction contracts",
  },
  {
    id: "den-capital-equipment",
    category: "construction",
    when: { codes: ["Machinery and Equipment", "Vehicles", "Equipment and Vehicles"] },
    note: "Machinery, equipment and vehicles bought as capital assets",
  },
  {
    id: "den-land-closings",
    category: "construction",
    when: {
      codes: ["Professional Services"],
      name: /^Real estate services/,
      program: TITLE_COMPANY,
    },
    note: "Property purchases closed through title companies, recorded as real estate services",
  },

  // Settlements and campaign finance.
  {
    id: "den-settlements",
    category: "other",
    when: { codes: ["Settlement Pay"] },
    note: "Settlements",
  },
  {
    id: "den-injury-claims",
    category: "other",
    when: { codes: ["Legal Services"], name: /^Legal services - Personal (Inju|Prop)/ },
    note: "Personal injury and property damage claims paid by the City Attorney's Office (to claimants, their attorneys and settlement administrators)",
  },
  {
    id: "den-fair-elections",
    category: "other",
    when: { codes: ["Finance Contributions"] },
    note: "Fair Elections Fund matching money paid to candidates' campaign committees by the Clerk and Recorder",
  },

  // Professional and contracted services.
  {
    id: "den-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "Professional Services",
        "Legal Services",
        "Maintenance Agreements and Lic",
        "Snow Removal",
        "Travel and Transportation - No",
      ],
    },
    note: "Engineering, management, administration, janitorial, security, IT, legal and other contracted services, snow removal, and contracted passenger transport (the airport's shuttle and parking operators)",
  },

  // Running agencies.
  {
    id: "den-repairs",
    category: "agency_operations",
    when: {
      codes: [
        "Repair and Maintenance of Buil",
        "Repair and Maintenance of Equi",
        "Repair and Maintenance of Road",
        "Reimbursable Common Area Maint",
      ],
    },
    note: "Repair and maintenance of buildings, equipment (the airport's train system among them) and roads",
  },
  {
    id: "den-operations",
    category: "agency_operations",
    when: {
      codes: [
        "Utilities",
        "Leases and Rentals",
        "Auto Supplies and Materials",
        "Building and Construction Supp",
        "Consumable Inventory",
        "Technology Supplies and Equipm",
        "Safety Supplies and Equipment",
        "Parking Street and Traffic Sup",
        "Books and Education Materials",
        "Office Supplies and Fixtures",
        "Food Supplies",
        "Cleaning Supplies and Material",
        "Clothing Supplies and Material",
        "Lawn and Garden Supplies and E",
        "Tools and Other Equipment",
        "Medical Equipment and Supplies",
        "Recreation Equipment and Suppl",
        "Recreation & General Equipment",
        "Water and Sewer Supplies",
        "Printing Supplies",
        "Merchandise For Resale",
        "Working Animals",
        "Working Animals Expense",
        "Collections Expense",
        "Mail Freight and Delivery",
        "Dues Licenses and Subscription",
        "Training",
        "Travel and Transportation Empl",
        "Administrative Expense",
        "Official Function Expense",
        "Prepaid Expense",
        "Petty Cash",
        "Agency's Cash On Hand",
      ],
    },
    note: "Utilities (sewage treatment, electricity, gas, water, telephone), rent, supplies, fuel, technology, training, travel, dues and other operating costs, including amounts paid in advance",
  },
  {
    id: "den-card-payments",
    category: "agency_operations",
    when: { codes: ["P and T Card Suspense"] },
    note: "Payments to the bank for purchases on City procurement and travel cards (the purchases themselves are in the City's separate procurement card datasets, not used here)",
  },

  // Money held for others, refunds and clearing.
  {
    id: "den-held-for-others",
    category: "other",
    when: { codes: ["Funds Held In Trust", "Monies Held in Trust", "Sales Tax Payable"] },
    note: "Money the City held for others and paid on: sewer charges collected for the regional wastewater district, court deposits and bonds, airport escrow funding, sales tax",
  },
  {
    id: "den-refunds",
    category: "other",
    when: {
      codes: [
        "Refund Payables",
        "Charges For Services",
        "Other Revenue",
        "Intergovernmental Revenue",
        "Cust Advances & Deposits",
        "Deferred Revenue",
        "Accounts Payable Conversion",
      ],
    },
    note: "Refunds of charges, deposits and revenue, and balances carried over in the 2017 change of financial system (Accounts Payable Conversion)",
  },
];
