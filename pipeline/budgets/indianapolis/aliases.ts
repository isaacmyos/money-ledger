// Stage-label aliases for the Consolidated City of Indianapolis and Marion County (1836000), loaded
// by pipeline/budgets/lib/stage-aliases.ts. Added under the worker prompt's rule for a new edition
// name, for the budgets lead's review (docs/budgets-requests.md, "Indianapolis (1836000)"); not yet
// approved.
//
// The Mayor's introduced (proposed) budget book prints a Statement of Fund Balance for the City's
// and Marion County's funds whose budget-year column is headed "<year> Introduced Appropriations".
// "Introduced" names the proposal (the budget ordinance as the Mayor introduces it to the
// City-County Council), but the general stage words also read "Appropriations" as the adopted
// stage, so the header names both stages and the stage check refuses it. The adopted books head
// the same column "<year> Adopted Appropriations", which the general words already read as adopted.
//
// The place file records the column as "Statement of Fund Balance: <year> Introduced
// Appropriations" (the table's heading and the column's), so the alias is anchored to Indianapolis's
// table. The stage of every snapshot still comes from its document's edition (the portal's
// "<year> Proposed Budget" item); this alias only lets the introduced book's own column be read as
// the proposal it is.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Statement of Fund Balance: 20\d{2} Introduced Appropriations$/,
    stage: "proposed",
    publisher:
      "City of Indianapolis and Marion County, Office of Finance and Management (introduced budget book)",
    meaning:
      "The budget year's appropriations by fund in the Mayor's introduced budget, as the Statement of Fund Balance prints them",
  },
];
