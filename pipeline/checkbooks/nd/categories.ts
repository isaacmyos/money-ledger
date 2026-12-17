// North Dakota's expense accounts mapped onto the shared "what they bought" categories. First match
// wins. OMB gives each line an Expenditure Category (a six-digit account, "712000 - Grants,
// Benefits & Claims"; the code is supplied from config.ts for FY2014-FY2018, when OMB wrote the
// name alone) and a Detailed Expenditure Category within it ("Grants To School District"). Rules
// match `code` (the account), `name` (the detail) and, for grants, `payeeType`: a kind worked out
// from the vendor by `ndPayeeType` below. OMB records no payee type of its own.
import type { CategoryRule } from "../lib/category-map.ts";
import { classifyName, looksGovernmental } from "../lib/person.ts";
import { nameKey } from "../../../shared/names.ts";
import { EXEMPT_CITY, peopleSoftPersonForm } from "./config.ts";

const STATE_BANK = new Set(["BANK OF ND", "BANK OF NORTH DAKOTA"].map(nameKey));

/**
 * The kind of payee a line shows, for the grant rules only (never for privacy, which classifies
 * names on its own in lib/privacy.ts): "withheld" when OMB wrote the expense description in place
 * of the name, "person" for an "Exempt" address or a person's name, then "college", "school",
 * "government" (the state-owned Bank of North Dakota, which receives distributions for local
 * governments, counts as one), "organization" or "unknown".
 */
export function ndPayeeType(vendor: string, city: string, withheld: boolean): string {
  if (withheld) return "withheld";
  if (city === EXEMPT_CITY || peopleSoftPersonForm(vendor)) return "person";
  const v = ` ${vendor.toUpperCase().replace(/[^A-Z0-9#-]+/g, " ")} `;
  if (STATE_BANK.has(nameKey(vendor))) return "government";
  if (/ (UNIV|UNIVERSITY|COLLEGE|NDSCS) /.test(v)) return "college";
  if (/ (SCHOOL|SCHOOLS|SCH|SCHOOL DISTRICT|PUBLIC SCHOOL|SPECIAL ED|SPEC ED) /.test(v))
    return "school";
  const verdict = classifyName(vendor);
  if (verdict.kind === "person") return "person";
  if (looksGovernmental(vendor) || / (TWP|TOWNSHIP|PARK DISTRICT|WATER DIST|TRIBE|NATION) /.test(v))
    return "government";
  return verdict.kind === "organization" ? "organization" : "unknown";
}

const GRANTS = ["712000"];
const OPERATIONS: readonly (readonly [number, number])[] = [[500000, 699999]];

