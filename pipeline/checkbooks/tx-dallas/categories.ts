// Dallas's objects (obj, object) mapped onto the shared "what they bought" categories. The City's
// object groups (ogrp): PS Personnel Services (1xxx), QM Supplies & Materials (2xxx), QV
// Contractual & Other Services (3xxx), RC Capital Outlay (4xxx), RE Reimbursements (5xxx), TR
// Transfers Out, WA Debt Service-Principal and WB Debt Service-Interest. Object numbers are stable
// while a few names changed ("Rents" and "Rents (Lease)"), and some numbers carry letters ("355C"),
// so the rules match the number as text. Rules were checked by hand against each object's largest
// payees in FY2016-FY2026 (run.ts --rules).
//
// Each row passed to the rules: code (obj), name (object), agency (the readable department),
// program (the object group code, ogrp) and payeeType ("person", "government", "organization" or
// "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

/** Economic development grants, incentives and contributions. */
const GRANT_CODES = ["3016", "3019", "3562", "3009", "3018", "3012", "3081", "3511"];

export const DALLAS_CATEGORY_RULES: readonly CategoryRule[] = [
  // Grants and incentives, split by who was paid.
  {
    id: "dallas-grants-people",
    category: "aid_to_individuals",
    when: { codes: GRANT_CODES, payeeType: PERSON },
    note: "Grants, contributions and rewards paid to people",
  },
  {
    id: "dallas-grants-governments",
    category: "aid_to_local_governments",
    when: { codes: GRANT_CODES, payeeType: GOVERNMENT },
    note: "Grants and contributions to public bodies",
  },
  {
    id: "dallas-grants",
    category: "grants_to_organizations",
    when: { codes: GRANT_CODES },
    note: "Economic Development Grant, Section 380 Grant Expense, Econ Devel-Developer Rebate, Economic Incentive Payment, Developer Reimbursement-Interest, CHDO Operating Expenses, Grant Cash Match and Contributions, Gratuities & Rewards: economic development incentives to companies under Chapter 380 agreements, and grants to nonprofits",
  },

  // Aid paid for people.
  {
    id: "dallas-assistance",
    category: "aid_to_individuals",
    when: { codes: ["3100", "3350", "3351", "3353", "3354", "3355", "4240", "3530"] },
    note: "Homeowner Repair/Reconstruction, Rental Assistance, Mortgage Assistance, Lighting/Power, Water/Sewer and Gas Assistance programs, and Relocation Assistance and costs: help paid for residents, often to a contractor, landlord or utility",
  },

  // Payments to other public bodies.
  {
    id: "dallas-local-governments",
    category: "aid_to_local_governments",
    when: { codes: ["3079", "3532"] },
    note: "Appraisal District Support (the Dallas, Collin, Denton and Rockwall Central Appraisal Districts, which the taxing units fund by law) and Payment To DART (Dallas Area Rapid Transit)",
  },
  {
    id: "dallas-transfers",
    category: "transfers_within_government",
    when: { codes: ["3570", "3651", "3690", "3661"] },
    note: "Tax Increment Financing transfers, General Fund cost reimbursement, Miscellaneous Transfers and Debt Service Reimbursements/Transfers: money moved between City funds and accounts",
  },

  // Debt service and loans.
  {
    id: "dallas-debt",
    category: "debt_payments",
    when: { codes: ["354A", "3032", "3538", "3537", "3827", "3803", "3702"] },
    note: "Loan Payments, Arbitrage Rebate, Short-Term Interest, bond payment, commercial paper and bond fees, and Master Lease Expense and Debt Service",
  },
  {
    id: "dallas-debt-groups",
    category: "debt_payments",
    when: { program: /^W[AB]$/ },
    note: "Any other object in the Debt Service-Principal and Debt Service-Interest groups",
  },
  {
    id: "dallas-loans",
    category: "debt_payments",
    when: { codes: ["3015", "3014", "3101", "3075"] },
    note: "Development Loans, CHDO Development Loans, Deferred Forgivable Loans and Section 108 HUD loans to developers: housing and development loans the City made",
  },

  // Employee benefits, insurance and claims.
  {
    id: "dallas-insurance",
    category: "insurance_and_claims",
    when: {
      codes: [
        "3310",
        "3316",
        "3540",
        "3522",
        "3539",
        "3523",
        "3552",
        "355A",
        "355B",
        "355C",
        "355E",
        "355K",
        "355L",
        "353G",
        "3556",
        "3561",
        "3567",
        "3568",
        "3569",
        "3501",
        "3502",
        "3583",
      ],
    },
    note: "Insurance premiums and policies, employee liability claims, employee and retiree life, dental, vision, disability and Medicare Part D plans, AARP premium payments, COBRA and direct-bill administration, retiree wellness incentives and HSA contributions",
  },

  // Settlements, refunds and pass-through money.
  {
    id: "dallas-settlements-refunds",
    category: "other",
    when: {
      codes: [
        "3521",
        "3513",
        "3516",
        "3549",
        "5110",
        "3571",
        "3155",
        "3998",
        "3997",
        "3211",
        "3512",
        "3515",
      ],
    },
    note: "Judgements & Damages (claims and settlements), Court Costs, Fines & Penalties, refunds, refunded grant revenue, Custodial Fund Payments (money the municipal court collected for other cities' courts), petty-cash losses, interest paid to vendors and taxes",
  },

  // Capital outlay.
  {
    id: "dallas-capital",
    category: "construction",
    when: { program: /^RC$/ },
    note: "Capital Outlay: land, easements and acquisition costs, buildings, streets, water and sewer mains, treatment plants, storm sewers, design, engineering and construction management, vehicles, heavy equipment, computer equipment and library books",
  },

  // Professional, technical and contracted services.
  {
    id: "dallas-contractors",
    category: "contractors_and_it",
    when: {
      codes: [
        "3070",
        "3071",
        "3072",
        "3099",
        "3033",
        "3035",
        "3040",
        "3041",
        "3042",
        "3043",
        "3044",
        "3045",
        "3046",
        "3047",
        "3048",
        "3049",
        "3021",
        "3031",
        "3034",
        "3064",
        "3065",
        "3068",
        "3069",
        "3073",
        "3083",
        "3084",
        "3086",
        "3089",
        "3090",
        "3091",
        "3092",
        "3094",
        "3095",
        "3096",
        "3097",
        "3098",
        "3109",
        "3111",
        "3113",
        "3434",
        "3436",
        "3437",
        "3438",
        "3440",
        "3441",
        "3994",
        "1510",
        "1511",
        "1512",
      ],
    },
    note: "Professional, management and contractor service fees, Misc Special Services, legal, litigation, expert-witness and court-reporter services, lobbyists, medical and laboratory services, Public Improvement District management fees (paid to the nonprofit corporations that run the districts), contract instructors and sports officials, security, custodial, demolition, asbestos, wrecker, encampment cleanup and tunnel management services, wastewater treatment by the Trinity River Authority and neighboring cities, artistic services, City forces, day labor, outside temporary staff and temporary help, software maintenance and licenses, cloud and managed IT services",
  },

  // Everything else the City buys to run itself.
  {
    id: "dallas-operations",
    category: "agency_operations",
    when: { program: /^(QM|QV|PS|RE)$/ },
    note: "Supplies and materials (inventory, chemicals, fuel, parts, office supplies, payments to the Sabine River Authority that Water Utilities records as Other Structures for water treatment), rents, utilities, repairs and maintenance, communications, equipment rental, advertising, printing, memberships, training and travel, employee reimbursements and allowances, and other operating charges",
  },
];
