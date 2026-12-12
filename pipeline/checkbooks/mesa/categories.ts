// Mesa's expense accounts mapped onto the shared "what they bought" categories. The City's chart of
// accounts: 1xxx asset and personal-services accounts, 2xxx other services, 3xxx commodities, 4xxx
// capital outlay, 5xxx debt service, 9xxx pass-throughs and other. Balance-sheet and revenue
// accounts reuse the same numbers with other names (4101 "Land Acquisition" and "Sales And Use Tax
// License"; 5102 "Bonds - Utility Revenue Principal" and "Criminal Fines"), so most rules match the
// code and its name together; refunds of revenue and amounts collected for others fall to the
// broad rules at the end. Rules were checked by hand against each account's largest payees in
// FY2016-FY2026 (run.ts --rules).
//
// Each row passed to the rules: code (Expense Code), name (Expense Name), agency (the readable
// department), program (the payee's name as cleaned by mesaCleanName, used only to match the
// patterns below; never published) and payeeType ("person", "government", "organization" or
// "unknown", from lib/privacy.ts; withheld names are "person").
import type { CategoryRule } from "../lib/category-map.ts";

/** The City's non-departmental appropriations (contributions, debt service, citywide costs). */
const CENTRAL = /^Centralized Appropriations/;
/** School districts and schools. */
const SCHOOL = /Public ?Schools|School ?District|Unified ?School|Charter ?School/i;
/** Charities and nonprofits funded from Centralized Appropriations (reviewed by name). */
const CHARITY =
  /Food ?Bank|New ?Leaf|Community ?Bridges|Empact|United ?Way|Child ?Crisis|Salvation ?Army|Red ?Cross|Family ?Promise|Community ?Action ?Network|Veterans ?Initiative|Foundation|Local ?Initiatives ?Support|Prestamos|Boxing ?Club|Paz ?De ?Cristo|Fatherhood|Health ?Care ?Alternatives|Sun ?Life ?Family ?Health|Circle ?the ?City|Performing ?Arts|idea ?Museum/i;
const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

/** Pension contributions and pension-system accounts, by name. */
const PENSION =
  /^(Pension - |Employers? (Police|Fire) Pension|(Police|Fire) Pension$|(Fire|Police) PSPRS Unfunded|PSPRS Interest|(Employers )?(Fire|Police|Elect(ed)?) Defined Contribution|Employers (Fire|Police) Alternate Contribution|Elected Officials$|Employers Elected Officials Pension|(Employers )?AZ State Retirement$)/;

/** Health, dental, vision, disability, life and liability plans and their claims and fees. */
const INSURANCE =
  /^(Insurance$|Insurance Benefits|Medical Claims|Rx Claims|Dental Claims|Workers Comp Claims|Property and Public Liability Claims|Property Damage Claims|Miscellaneous Claims|Damages\/Tort Claims|Stop Loss Premium|Life Insurance Premium|EAP Premium|Other Ins Premiums|Administrative Fees$|Network Access Fee|FSA |Medical Administration Fees|Dental Administration Fees|Fire Employment Health Trust|Vision$|Employers Vision|Retirees\/COBRA Vision|FSA Medical|FSA Dependent|Short Term Disability|(Employers )?AZ State LTD|Insurance Payable-Retirees|A\/R-Stop Loss|Health-|Dental-|Supplemental Life-)/;

/** Pay and amounts withheld from pay and passed on (never shown by person). */
const PAY =
  /^(Salary and Benefits|Wages$|Overtime$|Payroll Taxes|Miscellaneous Benefits|Personal Services CIP Overhead|Net Payroll|Direct Deposit|Assignment$|Garnishments|Mesa United Way Fund|Miscellaneous$|Social Security|Medicare$|Federal Tax Levies|State Tax Levies|Accrued Payroll Liability|Great West Fire 457|Employers Great West Fire 457|Deferred Compensation|Misc\. W\/H Payable|Backup Witholding Payable|Accr Misc Benefits)/;

/** Debt service: bond and note principal and interest, refunding, issuance costs. */
const DEBT =
  /^(Bonds - |Notes - |Refunding Advance$|Bond Issuance Costs$|Contingency-Potential Bond Refunding)/;

/** Housing vouchers, rental and utility assistance, and family self-sufficiency escrow. */
const HOUSING_AID =
  /^(Housing Assistance Payments|Sect 8 Port In HAP|Sect 8 Overpaid Assistance|Utility Assistance Payments|FSS Escrow HAP|Housing Assistance Deposits|Utility Assistance Deposits|Rental Assistance Payments|Other Housing Assistance|MHA F\.S\.S\. Contingent Liability|Housing Interest Expense|Relocation Assistance)/;

