// Tables from the City of Houston Finance Department's "Budget" dataset on data.houstontx.gov
// (CKAN). Each fiscal year is one resource ("Budget 2024"), one row per fund, department and GL
// account, with three amount columns: Current, Adopted and Actuals. The rows print no totals, so
// every table here is one query the portal's own datastore computes (datastore_search_sql): a sum
// of the Adopted column grouped by one text column, with ROLLUP adding the sum over the same rows.
// Each query is its own document with its own URL and sha256, and a reader can open the URL to see
// the figures. The sum check then confirms the grouped lines add up to the ROLLUP total, which
// catches a truncated download or a row whose group label is missing.
//
// The stage is read from the dataset's edition, never from a column heading: the Budget dataset
// keeps three versions of each year side by side, and its data dictionary (the datastore's field
// notes, a document of its own for each year) defines the Adopted field as the Annual Operating
// Budget City Council passes in June (`adoptedDefinition`). Only that field is read.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

export const CKAN_HOST = "https://data.houstontx.gov";

/** The Budget dataset (package) on data.houstontx.gov. */
export const BUDGET_PACKAGE = "3a5606c7-5258-40bb-bcf8-448292427e5b";

/** The funds the budget ordinance adopts: General, Enterprise and Special Revenue Funds. */
export const BUDGET_FUND_TYPES = ["General Funds", "Enterprise Funds", "Special Revenue Funds"];

/** The General Fund's fund id. */
export const GENERAL_FUND_ID = "1000";

export interface CkanQuery {
  /** The year's resource id. */
  resource: string;
  fiscalYear: number;
  /** The text column to group by, as the dataset names it ("Department Name"). */
  group: string;
  /** Expenditure or revenue rows (the dataset's "Revenue or Expenditure" column). */
  kind: "Expenditures" | "Revenues";
  /** The funds the budget ordinance adopts, or the General Fund alone. */
  funds: "budget" | "general";
}

const quoted = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * The SQL of a grouped sum of the Adopted column with its ROLLUP total, ordered so the bytes are
 * the same on every download (the total row, whose label is null, sorts last).
 */
export function ckanSql(q: CkanQuery): string {
  if (!/^[0-9a-f-]{36}$/.test(q.resource)) throw new Error(`not a CKAN resource id: ${q.resource}`);
  if (!/^[A-Za-z ]+$/.test(q.group)) throw new Error(`not a column name: ${q.group}`);
  const funds =
    q.funds === "general"
      ? `"Fund ID" = ${quoted(GENERAL_FUND_ID)}`
      : `"Fund Type" IN (${BUDGET_FUND_TYPES.map(quoted).join(", ")})`;
  return [
    `SELECT "${q.group}" AS label, sum("Adopted") AS amount`,
    `FROM "${q.resource}"`,
    `WHERE "Fiscal Year" = ${q.fiscalYear} AND "Revenue or Expenditure" = ${quoted(q.kind)} AND ${funds}`,
    `GROUP BY ROLLUP ("${q.group}") ORDER BY 1 NULLS LAST`,
  ].join(" ");
}

export const ckanSqlUrl = (q: CkanQuery): string =>
  `${CKAN_HOST}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(ckanSql(q))}`;

/** The datastore's field list for a resource, with the publisher's notes on each field. */
export const ckanFieldsUrl = (resource: string): string =>
  `${CKAN_HOST}/api/3/action/datastore_search?resource_id=${resource}&limit=0`;

export const ckanPackageUrl = (pkg: string): string =>
  `${CKAN_HOST}/api/3/action/package_show?id=${pkg}`;

interface CkanResponse {
  success?: unknown;
  result?: unknown;
}

function result(ctx: PlaceContext, doc: string): Record<string, unknown> {
  const json = ctx.json(doc) as CkanResponse | null;
  if (!json || json.success !== true || typeof json.result !== "object" || json.result === null)
    throw new Error(`${doc} is not a successful CKAN API response`);
  return json.result as Record<string, unknown>;
}

/**
 * A sum as the datastore returns it ("2916622547", or a number). Money must be whole dollars: any
 * cents stop the place, never rounded away.
 */
