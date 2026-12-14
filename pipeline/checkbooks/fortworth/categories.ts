// Fort Worth's accounts (Account, Acct Descr) mapped onto the shared "what they bought" categories.
// The City's chart of accounts, as it appears in the payment register: 1xxxxxx cash and inventory
// (1025000 cash held by others: money sent to paying agents and pass-through payments; 1410xxx
// inventories bought for the warehouses); 20xxxxx payables (2010xxx payables cleared, taxes
// collected for the State, 2055xxx escrows and tax incentive reimbursements, 2060000 retainage,
// 2070xxx fees and court costs collected for the State, 2090xxx payroll withholdings passed on);
// 22xxxxx unearned revenue, escheat and deposits; 4xxxxxx revenues (a payment charged to one is a
// refund or a fee credit); 52xxxxx-58xxxxx operating expenses (531 services, 532-533 professional
// and contractual services, 541 utilities, 543-544 repairs, maintenance and rentals, 550 dues, 552
// insurance and claims, 554-555 advertising and printing, 556 raw water, 558 travel and training,
// 559 internal services); 56xxxxx supplies; 57xxxxx capital outlay; 58xxxxx debt service.
// Rules were checked by hand against each account's largest payees in FY2021-FY2026
// (run.ts --rules prints dollars by rule and account).
//
// Each row passed to the rules: code (Account), name (Acct Descr), agency (Fund Descr), program
// (the payee's name as published, used only to match the patterns below; never published) and
// payeeType ("person", "government", "organization" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

/** Grant funds: federal, state and other grants the City passes to subrecipients. */
const GRANT_FUND = /^Grants Operating|^CCPD Community Based/i;
/** Debt service funds, whose cash held by others is sent to the paying agent for bondholders. */
const DEBT_FUND = /Debt Service/i;
/** Nonprofits the City funds under contracts for services (zoo, botanic research, shelters). */
const NONPROFIT =
  /ASSOCIATION|INSTITUTE|MUSEUM|SHELTER|CLUBS? OF|FOUNDATION|CHARIT|UNITED WAY|YMCA|SALVATION ARMY|HABITAT FOR|MINISTR|VISITORS BUREAU|HALL OF|CHILD CARE ASSOCIATES|MY HEALTH MY RESOURCES|BLOODCARE|HOPE CENTER|COMMUNITY CENTERS|CATHOLIC|CENTER FOR/i;
/** Accounts that carry subrecipient payments in grant funds. */
const GRANT_ACCOUNTS = ["1025000", "5330201", "5650900", "5650901", "5590103"];

