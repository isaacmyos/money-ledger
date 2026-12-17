// Stage aliases for the City of Burlington, Vermont (for the budgets lead's review; see
// docs/budgets-requests.md, "Burlington, Vermont (5010675)").
//
// The fiscal year 2021 General Fund budget "as Approved by Council" is the Council's edition of the
// Budget Worksheet Report: every page's footer reads "Total GF as Approved by Council" (the
// proposal's footer reads "Complete General Fund Budget"), and its Police expense is $9,000 below
// the Mayor's proposal. The report kept the proposal's column header, "2021 Mayors Recommended",
// which the general stage words read as proposed. The place file records that column with the
// edition in front ("Total GF as Approved by Council: 2021 Mayors Recommended"), and this alias
// reads exactly that label as adopted. The proposal's own column is recorded without the prefix and
// stays proposed.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Total GF as Approved by Council: 2021 Mayors Recommended$/,
    stage: "adopted",
    publisher: "City of Burlington, Vermont (Clerk/Treasurer's Office)",
    meaning:
      "The fiscal year 2021 General Fund budget as approved by the City Council: the Council's edition of the Budget Worksheet Report (footer 'Total GF as Approved by Council'), which kept the proposal's column header",
  },
];
