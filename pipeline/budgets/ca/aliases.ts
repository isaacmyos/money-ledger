// Stage-label aliases for California (06): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

/** A California summary schedule column: "SCHEDULE 9 AT 2026 BUDGET ACT: Estimated 2026-27 / Budget Total". */
function CA_SCHEDULE_COLUMN(edition: string): RegExp {
  return new RegExp(
    `^SCHEDULE \\d{1,2} ${edition}: ((Estimated|Proposed) )?(19|20)\\d{2}-\\d{2}\\*? / ` +
      "(General Fund|Special Funds|Selected Bond Funds|Budget Total|Federal Funds|Total|Expenditure Totals|Positions)$",
  );
}

export const ALIASES: readonly StageAlias[] = [
  // California's Department of Finance heads the budget year's column "Estimated 2026-27" (Schedule
  // 4: "Proposed 2026-27*") in both editions of its summary schedules; only the schedule's title
  // names the edition. The California place file records each column as "<schedule title>:
  // <column header> / <fund>", so the stage comes from the edition, never from the header alone.
  {
    pattern: CA_SCHEDULE_COLUMN("AT (19|20)\\d{2}-\\d{2} GOVERNOR'S BUDGET"),
    stage: "proposed",
    publisher: "California Department of Finance",
    meaning:
      "The budget year's column of a summary schedule printed at the Governor's Budget (January)",
  },
  {
    pattern: CA_SCHEDULE_COLUMN("AT (19|20)\\d{2} BUDGET ACT"),
    stage: "adopted",
    publisher: "California Department of Finance",
    meaning:
      "The budget year's column of a summary schedule printed at the Budget Act (the enacted budget), whatever its header says",
  },
  {
    pattern: /^May Revision Total (State|General|Special|Bond) Fund\*$/,
    stage: "proposed",
    publisher: "California Department of Finance (eBudget)",
    meaning:
      "The Governor's May Revision of the proposed budget, before the Legislature acts (not a revised enacted budget)",
  },
];
