// Stage-label aliases for Washington (53), loaded by pipeline/budgets/lib/stage-aliases.ts. Each
// pattern matches a whole column header as pipeline/budgets/wa/53.ts records it: the edition of the
// operating budget bill, then the bill's own appropriation line.
//
// The Governor's budget is introduced in the Legislature as a bill "by request of Office of
// Financial Management" (in 2021, "by request of Office of the Governor"). Its lines read
// "General Fund—State Appropriation (FY 2026)", so the edition names the proposed stage
// ("introduced", "request") while the bill's own word "Appropriation" reads as the adopted stage in
// the general words; the alias says the introduced edition is the proposal. The enacted session law
// needs no alias: its header ("ESSB 5167, Chapter 424, Laws of 2025: General Fund—State
// Appropriation (FY 2026)") names only the adopted stage.
//
// APPROVED by the budgets lead 2026-12-12, as written (docs/budgets-requests.md, Washington 1).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^(SB|HB) \d{4} as introduced, by request of (Office of Financial Management|Office of the Governor): General Fund—State Appropriation \(FY (19|20)\d{2}\)$/,
    stage: "proposed",
    publisher:
      "Washington State Legislature (the Governor's operating budget bill, introduced by request of the Office of Financial Management)",
    meaning:
      "A fiscal year's General Fund—State appropriation line of the Governor's operating budget bill as introduced: the Governor's proposal, before the Legislature acts",
    approved: "2026-12-12",
  },
];
