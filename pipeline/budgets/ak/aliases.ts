// Stage-label aliases for Alaska (02), loaded by pipeline/budgets/lib/stage-aliases.ts. Each pattern
// matches a whole column header as pipeline/budgets/ak/02.ts records it ("LFD Fiscal Summary,
// <edition>: <year heading>[, <fund group>]").
//
// The Legislative Finance Division's "Legislature Budget" edition of its Fiscal Summary heads the
// enacted budget's column "FY19 Budget" and "FY20 Budget" (from fiscal 2021 on, "FY21 Enacted",
// which the general stage words read). Both summaries print the Governor's vetoes on lines marked
// "Vetoes (non-additive)", so their columns are the enacted budget after vetoes. Fiscal 2018's
// summary prints no veto line and no stage word and is not covered.
//
// APPROVED by the budgets lead for FY19 and FY20 only (docs/budgets-requests.md, Alaska 1).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^LFD Fiscal Summary, Legislature Budget: FY(19|20) Budget(, (Unrestricted General Funds|Designated General Funds|Total General Funds|Other State Funds|Federal Receipts|All Funds))?$/,
    stage: "adopted",
    publisher: "Alaska Legislative Finance Division (Fiscal Summary, Legislature Budget edition)",
    meaning:
      "The enacted budget after the Governor's vetoes, in the fiscal 2019 and 2020 summaries of the budget the Legislature passed",
    approved: "2026-12-14",
  },
];
