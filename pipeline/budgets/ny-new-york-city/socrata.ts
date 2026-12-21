// Tables from the City of New York's budget datasets on NYC Open Data (data.cityofnewyork.us,
// Socrata). The Office of Management and Budget (OMB) publishes each budget edition (Preliminary,
// Executive, Adopted) as rows of the same datasets, told apart by their publication date. The rows
// print no totals, so every table is two queries the publisher's own server computes: a grouped sum
// (one line per agency, revenue group or funding source) and a plain sum over the same rows (the
// table's total), or one query summing several columns (one line per column) beside the total
// column. Each query is its own document with its own URL and sha256, which a reader can open to
// see the figure; the sum check then confirms the lines add up to the total, which catches a
// truncated download or a row whose group label is missing.
import type { BudgetLine, BudgetStage, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";
import {
  socrataOnlyRow,
  socrataQueryUrl,
  socrataSum as sumOf,
  socrataTable as tableOf,
  socrataTableOf,
  type SocrataCite,
  type SocrataQuery,
} from "../lib/socrata.ts";

export const NYC_OPEN_DATA = "https://data.cityofnewyork.us";

/**
 * OMB's budget editions. Each one's stage comes from the edition itself, never from a column
 * header: the Preliminary Budget (January or February) and the Executive Budget (April or May) are
 * the Mayor's proposals; the Adopted Budget (June) is what the Council adopted.
 */
export const EDITIONS = ["Preliminary", "Executive", "Adopted"] as const;
export type Edition = (typeof EDITIONS)[number];

/** Each edition's stage: the Preliminary and Executive budgets are proposed, the Adopted adopted. */
const EDITION_STAGES = new Map<string, BudgetStage>([
  ["Preliminary", "proposed"],
  ["Executive", "proposed"],
  ["Adopted", "adopted"],
]);

/** An edition's stage; an edition the data names but this file doesn't know stops the place. */
export function editionStage(edition: Edition): BudgetStage {
  const stage = EDITION_STAGES.get(edition);
  if (stage === undefined) throw new Error(`Unknown NYC budget edition ${edition}`);
  return stage;
}

export type { SocrataCite, SocrataQuery } from "../lib/socrata.ts";

/** The SODA query URL: the sums, grouped by `group` when given and ordered by it. */
export const socrataUrl = (q: SocrataQuery): string => socrataQueryUrl(NYC_OPEN_DATA, q);

/**
 * A whole amount as the API returns a sum: "117791473676", or "117791473676.00" where the column
 * is stored with cents. A sum with cents, or anything else, stops the place.
 */
export function wholeAmount(value: unknown, where: string): number {
  if (typeof value !== "string" || !/^-?\d+(\.0+)?$/.test(value))
    throw new Error(`${where}: expected a whole sum, got ${JSON.stringify(value)}`);
  const amount = Number(value.replace(/\.0+$/, ""));
  if (!Number.isSafeInteger(amount)) throw new Error(`${where}: ${value} is out of range`);
  return amount;
}

/** The figure `alias` of a one-row sum query. */
export const socrataSum = (ctx: PlaceContext, at: SocrataCite): BudgetValue =>
  sumOf(ctx, at, wholeAmount);

/**
 * A table from a grouped sum query (`meta.doc`), one line per group, and its total from the plain
 * sum query over the same rows (`total`). A group summing to zero is left out (the dataset lists
 * the row with nothing budgeted in that edition); it changes no sum. A group summing below zero is
 * kept: OMB budgets savings and reserves as negative amounts.
 */
export const socrataTable = (
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; alias: string; total: SocrataCite },
): BudgetTable => tableOf(ctx, meta, wholeAmount);

/** One summed column of a one-row query, read as a table line. */
export interface ColumnLine {
  alias: string;
  /** The line's label: what the column holds ("City Funds"). */
  label: string;
  /** The column's name on NYC Open Data ("City Funds Financial Plan Amount"). */
  column: string;
}

/**
 * A table from one query that sums several columns of the same rows: one line per column, and the
 * total from the column that holds every row's total (`total`, in the same query). A column summing
 * to zero is left out.
 */
export function socrataColumns(
  ctx: PlaceContext,
  meta: TableMeta & { columns: readonly ColumnLine[]; total: SocrataCite },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  if (meta.total.doc !== meta.doc) throw new Error(`${meta.id}: the total is not in ${meta.doc}`);
  const row = socrataOnlyRow(ctx, meta.doc);
  const lines: BudgetLine[] = [];
  for (const c of meta.columns) {
    const amount = wholeAmount(row[c.alias], `${meta.doc} ${c.alias}`);
    if (amount === 0) continue;
    lines.push(lineOf(meta, c.label, amount, c.column));
  }
  return socrataTableOf(meta, lines, socrataSum(ctx, meta.total));
}
