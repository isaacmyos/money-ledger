// Stage-label aliases for Florida (12): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  // Florida's Governor's recommended act and the enacted General Appropriations Act print the same
  // summary schedules, headed "GOV REC FY 2026-27" or "CR/HB 5001E 2026" (CR: the conference
  // report), and the same act total. The Florida place file records each column as "<edition
  // printed at the top of the page>: <column header> / <column>", so the stage comes from the
  // edition: the Governor's recommended act, or the enrolled act as both chambers passed it.
  {
    pattern:
      /^FISCAL YEAR (19|20)\d{2}-((19|20)\d{2}|\d{2}) GOVERNOR[’']S RECOMMENDED GENERAL APPROPRIATIONS ACT: (GOV RECS? FY (19|20)\d{2}-\d{2} \/ (GEN REVENUE|TRUST FUNDS|ALL FUNDS|GENERAL REVENUE|LOTTERY|PECO|TOBACCO|OTHER TRUST|POSITIONS)|TOTAL THIS GENERAL APPROPRIATION ACT)$/,
    stage: "proposed",
    publisher: "Executive Office of the Governor of Florida",
    meaning:
      "A column, or the act total, of the Governor's recommended General Appropriations Act (GOV REC: the Governor's recommendation), before the Legislature acts",
  },
  {
    pattern:
      /^ENROLLED ((19|20)\d{2} LEGISLATURE (SB|HB) \d{4}[A-Z]?, (FIRST|SECOND|THIRD|1ST|2ND|3RD) ENGROSSED|(SB|HB) \d{4}[A-Z]?, ENGROSSED \d (19|20)\d{2} LEGISLATURE): (CR\/(SB|HB) \d{4}[A-Z]?( FY ?((19|20)\d{2}|\d{2})-\d{2}| (19|20)\d{2})? \/ (GEN REVENUE|TRUST FUNDS|ALL FUNDS|GENERAL REVENUE|LOTTERY|PECO|TOBACCO|OTHER TRUST|POSITIONS)|TOTAL THIS GENERAL APPROPRIATION ACT)$/,
    stage: "adopted",
    publisher: "Florida Legislature",
    meaning:
      "A column, or the act total, of the enrolled General Appropriations Act: the conference report (CR) as both chambers passed it and presented it to the Governor, before line-item vetoes",
  },
];
