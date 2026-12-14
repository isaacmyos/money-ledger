// San Francisco's accounts mapped onto the shared "what they bought" categories. The City's type
// hierarchy is character (the highest level: Non-Personnel Services, Materials & Supplies, Capital
// Outlay, City Grant Program, Debt Service ...), object and sub-object. Rules match the character
// code (passed as `program`) and the object code; balance-sheet and revenue characters (money held
// for others and passed on, deposits, receivables, refunds of taxes, fees and charges) fall to
// "other". Rules were checked by hand against each object's largest payees in FY2018-FY2026.
//
// Each row passed to the rules: code (object_code), name ("<character>: <object>"), agency (the
// readable department), program (the character code; for City Grant Program rows, split by payee,
// the payee's name as published, used only to match the school pattern and never published) and
// payeeType ("person", "government", "organization", "withheld" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

/** City Grant Program objects (community-based organization services, rebates, incentives). */
export const GRANT_OBJECTS = ["538000", "538010", "538100", "538200", "538201", "538300", "538400"];
const GRANT_SERVICES = ["538000", "538010", "538300"];
const REBATES = ["538100", "538200", "538201", "538400"];

const char = (...codes: string[]) => new RegExp(`^(${codes.join("|")})$`);
const SCHOOL = /UNIFIED SCHOOL|SCHOOL DIST|\bSFUSD\b|CHARTER SCHOOL/i;

