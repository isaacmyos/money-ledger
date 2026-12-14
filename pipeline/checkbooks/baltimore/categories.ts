// Baltimore's Workday spend categories mapped onto the shared "what they bought" categories.
// Every line carries a spend category (Spend_Category, "SC630326", and its description,
// "Professional Services"): about 230 codes in FY2023-FY2026. The codes group by their first
// digits: SC17 inventory bought for stock, SC20-SC27 balance-sheet accounts (amounts withheld
// from pay and passed on, taxes and surcharges collected for others, construction retainage),
// SC62 benefits and insurance, SC63 contractual services, SC64 materials and supplies, SC65 minor
// equipment, SC66 major equipment, SC67 grants and subsidies, SC68 debt, SC69 capital
// improvements. Every code with over $1 million in a year was checked by hand against its paying
// agencies and payees (run.ts --rules prints dollars by rule and code).
//
// Each row passed to the rules: code (the spend category), name (its description, without the
// quotes the table puts around some), agency (the paying agency as published), program (the spend
// category, then a tab, the fund's description, a tab, and the payee's name as recorded: used only
// to match the patterns below, never published) and payeeType ("person", "government",
// "organization" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;
/** A spend category's code family, at the start of `program`. */
const family = (prefix: string) => new RegExp(`^${prefix}\\d*\\t`);
const SCHOOLS =
  /\t(Baltimore City (Public )?Schools|Baltimore City Board of School Commissioners|BCPSS)\b/i;
/** Public colleges and universities in and around Baltimore. */
const COLLEGES =
  /\t(University of Baltimore|University of Maryland\b|Morgan State University|Coppin State University|Baltimore City Community College|Towson University)/i;

/** Agencies whose payments to "sub-contractors" are awards to the providers of their programs. */
const PROGRAM_AGENCIES =
  /^(Health|M-R Office of Homeless Services|M-R American Rescue Plan Act|M-R Office of Recovery Programs|M-R Office of Children and Family Success|M-R Office of Neighborhood Safety and Engagement|M-R Office of Employment Development|M-R Health and Welfare Grants|M-R Educational Grants|Housing and Community Development)$/;

/** Grant and subsidy codes (SC67), and housing rehabilitation payments. */
const GRANT_CODES = [
  "SC670700",
  "SC670701",
  "SC670703",
  "SC670704",
  "SC670707",
  "SC670734",
  "SC670750",
  "SC630414",
] as const;

function grantSplit(id: string, what: string, when: CategoryRule["when"]): CategoryRule[] {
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
      when: { ...when, program: SCHOOLS },
      note: `${what} paid to Baltimore City Public Schools`,
    },
    {
      id: `${id}-colleges`,
      category: "higher_education",
      when: { ...when, program: COLLEGES },
      note: `${what} paid to public universities and colleges`,
    },
    {
      id: `${id}-governments`,
      category: "aid_to_local_governments",
      when: { ...when, payeeType: GOVERNMENT },
      note: `${what} paid to public bodies (City authorities, the State and others)`,
    },
    {
      id: `${id}-organizations`,
      category: "grants_to_organizations",
      when,
      note: `${what} paid to nonprofits and other organizations`,
    },
  ];
}

