// Kansas City's accounts (account, account_descr) mapped onto the shared "what they bought"
// categories. The City's chart of accounts, as it appears in the payments: 1xxxxx cash, advances
// and receivables; 2xxxxx payables (21xxxx warrants, retainage and payroll withholdings, 23xxxx
// deposits held for others); 4xxxxx revenues (a payment charged to one is a refund); 5xxxxx bond
// proceeds and transfers in; 60xxxx pay and benefits (601 wages, 603 pension and retiree health);
// 61xxxx contractual services (610 professional, 611 construction and engineering, 612-613
// advertising, postage and printing, 614 insurance, 615 utilities, 616 repairs and maintenance, 617
// rentals, 618 contributions, awards and client care, 619 other contracts); 62xxxx supplies;
// 63xxxx land, buildings, improvements and equipment; 64xxxx lease payments and pass-through
// money; 74xxxx debt service; 90xxxx transfers out. Rules were checked by hand against each
// account's largest payees in FY2017-FY2026 (run.ts --rules).
//
// Each row passed to the rules: code (account), name (account_descr), agency (the cost center),
// program (the payee's name as published, used only to match the patterns below; never published)
// and payeeType ("person", "government", "organization" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
/** The Tax Increment Financing Commission, a public body the City created, paid tax increment. */
const TIF_COMMISSION = /TAX INCREMENT FINANCING COM/i;
/** School districts (not apartment buildings in former schools). */
const SCHOOL = /^(?!.*APARTMENT).*(SCHOOL DIST|SCHOOL DISTRICT|PUBLIC SCHOOLS|QUALITY SCHOOLS)/i;
/** Public transportation, sports and port authorities, the State and other public bodies. */
const PUBLIC_BODY =
  /AREA\s+TRANSPORTATION|STREETCAR AUTHORITY|SPORTS? AUTHORITY|PORT AUTHORITY|STATE OF MISSOURI|\bCOUNTY (FINANCE|COLLECTOR|COLLECTION|TREASURER)|SHERIFF|BOARD OF (POLICE|ELECTION)|HOUSING AUTHORITY|LAND BANK/i;
/** The City's public hospital system (Truman Medical Centers, now University Health). */
const PUBLIC_HOSPITAL = /TRUMAN MEDICAL|UNIVERSITY HEALTH/i;
/** Retirement systems and the pension custodian. */
const PENSION_PAYEE = /RETIREMENT SYSTEM|NORTHERN TRUST|PENSION/i;

/** Pay and payroll withholdings passed on (taxes, deferred compensation, union dues, garnishments). */
const PAYROLL_PAYABLES: readonly (readonly [number, number])[] = [
  [212000, 212499],
  [213200, 213999],
  [215000, 215199],
  [215300, 215349],
];
/** Benefit withholdings passed on to insurers and plans. */
const BENEFIT_PAYABLES: readonly (readonly [number, number])[] = [
  [212500, 212599],
  [213100, 213199],
  [215350, 215399],
];

