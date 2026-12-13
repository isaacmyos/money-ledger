// Stage-label aliases for Oregon (41), loaded by pipeline/budgets/lib/stage-aliases.ts. The place
// file (41.ts) records the revenue column with the table it is printed in, so the edition decides
// the stage, never the header's own words:
//
// - The Legislative Fiscal Office's Budget Highlights print the legislatively adopted budget's
//   General Fund and Lottery Funds resources in a table titled "<biennium> Legislatively Adopted
//   Budget", whose revenue rows sit under the heading "May <year> Forecast Revenues (millions)"
//   ("(millions $)" in 2025): the Office of Economic Analysis's May forecast, on which the
//   Legislature balanced the adopted budget. Its "Projected Revenues" row is the budgeted revenue
//   estimate of the adopted budget, recorded as "Budgeted revenue estimate (...)" under the lead's
//   revenue ruling. "Forecast" is refused by the general "not a budget" words.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Oregon, 2026-12-13). Tests:
// tests/budgets/or-readers.test.ts, including headers it must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^(20\d\d)-(\d\d) Legislatively Adopted Budget, May (20\d\d) Forecast Revenues \(millions(?: \$)?\): General Fund$/,
    stage: "adopted",
    publisher: "Oregon Legislative Fiscal Office (Budget Highlights)",
    meaning:
      "The General Fund revenue of the May forecast on which the Legislature balanced its adopted budget for the biennium, in LFO's table of the legislatively adopted budget: the budgeted revenue estimate of the adopted budget",
  },
];
