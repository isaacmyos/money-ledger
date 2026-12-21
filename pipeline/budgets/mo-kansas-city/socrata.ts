// Tables from Kansas City, Missouri's line-item budget datasets on data.kcmo.org (Socrata). The
// Office of Management and Budget publishes a budget's line items (one row per division, fund and
// account) with no totals, so each table here is two queries data.kcmo.org itself computes: a
// grouped sum (one line per department, fund, category or source) and a plain sum over the same
// rows (the table's total). Each query is its own document with its own URL and sha256. The sum
// check then confirms the grouped lines add up to the ungrouped total, which catches a truncated
// download or a row whose group label is missing.
//
// The stage comes from the edition the dataset's own metadata names (its description: "Line item
// submitted budget for FY 2021-2022."), never from a column heading. Datasets that hold two
// editions side by side (a "proposed" and an "adopted" column, as the FY 2012-2022 compilations
// do) name no single edition and are not read.
import type { BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";
import {
  decimalSum,
  encodeQuery,
  socrataMetadata,
  socrataMetadataUrl,
  socrataQueryUrl,
  socrataRows,
  socrataSum as sumOf,
  socrataTable as tableOf,
  sumQuery,
  type SocrataCite,
  type SocrataSumQuery,
} from "../lib/socrata.ts";

export const SOCRATA_HOST = "https://data.kcmo.org";

export type { SocrataCite } from "../lib/socrata.ts";

/** The SODA query URL for a sum of `field`, grouped by `group` when given. */
export const socrataUrl = (q: SocrataSumQuery): string =>
  socrataQueryUrl(SOCRATA_HOST, sumQuery(q));

/**
 * The SODA query URL that counts a dataset's rows by `fields` (each combination once), ordered by
 * them: used to confirm which fiscal years, editions and categories a dataset holds.
 */
export function countUrl(dataset: string, fields: string[], sumField?: string): string {
  const list = fields.join(", ");
  const select = sumField
    ? `${list}, count(*) AS rows, sum(${sumField}) AS amount`
    : `${list}, count(*) AS rows`;
  return `${SOCRATA_HOST}/resource/${dataset}.json?${encodeQuery([
    ["$select", select],
    ["$group", list],
    ["$order", list],
    ["$limit", "5000"],
  ])}`;
}

/** The dataset's metadata URL (name, description, owner), which names the edition. */
export const metadataUrl = (dataset: string): string => socrataMetadataUrl(SOCRATA_HOST, dataset);

/** A sum as the API returns it; money must be whole dollars (cents stop the place). */
export const sumValue = (value: unknown, where: string): number =>
  decimalSum(value, where, "dollars");

export const rowsOf = socrataRows;

/** The single figure of an ungrouped sum query. */
export const socrataSum = (ctx: PlaceContext, at: SocrataCite): BudgetValue =>
  sumOf(ctx, at, sumValue);

/** A grouped sum query's table of money, its total from the ungrouped query over the same rows. */
export function socrataTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; total: SocrataCite },
): BudgetTable {
  if (meta.measure !== "spending" && meta.measure !== "revenue")
    throw new Error(`${meta.id}: only money is read from these datasets`);
  return tableOf(ctx, meta, sumValue);
}

/** A dataset's name and description, read from its metadata document. */
export function datasetMetadata(
  ctx: PlaceContext,
  doc: string,
): { id: string; name: string; description: string } {
  const { id, name, description } = socrataMetadata(ctx, doc);
  if (id === null || name === null || description === null)
    throw new Error(`${doc} has no dataset id, name or description`);
  return { id, name, description };
}

/**
 * The edition a dataset's description names. The Office of Management and Budget describes a
 * budget's own line-item dataset as "Line item submitted budget for FY 2021-2022." or "Line item
 * Submitted Budget for Fiscal Year 2023-2024": the Submitted Budget, the City Manager's proposal
 * to the City Council, is the proposed stage. The fiscal year is the year it ends (May 1 to April
 * 30). Any other description stops the place; the stage is never read from a column heading.
 */
export function editionStage(description: string): {
  stage: "proposed";
  edition: "Submitted Budget";
  fiscalYear: number;
} {
  const m =
    /^Line item submitted budget for (?:FY|Fiscal Year) ((?:19|20)\d{2})-((?:19|20)\d{2})\.?$/i.exec(
      description.trim(),
    );
  if (!m) throw new Error(`"${description}" does not name a single Submitted Budget edition`);
  const [start, end] = [Number(m[1]), Number(m[2])];
  if (end !== start + 1) throw new Error(`"${description}" is not one fiscal year`);
  return { stage: "proposed", edition: "Submitted Budget", fiscalYear: end };
}

/**
 * Confirm from a count of rows by year and adopted figure that a dataset holds one fiscal year of
 * one edition only: every row is `fiscalYear`, and the adopted column is empty (or zero) on every
 * row, so no adopted figure sits beside the submitted ones.
 */
export function assertSingleEdition(ctx: PlaceContext, doc: string, fiscalYear: number): number {
  let rows = 0;
  for (const row of rowsOf(ctx, doc)) {
    if (row.year !== String(fiscalYear))
      throw new Error(`${doc}: holds rows for year ${JSON.stringify(row.year)}, not ${fiscalYear}`);
    if (row.adopted !== undefined && row.adopted !== "0")
      throw new Error(`${doc}: holds adopted figures (${JSON.stringify(row.adopted)})`);
    const n = Number(row.rows);
    if (!Number.isInteger(n) || n <= 0)
      throw new Error(`${doc}: bad row count ${String(row.rows)}`);
    rows += n;
  }
  if (rows === 0) throw new Error(`${doc}: no rows`);
  return rows;
}
