// Connecticut's accounts (Core-CT general ledger accounts, "expense_category") mapped onto the
// shared "what they bought" categories. First match wins. Grant accounts say little on their own
// ("State Aid Grants"), so for them the program and the payee's entity type decide, the way
// Minnesota's object codes separate aid to counties from grants to nonprofits.
import type { CategoryRule } from "../lib/category-map.ts";

/** Grant and transfer accounts: what they bought depends on the program and the payee. */
/** The grant accounts: the only accounts the grant rules map (grant-payees query, fetch.ts). */
export const GRANT_ACCOUNTS = [
  "55050",
  "55051",
  "55052",
  "55053",
  "55054",
  "55070",
  "55080",
  "55110",
  "55120",
];

const MEDICAL_PROGRAMS =
  /Medicaid|Medicare|Hospital|Disproportionate|CHIP|HUSKY|Home Care Program|Home and Community Based|Pharm/i;
const INDIVIDUAL_PROGRAMS =
  /TANF|Old Age|Aid To The Disabled|Care ?4 ?Kids|Board & Care|Foster|Adoption|Renter|Rental|Rent Subsidy|Housing Choice|Sect\.? ?8|Energy Assist|LIHEAP|SEBT|Scholarship|Refugee|Food Stamp|WIC/i;

export const CT_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "ct-pension-benefits",
    category: "pensions",
    when: { codes: ["50515", "50500", "58050"] },
    note: "Pension payments to retirees (sent to the Teachers' Retirement Board and the Comptroller's pension payroll), death benefits",
  },
  {
    id: "ct-pension-contributions",
    category: "pensions",
    when: { codes: ["50471", "50472", "50474", "50475", "50510", "50511"] },
  },
  {
    id: "ct-employee-insurance",
    category: "insurance_and_claims",
    when: {
      codes: [
        "20920",
        "50410",
        "50420",
        "50425",
        "50430",
        "50441",
        "50442",
        "50460",
        "51158",
        "51159",
      ],
    },
    note: "Health insurance and pharmacy plans for employees and retirees, workers' compensation awards, employer taxes",
  },
  {
    id: "ct-employee-pay",
    category: "agency_operations",
    when: {
      codeRanges: [
        [50110, 50240],
        [50600, 50600],
        [50710, 50740],
      ],
    },
    note: "Pay outside the payroll system; any payment to a person is only counted among individuals",
  },
  {
    id: "ct-employee-travel-training",
    category: "agency_operations",
    when: { codeRanges: [[50750, 50800]] },
  },
  {
    id: "ct-debt-service",
    category: "debt_payments",
    when: { codes: ["55200", "54730", "54731", "60630"] },
    note: "Bond principal and interest paid through the paying agent, interest and finance charges",
  },
  { id: "ct-loans", category: "debt_payments", when: { codes: ["54740"] }, note: "Loans made" },
  {
    id: "ct-higher-education-block",
    category: "higher_education",
    when: { codes: ["54810"] },
    note: "Operating money sent to UConn, UConn Health and the state universities and colleges",
  },
  {
    id: "ct-grants-medical",
    category: "medical_care",
    when: { codes: GRANT_ACCOUNTS, program: MEDICAL_PROGRAMS },
    note: "Medicaid, CHIP, Medicare premiums and hospital payments; Medicaid claims are paid from the Department of Social Services' own payment account, so they appear as payments to that department",
  },
  { id: "ct-medical-services", category: "medical_care", when: { codes: ["51245", "51250"] } },
  {
    id: "ct-transfers-to-agencies",
    category: "transfers_within_government",
    when: { codes: ["55080", "55110", "55120"] },
    note: "Grants passed to another state agency, which spends them again: that agency's payments are in this checkbook too",
  },
  {
    id: "ct-transfers-funding",
    category: "transfers_within_government",
    when: { codes: ["54710", "54790", "60420", "60440", "54720", "54726", "55040", "55041"] },
    note: "Funding imprest accounts (paid family leave trust, housing programs), unemployment taxes moved to the state's trust fund account at the US Treasury, transfers out",
  },
  {
    id: "ct-grants-schools",
    category: "aid_to_schools",
    when: { codes: GRANT_ACCOUNTS, agency: /State Dept of Education/ },
  },
  {
    id: "ct-grants-school-construction",
    category: "aid_to_schools",
    when: { codes: GRANT_ACCOUNTS, program: /School/i },
  },
  {
    id: "ct-grants-to-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^(Individual - Sole Proprietor)?$/ },
    note: "Grants whose payee is a person or withheld",
  },
  {
    id: "ct-grants-programs-for-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_ACCOUNTS, program: INDIVIDUAL_PROGRAMS },
  },
  {
    id: "ct-grants-local",
    category: "aid_to_local_governments",
    when: { codes: GRANT_ACCOUNTS, payeeType: /^Governmental$/ },
  },
  {
    id: "ct-grants-organizations",
    category: "grants_to_organizations",
    when: { codes: GRANT_ACCOUNTS },
  },
  {
    id: "ct-client-care",
    category: "aid_to_individuals",
    when: {
      codes: [
        "52710",
        "52720",
        "52730",
        "52740",
        "52741",
        "52742",
        "54750",
        "54800",
        "55020",
        "55030",
        "55060",
        "55100",
      ],
    },
    note: "Board and care, subsidies and services paid for clients, student aid",
  },
  {
    id: "ct-transit-operations",
    category: "contractors_and_it",
    when: { codes: ["52031", "52032", "52033"] },
    note: "Rail and bus service run under contract",
  },
  {
    id: "ct-capital",
    category: "construction",
    when: {
      codeRanges: [
        [55420, 55901],
        [51891, 51894],
      ],
    },
    note: "Land, buildings, highways, bridges, capital equipment and contracted roadway work",
  },
  {
    id: "ct-professional-services",
    category: "contractors_and_it",
    when: {
      codeRanges: [
        [51111, 51150],
        [51160, 51290],
        [51970, 51970],
        [53715, 53760],
      ],
    },
  },
  {
    id: "ct-settlements-and-other-programs",
    category: "other",
    when: {
      codes: [
        "51151",
        "51152",
        "51153",
        "51154",
        "51155",
        "51156",
        "51157",
        "54770",
        "54830",
        "54850",
        "54860",
      ],
    },
    note: "Settlements and damages, reimbursements, unclaimed property, other program expenses",
  },
  {
    id: "ct-operations",
    category: "agency_operations",
    when: {
      codeRanges: [
        [51300, 54999],
        [55301, 55310],
      ],
    },
    note: "Supplies, rent, utilities, vehicles, telecommunications, postage, fees, repairs",
  },
];
