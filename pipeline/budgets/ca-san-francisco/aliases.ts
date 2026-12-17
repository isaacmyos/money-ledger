// Stage-label aliases for San Francisco (0667000), loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header or document title as the place file records it.
//
// The Mayor's proposed budget is published by the Controller's Budget Office as the "Mayor's
// Proposed (Interim) Budget and Appropriation Ordinance as of <date>": the edition's own name says
// "Proposed", and the ordinance's name says "Appropriation", which the general stage words read as
// the adopted stage. The edition, not the word "Appropriation", decides the stage: this is the
// Mayor's proposal, which the Board of Supervisors then amends and passes as the final ordinance
// (titled "Budget and Appropriation Ordinance", without "Proposed", which needs no alias).
// Requested for confirmation in docs/budgets-requests.md (San Francisco, 2026-12-12).
import type { StageAlias } from "../lib/stage-aliases.ts";

const MONTH =
  "(January|February|March|April|May|June|July|August|September|October|November|December)";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: new RegExp(
      `^Mayor's Proposed (Interim )?Budget and Appropriation Ordinance as of ${MONTH} \\d{1,2}, (19|20)\\d{2}` +
        `(, Fiscal Years Ending June 30, (19|20)\\d{2} and June 30, (19|20)\\d{2}|: (FY )?(19|20)\\d{2}-(\\d{2}|(19|20)\\d{2}))?$`,
    ),
    stage: "proposed",
    publisher: "City and County of San Francisco, Controller's Budget Office",
    meaning:
      "The Mayor's proposed budget in ordinance form (the proposed, and interim, Budget and Appropriation Ordinance the Mayor submits to the Board of Supervisors), before the Board amends and passes it",
  },
];
