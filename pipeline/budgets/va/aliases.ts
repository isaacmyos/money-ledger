// Stage-label aliases for Virginia (51), loaded by pipeline/budgets/lib/stage-aliases.ts. The pattern
// matches a whole column header as the Virginia place file (./51.ts) records it: "<edition>:
// <column header as printed>". The edition, which the place file reads from the document's first
// page (editionStage in ./act.ts), decides the stage, as the lead ruled for Connecticut
// (docs/budgets-requests.md: "each stage comes from the document edition").
//
// The Governor's budget bill as introduced heads its appropriation columns "Appropriations($)
// First Year FY2027", exactly as the enacted act does. Recorded with its edition ("House Bill 30
// as Introduced, 2026 Session: Appropriations($) First Year FY2027"), the header names both stages
// to the general words ("introduced" and "appropriat"); this alias reads it as the proposal. The
// act's own header ("2026 Special Session I, Chapter 1: Appropriations($) ...") needs no alias.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^House Bill \d{1,4} as Introduced, (19|20)\d{2} Session: Appropriations\(\$\) (First|Second) Year FY(19|20)\d{2}$/,
    stage: "proposed",
    publisher:
      "Virginia General Assembly, Legislative Information System (the Governor's budget bill, House Document No. 1)",
    meaning:
      "A fiscal year's appropriations column of the Governor's budget bill as introduced, before the General Assembly acts",
  },
];
