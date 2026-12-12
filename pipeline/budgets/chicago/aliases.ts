// Stage-label aliases for the City of Chicago (1714000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Each pattern matches a whole column header as the place
// file records it: the dataset's name as the Office of Budget and Management publishes it on
// data.cityofchicago.org, then the column's header ("Budget - 2026 Budget Ordinance -
// Appropriations: 2026 ORDINANCE (AMOUNT $)").
//
// The stage comes from the edition (the Connecticut ruling, docs/budgets-requests.md): "Budget
// Recommendations" is the Mayor's proposal and "Budget Ordinance" the annual appropriation
// ordinance the City Council passed. The general stage words cannot read these headers: the
// ordinance's columns name no stage ("2026 ORDINANCE (AMOUNT $)"), "Appropriations" in the
// Recommendations' name reads as the adopted stage next to "RECOMMENDATION", and both editions
// head their revenue column "ESTIMATED_REVENUE" (a budgeted revenue estimate, per the lead's
// ruling on revenue). The year in the dataset's name must be the year in an appropriation column,
// so the Recommendations' prior-year columns ("2026 APPROPRIATION", "2026 REVISED APPROPRIATION")
// match neither alias.
import type { StageAlias } from "../lib/stage-aliases.ts";

const PUBLISHER = "City of Chicago Office of Budget and Management (data.cityofchicago.org)";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Budget - ((?:19|20)\d{2}) Budget Ordinance - (?:Appropriations: \1 ORDINANCE \(AMOUNT \$\)|Revenue: ESTIMATED_REVENUE|Positions and Salaries: TOTAL BUDGETED UNIT)$/,
    stage: "adopted",
    publisher: PUBLISHER,
    meaning:
      "A column of the Budget Ordinance datasets: the annual appropriation ordinance as passed by the City Council (appropriations, its budgeted revenue estimate, and the positions it authorizes)",
  },
  {
    pattern:
      /^Budget - ((?:19|20)\d{2}) Budget Recommendations - (?:Appropriations: \1 RECOMMENDATION|Revenue: ESTIMATED_REVENUE|Positions and Salaries: TOTAL BUDGETED UNIT)$/,
    stage: "proposed",
    publisher: PUBLISHER,
    meaning:
      "A column of the Budget Recommendations datasets: the Mayor's recommended budget for the year, before the City Council acts (recommended appropriations, budgeted revenue estimate and positions)",
  },
];