export const FTW_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions: retirement contributions sent to the Employees' Retirement Fund, death benefits and
  // court-ordered shares of pensions.
  {
    id: "ftw-retirement-contributions",
    category: "pensions",
    when: { codes: ["2090004", "2090022", "5520212"] },
    note: "PR Ded - Retirement (contributions sent to the Employees' Retirement Fund of the City of Fort Worth), PR Ded - QDRO Payments and Death Benefits",
  },

  // Insurance and claims.
  {
    id: "ftw-benefit-withholdings",
    category: "insurance_and_claims",
    when: {
      codes: [
        "2090013",
        "2090014",
        "2090021",
        "2090024",
        "2090055",
        "2090056",
        "2090058",
        "2090059",
        "2090061",
        "2090062",
        "2090083",
      ],
    },
    note: "Withholdings and City contributions for health (the 440 plan), retiree insurance, dental, vision, life and long-term disability insurance, health savings and flexible spending accounts, passed on to the plans",
  },
  {
    id: "ftw-lawsuits",
    category: "other",
    when: { codes: ["5520104", "5520114"] },
    note: "Lawsuit Payments/Settlements and Lawsuit Expenses",
  },
  {
    id: "ftw-insurance",
    category: "insurance_and_claims",
    when: { codeRanges: [[5520100, 5520299]] },
    note: "Employee and retiree health claims and pharmacy benefits (Group Health Insurance and Retiree Healthcare Trust funds), claims administration, stop-loss and reinsurance, workers' compensation, property, liability, aircraft and other insurance premiums, Medicare Advantage and Medicare premiums for retirees",
  },
  {
    id: "ftw-unemployment",
    category: "insurance_and_claims",
    when: { codes: ["5250101"] },
    note: "Unemployment compensation paid to the State",
  },

  // Payroll withholdings passed on: counted, never by person.
  {
    id: "ftw-payroll-withholdings",
    category: "agency_operations",
    when: { codeRanges: [[2090000, 2090099]] },
    note: "Payroll taxes and withholdings passed on: federal income tax and FICA (Internal Revenue Service), deferred compensation (457 plans and loans), garnishments and child support, association dues, charitable and other deductions",
  },
  {
    id: "ftw-pay-items",
    category: "agency_operations",
    when: { codes: ["5290601"] },
    note: "Wellness Incentive",
  },

  // Debt.
  {
    id: "ftw-debt-service",
    category: "debt_payments",
    when: { codeRanges: [[5810000, 5819999]] },
    note: "Debt principal and interest, bond issuance costs and handling charges",
  },
  {
    id: "ftw-paying-agent",
    category: "debt_payments",
    when: { codes: ["1025000"], agency: DEBT_FUND },
    note: "Cash Held By Others in debt service funds: money sent to the paying agent (BOKF) for bondholders",
  },

  // Money passed through grant funds to subrecipients, by payee.
  {
    id: "ftw-grant-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_ACCOUNTS, agency: GRANT_FUND, payeeType: /^person$/ },
    note: "Grant-funded contractual and other payments to people (assistance paid directly)",
  },
  {
    id: "ftw-grant-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_ACCOUNTS, agency: GRANT_FUND, payeeType: /^government$/ },
    note: "Grant-funded payments to public bodies (the Housing Authority, the county and others)",
  },
  {
    id: "ftw-grant-subrecipients",
    category: "grants_to_organizations",
    when: { codes: GRANT_ACCOUNTS, agency: GRANT_FUND },
    note: "Grant-funded payments to subrecipients and providers (United Way of Tarrant County, shelters, child care, housing and health providers)",
  },

  // Economic development incentives.
  {
    id: "ftw-incentives-governments",
    category: "aid_to_local_governments",
    when: { codes: ["5330301", "2055012"], payeeType: /^government$/ },
    note: "Economic incentive payments to local government corporations",
  },
  {
    id: "ftw-incentives",
    category: "grants_to_organizations",
    when: { codes: ["5330301", "2055012"] },
    note: "Economic Incentive Agreements and SB1523 Tax Incen Reimbs, as the accounts are named: incentive payments to businesses, event organizers and the convention and visitors bureau",
  },

  // Component units and money passed through.
  {
    id: "ftw-component-units",
    category: "transfers_within_government",
    when: { codes: ["1010800"] },
    note: "Cash - Component Units: money passed to the City's component units (the Lone Star Local Government Corporation and a public improvement district), which spend it again",
  },
  {
    id: "ftw-cash-held-by-others",
    category: "other",
    when: { codes: ["1025000"] },
    note: "Cash Held By Others outside debt service and grant funds: hotel occupancy tax and assessments passed on to the State and the Tourism Public Improvement District",
  },
  {
    id: "ftw-collected-for-others",
    category: "other",
    when: {
      codes: [
        "2010007",
        "2010008",
        "2010010",
        "2070021",
        "2070022",
        "2070023",
        "2070024",
        "2070025",
        "2070026",
        "2070027",
        "2070028",
        "2070029",
        "2070030",
        "2070031",
        "2070032",
        "2070033",
        "2070200",
      ],
    },
    note: "Sales, mixed beverage and other taxes, court costs and fees collected for the State and passed on, and the collection firm's share of court fines",
  },
  {
    id: "ftw-escrow-refunds",
    category: "other",
    when: {
      codeRanges: [
        [2010100, 2010199],
        [2055000, 2055999],
        [2230000, 2289999],
        [4000000, 4999999],
      ],
    },
    note: "Escrows, deposits, refunds and unclaimed property returned, tax foreclosure proceeds, payments charged to revenue accounts (refunds and fee credits)",
  },
  {
    id: "ftw-state-payment",
    category: "other",
    when: { codes: ["5590201", "5310310", "5650901", "5330601"] },
    note: "State Payment, Direct State Costs, Other Expense and International Affairs outside grant funds",
  },

  // Construction and capital.
  {
    id: "ftw-capital-outlay",
    category: "construction",
    when: { codeRanges: [[5700000, 5799999]] },
    note: "Capital outlay: land, buildings, improvements other than buildings (streets, water and sewer lines, parks) and equipment",
  },
  {
    id: "ftw-retainage",
    category: "construction",
    when: { codes: ["2060000"] },
    note: "Retainage Payable: amounts withheld from construction contractors and released",
  },

  // Contractual and professional services.
  {
    id: "ftw-nonprofit-contracts",
    category: "grants_to_organizations",
    when: { codes: ["5330201"], program: NONPROFIT },
    note: "Other Contractual Services paid to nonprofits that run City-funded programs and venues (the zoo, botanic research institute, museums, shelters, the convention and visitors bureau)",
  },
  {
    id: "ftw-contractual-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "5310103",
        "5320101",
        "5320102",
        "5320104",
        "5330101",
        "5330102",
        "5330104",
        "5330201",
        "5330500",
        "5330501",
        "5330502",
        "5330503",
      ],
    },
    note: "Other Contractual Services (solid waste collection, wastewater treatment by the Trinity River Authority, environmental services, technology and public safety systems, contracted operations), consultants and professional services, legal, inspection, laboratory, appraisal and survey services, temporary labor, demolition and medical services",
  },
  {
    id: "ftw-it",
    category: "contractors_and_it",
    when: { codes: ["5610110", "5610603", "5310601", "5310602", "5310606", "5310607"] },
    note: "Software licenses, minor software and IT service charges",
  },
  {
    id: "ftw-sponsorships",
    category: "grants_to_organizations",
    when: { codes: ["5500106"] },
    note: "Sponsorship Public Purpose",
  },

  // Running the City: utilities, raw water, repairs, rentals, supplies, fuel, travel, inventory.
  {
    id: "ftw-operations",
    category: "agency_operations",
    when: { codeRanges: [[5300000, 5699999]] },
    note: "Bank charges, utilities, raw water bought from the Tarrant Regional Water District, repairs and maintenance, disposal, mowing, rentals and leases, dues, advertising, printing, travel and training, supplies, chemicals, minor equipment, fuel, library materials and merchandise for resale",
  },
  {
    id: "ftw-inventory-payables",
    category: "agency_operations",
    when: {
      codeRanges: [
        [1410000, 1439999],
        [2010000, 2010099],
        [2020000, 2020000],
      ],
    },
    note: "Warehouse inventories (fuel, water and sewer parts, signals, postage), auto parts and annual contracts payable, accounts payable clearing and accrued payables",
  },
];
