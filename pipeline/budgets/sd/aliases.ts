// Stage-label aliases for South Dakota (46), loaded by pipeline/budgets/lib/stage-aliases.ts. The
// place file (46.ts) records each revenue column with the document it is printed in, so the
// edition decides the stage, never the header's own words:
//
// - The Governor's Budget Summary Book (Bureau of Finance and Management) prints General Fund
//   receipts for the budget year in a column headed "PROJECTED FY2027": the revenue estimate the
//   Governor's recommended budget rests on, so the proposed stage, recorded as "Budgeted revenue
//   estimate (General Fund Receipts)" under the lead's revenue ruling.
// - The Budget in Brief, BFM's summary of the budget as the Legislature adopted it, heads the same
//   column "ADOPTED FY2026" through Fiscal Year 2026 (which the general words read as adopted) and
//   "PROJECTED FY2027" in Fiscal Year 2027: the revenue estimate the Legislature adopted (its
//   total equals the act's general fund appropriations and continuing appropriations), so the
//   adopted stage.
//
// "Projected" is refused by the general "not a budget" words. Added under the worker prompt's rule
// for a new edition name (docs/agents/budget-place.md, "Stages"); listed for the lead in
// docs/budgets-requests.md (South Dakota, 2026-12-13). Tests: tests/budgets/sd-readers.test.ts,
// including headers they must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Fiscal Year (20\d\d) Governor's Budget Summary Book, General Fund Receipts: PROJECTED FY(20\d\d)$/,
    stage: "proposed",
    publisher:
      "State of South Dakota, Bureau of Finance and Management (Governor's Budget Summary Book)",
    meaning:
      "The budget year's General Fund receipts in the Governor's recommended budget: the revenue estimate the recommendation rests on",
  },
  {
    pattern: /^Fiscal Year (20\d\d) Budget in Brief, General Fund Receipts: PROJECTED FY(20\d\d)$/,
    stage: "adopted",
    publisher: "State of South Dakota, Bureau of Finance and Management (Budget in Brief)",
    meaning:
      "The budget year's General Fund receipts in the Budget in Brief, BFM's summary of the budget the Legislature adopted: the revenue estimate the Legislature adopted",
  },
];
