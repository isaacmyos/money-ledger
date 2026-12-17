// Anchorage rows mapped onto the shared "what they bought" categories. Each row carries the
// Municipality's G/L account ("540120 : Contributions To School Dist"): its number is the `code`,
// its name the `name`; the fund is the `program` and the business area the `agency`. Rules run from
// specific to general, by account number; every account of FY2023-FY2025 was listed with its yearly
// dollars and the largest checked by hand (December 14, 2026). Each mapped row keeps its account.
import type { CategoryRule } from "../lib/category-map.ts";

export const ANC_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "anc-school-district",
    category: "aid_to_schools",
    when: { codes: ["540120"] },
    note: "The Municipality's contribution to the Anchorage School District (general government, about $260 million a year, recorded without a vendor).",
  },
  {
    id: "anc-pensions",
    category: "pensions",
    when: { codes: ["540700", "501080", "501902", "501903"] },
    note: "Retirement benefits paid from the Police and Fire Retirement trust funds, retirement contributions, and the State of Alaska's contributions to the public employees' pension and retiree health plans on the Municipality's behalf.",
  },
  {
    id: "anc-accounting-entries",
    category: "other",
    when: {
      codes: [
        "501900",
        "501901",
        "539998",
        "540430",
        "540530",
        "560090",
        "560091",
        "580060",
        "580090",
        "580100",
        "580160",
        "580170",
      ],
    },
    note: "Accounting entries rather than payments: pension and retiree health (GASB 68 and 75) adjustments, lease and subscription payment adjustments (GASB 87 and 96), amortization of debt premiums, discounts, costs and refunding losses, interest capitalized, landfill closure cost accruals, settlement contingencies (GASB 62) and uncollectible accounts.",
  },
  {
    id: "anc-capital-asset-entries",
    category: "other",
    when: { codeRanges: [[571000, 572999]] },
    note: "Capital asset accounting entries: contra accounts, lease and subscription right-to-use assets (GASB 87 and 96), accounts marked '(Full)', and loss on sale of capital assets.",
  },
  {
    id: "anc-balance-sheet",
    category: "other",
    when: { codeRanges: [[200000, 299999]] },
    note: "Balance-sheet postings (goods received not yet invoiced, payables, employee assistance program withholdings).",
  },
  {
    id: "anc-settlements",
    category: "other",
    when: { codes: ["530130", "530180", "540370"] },
    note: "Legal settlements and judgments, and reimbursements for damages to others.",
  },
  {
    id: "anc-benefit-insurance",
    category: "insurance_and_claims",
    when: { codes: ["501090", "501100", "501130", "501140"] },
    note: "Life, medical and dental, unemployment and long-term disability insurance lines among the benefit accounts.",
  },
  {
    id: "anc-insurance-and-claims",
    category: "insurance_and_claims",
    when: { codeRanges: [[560000, 560089]] },
    note: "Employee medical, pharmacy and dental claims of the self-insured plan, insurance premiums, general liability and workers' compensation claims, unemployment compensation.",
  },
  {
    id: "anc-debt",
    category: "debt_payments",
    when: {
      codes: [
        "540020",
        "580010",
        "580020",
        "580030",
        "580039",
        "580040",
        "580050",
        "580070",
        "580080",
        "580085",
        "580086",
        "580087",
        "580088",
        "580110",
        "580120",
        "580140",
        "580150",
      ],
    },
    note: "Bond principal and interest, loan principal and interest, tax anticipation note interest, lease and software subscription principal and interest (GASB 87 and 96), bond issuance costs and fiscal agent fees.",
  },
  {
    id: "anc-transfers",
    category: "transfers_within_government",
    when: { codes: ["580510", "580520", "580530", "580555", "540300", "540400", "540121"] },
    note: "Money moved between the Municipality's own funds and bodies: transfers to other funds and to the MOA Trust, the utilities' municipal utility service assessment and dividends to the Municipality, fleet equipment rental and overhead charges between funds, and the contribution to the Anchorage Community Development Authority.",
  },
  {
    id: "anc-grants",
    category: "grants_to_organizations",
    when: { codes: ["540060", "540100", "540110", "540130", "540135"] },
    note: "Donations to nonprofit organizations, grant-funded contributions to outside organizations, sponsorships and participant support.",
  },
  {
    id: "anc-capital",
    category: "construction",
    when: { codeRanges: [[570000, 570999]] },
    note: "Capital assets: buildings, land, infrastructure, vehicles, machinery and equipment, computer hardware and software above the capitalization thresholds.",
  },
  {
    id: "anc-professional-services",
    category: "contractors_and_it",
    when: { codeRanges: [[530000, 530999]] },
    note: "Professional, legal, engineering, laboratory, security, repair and maintenance, snow removal and other contracted services.",
  },
  {
    id: "anc-contracted-and-it",
    category: "contractors_and_it",
    when: {
      codes: [
        "540190",
        "540200",
        "540201",
        "540250",
        "540260",
        "540270",
        "540271",
        "540640",
        "540690",
      ],
    },
    note: "Other contractual services, computer hardware and software maintenance, licenses, rentals, subscriptions and cloud hosting, and trust management fees.",
  },
  {
    id: "anc-miscellaneous",
    category: "other",
    when: { codes: ["540650", "540710"] },
    note: "Lines recorded only as miscellaneous expense or other services and charges.",
  },
  {
    id: "anc-operations",
    category: "agency_operations",
    when: {
      codeRanges: [
        [501000, 501899],
        [510000, 529999],
        [540000, 559999],
        [590000, 599999],
      ],
    },
    note: "Supplies, fuel, uniforms, travel and training, postage, communications, utilities, rentals, printing, bank fees, permits, library materials, minor equipment below the capitalization thresholds, and the few pay and benefit lines in the table (payroll is published separately).",
  },
];
