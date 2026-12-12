import type { RevenueSource, SpendingFunction } from "../../schema/types.ts";

/** Treasury's own line codes (MTS Table 9 "sequence number") and names, plus where each maps. */
export interface ReceiptLine {
  code: string;
  name: string;
  source: RevenueSource;
}

export interface OutlayLine {
  code: string;
  name: string;
  /** "other" is the Ledger's catch-all for federal functions with no matching state/local function. */
  function: SpendingFunction;
}

export const RECEIPT_LINES: readonly ReceiptLine[] = [
  { code: "1.1", name: "Individual Income Taxes", source: "individual_income_tax" },
  { code: "1.2", name: "Corporation Income Taxes", source: "corporate_income_tax" },
  { code: "1.3.1", name: "Employment and General Retirement", source: "insurance_trust_revenue" },
  { code: "1.3.2", name: "Unemployment Insurance", source: "insurance_trust_revenue" },
  { code: "1.3.3", name: "Other Retirement", source: "insurance_trust_revenue" },
  { code: "1.4", name: "Excise Taxes", source: "other_taxes" },
  { code: "1.5", name: "Estate and Gift Taxes", source: "other_taxes" },
  { code: "1.6", name: "Customs Duties", source: "other_taxes" },
  { code: "1.7", name: "Miscellaneous Receipts", source: "other_revenue" },
];

export const RECEIPTS_TOTAL_CODE = "1.8";
export const OUTLAYS_TOTAL_CODE = "2.20";

// Only two federal functions have a counterpart whose definition matches the
// state/local one. Health (which holds Medicaid, reported as public welfare by
// Census) and Income Security (which holds federal retirement and housing aid)
// would not be comparable, so they stay in "other" until a federal breakdown exists.
export const OUTLAY_LINES: readonly OutlayLine[] = [
  { code: "2.1", name: "National Defense", function: "other" },
  { code: "2.2", name: "International Affairs", function: "other" },
  { code: "2.3", name: "General Science, Space, and Technology", function: "other" },
  { code: "2.4", name: "Energy", function: "other" },
  { code: "2.5", name: "Natural Resources and Environment", function: "other" },
  { code: "2.6", name: "Agriculture", function: "other" },
  { code: "2.7", name: "Commerce and Housing Credit", function: "other" },
  { code: "2.8", name: "Transportation", function: "other" },
  { code: "2.9", name: "Community and Regional Development", function: "other" },
  { code: "2.10", name: "Education, Training, Employment, and Social Services", function: "other" },
  { code: "2.11", name: "Health", function: "other" },
  { code: "2.12", name: "Medicare", function: "other" },
  { code: "2.13", name: "Income Security", function: "other" },
  { code: "2.14", name: "Social Security", function: "other" },
  { code: "2.15", name: "Veterans Benefits and Services", function: "other" },
  { code: "2.16", name: "Administration of Justice", function: "other" },
  { code: "2.17", name: "General Government", function: "government_administration" },
  { code: "2.18", name: "Net Interest", function: "interest_on_debt" },
  { code: "2.19", name: "Undistributed Offsetting Receipts", function: "other" },
];