export const BAL_CATEGORY_RULES: readonly CategoryRule[] = [
  // Balance-sheet accounts first: money that passes through the City's books.
  {
    id: "bal-payroll-deductions",
    category: "agency_operations",
    when: { name: /^Payroll Deduction\b/i },
    note: "Amounts withheld from employees' pay and passed on: employee contributions to the Fire and Police Employees' Retirement System, union dues, voluntary insurance, flexible spending and payroll imprest funding. Pay itself is not in the checkbook.",
  },
  {
    id: "bal-collected-for-others",
    category: "other",
    when: {
      name: /^(State Property Taxes Collected|Tourism Tax Payable|RBD Payable|Special Benefit District Payable|SC27\d+ Distribution of Surcharge Collected|Unearned Revenue - Tax Sales)/i,
    },
    note: "Taxes and surcharges the City collected for others and passed on: the State's share of property taxes (to the Comptroller of the Treasury), the hotel tax share for the tourism agency, and the surcharges of special benefit and retail business districts",
  },
  {
    id: "bal-escheat",
    category: "other",
    when: { codes: ["SC200010"] },
    note: "Escheatment Supplier Payable: unclaimed supplier payments sent to the State as unclaimed property",
  },
  {
    id: "bal-retainage",
    category: "construction",
    when: { codes: ["SC240230"] },
    note: "Retainage Payable: amounts held back from construction contractors and released on completion",
  },
  {
    id: "bal-inventory",
    category: "agency_operations",
    when: { name: /^Inventory\b/i },
    note: "Purchases for central stores: vehicle parts, fuel, water and street-light parts, postage",
  },
  {
    id: "bal-pensions",
    category: "pensions",
    when: { codes: ["SC260004", "SC620218", "SC620233"] },
    note: "Pension contributions for the Sheriff's Office (State Retirement System) and survivor benefits",
  },
  {
    id: "bal-insurance",
    category: "insurance_and_claims",
    when: {
      codes: [
        "SC620206",
        "SC620222",
        "SC620257",
        "SC630314",
        "SC630330",
        "SC630344",
        "SC630327",
        "SC630367",
        "SC630373",
        "SC630401",
        "SC630356",
        "SC670740",
        "SC670741",
      ],
    },
    note: "Workers' compensation and its claims, insurance premiums, the State workers' compensation assessment, unemployment insurance, liability and property claims",
  },
  {
    id: "bal-debt",
    category: "debt_payments",
    when: { codes: ["SC680834"] },
    note: "Other Expenses - Debt: payments of the Debt Service and TIF Debt Service accounts",
  },
  {
    id: "bal-loans",
    category: "debt_payments",
    when: { codes: ["SC670727"] },
    note: "Innovation Fund Loans: loans made",
  },
  {
    id: "bal-schools",
    category: "aid_to_schools",
    when: { codes: ["SC670710", "SC670713"] },
    note: "City Schools Local Share of Education and Additional Support for City Schools",
  },
  ...grantSplit("bal-grants", "Grants and subsidies (SC67) and housing rehabilitation payments", {
    codes: GRANT_CODES,
  }),
  {
    id: "bal-homeless-rent",
    category: "aid_to_individuals",
    when: { codes: ["SC630313"], agency: /^M-R Office of Homeless Services$/ },
    note: "Rental of Real Property paid by the Office of Homeless Services: hotel rooms and buildings used as shelter",
  },
  ...grantSplit(
    "bal-program-subcontractors",
    "Payments to Sub-Contractors by the health, homeless, recovery, youth and safety offices",
    { codes: ["SC630351"], agency: PROGRAM_AGENCIES },
  ),
  {
    id: "bal-capital-contracts",
    category: "construction",
    when: {
      codes: [
        "SC630403",
        "SC630404",
        "SC630405",
        "SC630406",
        "SC630407",
        "SC630408",
        "SC630411",
        "SC630412",
        "SC630415",
        "SC630902",
      ],
    },
    note: "Capital project contracts and extra work orders, preliminary engineering, architecture, site improvements, demolition, paving",
  },
  {
    id: "bal-capital-improvements",
    category: "construction",
    when: { program: family("SC69"), name: /^(?!Other Professional Services)/ },
    note: "Capital improvements (SC69): buildings, physical improvements, land, parking meters",
  },
  {
    id: "bal-major-equipment",
    category: "construction",
    when: { program: family("SC66") },
    note: "Major equipment (SC66): vehicles, fire apparatus, machinery, radios, major software",
  },
  {
    id: "bal-contractors",
    category: "contractors_and_it",
    when: {
      codes: [
        "SC630318",
        "SC630326",
        "SC630321",
        "SC630351",
        "SC630353",
        "SC690938",
        "SC630300",
        "SC630312",
        "SC630334",
        "SC630398",
        "SC650508",
        "SC650512",
        "SC650513",
        "SC600630",
        "SC610102",
        "SC630338",
        "SC630368",
        "SC630366",
        "SC630348",
        "SC630336",
        "SC630324",
        "SC630329",
        "SC630410",
        "SC630393",
        "SC630371",
      ],
    },
    note: "Consultants, professional and legal services, contracted operations (sludge drying, traffic cameras, transit, security, custodial, towing, trash, laundry), IT services and software, temporary staff",
  },
  {
    id: "bal-settlements",
    category: "other",
    when: { codes: ["SC630370", "SC630347"] },
    note: "Judgements and suit awards; the Inspector General's confidential fund",
  },
  {
    id: "bal-not-classified",
    category: "other",
    when: { codes: ["SC630350"] },
    note: "Not Otherwise Classified: payments to the State, the arena operator, the sports tourism council and others under a catch-all code",
  },
  {
    id: "bal-operations",
    category: "agency_operations",
    when: { program: /^SC6(2|3|4|5)\d*\t|^SC26\d*\t/ },
    note: "Running agencies: rent, utilities, repairs and maintenance, vehicle maintenance and rental, telephone, postage, printing, travel, training, dues, subscriptions, food, supplies, minor equipment, election costs paid to the State, juror pay, energy and banking fees",
  },
];