/** Capital outlay: land, buildings, infrastructure systems, equipment and vehicles. */
const CAPITAL =
  /^(Land Acquisition|Right Of Way Acquisition|Easements And Extraction Rights|Water Rights|Building and Improvements Acquisition|Architectural Services|Construction - |Office Equipment and Furniture|Computer Equipment|Telecommunication Equipment|Other Machinery And Equipment|Vehicles$|Heavy Equipment|Streets and Signals|Transit Systems|Electric Systems|Gas Systems|Water Systems|Waste Water Systems|Storm Sewer System|Lighting$|Joint Equity Multi-City Assets|District Cooling|Falcon Field$|Art And Historical Treasures|Purchase or Licensed Software|Other Intangibles|Contracts Payable-Retained)/;

/** Professional, technical and contracted services, software and IT. */
const CONTRACTS =
  /^(Accounting and Auditing|Collections$|Commercial Facilities|Consulting$|Engineering$|Janitorial|Legal$|Temp Services|Managed Print Services|Pro Tem Judges|Software License Renewal and Maintenance|Technology Services|Other Professional {1,2}Services|Other Contractual Services|Software$)/;

/** Running the City: supplies, utilities, fuel, rents, repairs, travel, training, fees. */
const OPERATIONS =
  /^(Petty Cash|Stores Inventory|Prepaid Expenses|Advertising|Concessions And Catering|Print Service Charges|Printing and Publishing|Rents \/ Leases|Credit Card Fees|Utilities$|Telecommunications$|Building Maintenance and Repair|Grounds Maintenance and Repair|Office Equipment Repair|Other Maintenance and Repair|Vehicle and Operational Equipment (Usage|Repair)|Green Waste Disposal|Solid Waste Recycling|Landfill$|Association Dues|Subscriptions and Educational Materials|Training$|Meetings and Conferences|Education Reimbursement|Other Staff Development|Travel$|Bus Pass Reimbursement|Mileage Reimbursement|Moving and Related Expenses|Fees and Charges|Office Supplies|Postage\/Shipping|Safety Supplies|Other Supplies|Minor Equipment|Library Materials|STAR Awards|Safety Awards|Other Recognition Awards|Materials and Supplies|Merchandise For Resale|Electricity|Natural Gas|Water$|Chemicals|Temporary Traffic Control|Ammunition|Aviation Fuel And Lubricants|Vehicle and Equipment (Parts and Supplies|Fuel)|Warehouse Inventory Adjustments|Warehouse Cost of Goods Sold|Bank Services Charges|Phone Pass Through|Pass Through Telecommunications|MPS Charges)/;

/** Revenue accounts (refunds and repayments of taxes, licenses, permits, fees, fines, rentals,
 *  sales, grants and contributions). */
const REVENUE =
  /(Tax|Fees?$|Fee -|Fines|License|Permits|Rentals?|Rentls|Admissions|Concessions-|Sales|Revenues?\b|Grants$|IGA$|Contributions?$|Contribution In Aid|Donations|Sponsorship|Recovery of Prior Year|Penalties|^Programs$|^Events$|Sports Leagues|Classes and Workshops|Field Trip|Service Charge|Svc Chg|Infrastructure Revenue|Capital Recovery|- Recycling|Vending Machines|Lease Of Land|Forfeited|Property Damages|Special Assessment|Police Seizures|Aid To Courts|^JCEF$|Program Income|Cemetery|Transport Service|Artwork|Flo-Rider|Miscellaneous Pass Through|Labor Fees|Elec and Phone Line|Sale Of City Property|Sale of City Property|Retiree Drug Subsidy|Merchandise-Taxable|Water Connection|Engineering Charges|Inspection Fees|Service Agreement$)/i;

