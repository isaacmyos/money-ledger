// Los Angeles payment lines mapped onto the shared "what they bought" categories. Each row passed to
// the rules: code (the payment system, data_source: FMS, LADWP, HARBOR-ERP or LAWA-SAP), name (the
// City's expenditure class, expenditure_type; for Harbor lines from the new system, which leave it
// blank, the account name), program (account_name: the FMS appropriation account, the LADWP fund),
// agency (the readable department) and payeeType ("person", "government", "organization" or
// "unknown", from lib/privacy.ts; withheld names are "person").
//
// The FMS classes are broad (Supplies & Other Services holds contracts, health-plan payments,
// liability payouts and sanitation hauling alike), so its rules also read the account name. LAWA
// publishes every Airports line under one class and one account, which says nothing about what was
// bought; those lines stay in "other". Rules were checked by hand against each class's and
// account's largest payees in FY2018-FY2026 (run.ts --rules).
import type { CategoryRule } from "../lib/category-map.ts";

const FMS = ["FMS"];
const DWP = ["LADWP"];
const HARBOR = ["HARBOR-ERP"];
const LAWA = ["LAWA-SAP"];

/** Contracted services, professional and IT work, named in an FMS account or a Harbor class. */
const CONTRACTED =
  /CONTRACTUAL|PROFESSIONAL|CONSULT|OUTSIDE COUNSEL|LITIGATION$|DESIGN|PLANNING|ENGINEERING|ENGINEER|ARCH|INFORMATION|INFO\.? ?SYS|INFORMATIN|SOFTWARE|SOFTWARD|SFTWARE|COMP(UTER)? MA?I?N?T|COMP MTC|IT IMPLEMENTATION|IT HARDWARE|AUDIT|LEGAL|ENVIRON(MENT)? ASSESS|SECURITY|SCURITY|APPRAISAL|ELECTIONS|TRANSIT OPERATIONS|BIKESHARE|TEMPORARY|FINANCIAL SERVICES|FINANCE AND ACCOUNTING|CONSTR(UCTION)?\.? ?(MGMT|MANAGEMENT)|CONTRACT PROGRAMMING|CLEAN TRUCK (PRG|PROGRAM) ADMIN|PUBLIC RELATIONS/i;

/** Social-service, legal-aid, workforce and cultural grant accounts (paid to nonprofits). */
const SOCIAL =
  /HOMELESS(NESS)? PREVENTION|EVICTION DEFENSE|FAIR HOUSING|CULTURAL GRANTS|LEGAL AID|DOMESTIC VIOLENCE|VIOLENCE INTERVENTION|\bGANG\b|WIOA|HOPWA|SUMMER FOOD|CHILD CARE|STREET STRATEGIES|INSIDE SAFE|PROVIDERS PROG/i;

/** Rental and other emergency assistance paid for tenants and households. */
const RENT_AID =
  /RENTAL ASSISTANCE|ERAP|RENT RELIEF|EMERGENCY RENTAL|RENTAL SUBSIDY|TENANT ASSISTANCE|GUARANTEED (BASIC )?INCOME|BASIC INCOME|DIRECT CASH/i;

/** Health, workers' compensation, property and liability insurance. */
const INSURANCE =
  /HEALTH CARE PLAN|INSURANCE|INS\.|\bINS$|WORKERS'? COMP|MARINE LIABILITY|PILOTAGE LIAB|LIABILITY INSURANCE|EMP(LOYEE|\.)? BENEFITS/i;

/** Liability payouts, judgments, settlements and claims. */
const SETTLEMENTS =
  /LIABILITY PAYOUTS|LIABILITY CLAIMS|JUDG(E)?MENT|CLAIMS AND SETTLEMENTS|CLAIMS & SETTLEMENT|CLAIM&STLMNT|LITIGTN\/CLAIMS|LITIGATION \/ CLAIMS|LITIGATION AND CLAIMS|DAMAGES AND LOSSES|SETTLEMENT|STOP NOTICES/i;

/** Bond and loan principal and interest, refunding and issuance costs. */
const DEBT =
  /DEBT SERVICES|BOND REDEMPTION|BOND INTEREST|PRINCIPAL FUND|INTEREST FUND|MATURED BONDS|MATURED INTEREST|COMMER\w*AL PAPER|HARBOR REVENUE FUND 702|LOAN REPAYMENT|REPAYMENT OF/i;