export const ND_CATEGORY_RULES: readonly CategoryRule[] = [
  // Credits and corrections booked to revenue accounts (4xxxxx) against a payee: mostly negative
  // (refunds received, federal revenue corrections); kept as OMB publishes them.
  {
    id: "nd-revenue-account-lines",
    category: "other",
    when: { codeRanges: [[400000, 499999]] },
    note: "Lines booked to revenue accounts against a payee: refunds and credits received, corrections",
  },
  // Pensions: benefits paid to retirement plan participants.
  { id: "nd-benefits-paid", category: "pensions", when: { codes: ["716020"] } },
  // Insurance and claims.
  { id: "nd-insurance", category: "insurance_and_claims", when: { codes: ["571000"] } },
  {
    id: "nd-workers-compensation",
    category: "insurance_and_claims",
    when: { name: /^Worker'?s Comp/i },
  },
  // Pay: the few salary and fringe-benefit lines paid to a payee (garnishments, benefit carriers).
  {
    id: "nd-pay-and-benefits",
    category: "agency_operations",
    when: { codeRanges: [[511000, 516999]] },
    note: "Salary and fringe-benefit accounts; payroll itself is not in the Mass Download",
  },
  // Debt: bond payments, bond principal and interest and loan repayments recorded elsewhere.
  { id: "nd-bond-payments", category: "debt_payments", when: { codes: ["701000", "641000"] } },
  {
    id: "nd-debt-details",
    category: "debt_payments",
    when: {
      name: /^(Bond (Principal|Interest) Pymts|Special Assessment (Principal|Interest)|Loan Pricipal Repayment)/i,
    },
  },
  // Colleges and universities.
  {
    id: "nd-grants-state-colleges",
    category: "higher_education",
    when: { codes: GRANTS, name: /^Grants To State Colleges$/i },
  },
  // Medical care paid for people: Medicare Part D premiums Human Services pays for people with
  // both Medicare and Medicaid.
  {
    id: "nd-medicare-premiums",
    category: "medical_care",
    when: { codes: ["625000"], name: /Prem/i },
  },
  // Transfers between state funds and agencies.
  {
    id: "nd-transfers-out",
    category: "transfers_within_government",
    when: { codes: ["722000", "722001"] },
    note: "Money moved to other state funds and agencies, which spend it again",
  },
  // Tax distributions to local governments (oil and gas, sales, highway taxes).
  {
    id: "nd-tax-dist-schools",
    category: "aid_to_schools",
    when: { codes: ["713000"], name: /School/i },
  },
  {
    id: "nd-tax-dist-local",
    category: "aid_to_local_governments",
    when: { codes: ["713000"] },
    note: "Shared taxes distributed to counties, cities, townships and tribes",
  },
  // Grants, benefits and claims (712000), by program, then by payee.
  {
    id: "nd-grants-schools",
    category: "aid_to_schools",
    when: {
      codes: GRANTS,
      name: /^Grants To (School District|Multi Sp Ed Brd|Non-Public School)/i,
    },
  },
  {
    id: "nd-property-tax-credits",
    category: "aid_to_individuals",
    when: { codes: GRANTS, name: /Credit$/i, payeeType: /^(person|withheld)$/ },
  },
  {
    id: "nd-property-tax-credits-counties",
    category: "aid_to_local_governments",
    when: { codes: GRANTS, name: /Credit$/i },
    note: "Property tax credits (homestead, disabled veterans, primary residence) the state pays counties for",
  },
  {
    id: "nd-grants-local-governments",
    category: "aid_to_local_governments",
    when: {
      codes: GRANTS,
      name: /^(Grants (To|to) (Counties|Cities|Townships|Fire Districts|Water Districts|Water Resource Distr|Local Health Units|Park Districts|Political Sub)|Tribal Grant)/i,
    },
  },
  {
    id: "nd-grants-individuals",
    category: "aid_to_individuals",
    when: {
      codes: GRANTS,
      name: /Individual|Ebt|Food Stamp|Scholarship|Foster|Child Care|Subsidized/i,
    },
  },
  {
    id: "nd-grants-to-schools-by-payee",
    category: "aid_to_schools",
    when: { codes: GRANTS, payeeType: /^school$/ },
  },
  {
    id: "nd-grants-to-colleges-by-payee",
    category: "higher_education",
    when: { codes: GRANTS, payeeType: /^college$/ },
  },
  {
    id: "nd-grants-to-governments-by-payee",
    category: "aid_to_local_governments",
    when: { codes: GRANTS, payeeType: /^government$/ },
  },
  {
    id: "nd-grants-to-people-by-payee",
    category: "aid_to_individuals",
    when: { codes: GRANTS, payeeType: /^(person|withheld)$/ },
  },
  { id: "nd-grants-organizations", category: "grants_to_organizations", when: { codes: GRANTS } },
  // Subrecipients of federal grants, by payee; subcontracts are contracted services.
  {
    id: "nd-subrecipients-governments",
    category: "aid_to_local_governments",
    when: { codes: ["624000"], name: /^Subrecipients/i, payeeType: /^(government|school)$/ },
  },
  {
    id: "nd-subrecipients-colleges",
    category: "higher_education",
    when: { codes: ["624000"], name: /^Subrecipients/i, payeeType: /^college$/ },
  },
  {
    id: "nd-subrecipients",
    category: "grants_to_organizations",
    when: { codes: ["624000"], name: /^Subrecipients/i },
  },
  // Scholarships, waivers, fellowships and participant support.
  { id: "nd-scholarships", category: "aid_to_individuals", when: { codes: ["661000", "622000"] } },
  // Refunds of taxes and fees, unclaimed property, awards and prizes.
  { id: "nd-refunds", category: "other", when: { codes: ["714000"] } },
  {
    id: "nd-refunds-and-prizes",
    category: "other",
    when: {
      codes: ["621000"],
      name: /^(Miscellaneous Refunds|Unclaimed Property Refunds|Awards, Rewards, Prizes|Settlement)/i,
    },
  },
  {
    id: "nd-other-expenses",
    category: "other",
    when: { codes: ["632000", "631000", "671000", "715001", "730002", "none"] },
    note: "Clearing, petty cash, non-operating, indirect-cost allowance and unclassified lines",
  },
  // Capital: highway and water contracts, land and buildings, capital equipment.
  {
    id: "nd-capital",
    category: "construction",
    when: { codes: ["681000", "682000", "683000", "684000", "691000", "693000"] },
  },
  // Professional and IT services.
  {
    id: "nd-professional-and-it",
    category: "contractors_and_it",
    when: { codes: ["623000", "601000", "603000", "531000", "624000", "626000"] },
  },
  {
    id: "nd-contracted-services",
    category: "contractors_and_it",
    when: {
      codes: ["621000"],
      name: /^(Purch Of Serv|IT Contractual|Contract Services|Misc Contractual)/i,
    },
    note: "Purchased services and contracted operations (purchase of service agreements)",
  },
  // Everything else in the 5xxxxx-6xxxxx operating range: supplies, travel, rent, utilities,
  // vehicles, telecommunications, postage, repairs, fees, goods for resale, medical supplies.
  { id: "nd-operations", category: "agency_operations", when: { codeRanges: OPERATIONS } },
];
