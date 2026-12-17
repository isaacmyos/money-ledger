// Tables from the City of New York's budget datasets on NYC Open Data (data.cityofnewyork.us,
// Socrata). The Office of Management and Budget (OMB) publishes each budget edition (Preliminary,
// Executive, Adopted) as rows of the same datasets, told apart by their publication date. The rows
// print no totals, so every table is two queries the publisher's own server computes: a grouped sum
// (one line per agency, revenue group or funding source) and a plain sum over the same rows (the
// table's total), or one query summing several columns (one line per column) beside the total
// column. Each query is its own document with its own URL and sha256, which a reader can open to
// see the figure; the sum check then confirms the lines add up to the total, which catches a
// truncated download or a row whose group label is missing.
import type {
  BudgetCite,
  BudgetLine,
  BudgetStage,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

export const NYC_OPEN_DATA = "https://data.cityofnewyork.us";

/**
 * OMB's budget editions. Each one's stage comes from the edition itself, never from a column
 * header: the Preliminary Budget (January or February) and the Executive Budget (April or May) are
 * the Mayor's proposals; the Adopted Budget (June) is what the Council adopted.
 */
export const EDITIONS = ["Preliminary", "Executive", "Adopted"] as const;
export type Edition = (typeof EDITIONS)[number];

export function editionStage(edition: Edition): BudgetStage {
  if (edition === "Preliminary" || edition === "Executive") return "proposed";
  if (edition === "Adopted") return "adopted";
  throw new Error(`Unknown NYC budget edition ${String(edition)}`);
}

export interface SocrataQuery {
  /** The dataset's four-by-four id ("mwzb-yiwb"). */
  dataset: string;
  /** Numeric columns to sum, each named by its alias: [["amount", "financial_plan_amount"]]. */
  sums: readonly (readonly [alias: string, field: string])[];
  /** Group by this text column (its API field name); omit for plain sums. */
  group?: string | undefined;
  /** A SoQL filter selecting one edition's rows. */
  where: string;
}

/**
 * The SODA query URL: the sums of `sums`, grouped by `group` when given and ordered by it, so the
 * bytes are the same on every download.
 */
export function socrataUrl(q: SocrataQuery): string {
  if (q.sums.length === 0) throw new Error(`${q.dataset}: a query sums at least one column`);
  const sums = q.sums.map(([alias, field]) => `sum(${field}) AS ${alias}`).join(", ");
  const params: [string, string][] = [
    ["$select", q.group ? `${q.group}, ${sums}` : sums],
    ["$where", q.where],
  ];
  if (q.group) params.push(["$group", q.group], ["$order", q.group], ["$limit", "5000"]);
  const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${NYC_OPEN_DATA}/resource/${q.dataset}.json?${query}`;
}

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

function rows(ctx: PlaceContext, doc: string): Record<string, unknown>[] {
  const json = ctx.json(doc);
  if (!Array.isArray(json) || !json.every((r) => typeof r === "object" && r !== null))
    throw new Error(`${doc} is not a list of Socrata rows`);
  return json as Record<string, unknown>[];
}

function onlyRow(ctx: PlaceContext, doc: string): Record<string, unknown> {
  const list = rows(ctx, doc);
  if (list.length !== 1) throw new Error(`${doc}: expected one row, got ${list.length}`);
  return list[0] as Record<string, unknown>;
}

/** Where a figure from a query document is: no page, the query named as the page label. */
export interface SocrataCite {
  doc: string;
  pageLabel: string;
  table: string;
  /** The dataset column summed, as NYC Open Data names it ("Financial Plan Amount"). */
  column: string;
  /** The alias the query gives the sum. */
  alias: string;
  /** The row label for the receipt, where the figure is a total. */
  row?: string | null;
}

/** The figure `alias` of a one-row sum query. */
export function socrataSum(ctx: PlaceContext, at: SocrataCite): BudgetValue {
  const receipt: BudgetCite = {
    doc: at.doc,
    page: null,
    pageLabel: at.pageLabel,
    table: at.table,
    row: at.row ?? null,
    column: at.column,
  };
  return { amount: wholeAmount(onlyRow(ctx, at.doc)[at.alias], at.doc), receipt };
}

function table(meta: TableMeta, lines: BudgetLine[], total: BudgetValue): BudgetTable {
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total,
    lines,
  };
}

/**
 * A table from a grouped sum query (`meta.doc`), one line per group, and its total from the plain
 * sum query over the same rows (`total`). A group summing to zero is left out (the dataset lists
 * the row with nothing budgeted in that edition); it changes no sum. A group summing below zero is
 * kept: OMB budgets savings and reserves as negative amounts.
 */
export function socrataTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; alias: string; total: SocrataCite },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const lines: BudgetLine[] = [];
  for (const row of rows(ctx, meta.doc)) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    const amount = wholeAmount(row[meta.alias], `${meta.doc} ${label}`);
    if (amount === 0) continue;
    lines.push(lineOf(meta, label, amount, meta.column));
  }
  return table(meta, lines, socrataSum(ctx, meta.total));
}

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
  const row = onlyRow(ctx, meta.doc);
  const lines: BudgetLine[] = [];
  for (const c of meta.columns) {
    const amount = wholeAmount(row[c.alias], `${meta.doc} ${c.alias}`);
    if (amount === 0) continue;
    lines.push(lineOf(meta, c.label, amount, c.column));
  }
  return table(meta, lines, socrataSum(ctx, meta.total));
}
