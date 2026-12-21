// Budget tables from Socrata datasets (New York State, New York City, Chicago, Kansas City,
// Honolulu): every table is two queries the publisher's own server computes, a grouped sum (one
// line per group) and a plain sum over the same rows (the table's total). Each query is its own
// document with its own URL and sha256, and a reader can open the URL to see the figure. The sum
// check then confirms the grouped lines add up to the ungrouped total, which catches a truncated
// download or a row whose group label is missing. Each place says how its datasets write a sum
// (`read`): whole dollars only, or decimals that must be whole, or counts in hundredths.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "./build.ts";
import type { PlaceContext } from "./place.ts";
import { itemAt } from "../../../shared/must.ts";

export interface SocrataQuery {
  /** The dataset's four-by-four id ("ctxp-cw4g"). */
  dataset: string;
  /** Numeric columns to sum, each named by its alias: [["amount", "financial_plan_amount"]]. */
  sums: readonly (readonly [alias: string, field: string])[];
  /** Group by this text column (its API field name); omit for plain sums. */
  group?: string | undefined;
  /** A SoQL filter, such as fund_type='General Fund'. */
  where?: string | undefined;
}

/** A query for one sum, named `amount`: the shape most places write their queries in. */
export interface SocrataSumQuery {
  dataset: string;
  /** The numeric column to sum (its API field name). */
  field: string;
  /** Group by this text column (its API field name); omit for a single sum. */
  group?: string | undefined;
  /** A SoQL filter, such as fund_code='0100'. */
  where?: string | undefined;
}

/** The same as a general query: the one sum, named `amount`. */
export const sumQuery = ({ field, ...q }: SocrataSumQuery): SocrataQuery => ({
  ...q,
  sums: [["amount", field]],
});

/** `key=value` pairs, each value URL-encoded. */
export const encodeQuery = (params: readonly (readonly [string, string])[]): string =>
  params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

/**
 * The SODA query URL on `host`: the sums, grouped by `group` when given and ordered by it, so the
 * bytes are the same on every download.
 */
export function socrataQueryUrl(host: string, q: SocrataQuery): string {
  if (q.sums.length === 0) throw new Error(`${q.dataset}: a query sums at least one column`);
  const sums = q.sums.map(([alias, field]) => `sum(${field}) AS ${alias}`).join(", ");
  const params: [string, string][] = [["$select", q.group ? `${q.group}, ${sums}` : sums]];
  if (q.where) params.push(["$where", q.where]);
  if (q.group) params.push(["$group", q.group], ["$order", q.group], ["$limit", "5000"]);
  return `${host}/resource/${q.dataset}.json?${encodeQuery(params)}`;
}

/** A dataset's metadata URL on `host` (name, description, owner), which names the edition. */
export const socrataMetadataUrl = (host: string, dataset: string): string =>
  `${host}/api/views/metadata/v1/${dataset}`;

const isRow = (r: unknown): r is Record<string, unknown> =>
  typeof r === "object" && r !== null && !Array.isArray(r);

/** The rows of a cached query answer. */
export function socrataRows(ctx: PlaceContext, doc: string): Record<string, unknown>[] {
  const json = ctx.json(doc);
  if (!Array.isArray(json) || !json.every(isRow))
    throw new Error(`${doc} is not a list of Socrata rows`);
  return json;
}

/** A dataset's metadata document: its id, name and description, each null where it isn't text. */
export function socrataMetadata(
  ctx: PlaceContext,
  doc: string,
): { id: string | null; name: string | null; description: string | null } {
  const json = ctx.json(doc);
  if (!isRow(json)) throw new Error(`${doc} is not a dataset's metadata`);
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  return { id: text(json.id), name: text(json.name), description: text(json.description) };
}

/** The one row of a plain sum query. */
export function socrataOnlyRow(ctx: PlaceContext, doc: string): Record<string, unknown> {
  const list = socrataRows(ctx, doc);
  if (list.length !== 1) throw new Error(`${doc}: expected one row, got ${list.length}`);
  return itemAt(list, 0);
}

/**
 * A sum as the API returns it: "14798710460", or "13337397000.00" where the column is stored with
 * decimals. Money must be whole dollars (any cents stop the place, never rounded away); counts of
 * positions may carry hundredths.
 */
export function decimalSum(value: unknown, where: string, kind: "dollars" | "count"): number {
  if (typeof value !== "string" || !/^-?\d+(\.\d+)?$/.test(value))
    throw new Error(`${where}: expected a numeric sum, got ${JSON.stringify(value)}`);
  const [, fraction = ""] = value.split(".");
  if (kind === "dollars" && /[1-9]/.test(fraction))
    throw new Error(`${where}: ${value} is not whole dollars`);
  if (kind === "count" && /[1-9]/.test(fraction.slice(2)))
    throw new Error(`${where}: ${value} has more than two decimals`);
  const amount = Number(value);
  if (!Number.isFinite(amount) || Math.abs(amount) > Number.MAX_SAFE_INTEGER)
    throw new Error(`${where}: ${value} is out of range`);
  return kind === "dollars" ? Math.round(amount) : Math.round(amount * 100) / 100;
}

/** How a place's datasets write a sum: the value as text, read to a number or an error. */
export type SumReader = (value: unknown, where: string) => number;

/** Where a figure from a query document is: no page, the query named as the page label. */
export interface SocrataCite {
  doc: string;
  pageLabel: string;
  table: string;
  /** The dataset column summed, as the portal names it. */
  column: string;
  /** The alias the query gives the sum; "amount" when left out. */
  alias?: string;
  /** The row label for the receipt, where the figure is a total. */
  row?: string | null;
}

/** The figure of a one-row sum query. */
export function socrataSum(ctx: PlaceContext, at: SocrataCite, read: SumReader): BudgetValue {
  const receipt: BudgetCite = {
    doc: at.doc,
    page: null,
    pageLabel: at.pageLabel,
    table: at.table,
    row: at.row ?? null,
    column: at.column,
  };
  return { amount: read(socrataOnlyRow(ctx, at.doc)[at.alias ?? "amount"], at.doc), receipt };
}

/** A table's fields from its metadata, with its lines and total. */
export const socrataTableOf = (
  meta: TableMeta,
  lines: BudgetLine[],
  total: BudgetValue,
): BudgetTable => ({
  id: meta.id,
  measure: meta.measure,
  scope: meta.scope,
  dimension: meta.dimension,
  basisKey: meta.basisKey,
  precision: meta.precision,
  title: meta.title,
  total,
  lines,
});

/**
 * A table from a grouped sum query (`meta.doc`), one line per group, and its total from the plain
 * sum query over the same rows (`total`). A group summing to zero is left out (the dataset lists
 * the row with nothing in it that year); it changes no sum.
 */
export function socrataTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; alias?: string; total: SocrataCite },
  read: SumReader,
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const lines: BudgetLine[] = [];
  for (const row of socrataRows(ctx, meta.doc)) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    const amount = read(row[meta.alias ?? "amount"], `${meta.doc} ${label}`);
    if (amount === 0) continue;
    lines.push(lineOf(meta, label, amount, meta.column));
  }
  return socrataTableOf(meta, lines, socrataSum(ctx, meta.total, read));
}