export const SF_CATEGORY_RULES: readonly CategoryRule[] = [
  // Amounts withheld from pay or pension benefits and passed on, and the City's payroll taxes.
  {
    id: "sf-retiree-withholding",
    category: "pensions",
    when: {
      program: char("NOT_REPORTED_LIAB"),
      agency: /^Retirement System$/,
      name: /IncomeTax/i,
    },
    note: "Income tax withheld from retirement benefits by the Retirement System and paid to the tax deposit bank",
  },
  {
    id: "sf-payroll-withholding",
    category: "agency_operations",
    when: { program: char("NOT_REPORTED_LIAB") },
    note: "Payroll taxes (income tax withheld, Social Security, Medicare, disability insurance, the City's share), deferred compensation and other deductions from pay, passed on; recorded to liability accounts, never by person",
  },
  // Benefits: pensions, health plans.
  {
    id: "sf-retirement-trust",
    category: "pensions",
    when: { program: char("FID_BEN_PMT"), codes: ["RET_TRST_FUND"] },
  },
  {
    id: "sf-health-service-benefits",
    category: "insurance_and_claims",
    when: { program: char("FID_BEN_PMT") },
    note: "Health Service System premiums and claims for employees' and retirees' health, dental and disability plans",
  },
  {
    id: "sf-retirement-contributions",
    category: "pensions",
    when: { codes: ["RET_CONTRIB", "RETIREMENT", "557810"] },
    note: "Employer retirement contributions and refunds of members' contributions",
  },
  {
    id: "sf-health-contributions",
    category: "insurance_and_claims",
    when: { codes: ["PROPB_HLTH", "HLTH_SVC", "DENTAL_COVER", "UNEMP_INSUR", "INSURANCE"] },
  },
  {
    id: "sf-pay",
    category: "agency_operations",
    when: { program: char("SALARIES", "MAND_FRING_BEN", "UNAP_REV_RET") },
  },
  // Debt and loans.
  {
    id: "sf-debt-service",
    category: "debt_payments",
    when: { program: char("DEBT_SERVICE", "OTH_FIN_USES", "OTH_FIN_SRCS", "NONCURR_LIAB") },
    note: "Bond principal and interest, payments to refunding escrow agents, issuance costs, and repayment of short-term debt",
  },
  {
    id: "sf-loans-issued",
    category: "debt_payments",
    when: { codes: ["539200", "539220", "539230", "539610"] },
    note: "Loans issued by the City (mostly affordable-housing loans), including forgivable loans and seismic safety loans",
  },
  // City Grant Program, split by payee.
  {
    id: "sf-grants-schools",
    category: "aid_to_schools",
    when: { codes: GRANT_SERVICES, program: SCHOOL },
  },
  {
    id: "sf-grants-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_SERVICES, payeeType: /^government$/ },
  },
  {
    id: "sf-grants-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_OBJECTS, payeeType: /^(person|withheld)$/ },
  },
  {
    id: "sf-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: GRANT_SERVICES },
    note: "Community-based organization services (grants to nonprofits and other organizations)",
  },
  {
    id: "sf-rebates",
    category: "other",
    when: { codes: REBATES },
    note: "Rebates and incentives (water conservation, solar) paid to customers",
  },
  // Aid to people.
  {
    id: "sf-aid",
    category: "aid_to_individuals",
    when: { program: char("AID_PMTS", "AID_ASSIST", "OTH_SUP_CARE_PERS") },
    note: "In-Home Supportive Services provider payments and administration, CalWORKs, foster care, adoption and other aid, rent and child-care assistance",
  },
  // Capital.
  {
    id: "sf-capital",
    category: "construction",
    when: { program: char("CAP_OUTLAY", "CAP_EXP", "FAC_MNTC") },
  },
  {
    id: "sf-capital-carry-forward",
    category: "construction",
    when: { codes: ["FAC_MNTC_BUD_CFWD", "CAP_PROJ_BUD_CFWD"] },
  },
  // Services and supplies.
  {
    id: "sf-professional-services",
    category: "contractors_and_it",
    when: { codes: ["PROF_SPEC_SVC", "PERF_SVCS_EXPND_CFWD"] },
  },
  {
    id: "sf-judgments-claims",
    category: "other",
    when: { codes: ["JUDG_CLAIMS"] },
    note: "Judgments and claims paid",
  },
  {
    id: "sf-taxes-licenses",
    category: "other",
    when: { codes: ["TAX_LIC_PERM", "COURT_FEES_OTH_COMP"] },
    note: "Taxes, licenses, permits and fees paid, most to the State (the Department of Public Health's payments to the Department of Health Care Services, the Superior Court's to the State Treasurer), and court fees",
  },
  {
    id: "sf-payments-to-city-departments",
    category: "transfers_within_government",
    when: { codes: ["OCII_PMTS_CITY_DEPT"] },
  },
  {
    id: "sf-operations",
    category: "agency_operations",
    when: { program: char("NON_PERS_SVCS", "MTL_SUPP", "PROG_PROJ", "CARRYFWD_BUD_ONLY") },
    note: "Rents, utilities, power bought for resale, maintenance, supplies, fuel, food, travel, training and other running costs",
  },
  {
    id: "sf-interdepartmental",
    category: "transfers_within_government",
    when: {
      program: char("SVCS_OTHER_DEPTS", "OPER_TFR_OUT", "EXP_RECOVERY", "OH_ALLOCS"),
    },
  },
  // Balance-sheet and revenue accounts.
  {
    id: "sf-balance-sheet",
    category: "other",
    when: {
      program: char("CURR_LIAB", "CURR_ASSETS", "NONCURR_ASSETS", "OTH_EXP_NON_EXP", "000000"),
    },
    note: "Payments charged to balance-sheet accounts: money held for others and passed on (to the Community College District, the County Transportation Authority, tourism and business districts), deposits and investments held by trustees, receivables, refunds of unearned revenue",
  },
  {
    id: "sf-revenue-refunds",
    category: "other",
    when: {
      program: char(
        "OTH_REV",
        "BUS_TAX",
        "PROP_TAX",
        "OTHER_LOC_TAX",
        "INTER_REV_FED",
        "INTERGOV_REV_ST",
        "INTERGOV_REV_OTH",
        "CHGS_FOR_SERVICES",
        "RENTS_CONCESSIONS",
        "FINE_FORF_PENAL",
        "INT_INV_INC",
        "LIC_PERM_FRAN",
      ),
    },
    note: "Payments charged to revenue accounts: refunds of taxes, fees, charges and fines, revenue passed on to other agencies, and the Retirement System's payments to its custodian bank",
  },
];
