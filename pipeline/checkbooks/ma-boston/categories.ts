// Boston's object codes (Account, Account Descr) mapped onto the shared "what they bought"
// categories. The codes follow the City's budget expense classes: 52xxx contractual services, 53xxx
// supplies and materials, 54xxx current charges and obligations, 55xxx equipment, 56xxx-59xxx other
// (settlements, debt, land and capital, trust funds). Personnel codes (51xxx) never appear: payroll
// is not in the Checkbook Explorer. Rules were checked by hand against the codes' largest payees in
// FY2012-FY2026.
//
// Each row passed to the rules: code (the account), name (its description), agency (the readable
// department), program (the payee's name as recorded, used only to match the patterns below; never
// published) and payeeType ("person", "government", "organization" or "unknown", from
// lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

/** Grant, subrecipient and community-service accounts: split by who was paid. */
const GRANT_CODES = [
  "52925", // ContServ Grants
  "52928", // Youth Services
  "52929", // Childcare Services
  "52930", // Human Services
  "52940", // Subreceipt Contract Services
  "52941", // Subreceipt Grants
  "52740", // Subreceipt Maintenance
  "52840", // Trans Trvl Subrecipients
  "54940", // Subreceipt Current Charges
  "55040", // Vehicles - Subrecipient
  "55940", // Equipment - Subrecipient
  "59101", // Award/Gift Trust Fund
];

/** "Special Appr Other" (56201) is paid from special appropriations for anything; the payee says. */
const LEASE_FINANCE = /LEASING|EQUIPMENT FINANCE|\bBANK\b|HUNTINGTON NATIONAL|BANC OF AMERICA/i;
const INSURANCE_BROKERS = /INSURANCE|RISK (MGMT|SERV)|GALLAGHER|\bAON\b|WILLIS/i;
const TELECOM_POSTAGE =
  /VERIZON|T-?MOBILE|AT ?& ?T|POSTAL SERVICE|SULLIVAN & MCLAUGHLIN|RICOH|XEROX|QUADIENT|INTEGRATION PARTNERS/i;

/** The Boston Public Library is a City department; trust-fund money passed to it is spent again. */
const CITY_LIBRARY = /^BOSTON PUBLIC LIBRARY$/i;

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