export const KC_CATEGORY_RULES: readonly CategoryRule[] = [
  // By payee first: the Tax Increment Financing Commission is paid tax increment under several
  // accounts (most often "Wages-Reg Full Time Employees", with lines of $0).
  {
    id: "kc-tif-commission",
    category: "transfers_within_government",
    when: { program: TIF_COMMISSION },
    note: "Tax increment passed to the Tax Increment Financing Commission, a public body created by the City, which pays it on to TIF projects and their debt",
  },

  // Pensions: the City's contributions and employees' withholdings sent to its retirement systems.
  {
    id: "kc-pension-contributions",
    category: "pensions",
    when: { codeRanges: [[603000, 603349]] },
    note: "Employee Pension, Fire Pension System and their retiree health accounts: the City's payments to its retirement systems",
  },
  {
    id: "kc-pension-payables",
    category: "pensions",
    when: { codeRanges: [[215200, 215299]] },
    note: "Pension Payable, FF Pension Payable, EO and EMS pension payables: employees' contributions withheld and sent to the retirement systems",
  },
  {
    id: "kc-warrants-pension",
    category: "pensions",
    when: { codes: ["210000"], program: PENSION_PAYEE },
    note: "Warrants Payable remitted to the retirement systems and their custodian (The Northern Trust Company)",
  },

  // Insurance and claims.
  {
    id: "kc-insurance",
    category: "insurance_and_claims",
    when: { codeRanges: [[614000, 614999]] },
    note: "Insurance (the employee health plan, paid to Blue Cross and Blue Shield of Kansas City), property, liability and excess workers' compensation insurance",
  },
  {
    id: "kc-medical-claims",
    category: "insurance_and_claims",
    when: { codes: ["610260", "610400"] },
    note: "Medical, Dental & Surgical Services and Workers Compensation-Medical: employee and injured-worker medical claims",
  },
  {
    id: "kc-benefit-payables",
    category: "insurance_and_claims",
    when: { codeRanges: BENEFIT_PAYABLES },
    note: "Withholdings for flexible spending, vision, dental, life and disability insurance and the post-employment health plan, passed on to the plans",
  },

  // Pay and payroll withholdings: counted, never by person.
  {
    id: "kc-payroll-payables",
    category: "agency_operations",
    when: { codeRanges: PAYROLL_PAYABLES },
    note: "Payroll taxes and withholdings passed on: FICA, federal and state income tax, deferred compensation, union dues, garnishments",
  },
  {
    id: "kc-warrants-payable",
    category: "agency_operations",
    when: { codes: ["210000", "216000"] },
    note: "Warrants Payable: payroll funding and withholdings sent to banks, the Treasury, the Missouri Department of Revenue and deferred-compensation plans",
  },
  {
    id: "kc-pay",
    category: "agency_operations",
    when: {
      codeRanges: [
        [600000, 602999],
        [603350, 609999],
      ],
    },
    note: "Wages, severance and allowances paid by check (payroll itself is not in the datasets)",
  },

  // Debt.
  {
    id: "kc-debt-service",
    category: "debt_payments",
    when: { codeRanges: [[740000, 749999]] },
    note: "Principal, interest, fiscal agent, remarketing and stand-by fees, bond issue costs and arbitrage rebates",
  },
  {
    id: "kc-lease-payments",
    category: "debt_payments",
    when: { codes: ["644050"] },
    note: "Lease Payment (DS): payments on lease-purchase agreements (Banc of America, PNC)",
  },
  {
    id: "kc-bond-proceeds",
    category: "debt_payments",
    when: { codes: ["485100", "590000"] },
    note: "Bond proceeds and premiums netted against the refunding payments they funded",
  },
  {
    id: "kc-cash-with-trustee",
    category: "debt_payments",
    when: { codes: ["120300", "121100"] },
    note: "Cash With Trustee: money sent to bond trustees and escrow agents, less payments made from trustee-held funds",
  },

  // Pass-through money, contributions and contracts with outside agencies, split by who was paid.
  {
    id: "kc-pass-through-hospital",
    category: "medical_care",
    when: { codeRanges: [[645000, 645999]], program: PUBLIC_HOSPITAL },
    note: "Non-Profit Pass Thru to Truman Medical Centers (University Health): health care for people without insurance",
  },
  {
    id: "kc-outside-schools",
    category: "aid_to_schools",
    when: { codes: ["645050", "645100", "618050", "619080", "618200"], program: SCHOOL },
    note: "Pass-through money, contributions and awards paid to school districts",
  },
  {
    id: "kc-outside-people",
    category: "aid_to_individuals",
    when: { codes: ["645050", "645100", "618050"], payeeType: PERSON },
    note: "Pass-through money and contributions paid to people",
  },
  {
    id: "kc-outside-contracts-people",
    category: "contractors_and_it",
    when: { codes: ["619080"], payeeType: PERSON },
    note: "Contracts with Non-Municipal Agencies paid to people (or to firms whose names read as a person's)",
  },
  {
    id: "kc-outside-governments",
    category: "aid_to_local_governments",
    when: { codes: ["645050", "645100", "618050", "619080"], program: PUBLIC_BODY },
    note: "Paid to public bodies: the Kansas City Area Transportation Authority, the Streetcar Authority, the Jackson County Sports Authority, the State of Missouri, county finance offices and sheriffs (jail contracts)",
  },
  {
    id: "kc-governmental-pass-through",
    category: "aid_to_local_governments",
    when: { codes: ["645050"] },
    note: "Governmental Pass Thru (wired to the banks of the governments receiving it)",
  },
  {
    id: "kc-outside-organizations",
    category: "grants_to_organizations",
    when: {
      codes: ["645100", "618050", "619080", "610700", "618520", "618980", "648900"],
    },
    note: "Non-Profit Pass Thru, Contributions, Contracts with Non-Municipal Agencies, Midtown Housing Contributions and TIF Reimbursements: the Convention and Visitors Bureau, legal aid, animal care, the zoo, economic development corporations and developers",
  },
  {
    id: "kc-client-care",
    category: "medical_care",
    when: { codes: ["618540", "618560", "618570", "618580", "618600"] },
    note: "Health education and prevention, case-managed client care and indigent medical support bought by the Health Department (Ryan White HIV/AIDS and other health programs)",
  },

  // Settlements, awards and refunds.
  {
    id: "kc-settlements",
    category: "other",
    when: { codes: ["618200", "618450", "618500", "618510", "646200", "618100"] },
    note: "Indemnities and awards, settlements of claims and judgments, court costs",
  },
  {
    id: "kc-revenue-refunds",
    category: "other",
    when: { codeRanges: [[400000, 499999]] },
    note: "Payments charged to revenue accounts: refunds of water and sewer charges, taxes, fees and fines, and revenue shared with concessionaires",
  },
  {
    id: "kc-deposits",
    category: "other",
    when: { codeRanges: [[230000, 269999]] },
    note: "Deposits returned or paid on (convention center event settlements, demolition insurance liens, appearance bonds, special deposits) and deferred revenue",
  },
  {
    id: "kc-retainage",
    category: "construction",
    when: { codeRanges: [[210200, 210299]] },
    note: "Retainage on construction contracts, paid or withheld",
  },
  {
    id: "kc-advances",
    category: "contractors_and_it",
    when: { codeRanges: [[125000, 125999]] },
    note: "Advances to the companies that run City facilities (golf courses, pools, parking, the soccer complex) and employee travel advances",
  },
  {
    id: "kc-other-balance-sheet",
    category: "other",
    when: {
      codeRanges: [
        [100000, 199999],
        [500000, 599999],
        [900000, 999999],
      ],
    },
    note: "Other cash, receivable, asset and transfer accounts: special deposits at banks, receivables, transfers between funds",
  },

  // Construction, land and equipment.
  {
    id: "kc-construction",
    category: "construction",
    when: { codes: ["611040", "611060", "611080", "616260"] },
    note: "Construction by contractor, architectural and engineering services, demolition, and contracted repair of streets, sewers, sidewalks and bridges",
  },
  {
    id: "kc-capital-outlay",
    category: "construction",
    when: { codeRanges: [[630000, 639999]] },
    note: "Land, rights of way, leaseholds, buildings, improvements, vehicles and equipment",
  },

  // Contractors and IT.
  {
    id: "kc-professional-services",
    category: "contractors_and_it",
    when: { codeRanges: [[610000, 611999]] },
    note: "Professional and contracted services: consultants, security, temporary staff, air traffic control, management fees, laboratory and collection services, the rental-car shuttle",
  },
  {
    id: "kc-it-maintenance",
    category: "contractors_and_it",
    when: { codes: ["616180", "616200"] },
    note: "Computer and software maintenance",
  },
  {
    id: "kc-contracted-operations",
    category: "contractors_and_it",
    when: { codes: ["619060", "619070", "619340", "619350", "619390", "619090"] },
    note: "Contract work, parking lot operations, refuse and recycling collection contracts, the Board of Election Commissioners' contracts, reimbursements to management companies",
  },

  // Running the City.
  {
    id: "kc-operations",
    category: "agency_operations",
    when: { codeRanges: [[612000, 629999]] },
    note: "Advertising, postage, printing, utilities, repairs, rentals, dues, dumping fees, supplies, fuel, chemicals and parts",
  },
  {
    id: "kc-administrative",
    category: "agency_operations",
    when: { codeRanges: [[640000, 649999]] },
    note: "Other administrative expense and repairs by City forces",
  },
];
