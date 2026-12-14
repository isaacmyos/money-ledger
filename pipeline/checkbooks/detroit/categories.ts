// Detroit's objects mapped onto the shared "what they bought" categories. The table has no account
// numbers: each line carries the City's object name (object_desc, 364 names in FY2018-FY2020) and
// its object group (object_desc_shorthand, 20 groups such as "Pass Through", "Professional and
// Contractual Services", "Capital Equipment"). Rules were checked by hand against each object's
// largest payees and agencies in FY2018-FY2020 (run.ts --rules prints dollars by rule and object).
//
// Each row passed to the rules: code (the object group, as published), name (the object), agency
// (the City's agency_desc), program (the payee's name as recorded, used only to match the patterns
// below; never published) and payeeType ("person", "government", "organization" or "unknown",
// from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

/** The City's own funds and departments, as payees of the property tax receiving fund. */
const CITY_OWN_FUNDS = /^CITY OF DETROIT\b|^DEPARTMENT OF PUBLIC WORKS$/i;
const SCHOOL_DISTRICT = /^DETROIT PUBLIC SCHOOLS\b/i;
/** Trustee banks that pay bondholders for the City. */
const BOND_TRUSTEE = /^US BANK NATIONAL ASSOC|^BANK OF NEW YORK MELLON/i;

/** The ways a grant-like object is split by payee. */
function grantSplit(
  id: string,
  when: { codes?: readonly string[]; name: RegExp },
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
      id: `${id}-governments`,
      category: "aid_to_local_governments",
      when: { ...when, payeeType: GOVERNMENT },
      note: `${what} paid to public bodies (the Detroit Land Bank Authority, the Detroit Transportation Corporation, the Economic Development Corporation and others)`,
    },
    {
      id: `${id}-organizations`,
      category: "grants_to_organizations",
      when,
      note: `${what} paid to nonprofits and other organizations`,
    },
  ];
}

const OTHER_EXPENSES = ["Other Expenses"] as const;