export function sumValue(value: unknown, where: string): number {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^-?\d+(\.0+)?$/.test(text))
    throw new Error(`${where}: expected a sum in whole dollars, got ${JSON.stringify(value)}`);
  const amount = Number(text);
  if (!Number.isSafeInteger(amount)) throw new Error(`${where}: ${text} is out of range`);
  return amount;
}

/** The rows of a grouped query: the groups, and the one ROLLUP row (null label) as the total. */
export function ckanRows(
  ctx: PlaceContext,
  doc: string,
): { groups: { label: string; amount: number }[]; total: number } {
  const records = result(ctx, doc).records;
  if (!Array.isArray(records)) throw new Error(`${doc} has no records`);
  const groups: { label: string; amount: number }[] = [];
  const totals: number[] = [];
  for (const r of records as Record<string, unknown>[]) {
    const amount = sumValue(r.amount, `${doc} ${String(r.label)}`);
    if (r.label === null) totals.push(amount);
    else if (typeof r.label === "string" && r.label.trim() !== "")
      groups.push({ label: r.label, amount });
    else throw new Error(`${doc}: a row has the label ${JSON.stringify(r.label)}`);
  }
  // A group whose label is null would read as a second total: refuse it.
  const total = totals[0];
  if (totals.length !== 1 || total === undefined)
    throw new Error(`${doc}: expected one total row, got ${totals.length}`);
  if (groups.length === 0) throw new Error(`${doc}: no groups`);
  return { groups, total };
}

/**
 * A table from a grouped query document (`meta.doc`): one line per group, the ROLLUP row as its
 * total. A group summing to zero is left out (no budget that year); it changes no sum.
 */
export function ckanTable(
  ctx: PlaceContext,
  meta: TableMeta & { column: string; totalLabel: string },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const { groups, total } = ckanRows(ctx, meta.doc);
  const lines: BudgetLine[] = [];
  for (const g of groups) {
    if (g.amount === 0) continue;
    lines.push(lineOf(meta, g.label, g.amount, meta.column));
  }
  const receipt: BudgetCite = {
    doc: meta.doc,
    page: null,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row: meta.totalLabel,
    column: meta.column,
  };
  const value: BudgetValue = { amount: total, receipt };
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: value,
    lines,
  };
}

/** The name the dataset gives a resource ("Budget 2024"), from the package document. */
export function resourceName(ctx: PlaceContext, doc: string, resource: string): string {
  const resources = result(ctx, doc).resources;
  if (!Array.isArray(resources)) throw new Error(`${doc} lists no resources`);
  const found = (resources as Record<string, unknown>[]).filter((r) => r.id === resource);
  const name = found[0]?.name;
  if (found.length !== 1 || typeof name !== "string")
    throw new Error(`${doc}: no single resource ${resource}`);
  return name;
}

/**
 * The publisher's definition of the Adopted field, from a year's field document. It must say the
 * field holds the budget City Council adopts; anything else stops the place.
 */
export function adoptedDefinition(ctx: PlaceContext, doc: string): string {
  const fields = result(ctx, doc).fields;
  if (!Array.isArray(fields)) throw new Error(`${doc} lists no fields`);
  const field = (fields as { id?: unknown; info?: { notes?: unknown } }[]).find(
    (f) => f.id === "Adopted",
  );
  const notes = field?.info?.notes;
  if (typeof notes !== "string") throw new Error(`${doc} has no notes on the Adopted field`);
  if (!notes.startsWith("City Council passes (or adopts) the Annual Operating Budget"))
    throw new Error(`${doc}: the Adopted field is not defined as the budget City Council adopts`);
  return notes;
}

/** The stage of a Budget resource's column, from the dataset's edition: only Adopted is read. */
export function editionStage(
  resourceTitle: string,
  column: string,
): { stage: "adopted"; fiscalYear: number } {
  const m = /^Budget ((?:19|20)\d{2})$/.exec(resourceTitle);
  if (!m) throw new Error(`"${resourceTitle}" is not a year of the Budget dataset`);
  if (column !== "Adopted")
    throw new Error(`"${column}" is not the Adopted column (Current and Actuals are not budgets)`);
  return { stage: "adopted", fiscalYear: Number(m[1]) };
}
