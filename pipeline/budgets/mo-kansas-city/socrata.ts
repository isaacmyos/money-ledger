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
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

export const SOCRATA_HOST = "https://data.kcmo.org";

export interface SocrataQuery {
  /** The dataset's four-by-four id ("rgpj-fr97"). */
  dataset: string;
  /** The numeric column to sum (its API field name). */
  field: string;
  /** Group by this text column (its API field name); omit for a single sum. */
  group?: string | undefined;
  /** A SoQL filter, such as posted_at_fund_code='1000'. */
  where?: string | undefined;
}

const encode = (params: [string, string][]) =>
  params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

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
  return `${SOCRATA_HOST}/resource/${q.dataset}.json?${encode(params)}`;
}

/**
 * The SODA query URL that counts a dataset's rows by `fields` (each combination once), ordered by
 * them: used to confirm which fiscal years, editions and categories a dataset holds.
 */
export function countUrl(dataset: string, fields: string[], sumField?: string): string {
  const list = fields.join(", ");
  const select = sumField
    ? `${list}, count(*) AS rows, sum(${sumField}) AS amount`
    : `${list}, count(*) AS rows`;
  return `${SOCRATA_HOST}/resource/${dataset}.json?${encode([
    ["$select", select],
    ["$group", list],
    ["$order", list],
    ["$limit", "5000"],
  ])}`;
}

/** The dataset's metadata URL (name, description, owner), which names the edition. */
export const metadataUrl = (dataset: string): string =>
  `${SOCRATA_HOST}/api/views/metadata/v1/${dataset}`;

/**
 * A sum as the API returns it: "2181028038", or "682707161.00" where the column is stored with
 * decimals. Money must be whole dollars (any cents stop the place, never rounded away).
 */
export function sumValue(value: unknown, where: string): number {
  if (typeof value !== "string" || !/^-?\d+(\.\d+)?$/.test(value))
    throw new Error(`${where}: expected a numeric sum, got ${JSON.stringify(value)}`);
  const [, fraction = ""] = value.split(".");
  if (/[1-9]/.test(fraction)) throw new Error(`${where}: ${value} is not whole dollars`);
  const amount = Number(value);
  if (!Number.isFinite(amount) || Math.abs(amount) > Number.MAX_SAFE_INTEGER)
    throw new Error(`${where}: ${value} is out of range`);
  return Math.round(amount);
}

export function rowsOf(ctx: PlaceContext, doc: string): Record<string, unknown>[] {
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
  const list = rowsOf(ctx, at.doc);
  if (list.length !== 1) throw new Error(`${at.doc}: expected one row, got ${list.length}`);
  const receipt: BudgetCite = {
    doc: at.doc,
    page: null,
    pageLabel: at.pageLabel,
    table: at.table,
    row: null,
    column: at.column,
  };
  return { amount: sumValue(list[0]?.amount, at.doc), receipt };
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
  if (meta.measure !== "spending" && meta.measure !== "revenue")
    throw new Error(`${meta.id}: only money is read from these datasets`);
  const lines: BudgetLine[] = [];
  for (const row of rowsOf(ctx, meta.doc)) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    const amount = sumValue(row.amount, `${meta.doc} ${label}`);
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

/** A dataset's name and description, read from its metadata document. */
export function datasetMetadata(
  ctx: PlaceContext,
  doc: string,
): { id: string; name: string; description: string } {
  const json = ctx.json(doc) as { id?: unknown; name?: unknown; description?: unknown } | null;
  if (
    !json ||
    typeof json.id !== "string" ||
    typeof json.name !== "string" ||
    typeof json.description !== "string"
  )
    throw new Error(`${doc} has no dataset id, name or description`);
  return { id: json.id, name: json.name, description: json.description };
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