/** Capital construction, capital equipment and capital-project clearing accounts. */
const CAPITAL =
  /CAPITAL CONSTR|CONSTRUCTION SERVICES|CIP$|CIP ADJUSTMENT|EQUIP\.? ACQUISITIONS|EQUIPMENT ABOVE|EQUIP OVER 5K|CAPITALIZED|ASSET PURCHASE CLEARING|CONSTRUCTION IN PROGRESS|CONTRACT RETENTION|^59993$|TRANSPORTATION\/CONSTRUCTION EQUIPMENT|MIS EQUIPMENT|ESA - LAW ENFORCEMENT EQUIPMENT/i;

/** Money the City holds or collects for others and passes on, refunds and balance-sheet clearing. */
const PASSED_ON =
  /DEPOSITS PAYABLE|DUE TO (OTHER GOVERNMENTS|GRANTOR|OTHER AGENCIES)|PASSTH|PASS-THROUGH|CONTRACTS PAYABLE|OTHER SHORT-TERM LIABILITIES|^ACCOUNTS PAYABLE$|DEFERRED REVENUES|CUSTOMER DEPOSIT|REFUNDS AND REIMBURSEMENTS|POLLUTION COST RECOV|REIMBURSABLE COSTS|CHINA SHP|GASB49|DEFE[RF]+ED EXP|DEF\. EXP|CLEARING|NOT ENTERED|EXPENSE DEFAULT|NON-?OPER/i;

/** FMS revenue classes: refunds and repayments of taxes, fees, permits, fines, grants and other
 *  revenue the City received. */
const REVENUE =
  /TAX|REVENUES?$|FEES?\b|CHARGES|PERMITS|LICENSES|FINES|ASSESSMENTS|INVESTMENT EARNINGS|PROGRAM INCOME|GRANTS\/AGREEMENTS|REIMB FROM|DONATIONS|FRANCHISES|DAMAGE SETTLEMENTS|SALE OF FIXED|QUASI-EXTERNAL|OTHER INTERGOVTL|OTHER FINANCING SOURCES|DEPT SERVICES|GEN GOVT SERVICES|SAFETY SERVICES|RENTS AND CONCESSIONS|CURB REPAIRS|REVENUE FROM OTHER AGENCIES/i;

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;
const ORGANIZATION = /^(organization|unknown)$/;

