// Stage-label aliases for North Carolina (37), loaded by pipeline/budgets/lib/stage-aliases.ts. Each
// pattern matches a whole column header as the North Carolina place file (./37.ts) records it:
// "<edition>: <column header as printed>". The edition, which the place file reads from the
// document itself, decides the stage, as the lead ruled for Connecticut (docs/budgets-requests.md:
// "each stage comes from the document edition: the enacted acts are adopted and the Governor's
// proposals are proposed"). The general stage words cannot read these headers:
// - The Governor's tables head the recommended column "Recommended Net Appropriation", which names
//   both stages ("recommend" and "appropriat").
// - The Joint Conference Committee Report, which the enacted act makes part of itself ("shall be
//   considered a part of this act", Section 43.2 of S.L. 2023-134), heads its enacted columns "Revised Projected Revenue" and "Revised Total
//   Requirements": "Revised" is the budget as the conference committee changed the base budget,
//   not a later revision of the enacted budget, and the revenue is the estimate the enacted budget
//   plans on (the lead's ruling on budgeted revenue estimates).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Governor's Recommended Budget FY (19|20)\d{2}-\d{2}, Table [35]: ((19|20)\d{2}-\d{2} )?Recommended Net Appropriation$/,
    stage: "proposed",
    publisher: "North Carolina Office of State Budget and Management",
    meaning:
      "The recommended General Fund net appropriation column of Table 3 or Table 5 of the Governor's recommended budget",
  },
  {
    pattern:
      /^Joint Conference Committee Report on the Current Operations Appropriations Act of (19|20)\d{2}, Summary of General Fund (Revenue Adjustments: Revised Projected Revenue|Total Requirements FTE: Revised Total Requirements), Fiscal Year (19|20)\d{2}-\d{2}$/,
    stage: "adopted",
    publisher: "North Carolina General Assembly, Fiscal Research Division",
    meaning:
      "A fiscal year's enacted column (base budget plus the act's changes) of a summary table in the conference report the Current Operations Appropriations Act adopts",
  },
];
