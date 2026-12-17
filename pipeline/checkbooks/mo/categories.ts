// Missouri's expenditure categories mapped onto the shared "what they bought" categories. First
// match wins. MAP gives each line a Category ("PROGRAM DISTRIBUTIONS", 18 classes) and a Detail
// within it (about 340 objects); rules match `code` (the detail), `name` ("<CATEGORY>: <DETAIL>")
// and the paying agency. MAP records no payee type, so for the grant-like program details the rules
// also read `payeeType`, a kind worked out from the vendor's name by `moPayeeType` below ("school",
// "college", "government", "person", "withheld", "organization" or "unknown").
// Payroll and fringe benefits are not in MAP's files, so there are no pay or pension rules.
import type { CategoryRule } from "../lib/category-map.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";
import { nameKey } from "../../../shared/names.ts";
import { MO_RECIPIENT_LABELS } from "./config.ts";

const RECIPIENTS = new Set(MO_RECIPIENT_LABELS.map(nameKey));

/**
 * The kind of payee a vendor name shows, for the grant rules only (never for privacy, which
 * classifies names on its own in lib/privacy.ts): MAP's "RECIPIENTS OF ..." labels are "withheld";
 * names of colleges and of school districts and schools are "college" and "school"; then the shared
 * person detector, then government words, then any legal form or institutional word.
 */
export function moPayeeType(vendor: string): string {
  if (RECIPIENTS.has(nameKey(vendor))) return "withheld";
  const v = ` ${vendor.toUpperCase().replace(/[^A-Z0-9-]+/g, " ")} `;
  if (/ (UNIV|UNIVERSITY|COLLEGE|CURATORS) /.test(v)) return "college";
  if (
    / (SCHOOL|SCHOOLS|SCH|BOARD OF EDUCATION|ACADEMY|CHARTER) /.test(v) ||
    / R-? ?(\d+|[IVX]+) | C-? ?\d+ /.test(v)
  )
    return "school";
  const verdict = classifyName(vendor);
  if (verdict.kind === "person") return "person";
  if (looksGovernmental(vendor)) return "government";
  return verdict.kind === "organization" ? "organization" : "unknown";
}

const PROGRAM = /^PROGRAM DISTRIBUTIONS: /;