export const DET_CATEGORY_RULES: readonly CategoryRule[] = [
  // Money collected for others and passed on (the "Pass Through Payments" agency).
  {
    id: "det-pass-through-city-funds",
    category: "transfers_within_government",
    when: { codes: ["Pass Through"], program: CITY_OWN_FUNDS },
    note: "Property taxes, fees, penalties and interest collected in the City's tax receiving fund and paid on to the City's own General Fund, Debt Service Fund and solid waste fund",
  },
  {
    id: "det-pass-through-bond-trustee",
    category: "debt_payments",
    when: { codes: ["Pass Through"], name: /Debt Service/, program: BOND_TRUSTEE },
    note: "Debt service property taxes paid to the bond trustee",
  },
  {
    id: "det-pass-through-schools",
    category: "aid_to_schools",
    when: { codes: ["Pass Through"], program: SCHOOL_DISTRICT },
    note: "Property taxes, penalties and fees the City collects for the Detroit Public Schools Community District and passes on",
  },
  {
    id: "det-pass-through-unemployment",
    category: "insurance_and_claims",
    when: { codes: ["Pass Through"], name: /^Unemployment Benefits$/ },
    note: "Unemployment insurance reimbursed to the State's Unemployment Insurance Agency",
  },
  {
    id: "det-pass-through-payroll",
    category: "agency_operations",
    when: {
      codes: ["Pass Through"],
      name: /^Empl W\/H|^Garnish|W\/H Taxes Payable$|^Employer Pd FICA$|^A\/R Payroll Advances$|^Fund Balance$/,
    },
    note: "Amounts withheld from employees' pay and passed on (union dues, voluntary insurance, garnishments, taxes) and pay advances",
  },
  {
    id: "det-pass-through-governments",
    category: "aid_to_local_governments",
    when: { codes: ["Pass Through"], payeeType: GOVERNMENT },
    note: "Property taxes and other collections passed on to Wayne County, the State, the Detroit Public Library, the Downtown Development Authority and other tax-increment authorities, other cities and the Great Lakes Water Authority",
  },
  {
    id: "det-pass-through-other",
    category: "other",
    when: { codes: ["Pass Through"] },
    note: "Other amounts the City held or collected for others and paid on: special assessments for business improvement zones and neighborhood associations, deposits and refunds, contract retainages, receivables and clearing entries",
  },

  // Pensions, benefits and insurance.
  {
    id: "det-pensions",
    category: "pensions",
    when: { codes: ["Employee Benefits"], name: /^Emp Benefits-Pensions$/ },
    note: "Pension benefit payments",
  },
  {
    id: "det-employee-benefits",
    category: "insurance_and_claims",
    when: { codes: ["Employee Benefits"] },
    note: "Employee and retiree health, prescription, dental, vision, life and disability coverage, flexible spending accounts and health care reserves",
  },
  {
    id: "det-retiree-health",
    category: "insurance_and_claims",
    when: { codes: ["Fixed Charges"], name: /^Retiree Health Care$/ },
    note: "Retiree health care paid to the General Retirement System",
  },
  {
    id: "det-insurance",
    category: "insurance_and_claims",
    when: { codes: ["Operating Services"], name: /^Insurance/ },
    note: "Property, liability and other insurance premiums",
  },

  // Debt.
  {
    id: "det-debt",
    category: "debt_payments",
    when: {
      codes: ["Fixed Charges"],
      name: /^Retirement Of Debt-Principal$|^Bond Sale Expense$|^Interest To HUD$|^Cost of Issuance$/,
    },
    note: "Bond principal, interest on HUD loans and bond issuance costs",
  },

  // Medical care the Health Department buys for residents.
  {
    id: "det-health-department-medical",
    category: "medical_care",
    when: {
      codes: ["Professional and Contractual Services"],
      name: /^Medical-/,
      agency: /^Detroit Health Department$/,
    },
    note: "Medical services the Health Department pays providers for (HIV/AIDS care through the Southeastern Michigan Health Association, maternal and infant health programs, hospitals)",
  },

  // Contractors, IT and professional services.
  {
    id: "det-professional-services",
    category: "contractors_and_it",
    when: { codes: ["Professional and Contractual Services"] },
    note: "Contracted services (waste hauling, environmental cleanup, engineering, security, janitorial), IT, legal, auditing and consulting, and medical examinations for other departments",
  },
  {
    id: "det-it-maintenance",
    category: "contractors_and_it",
    when: { codes: ["Operating Supplies"], name: /^Software Maintenance$|^Hardware Maintenance$/ },
    note: "Software and hardware maintenance",
  },
  {
    id: "det-demolition",
    category: "contractors_and_it",
    when: { codes: ["Operating Supplies"], name: /^Demolition & Excavation Services$/ },
    note: "Demolition of vacant buildings and excavation by contractors",
  },
  {
    id: "det-purchased-services",
    category: "contractors_and_it",
    when: {
      codes: ["Operating Services"],
      name: /^Pur Svcs-(Security|Staff Services|Police Personal Svcs|Personnel|Prisoner Care)$|^Purchased Computer Service$|^Data Com Services$|^Transcription Service$|^Photographic Service$/,
    },
    note: "Purchased security, staffing, computer, prisoner care and other services",
  },

  // Construction and capital.
  {
    id: "det-capital",
    category: "construction",
    when: { codes: ["Capital Equipment", "Capital Outlays"] },
    note: "Capital outlay: major repairs and improvements (streets, parks, buildings), vehicles, buses, equipment, land and construction in progress",
  },
  {
    id: "det-capital-misc",
    category: "construction",
    when: { codes: ["", "Non Departmental"], name: /^Acquisitions Misc$/ },
    note: "Acquisitions with no object group",
  },
  {
    id: "det-street-park-improvements",
    category: "construction",
    when: {
      codes: OTHER_EXPENSES,
      name: /^Street Improvements-Dir Cost$|^Parks,Playg(r)?ds&Rec Fac-/,
    },
    note: "Street improvements (through the Michigan Department of Transportation) and park and playground construction",
  },

  // Transfers to the City's own funds and component units.
  {
    id: "det-transfers",
    category: "transfers_within_government",
    when: {
      codes: OTHER_EXPENSES,
      name: /^Transfers To Other Funds$|^Transfer to Component Unit$/,
    },
    note: "Payments recorded as transfers to other funds and component units (the Public Lighting Authority, the Brownfield Redevelopment Authority, the Charles H. Wright Museum), which spend them again",
  },

  // Aid and grants.
  {
    id: "det-water-assistance",
    category: "aid_to_individuals",
    when: { codes: OTHER_EXPENSES, name: /^Water Retail Assistance Program$/ },
    note: "Water bill assistance for residents, paid through Wayne Metropolitan Community Action Agency",
  },
  {
    id: "det-home-repair",
    category: "aid_to_individuals",
    when: {
      codes: OTHER_EXPENSES,
      name: /^Rehab-Single Family Resid$|^Relocation Payments|^Rehabilitation Payments/,
    },
    note: "Repairs of residents' single-family homes and relocation payments under the City's housing programs, paid to contractors, an escrow bank and residents",
  },
  ...grantSplit(
    "det-grants",
    {
      codes: OTHER_EXPENSES,
      name: /^Contribution For Operations$|^Economic Development Activity$|^Public Services-Block Grant$|^Spec Activity By Subrecipient$|^Grant Contributions-Cash_$|^Rehab-Pvt-Owned Non Resid$|^Administrative Costs$/,
    },
    "Contributions for operations, economic development, block grant public services and subrecipient activities",
  ),

  // Settlements and claims.
  {
    id: "det-settlements",
    category: "other",
    when: { codes: OTHER_EXPENSES, name: /^Litigation|^Damage Claims$|^Misc Claims/ },
    note: "Settlements and judgments (paid mostly to claimants' law firms) and damage claims",
  },
  {
    id: "det-misc-expense",
    category: "other",
    when: { codes: OTHER_EXPENSES, name: /^Miscellaneous {1,2}Expense$|^Contingencies$/ },
    note: "Miscellaneous expense as the City records it (payments to the Detroit Building Authority, Detroit Employment Solutions Corporation, vehicle dealers, demolition contractors and others) and contingencies",
  },
  {
    id: "det-other-expenses-operations",
    category: "agency_operations",
    when: { codes: OTHER_EXPENSES },
    note: "Training, travel, shared services, bank charges, title and recording fees, taxes and planning studies",
  },

  // Refunds and corrections recorded against revenue accounts.
  {
    id: "det-refunds",
    category: "other",
    when: {
      codes: [
        "Non Departmental",
        "Taxes, Assessments, and Interest",
        "Sales and Charges for Services",
        "Licenses, Permits, and Inpsection Charges",
        "Fines, Forfeits and Penalties",
        "Grants, Shared Taxes, and Revenues",
        "Revenues from Use of Assets",
        "Contributions and Transfers",
        "Miscellaneous",
      ],
    },
    note: "Refunds of tax overpayments, income tax, fees, fines and grants, recorded against the revenue accounts",
  },

  // Running the City.
  {
    id: "det-pay",
    category: "agency_operations",
    when: { codes: ["Salaries and Wages"] },
    note: "Pay recorded in the checkbook (poll workers and others); never shown by person",
  },
  {
    id: "det-operations",
    category: "agency_operations",
    when: { codes: ["Operating Supplies", "Operating Services"] },
    note: "Supplies, fuel, repairs and maintenance, rent, utilities, telecommunications, tipping fees, postage, printing and advertising",
  },
];
