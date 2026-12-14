// The District's payments mapped onto the shared "what they bought" categories. The PASS Payments
// table has no object or account code, so the rules read what the table does record: the paying
// agency's budget code (`code`), the transaction code (`name`: 222, 225, 231 or 242), the payee
// (`program`) and what the payee is (`payeeType`: person, government, organization or unknown,
// from the privacy rules). Each mapped row keeps the agency code and transaction code it came from.
//
// What the transaction codes hold, from the values in FY2017-FY2022 (the table does not name them):
// - 225: payments against purchase orders (every line carries a PONUMBER), to suppliers and
//   contractors;
// - 222: payments without a purchase order: utilities, leases, per-pupil payments to public
//   charter schools, purchase-card bills, settlements, payments to other governments;
// - 231: wire transfers: the WMATA subsidy, pension contributions, dedicated taxes passed on;
// - 242: payments from agencies' own payment systems: Medicaid claims and managed-care payments
//   (the Department of Health Care Finance), child care and school payments (the Office of the
//   State Superintendent of Education), foster care (Child and Family Services), rental assistance
//   (Human Services), workers' compensation medical bills, poll workers.
//
// Rules run from specific to general; the last four map whatever is left by transaction code.
import type { CategoryRule } from "../lib/category-map.ts";

/** Schools among OSSE's payees: public charter schools, other schools and academies. */
const SCHOOL =
  /\b(PCS|P C S|PUBLIC CHART\w*|CHARTER|SCHOOLS?|ACADEMY|KIPP|PREP|PREPARATORY|LEADERSHIP|LEARNING ACADEMY)\b/i;

