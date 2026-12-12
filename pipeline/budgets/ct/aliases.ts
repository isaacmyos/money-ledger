// Stage-label aliases for Connecticut (09): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  // Connecticut's budget acts head their two columns with the bare fiscal year ("2025-2026"). The
  // Connecticut place file records each column as "<act>: <column header>"; a bill receives a Public
  // Act or Special Act number only once both chambers have passed it, so the act names the stage.
  {
    pattern: /^(Public|Special) Act No\. \d{2}-\d{1,3}: (19|20)\d{2}-(19|20)\d{2}$/,
    stage: "adopted",
    publisher: "Connecticut General Assembly",
    meaning:
      "A fiscal year's column of the appropriation sections of an enacted Connecticut budget act (public or special act)",
  },
];