export const BOS_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "bos-health-insurance",
    category: "insurance_and_claims",
    when: { codeRanges: [[54601, 54609]] },
    note: "Employee and retiree health, dental, vision, life and Medicare plans: premiums, claims and administration",
  },
  {
    id: "bos-workers-compensation",
    category: "insurance_and_claims",
    when: { codeRanges: [[56101, 56121]] },
    note: "Workers' compensation medical, rehabilitation and investigation costs",
  },
  {
    id: "bos-insurance-bonds",
    category: "insurance_and_claims",
    when: { codes: ["54903"] },
    note: "Insurance premiums and surety bonds",
  },
  {
    id: "bos-debt-service",
    category: "debt_payments",
    when: { codes: ["55401", "55402", "56701", "57701", "56802", "56804", "57801"] },
    note: "Lease-purchase principal and interest, bond interest, refunding principal, costs of issuance and interest during construction",
  },
  {
    id: "bos-loans",
    category: "debt_payments",
    when: { codes: ["52926", "52942"] },
    note: "Loans made, mostly for housing development (ContServ Loans, Subreceipt Loans)",
  },
  {
    id: "bos-library-trust-transfers",
    category: "transfers_within_government",
    when: { codes: ["59101", "59301"], program: CITY_LIBRARY },
    note: "Trust-fund money paid to the Boston Public Library, a City department, which spends it again",
  },
  {
    id: "bos-trust-fund-management",
    category: "contractors_and_it",
    when: { codes: ["59301"] },
    note: "Trust clearing payments: investment managers, consultants and auditors of the City's trust funds",
  },
  {
    id: "bos-grants-individuals",
    category: "aid_to_individuals",
    when: { codes: GRANT_CODES, payeeType: PERSON },
    note: "Grant and community-service accounts paid to people",
  },
  {
    id: "bos-grants-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_CODES, payeeType: GOVERNMENT },
    note: "Grant and community-service accounts paid to other public bodies (the Public Health Commission, EDIC, the Housing Authority)",
  },
  {
    id: "bos-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: GRANT_CODES },
    note: "Grants, subrecipient awards and community-service contracts with nonprofits and other organizations, and awards from gift trust funds",
  },
  {
    id: "bos-special-appropriation-leases",
    category: "debt_payments",
    when: { codes: ["56201"], program: LEASE_FINANCE },
    note: "Lease-purchase payments to leasing companies and banks from special appropriations",
  },
  {
    id: "bos-special-appropriation-insurance",
    category: "insurance_and_claims",
    when: { codes: ["56201"], program: INSURANCE_BROKERS },
    note: "Property and liability insurance placed through brokers (risk retention reserve)",
  },
  {
    id: "bos-special-appropriation-operations",
    category: "agency_operations",
    when: { codes: ["56201"], program: TELECOM_POSTAGE },
    note: "Telephone, network installation, postage and copier payments from special appropriations",
  },
  {
    id: "bos-special-appropriation-other",
    category: "other",
    when: { codes: ["56201"] },
    note: "Other special appropriations: housing trusts, payments to public bodies, emergency purchases",
  },
  {
    id: "bos-settlements",
    category: "other",
    when: { codeRanges: [[56025, 56029]] },
    note: "Execution of courts: settlements and judgments (eminent domain, civil rights, contracts, public records)",
  },
  {
    id: "bos-construction",
    category: "construction",
    when: { codes: ["52922", "50002", "57101", "57201", "58001"] },
    note: "Capital construction contracts, capital outlay, land and building acquisition, street lighting, land and non-structural improvements",
  },
  {
    id: "bos-contracted-education",
    category: "contractors_and_it",
    when: { codeRanges: [[52301, 52303]] },
    note: "Contracted education: tuition at special education schools, testing and therapy",
  },
  {
    id: "bos-student-transportation",
    category: "contractors_and_it",
    when: { codeRanges: [[52805, 52812]] },
    note: "Contracted student transportation: school buses, special education transport, transit passes, athletics and field trips",
  },
  {
    id: "bos-contracted-operations",
    category: "contractors_and_it",
    when: { codes: ["52401", "52501", "52502", "52503", "52504"] },
    note: "Contracted snow removal, waste collection, disposal and recycling",
  },
  {
    id: "bos-professional-services",
    category: "contractors_and_it",
    when: {
      codes: [
        "52904",
        "52905",
        "52906",
        "52907",
        "52910",
        "52912",
        "52913",
        "52916",
        "52917",
        "52919",
        "52920",
        "52923",
        "52924",
        "52935",
        "52946",
        "52947",
        "52971",
        "52976",
        "54906",
        "57802",
        "57803",
        "7H19",
      ],
    },
    note: "Architects and engineers, outside counsel, IT services and software, other contracted services, cleaning, security, medical, training, advisors and fees",
  },
  {
    id: "bos-operations",
    category: "agency_operations",
    when: {
      codeRanges: [
        [52106, 52242],
        [52402, 52403],
        [52601, 52707],
        [52801, 52816],
        [52901, 52915],
        [53001, 53921],
        [54802, 54913],
        [55001, 55003],
        [55601, 55915],
        [59404, 59404],
      ],
    },
    note: "Telephone, utilities, snow equipment and salt, repairs, employee travel, printing, postage, fuel, food, supplies, books, dues, rent, vehicles, furniture and equipment",
  },
  {
    id: "bos-operations-old-codes",
    category: "agency_operations",
    when: { codes: ["7.00E+02", "7E01"] },
    note: "Print expense and office supplies under codes the file renders as numbers",
  },
  {
    id: "bos-other",
    category: "other",
    when: { codes: ["50001"] },
    note: "Lump-sum account",
  },
];
