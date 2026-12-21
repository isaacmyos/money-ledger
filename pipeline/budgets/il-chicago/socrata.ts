// Tables from the City of Chicago's budget datasets on data.cityofchicago.org (Socrata). The Office
// of Budget and Management publishes each year's Budget Recommendations (the Mayor's proposal) and
// Budget Ordinance (the appropriation ordinance the City Council passed) as three datasets each:
// Appropriations, Revenue, and Positions and Salaries, one row per line item, with no totals. So
// every table here is two queries the publisher's own server computes: a grouped sum (one line per
// department, fund, source or category) and a plain sum over the same rows (the table's total).
// Each query is its own document with its own URL and sha256, and a reader can open the URL to see
// the figure. The sum check then confirms the grouped lines add up to the ungrouped total, which
// catches a truncated download or a row whose group label is missing.
import type { BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";
import {
  decimalSum,
  socrataMetadata,
  socrataMetadataUrl,
  socrataQueryUrl,
  socrataSum as sumOf,
  socrataTable as tableOf,
  sumQuery,
  type SocrataCite,
  type SocrataSumQuery,
} from "../lib/socrata.ts";

export const SOCRATA_HOST = "https://data.cityofchicago.org";

export type { SocrataCite } from "../lib/socrata.ts";

/** The SODA query URL for a sum of `field`, grouped by `group` when given. */
export const socrataUrl = (q: SocrataSumQuery): string =>
  socrataQueryUrl(SOCRATA_HOST, sumQuery(q));

/** The dataset's metadata URL (name, description, owner), which names the edition. */
export const metadataUrl = (dataset: string): string => socrataMetadataUrl(SOCRATA_HOST, dataset);

/** A sum as the API returns it: money in whole dollars, counts of positions in hundredths. */
export const sumValue = decimalSum;

/** The single figure of an ungrouped sum query. */
export const socrataSum = (
  ctx: PlaceContext,
  at: SocrataCite,
  kind: "dollars" | "count" = "dollars",
): BudgetValue => sumOf(ctx, at, (v, where) => decimalSum(v, where, kind));

/** A grouped sum query's table (money or positions), its total from the ungrouped query. */
export function socrataTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; total: SocrataCite },
): BudgetTable {
  const kind = meta.measure === "spending" || meta.measure === "revenue" ? "dollars" : "count";
  return tableOf(ctx, meta, (v, where) => decimalSum(v, where, kind));
}

/**
 * The stage a dataset's edition names, from its name as the publisher gives it: the Budget
 * Recommendations are the Mayor's proposal, the Budget Ordinance is what the City Council passed.
 * Any other name stops the place; the stage is never read from a column heading.
 */
export function editionStage(datasetName: string): {
  stage: "proposed" | "adopted";
  fiscalYear: number;
} {
  const m = /^Budget - ((?:19|20)\d{2}) Budget (Ordinance|Recommendations) - /.exec(datasetName);
  if (!m)
    throw new Error(`"${datasetName}" is not a Budget Ordinance or Budget Recommendations dataset`);
  return { stage: m[2] === "Ordinance" ? "adopted" : "proposed", fiscalYear: Number(m[1]) };
}

/** A dataset's name, read from its metadata document. */
export function datasetName(ctx: PlaceContext, doc: string): string {
  const { name } = socrataMetadata(ctx, doc);
  if (name === null) throw new Error(`${doc} has no dataset name`);
  return name;
}