export const MESA_CATEGORY_RULES: readonly CategoryRule[] = [
  // Contributions from the City's non-departmental appropriations, split by who was paid.
  {
    id: "mesa-central-schools",
    category: "aid_to_schools",
    when: { codes: ["1009", "2009", "2180", "2181"], agency: CENTRAL, program: SCHOOL },
    note: "Contributions and contracts paid from Centralized Appropriations to school districts (Mesa Public Schools, Gilbert Public Schools)",
  },
  {
    id: "mesa-central-charities",
    category: "grants_to_organizations",
    when: { codes: ["1009", "2009", "2180", "2181"], agency: CENTRAL, program: CHARITY },
    note: "Contributions and human-services contracts paid from Centralized Appropriations to charities and nonprofits (food banks, A New Leaf, Community Bridges, Empact, United Way, foundations)",
  },
  {
    id: "mesa-central-contributions-people",
    category: "aid_to_individuals",
    when: { codes: ["1009", "2009"], agency: CENTRAL, payeeType: PERSON },
    note: "Contributions paid through cash clearing and Community Spirit Contributions to people or withheld payees",
  },
  {
    id: "mesa-central-contributions-governments",
    category: "aid_to_local_governments",
    when: { codes: ["1009", "2009"], agency: CENTRAL, payeeType: GOVERNMENT },
    note: "Contributions paid through cash clearing to public bodies (Maricopa County Human Services)",
  },
  {
    id: "mesa-central-contributions",
    category: "grants_to_organizations",
    when: { codes: ["1009", "2009"], agency: CENTRAL },
    note: "Contributions paid from Centralized Appropriations through cash clearing and Community Spirit Contributions to nonprofits, museums, clubs and community centers",
  },

  { id: "mesa-pensions", category: "pensions", when: { name: PENSION } },
  {
    id: "mesa-insurance",
    category: "insurance_and_claims",
    when: { name: INSURANCE },
    note: "Self-insured employee and retiree health, dental and vision claims and administration, flexible spending, disability, life insurance, workers' compensation and property and liability claims",
  },
  {
    id: "mesa-pay",
    category: "agency_operations",
    when: { name: PAY },
    note: "Pay and amounts withheld from pay and passed on (taxes, garnishments, deferred compensation, United Way); counted, never by person",
  },
  { id: "mesa-debt", category: "debt_payments", when: { codeRanges: [[5000, 5999]], name: DEBT } },
  {
    id: "mesa-bonds-payable",
    category: "debt_payments",
    when: { codes: ["2181"], name: /^G O Bonds Payable$/ },
  },
  {
    id: "mesa-advance-to-agency",
    category: "debt_payments",
    when: { codes: ["1174"], name: /^Advances Due From Other Agencies$/ },
    note: "Advances to another agency (Valley Metro Rail): a loan made, recorded as a receivable",
  },
  {
    id: "mesa-housing-aid",
    category: "aid_to_individuals",
    when: { name: HOUSING_AID },
    note: "Housing Choice Voucher payments to landlords, rental and utility assistance, and family self-sufficiency escrow paid out",
  },
  {
    id: "mesa-utility-aid",
    category: "aid_to_individuals",
    when: { codes: ["2140", "2141", "2143"], name: /HAP|Overpaid Assistance/ },
  },
  {
    id: "mesa-capital",
    category: "construction",
    when: { codeRanges: [[1000, 4999]], name: CAPITAL },
  },
  {
    id: "mesa-contracts",
    category: "contractors_and_it",
    when: { name: CONTRACTS },
    note: "Professional, contracted and IT services, including the water treatment, light rail and bus service the City buys from Phoenix, Valley Metro and the Regional Public Transportation Authority",
  },
  { id: "mesa-operations", category: "agency_operations", when: { name: OPERATIONS } },
  {
    id: "mesa-transfers-out",
    category: "transfers_within_government",
    when: { codes: ["9111"], name: /^Transfers Out$/ },
  },
  {
    id: "mesa-housing-admin-fees",
    category: "agency_operations",
    when: { codes: ["2852"], name: /^Housing Admin Fees$/ },
    note: "Administrative fees for vouchers administered with other housing authorities",
  },

  // Refunds, deposits returned, and money collected for others and passed on.
  {
    id: "mesa-collected-for-others",
    category: "other",
    when: {
      name: /^(Court Payable|Special District Taxes Pass Through|A\/R-Other Governments|MAC Foundation Payable|MAC Advance Ticket Sales|Amphitheatre Advance Ticket Sales|Art Sales Revenue Due to Artist|Consigned Tickets Payable|Maricopa County Anti-Racketeering Payable|Police Property Seizure Payable|Sales Tax Payable|Use Tax Payable|State Highway User Revenue Fund Payable)/,
    },
    note: "Court surcharges, fines and restitution collected for the State, the county and victims, ticket sales collected for performers and promoters, and taxes and assessments collected for others, passed on",
  },
  {
    id: "mesa-refunds-and-deposits",
    category: "other",
    when: {
      name: /(Refund|Deposits?$|Deposits-|Cash Bonds|Performance Bonds|Overpayment Liability|Stale Dated Checks|Prepaid Classes|Advances For Service Orders|Payments in Advance|Other Accrued Expenses|Cash Clearing|Accounts Payable Clearing|Bond Clearing|Cis Clearing|A\/R-|Transit Passes|Cash Over\/Short|Internal Charges|Community Spirit Contributions)/,
    },
    note: "Refunds of utility deposits and credit balances, deposits and bonds returned, overpayments refunded, reissued stale-dated checks, and clearing accounts",
  },
  {
    id: "mesa-revenue-refunds",
    category: "other",
    when: { name: REVENUE },
    note: "Refunds and repayments recorded against the City's revenue accounts (taxes, licenses, permits, fees, fines, rentals, grants and intergovernmental agreements, sales and contributions)",
  },
];
