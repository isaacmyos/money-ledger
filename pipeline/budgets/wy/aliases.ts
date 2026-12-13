// Stage-label aliases for Wyoming (56), loaded by pipeline/budgets/lib/stage-aliases.ts. Each
// pattern matches a whole column header as pipeline/budgets/wy/56.ts records it: the three header
// lines of the column in LSO's Fiscal Profile, joined with spaces.
//
// LSO's Fiscal Profile of the General Fund heads the Governor's recommendation as submitted
// "BY 27-28 / Gov's Rec / Oct. CREG Status" (2026; 2024 and 2022: "BY 25-26 / Gov.'s Rec. / Oct.
// CREG Status"). "Gov's Rec" is LSO's shorthand for the Governor's (and courts') recommendation,
// which the general stage words do not read. The "Jan. CREG Status" column beside it (the same
// recommendation rebalanced on the January forecast) and the enacted budget's "2026 Session Status"
// do not match. The adopted figures come from LSO's bill summaries, whose headings name the act's
// appropriations and need no alias.
//
// APPROVED by the budgets lead (docs/budgets-requests.md, Wyoming 2).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^BY \d{2}-\d{2} Gov\.?'s Rec\.? Oct\. CREG Status$/,
    stage: "proposed",
    publisher: "Wyoming Legislative Service Office (Fiscal Profile)",
    meaning:
      "The Governor's and courts' recommendation for the biennium as submitted, with the October CREG revenue forecast it rests on",
    approved: "2026-12-13",
  },
];
