// Tables from the City of Chicago's budget datasets on data.cityofchicago.org (Socrata). The Office
// of Budget and Management publishes each year's Budget Recommendations (the Mayor's proposal) and
// Budget Ordinance (the appropriation ordinance the City Council passed) as three datasets each:
// Appropriations, Revenue, and Positions and Salaries, one row per line item, with no totals. So
// every table here is two queries the publisher's own server computes: a grouped sum (one line per
// department, fund, source or category) and a plain sum over the same rows (the table's total).
// Each query is its own document with its own URL and sha256, and a reader can open the URL to see
// the figure. The sum check then confirms the grouped lines add up to the ungrouped total, which
// catches a truncated download or a row whose group label is missing.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

export const SOCRATA_HOST = "https://data.cityofchicago.org";

export interface SocrataQuery {
  /** The dataset's four-by-four id ("6694-f78c"). */
  dataset: string;
  /** The numeric column to sum (its API field name). */
  field: string;
  /** Group by this text column (its API field name); omit for a single sum. */
  group?: string | undefined;
  /** A SoQL filter, such as fund_code='0100'. */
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
  if (q.group) params.push(["$group", q.group], ["$order", q.group], ["$limit", "5000"]);
  const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${SOCRATA_HOST}/resource/${q.dataset}.json?${query}`;
}

/** The dataset's metadata URL (name, description, owner), which names the edition. */
export const metadataUrl = (dataset: string): string =>
  `${SOCRATA_HOST}/api/views/metadata/v1/${dataset}`;

/**
 * A sum as the API returns it: "14798710460", or "13337397000.00" where the column is stored with
 * decimals. Money must be whole dollars (any cents stop the place, never rounded away); counts of
 * positions may carry hundredths.
 */
export function sumValue(value: unknown, where: string, kind: "dollars" | "count"): number {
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
export function socrataSum(
  ctx: PlaceContext,
  at: SocrataCite,
  kind: "dollars" | "count" = "dollars",
): BudgetValue {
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
  return { amount: sumValue(list[0]?.amount, at.doc, kind), receipt };
}

/**
 * A table from a grouped sum query (`meta.doc`), one line per group, and its total from the
 * ungrouped sum query over the same rows (`total`). A group summing to zero is left out (the
 * dataset lists a line with no amount that year); it changes no sum.
 */
export function socrataTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; total: SocrataCite },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const kind = meta.measure === "spending" || meta.measure === "revenue" ? "dollars" : "count";
  const lines: BudgetLine[] = [];
  for (const row of rows(ctx, meta.doc)) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    const amount = sumValue(row.amount, `${meta.doc} ${label}`, kind);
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
    total: socrataSum(ctx, meta.total, kind),
    lines,
  };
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
  const json = ctx.json(doc) as { name?: unknown } | null;
  if (!json || typeof json.name !== "string") throw new Error(`${doc} has no dataset name`);
  return json.name;
}