export const DC_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "dc-pension-contributions",
    category: "pensions",
    when: { codes: ["FD0", "GX0"] },
    note: "The District's yearly contributions to the Police Officers' and Fire Fighters' and the Teachers' retirement funds, wired to the funds' custodian bank.",
  },
  {
    id: "dc-medicaid",
    category: "medical_care",
    when: { codes: ["HT0"], name: /^(242|231)$/ },
    note: "Department of Health Care Finance: Medicaid payments to providers and managed-care organizations (242), and wires to the U.S. Department of Health and Human Services and the Social Security Administration (231).",
  },
  {
    id: "dc-health-exchange",
    category: "transfers_within_government",
    when: { program: /HEALTH BENEFIT EXCHANGE/i },
    note: "Payments to the DC Health Benefit Exchange Authority, an independent District authority that spends them again.",
  },
  {
    id: "dc-district-instrumentalities",
    category: "transfers_within_government",
    when: { codes: ["HX0", "HW0", "EZ0"] },
    note: "Subsidies to the Not-for-Profit Hospital Corporation and dedicated taxes passed to the Washington Convention and Sports Authority (Events DC): District instrumentalities that spend the money again.",
  },
  {
    id: "dc-green-bank",
    category: "transfers_within_government",
    when: { program: /^DC GREEN BANK$/i },
    note: "Capital for the DC Green Bank, a District instrumentality.",
  },
  {
    id: "dc-charter-schools",
    category: "aid_to_schools",
    when: { codes: ["GC0"] },
    note: "Per-pupil payments to public charter schools.",
  },
  {
    id: "dc-nonpublic-tuition",
    category: "aid_to_schools",
    when: { codes: ["GN0"] },
    note: "Tuition for students placed in non-public schools.",
  },
  {
    id: "dc-osse-schools",
    category: "aid_to_schools",
    when: { codes: ["GD0"], name: /^242$/, program: SCHOOL },
    note: "Office of the State Superintendent of Education: payments from its own system to public charter schools and other schools.",
  },
  {
    id: "dc-osse-children",
    category: "aid_to_individuals",
    when: { codes: ["GD0"], name: /^242$/ },
    note: "Office of the State Superintendent of Education: payments from its own system to child development centers and other providers for children (the child care subsidy).",
  },
  {
    id: "dc-osse-tuition-grants",
    category: "aid_to_individuals",
    when: { codes: ["GD0"], name: /^222$/ },
    note: "Office of the State Superintendent of Education: payments without a purchase order, almost all to colleges and universities for District students (tuition assistance).",
  },
  {
    id: "dc-higher-education",
    category: "higher_education",
    when: { program: /^(UDC\b|UNIVERSITY OF (THE )?DISTRICT OF COL)/i },
    note: "Payments to the University of the District of Columbia.",
  },
  {
    id: "dc-wmata",
    category: "aid_to_local_governments",
    when: { codes: ["KE0"] },
    note: "The District's subsidy to the Washington Metropolitan Area Transit Authority, a regional transit authority of the District, Maryland and Virginia.",
  },
  {
    id: "dc-regional-council",
    category: "aid_to_local_governments",
    when: { codes: ["EA0"] },
    note: "Dues to the Metropolitan Washington Council of Governments.",
  },
  {
    id: "dc-homeland-security-governments",
    category: "aid_to_local_governments",
    when: { codes: ["BN0"], name: /^222$/, payeeType: /^government$/ },
    note: "Homeland Security and Emergency Management Agency: payments without a purchase order to other governments in the region (regional security grants).",
  },
  {
    id: "dc-homeland-security-grants",
    category: "grants_to_organizations",
    when: { codes: ["BN0"], name: /^222$/ },
    note: "Homeland Security and Emergency Management Agency: payments without a purchase order to organizations (regional security grants).",
  },
  {
    id: "dc-rent-subsidy",
    category: "aid_to_individuals",
    when: { codes: ["HY0"] },
    note: "Housing Authority Subsidy: payments to the DC Housing Authority for rent supplements.",
  },
  {
    id: "dc-human-services-housing",
    category: "aid_to_individuals",
    when: { codes: ["JA0"], name: /^222$/, program: /HOUSING AUTHORITY/i },
    note: "Department of Human Services: payments to the DC Housing Authority for rent supplements.",
  },
  {
    id: "dc-human-services-assistance",
    category: "aid_to_individuals",
    when: { codes: ["JA0"], name: /^242$/ },
    note: "Department of Human Services: payments from its own system, mostly to landlords and property managers (rental assistance).",
  },
  {
    id: "dc-foster-care",
    category: "aid_to_individuals",
    when: { codes: ["RL0"], name: /^242$/ },
    note: "Child and Family Services Agency: payments from its own system to foster care and family service providers.",
  },
  {
    id: "dc-disability-tuition",
    category: "aid_to_individuals",
    when: { codes: ["JM0"], name: /^242$/ },
    note: "Department on Disability Services: payments from its own system, mostly tuition and training for people in vocational rehabilitation.",
  },
  {
    id: "dc-workers-compensation",
    category: "insurance_and_claims",
    when: { codes: ["BG0", "RJ0"] },
    note: "Employees' Compensation Fund (workers' compensation medical bills and services) and the Captive Insurance Agency.",
  },
  {
    id: "dc-settlements",
    category: "other",
    when: { codes: ["ZH0", "GS0"] },
    note: "Settlements and judgments paid by the District.",
  },
  {
    id: "dc-public-campaign-finance",
    category: "other",
    when: { codes: ["CJ0"], name: /^222$/ },
    note: "Office of Campaign Finance: payments to candidates' committees under the Fair Elections program.",
  },
  {
    id: "dc-business-improvement-districts",
    category: "grants_to_organizations",
    when: { codes: ["ID0"] },
    note: "Business improvement district taxes passed on to the districts' nonprofit corporations.",
  },
  {
    id: "dc-grant-agencies",
    category: "grants_to_organizations",
    when: { codes: ["FO0", "BX0", "EB0", "GW0", "JY0"] },
    note: "Agencies whose payments are mostly grants: the Office of Victim Services and Justice Grants, the Commission on the Arts and Humanities, the Deputy Mayor for Planning and Economic Development and the Deputy Mayor for Education.",
  },
  {
    id: "dc-housing-finance",
    category: "grants_to_organizations",
    when: { codes: ["DB0", "UZ0"] },
    note: "Department of Housing and Community Development and the Housing Production Trust Fund: financing for affordable housing developments and housing services (loans and grants; the table does not say which).",
  },
  {
    id: "dc-construction-agencies",
    category: "construction",
    when: { codes: ["AM0", "KA0"], name: /^(225|231)$/ },
    note: "Department of General Services and District Department of Transportation: payments against purchase orders and wires, mostly building, school and road construction and land.",
  },
  {
    id: "dc-transportation-court-deposits",
    category: "construction",
    when: { codes: ["KA0"], name: /^222$/ },
    note: "District Department of Transportation: payments without a purchase order, mostly deposits with the Superior Court (land acquisition) and construction materials.",
  },
  {
    id: "dc-purchase-orders",
    category: "contractors_and_it",
    when: { name: /^225$/ },
    note: "Payments against purchase orders: goods and services bought under contract. The table has no object code to tell supplies from services, so they are counted as contracts.",
  },
  {
    id: "dc-direct-payments",
    category: "agency_operations",
    when: { name: /^222$/ },
    note: "Payments without a purchase order: utilities, leases, purchase-card bills and other running costs.",
  },
  {
    id: "dc-agency-systems",
    category: "agency_operations",
    when: { name: /^242$/ },
    note: "Other payments from agencies' own systems (poll workers, small reimbursements).",
  },
  {
    id: "dc-wires",
    category: "transfers_within_government",
    when: { name: /^231$/ },
    note: "Other wire transfers, mostly to District instrumentalities and escrow agents.",
  },
];
