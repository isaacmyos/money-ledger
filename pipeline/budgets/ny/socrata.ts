// Tables from the New York State Division of the Budget's appropriation datasets on data.ny.gov
// (Socrata). The datasets hold one row per agency, fund, program and appropriation category, with
// no printed totals, so every table here is two queries the publisher's own server computes: a
// grouped sum (one line per agency, fund type or category) and a plain sum over the same rows (the
// table's total). Each query is its own document with its own URL and sha256, and a reader can open
// the URL to see the figure. The sum check then confirms the grouped lines add up to the
// ungrouped total, which catches a truncated download or a row whose group label is missing.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

export const SOCRATA_HOST = "https://data.ny.gov";

export interface SocrataQuery {
  /** The dataset's four-by-four id ("ctxp-cw4g"). */
  dataset: string;
  /** The numeric column to sum (its API field name). */
  field: string;
  /** Group by this text column (its API field name); omit for a single sum. */
  group?: string | undefined;
  /** A SoQL filter, such as fund_type='General Fund'. */
  where?: string | undefined;
}

/**
 * The SODA query URL for a sum of `field`, grouped by `group` when given, ordered by the group so
 * the bytes are the same on every download. The sum is named `amount`.
 */
export function socrataUrl(q: SocrataQuery): string {
  const params: [string, string][] = [
    ["$select", q.group ? `${q.group}, sum(${q.field}) AS amount` : `sum(${q.field}) AS amount`],
  ];
  if (q.where) params.push(["$where", q.where]);
  if (q.group) {
    params.push(["$group", q.group], ["$order", q.group], ["$limit", "5000"]);
  }
  const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${SOCRATA_HOST}/resource/${q.dataset}.json?${query}`;
}

/** A whole-dollar amount as the API returns it ("492163000"); anything else stops the place. */
export function wholeDollars(value: unknown, where: string): number {
  if (typeof value !== "string" || !/^-?\d+$/.test(value))
    throw new Error(`${where}: expected a whole-dollar sum, got ${JSON.stringify(value)}`);
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new Error(`${where}: ${value} is out of range`);
  return amount;
}

function rows(ctx: PlaceContext, doc: string): Record<string, unknown>[] {
  const json = ctx.json(doc);
  if (!Array.isArray(json) || !json.every((r) => typeof r === "object" && r !== null))
    throw new Error(`${doc} is not a list of Socrata rows`);
  return json as Record<string, unknown>[];
}

/** Where a figure from a query document is: no page, the query named as the page label. */
export interface SocrataCite {
  doc: string;
  pageLabel: string;
  table: string;
  column: string;
}

/** The single figure of an ungrouped sum query. */
export function socrataSum(ctx: PlaceContext, at: SocrataCite): BudgetValue {
  const list = rows(ctx, at.doc);
  if (list.length !== 1) throw new Error(`${at.doc}: expected one row, got ${list.length}`);
  const receipt: BudgetCite = {
    doc: at.doc,
    page: null,
    pageLabel: at.pageLabel,
    table: at.table,
    row: null,
    column: at.column,
  };
  return { amount: wholeDollars(list[0]?.amount, at.doc), receipt };
}

/**
 * A table from a grouped sum query (`meta.doc`), one line per group, and its total from the
 * ungrouped sum query over the same rows (`total`). A group summing to zero is left out (the
 * dataset lists the row with no appropriation that year); it changes no sum.
 */
export function socrataTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; total: SocrataCite },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const lines: BudgetLine[] = [];
  for (const row of rows(ctx, meta.doc)) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    const amount = wholeDollars(row.amount, `${meta.doc} ${label}`);
    if (amount === 0) continue;
    lines.push(lineOf(meta, label, amount, meta.column));
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: socrataSum(ctx, meta.total),
    lines,
  };
}