export const MO_CATEGORY_RULES: readonly CategoryRule[] = [
  // Insurance and claims: workers' compensation for state employees and the Second Injury Fund.
  {
    id: "mo-workers-compensation",
    category: "insurance_and_claims",
    when: {
      name: /^PROGRAM DISTRIBUTIONS: (SECOND INJURY PAYMENTS|WORKER'S COMP PAYMENTS|WORKERS COMP ANNUITY PAYMENT|WORKERS COMP CONTRACTOR PAYMENTS)$/,
    },
    note: "Workers' compensation benefits for state employees and Second Injury Fund benefits for injured workers",
  },
  {
    id: "mo-insurance-premiums",
    category: "insurance_and_claims",
    when: { name: /^MISCELLANEOUS EXPENSES: INSURANCE & SURETY BOND PREMIUM$/ },
  },
  // Debt: bond principal and interest, lease-purchase payments, and loans the state makes.
  {
    id: "mo-debt-service",
    category: "debt_payments",
    when: { name: /^DEBT SERVICE: / },
    note: "Bond principal and interest, issuance costs, and lease-purchase payments recorded as debt service",
  },
  {
    id: "mo-loans-made",
    category: "debt_payments",
    when: { name: /^PROGRAM DISTRIBUTIONS: LOAN DISBURSE / },
    note: "Loans the state makes (for example water and sewer loans), not grants",
  },
  {
    id: "mo-interest-payments",
    category: "debt_payments",
    when: { name: /^MISCELLANEOUS EXPENSES: INTEREST PAYMENTS$/ },
  },
  // Colleges and universities.
  {
    id: "mo-aid-colleges",
    category: "higher_education",
    when: {
      name: /^PROGRAM DISTRIBUTIONS: AID EDUC INSTIT & SCHOOL DIST$/,
      payeeType: /^college$/,
    },
    note: "State aid paid to public colleges and universities",
  },
  {
    id: "mo-aid-higher-education-agency",
    category: "higher_education",
    when: {
      name: /^PROGRAM DISTRIBUTIONS: AID EDUC INSTIT & SCHOOL DIST$/,
      agency: /^HIGHER EDUCATION AND WORKFORCE DEV$/,
    },
  },
  {
    id: "mo-college-construction",
    category: "higher_education",
    when: { name: /^PROPERTY & IMPROVEMENTS: COLLEGE & UNIV +CONSTRUCT IN PROGRESS$/ },
    note: "Construction money paid to colleges and universities",
  },
  // Medical care: Medicaid (MO HealthNet), home and community services, behavioral health.
  {
    id: "mo-medicaid",
    category: "medical_care",
    when: {
      name: /^PROGRAM DISTRIBUTIONS: (MEDICAL ASSIST SERVICES|HOME & COMMUNITY BASED SERVICES|HEALTH ASSIST PAYMENTS|HEALTH ASSIST BENEFITS)$/,
    },
    note: "Medicaid (MO HealthNet) claims and premiums, home and community-based services, and other health assistance",
  },
  {
    id: "mo-mental-health-services",
    category: "medical_care",
    when: { name: /^PROGRAM DISTRIBUTIONS: MENTAL HEALTH PAYMNTS-1099 (YES|NO)$/ },
    note: "Mental health, substance use and developmental disability services bought for the Department of Mental Health's clients",
  },
  // Schools.
  {
    id: "mo-aid-schools",
    category: "aid_to_schools",
    when: { name: /^PROGRAM DISTRIBUTIONS: AID EDUC INSTIT & SCHOOL DIST$/ },
    note: "State aid to school districts, charter schools and other education institutions",
  },
  // Transfers between state agencies.
  {
    id: "mo-distribution-state-agencies",
    category: "transfers_within_government",
    when: { name: /^PROGRAM DISTRIBUTIONS: DISTRIBUTION +STATE AGENCIES$/ },
    note: "Distributions to other state agencies, which spend them again",
  },
  // Local governments.
  {
    id: "mo-aid-local-governments-org",
    category: "grants_to_organizations",
    when: {
      name: /^PROGRAM DISTRIBUTIONS: AID TO LOCAL GOVERNMENTS$/,
      payeeType: /^organization$/,
    },
    note: "Aid paid to companies and nonprofits (transit operators, for example) under the local-government detail",
  },
  {
    id: "mo-aid-local-governments",
    category: "aid_to_local_governments",
    when: { name: /^PROGRAM DISTRIBUTIONS: AID TO LOCAL GOVERNMENTS$/ },
  },
  // Aid to people.
  {
    id: "mo-assistance-to-people",
    category: "aid_to_individuals",
    when: {
      name: /^PROGRAM DISTRIBUTIONS: (PUBLIC ASSISTANCE PAYMENTS|EDUCATION ASSIST PAYMENTS|UNEMPL WORKER ASSIST PAY|CRIME VICTIMS PAYMENTS|CLIENT ASSISTANCE SERVICES)$/,
    },
    note: "Cash and other public assistance, child care subsidies, scholarships, unemployment and crime victims' payments, and services bought for clients",
  },
  {
    id: "mo-inmate-patient-payments",
    category: "aid_to_individuals",
    when: { name: /^MISCELLANEOUS EXPENSES: INMATE, PATIENT & STUDENT PAYMENTS$/ },
  },
  // Claims and refunds paid out of program accounts.
  {
    id: "mo-distributions-to-claimants",
    category: "other",
    when: { name: /^PROGRAM DISTRIBUTIONS: DISTRIBUTIONS TO CLAIMANTS$/ },
    note: "Refunds and claims paid to claimants",
  },
  // The other program details (program reimbursements, other assistance, aid to institutions,
  // federal relief grants, land and farm incentives) buy no one thing: who was paid decides.
  {
    id: "mo-grants-schools",
    category: "aid_to_schools",
    when: { name: PROGRAM, payeeType: /^school$/ },
  },
  {
    id: "mo-grants-colleges",
    category: "higher_education",
    when: { name: PROGRAM, payeeType: /^college$/ },
  },
  {
    id: "mo-grants-governments",
    category: "aid_to_local_governments",
    when: { name: PROGRAM, payeeType: /^government$/ },
  },
  {
    id: "mo-grants-people",
    category: "aid_to_individuals",
    when: { name: PROGRAM, payeeType: /^(person|withheld)$/ },
  },
  {
    id: "mo-grants-organizations",
    category: "grants_to_organizations",
    when: { name: PROGRAM },
    note: "Program reimbursements, grants and incentives paid to companies, nonprofits and payees of unknown kind",
  },
  // Capital construction and land.
  {
    id: "mo-property-repairs",
    category: "agency_operations",
    when: {
      name: /^PROPERTY & IMPROVEMENTS: (MINOR REPAIR, MAINT & IMPROVEMENT SERV|SITE REPAIR & MAINTENANCE SERVICES)$/,
    },
    note: "Routine repairs and maintenance recorded under property and improvements",
  },
  {
    id: "mo-property-improvements",
    category: "construction",
    when: { name: /^PROPERTY & IMPROVEMENTS: / },
    note: "Highway and bridge construction, buildings, land, and their design and engineering",
  },
  {
    id: "mo-capital-assets",
    category: "construction",
    when: {
      name: /^OTHER EQUIPMENT: (EQUIPMENT IN PROGRESS EXPENDITURES|OTHER FIXED ASSETS|OTHER FIXED ASSETS-OUTSIDE ENTITIES)$/,
    },
  },
  // Settlements, prizes and other payments that are not purchases.
  {
    id: "mo-settlements",
    category: "other",
    when: {
      name: /^(PROFESSIONAL SERVICES: ATTORNEY & SETTLEMENT PAYMENTS|MISCELLANEOUS EXPENSES: .*SETTLEMENTS)$/,
    },
    note: "Legal settlements and judgments",
  },
  {
    id: "mo-lottery-prizes",
    category: "other",
    when: {
      name: /^MISCELLANEOUS EXPENSES: (LOTTERY PRIZES|LOTTERY PRIZES-MERCHANDISE|LOTTERY RETAIL INCENTIVE-MERCHANDISE|LOTTERY RETAILER INCENTIVES|PURCHASE ANNUITY PRIZES & AWARDS)$/,
    },
    note: "Lottery prizes and retailer incentives paid by the Missouri Lottery",
  },
  // Professional and IT services.
  {
    id: "mo-professional-services",
    category: "contractors_and_it",
    when: { name: /^PROFESSIONAL SERVICES: / },
    note: "Professional, technical, medical, legal, consulting and IT services bought by agencies",
  },
  {
    id: "mo-computer-equipment",
    category: "contractors_and_it",
    when: { name: /^COMPUTER EQUIPMENT: / },
    note: "Computer hardware, software and software development",
  },
  {
    id: "mo-software-maintenance",
    category: "contractors_and_it",
    when: {
      name: /^(REPAIR & MAINTENANCE SERVICES: (COMPUTER SOFTWARE MAINTENANCE & LICENSES|COMPUTER HARDWARE REPAIR & MAINTENANCE|REBILL COMP HARDWARE SERV)|EQUIPMENT RENTAL & LEASES: (NON-MAINFRAME COMPUTER SOFTWARE LEASES|MAINFRAME COMPUTER SOFTWARE LEASES|MAINFRAME COMPUTER EQUIP LEASES CAPITAL|NON-MAINFRAME COMPUTER EQUIP LEASES CAP|SHORT TERM COMPUTER EQUIPMENT RENTALS))$/,
    },
  },
  // Running agencies: supplies, utilities, rent, travel, equipment, repairs and the like.
  {
    id: "mo-operations",
    category: "agency_operations",
    when: {
      name: /^(SUPPLIES|FUEL & UTILITIES|COMMUNICATION SERVICE & SUPPLIES|BUILDING LEASE PAYMENTS|TRAVEL|PROFESSIONAL DEVELOPMENT|EQUIPMENT RENTAL & LEASES|HOUSEKEEP & JANITOR SERVICES|REPAIR & MAINTENANCE SERVICES|MOTORIZED EQUIPMENT|OTHER EQUIPMENT|OFFICE EQUIPMENT|MISCELLANEOUS EXPENSES): /,
    },
    note: "Supplies, utilities, rent, travel, training, equipment, repairs and other costs of running agencies",
  },
];
