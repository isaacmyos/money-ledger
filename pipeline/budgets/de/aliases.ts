// Stage-label aliases for Delaware (10), loaded by pipeline/budgets/lib/stage-aliases.ts. The
// place file (10.ts) records each column with the edition it is printed in, so the edition decides
// the stage, never the header's own words:
//
// - The Office of Management and Budget's Financial Summary of the Governor's Recommended Budget
//   heads the budget year's General Fund revenue "Fiscal Year <yyyy> Forecast" (DEFAC's December
//   estimate the recommendation rests on) and the budget year of its Fiscal Overview "Fiscal Year
//   <yyyy> Estimated" (the General Fund appropriations the Governor recommends across the year's
//   acts). Both are the proposal's figures; the revenue is a budgeted revenue estimate under the
//   lead's revenue ruling (docs/budgets-requests.md, "revenue that a budget prints only as
//   estimates").
// - The General Assembly adopts the budget year's official General Fund revenue estimate by joint
//   resolution, approved by the Governor (Delaware Constitution, Article VIII, Section 6(b)); the
//   enacted budget's appropriation limit rests on it. Its clause reads "estimated net State
//   general fund revenue is $... million".
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Delaware, 2026-12-12). Tests:
// tests/budgets/de-readers.test.ts, including headers each must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

const OMB = "State of Delaware, Office of Management and Budget (Financial Summary)";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Fiscal Year (20\d\d) Governor's Recommended Operating Budget: Financial Summary: General Fund Revenue: Fiscal Year \1 Forecast$/,
    stage: "proposed",
    publisher: OMB,
    meaning:
      "The budget year's General Fund revenue in the Governor's Recommended Budget: DEFAC's December estimate the recommendation rests on (a budgeted revenue estimate)",
  },
  {
    pattern:
      /^Fiscal Year (20\d\d) Governor's Recommended Operating Budget: Financial Summary: Fiscal Overview: Fiscal Year \1 Estimated$/,
    stage: "proposed",
    publisher: OMB,
    meaning:
      "The budget year's General Fund appropriations the Governor recommends across the year's acts (operating budget, Grants-in-Aid, one-time supplemental, General Funds to capital)",
  },
  {
    pattern:
      /^(House|Senate) Joint Resolution No\. \d{1,3}: estimated net State general fund revenue for Fiscal Year 20\d\d$/,
    stage: "adopted",
    publisher: "Delaware General Assembly",
    meaning:
      "The official General Fund revenue estimate for the budget year, adopted by joint resolution with the Governor's approval (Del. Const. art. VIII, sec. 6(b)): the revenue estimate the enacted budget rests on",
  },
];