export const LA_CATEGORY_RULES: readonly CategoryRule[] = [
  // Balance-sheet classes first: what they carry is not a purchase of the paying department.
  {
    id: "la-pension-custodian",
    category: "transfers_within_government",
    when: { name: /^SHORT-TERM INVESTMENTS$/ },
    note: "The City Employees' Retirement System and Fire and Police Pensions placing pension and retiree health trust money with their investment custodian (The Northern Trust Company).",
  },
  {
    id: "la-payroll-withholdings",
    category: "agency_operations",
    when: { name: /^ACCRUED WAGES/ },
    note: "Amounts withheld from City employees' pay and passed on: federal and state income tax, deferred compensation, union dues, relief associations and hiring-hall benefits. Part of pay, never shown by person.",
  },
  {
    id: "la-pension-contributions",
    category: "pensions",
    when: { name: /PENSION\/RETIREMENT CONTRIBUTION|RETIREMENT CONTRIBUTIONS/ },
  },
  {
    id: "la-health-plan-providers",
    category: "insurance_and_claims",
    when: { codes: FMS, program: /^PAYMENTS - PROVIDERS$/ },
    note: "Premiums and claims paid to the City's employee and retiree health, dental, life and disability plans.",
  },
  {
    id: "la-insurance",
    category: "insurance_and_claims",
    when: { name: INSURANCE },
  },
  {
    id: "la-insurance-accounts",
    category: "insurance_and_claims",
    when: { codes: FMS, program: /INSURANCE|WORKERS' COMPENSATION/ },
  },
  {
    id: "la-settlements",
    category: "other",
    when: { name: SETTLEMENTS },
  },
  {
    id: "la-settlement-accounts",
    category: "other",
    when: { codes: FMS, program: SETTLEMENTS },
    note: "Liability payouts, judgments and settlements paid from the City's liability claims accounts.",
  },
  { id: "la-debt", category: "debt_payments", when: { name: DEBT } },
  { id: "la-debt-accounts", category: "debt_payments", when: { codes: FMS, program: DEBT } },
  {
    id: "la-epayables",
    category: "agency_operations",
    when: { codes: FMS, name: /^WARRANTS PAYABLE$/ },
    note: "Settlements of the City's ePayables card program with its bank; the suppliers paid by card are not named in the dataset.",
  },
  {
    id: "la-fms-construction",
    category: "construction",
    when: { codes: FMS, name: /^(IMPROVEMENTS OTHER THAN BUILDINGS|CAPITAL OUTLAYS)$/ },
  },
  {
    id: "la-construction",
    category: "construction",
    when: { name: CAPITAL },
  },

  // FMS contributions to other agencies: split by what the account pays for and who is paid.
  {
    id: "la-contributions-rent-aid",
    category: "aid_to_individuals",
    when: { codes: FMS, name: /^CONTRIBUTIONS TO OTHER AGENCIES$/, program: RENT_AID },
  },
  {
    id: "la-contributions-person",
    category: "aid_to_individuals",
    when: { codes: FMS, name: /^CONTRIBUTIONS TO OTHER AGENCIES$/, payeeType: PERSON },
  },
  {
    id: "la-contributions-government",
    category: "aid_to_local_governments",
    when: { codes: FMS, name: /^CONTRIBUTIONS TO OTHER AGENCIES$/, payeeType: GOVERNMENT },
    note: "Payments to other public bodies: the Los Angeles Homeless Services Authority, Metro, the County and others.",
  },
  {
    id: "la-contributions-transit-operators",
    category: "contractors_and_it",
    when: { codes: FMS, name: /^CONTRIBUTIONS TO OTHER AGENCIES$/, program: /TRANSIT/ },
    note: "DASH and commuter bus service run for the City by contracted operators.",
  },
  {
    id: "la-contributions-organization",
    category: "grants_to_organizations",
    when: { codes: FMS, name: /^CONTRIBUTIONS TO OTHER AGENCIES$/, payeeType: ORGANIZATION },
  },

  // FMS operating classes.
  {
    id: "la-bid-assessments",
    category: "other",
    when: { codes: FMS, program: /^BID +GENERAL$|BUSINESS IMPROVEMENT DISTRICT/ },
    note: "Business improvement district and tourism marketing district assessments the City collects and passes on to the districts' owners' associations.",
  },
  {
    id: "la-fms-rent-aid",
    category: "aid_to_individuals",
    when: { codes: FMS, name: /^SUPPLIES & OTHER SERVICES$/, program: RENT_AID },
  },
  {
    id: "la-fms-social-grants",
    category: "grants_to_organizations",
    when: {
      codes: FMS,
      name: /^SUPPLIES & OTHER SERVICES$/,
      program: SOCIAL,
      payeeType: /^organization$/,
    },
    note: "Homelessness, housing, youth, family and workforce programs paid to nonprofits.",
  },
  {
    id: "la-fms-contracted",
    category: "contractors_and_it",
    when: {
      codes: FMS,
      name: /^(SUPPLIES & OTHER SERVICES|PROFESSIONAL & +SPECIALIZED SERVICES)$/,
      program: CONTRACTED,
    },
  },
  {
    id: "la-fms-professional",
    category: "contractors_and_it",
    when: { codes: FMS, name: /^PROFESSIONAL & +SPECIALIZED SERVICES$/ },
  },
  {
    id: "la-fms-construction-accounts",
    category: "construction",
    when: {
      codes: FMS,
      name: /^SUPPLIES & OTHER SERVICES$/,
      program: /^CONSTRUCTION (EXPENSE|MATERIALS)$/,
    },
  },
  {
    id: "la-fms-operations",
    category: "agency_operations",
    when: { codes: FMS, name: /^(SUPPLIES & OTHER SERVICES|PERSONNEL SERVICES)$/ },
    note: "Supplies, fuel, sanitation hauling and disposal, leases, communications, maintenance and other costs of running City departments.",
  },
  {
    id: "la-passed-on",
    category: "other",
    when: { name: PASSED_ON },
    note: "Money the City holds or collects for others and passes on (school fees collected for the school district, deposits, amounts due to grantors and other governments), refunds and accounting clearing lines.",
  },
  {
    id: "la-revenue-refunds",
    category: "other",
    when: { codes: FMS, name: REVENUE },
    note: "Refunds and repayments recorded against the City's revenue classes (taxes, fees, permits, grants).",
  },

  // Water and Power.
  {
    id: "ladwp-power-water-purchases",
    category: "agency_operations",
    when: {
      codes: DWP,
      name: /^(PURCHASED WATER\/POWER|FUEL FOR GENERATION|JOINT-POWER CONTRACTS)$/,
    },
    note: "Power, water and generating fuel bought by the Department of Water and Power, including its shares of joint power projects.",
  },
  {
    id: "ladwp-contracted",
    category: "contractors_and_it",
    when: {
      codes: DWP,
      name: /^(PROFESSIONAL SERVICES|OTHER OUTSIDE SERVICES|OPERATION AND MAINTENANCE SERVICES|INDUSTRIAL GRAPHICS SERVICES)$/,
    },
  },
  {
    id: "ladwp-other-directs",
    category: "other",
    when: { codes: DWP, name: /^OTHER DIRECTS AND REBATES$/ },
    note: "The Department of Water and Power's class for rebates to customers, payments to project trustees and other direct charges; the dataset gives no finer account.",
  },
  {
    id: "ladwp-operations",
    category: "agency_operations",
    when: {
      codes: DWP,
      name: /^(MATERIALS AND SUPPLIES|RENTALS AND LEASES|UTILITY SERVICES|POSTAL SERVICES|TRAVEL|SPONSORSHIPS AND ADVERTISING|PROPERTY TAXES|NON-BUDGETED ITEM|LABOR REGULAR)$/,
    },
  },

  // Port of Los Angeles.
  {
    id: "harbor-subsidies",
    category: "grants_to_organizations",
    when: { codes: HARBOR, name: /SUBS\b|SUBSID|INCENTIVE|SPONSORSH/i },
    note: "Clean Truck Program, container and customer environmental incentives, and event sponsorships paid by the Port.",
  },
  {
    id: "harbor-contracted",
    category: "contractors_and_it",
    when: { codes: HARBOR, name: CONTRACTED },
  },
  {
    id: "harbor-operations",
    category: "agency_operations",
    when: {
      codes: HARBOR,
      name: /MAINT|PARTS|MATERIALS|SUPPL|TOOLS|EQUIP|FUEL|TELEPHONE|TELECOM|SERVICE$|RENTAL|LEASE|TRAVEL|TL & EXP|TRAINING|REGISTRATION|MEMBERSHIP|SUBSCRIPTION|BOOKS|ADVERTISING|PUBLICATIONS|PROMOTIONAL|POSTAGE|PRINTING|GRAPHIC|PERMITS|TAXES|CITY SVC|WASTE COLLECTION|LANDSCAPE|INVENTORY|UNIFORMS|LAND VEHICLES|DATA PROCESSING|OPER(ATING|ATIONAL)? ?(EXP|MATERIALS)|MISC\.? OTHER OPER|WATER SERVICE|ELECTRIC SERVICE|GAS SERVICE|DREDG|WHARVES|OFFICE SUP|SHRINKAGE|DISCOUNT|SALARIES|ALLOWANCES|TUITION|ACCOMMODATION|PREPAID|CUSTOMER SERVICE|SALES TAX|CITY SERVICES|FREIGHT|ACCOUNTS PAYABLES?$|WITHHOLD/i,
    },
    note: "The Port's accounts for maintenance, parts and supplies, equipment, fuel, utilities, rentals, travel, training, fees and City services.",
  },

  // Airports.
  {
    id: "lawa-one-class",
    category: "other",
    when: { codes: LAWA },
    note: "Los Angeles World Airports publishes every line under one class and account, Supplies and Other Services, so what was bought cannot be told from the data.",
  },
];
