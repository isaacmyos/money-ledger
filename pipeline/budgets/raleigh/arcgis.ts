// Tables from the City of Raleigh's adopted budget datasets on its open data site (ArcGIS Online,
// organization v400IkDOw1ad7Yad, owner OpenData_ral): the "Adopted Expense Budget" and "Adopted
// Revenue Budget" feature layers, one row per fund, department, program and account, FY2012 to
// FY2019. The layers print no totals, so every figure is a sum the publisher's own ArcGIS server
// computes (a statistics query): a grouped sum by Budget_Year and one field gives a table's lines,
// a sum grouped by Budget_Year alone gives its total. Each query is its own document with its own
// URL and sha256, and a reader can open the URL to see the figure. The sum check then confirms the
// grouped lines add up to the separately computed total, which catches a truncated response or a
// row whose group label is missing.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

export const ARCGIS_SERVICES = "https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services";

export interface ArcgisQuery {
  /** The feature service's name ("Adopted_Expense_Budget"). */
  service: string;
  /** Group by Budget_Year and, when given, this text field. */
  group?: string | undefined;
  /** A SQL filter, such as Fund_Description = 'General Fund'. */
  where?: string | undefined;
}

/**
 * The query URL for the sum of Budget_Amount by Budget_Year (and `group`), ordered by the group
 * fields so the bytes are the same on every download. The sum is named `amount`.
 */
export function arcgisUrl(q: ArcgisQuery): string {
  const groups = q.group ? ["Budget_Year", q.group] : ["Budget_Year"];
  const stats = [
    { statisticType: "sum", onStatisticField: "Budget_Amount", outStatisticFieldName: "amount" },
  ];
  const params: [string, string][] = [
    ["where", q.where ?? "1=1"],
    ["groupByFieldsForStatistics", groups.join(",")],
    ["outStatistics", JSON.stringify(stats)],
    ["orderByFields", groups.join(",")],
    ["f", "json"],
  ];
  const query = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  return `${ARCGIS_SERVICES}/${q.service}/FeatureServer/0/query?${query}`;
}

/** A sum as the server returns it, which must be whole dollars; anything else stops the place. */
export function wholeDollars(value: unknown, where: string): number {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error(`${where}: expected a number, got ${JSON.stringify(value)}`);
  const rounded = Math.round(value);
  // The layer stores whole dollars in a double; a sum may carry floating-point noise, never cents.
  if (Math.abs(value - rounded) > 1e-6)
    throw new Error(`${where}: ${value} is not a whole-dollar sum`);
  if (!Number.isSafeInteger(rounded)) throw new Error(`${where}: ${value} is out of range`);
  return rounded;
}

type Attributes = Record<string, unknown>;

/** The rows of a statistics query for one budget year. */
export function rowsFor(ctx: PlaceContext, doc: string, fiscalYear: number): Attributes[] {
  const json = ctx.json(doc) as {
    features?: unknown;
    exceededTransferLimit?: unknown;
    error?: unknown;
  };
  if (!json || typeof json !== "object" || !Array.isArray(json.features))
    throw new Error(`${doc} is not an ArcGIS query response`);
  if (json.error !== undefined) throw new Error(`${doc} is an ArcGIS error response`);
  if (json.exceededTransferLimit === true)
    throw new Error(`${doc}: the server truncated the response (exceededTransferLimit)`);
  const rows: Attributes[] = [];
  for (const f of json.features as unknown[]) {
    const attributes = (f as { attributes?: unknown } | null)?.attributes;
    if (!attributes || typeof attributes !== "object")
      throw new Error(`${doc}: a feature has no attributes`);
    const a = attributes as Attributes;
    if (typeof a.Budget_Year !== "number" || !Number.isInteger(a.Budget_Year))
      throw new Error(`${doc}: a row has no Budget_Year`);
    if (a.Budget_Year === fiscalYear) rows.push(a);
  }
  return rows;
}

/** Where a figure from a query document is: no page, the query and year named in the page label. */
export interface ArcgisCite {
  doc: string;
  pageLabel: string;
  table: string;
  column: string;
}

/** The single figure of a query grouped by Budget_Year alone, for `fiscalYear`. */
export function arcgisSum(ctx: PlaceContext, at: ArcgisCite, fiscalYear: number): BudgetValue {
  const list = rowsFor(ctx, at.doc, fiscalYear);
  if (list.length !== 1)
    throw new Error(
      `${at.doc}: expected one row for Budget_Year ${fiscalYear}, got ${list.length}`,
    );
  const receipt: BudgetCite = {
    doc: at.doc,
    page: null,
    pageLabel: at.pageLabel,
    table: at.table,
    row: `Budget_Year ${fiscalYear}`,
    column: at.column,
  };
  return { amount: wholeDollars(list[0]?.amount, `${at.doc} ${fiscalYear}`), receipt };
}

/**
 * A table from a query grouped by Budget_Year and `group` (`meta.doc`), one line per group in
 * `fiscalYear`, and its total from the query grouped by Budget_Year alone over the same rows
 * (`total`). A group summing to zero is left out (no budget that year); it changes no sum.
 */
export function arcgisTable(
  ctx: PlaceContext,
  meta: TableMeta & { group: string; column: string; fiscalYear: number; total: ArcgisCite },
): BudgetTable {
  if (meta.page !== null) throw new Error(`${meta.id}: a query document has no page`);
  const lines: BudgetLine[] = [];
  for (const row of rowsFor(ctx, meta.doc, meta.fiscalYear)) {
    const label = row[meta.group];
    if (typeof label !== "string" || label.trim() === "")
      throw new Error(`${meta.id}: a row of ${meta.doc} has no ${meta.group}`);
    const amount = wholeDollars(row.amount, `${meta.doc} ${label}`);
    if (amount === 0) continue;
    lines.push(lineOf(meta, label, amount, meta.column));
  }
  if (lines.length === 0)
    throw new Error(`${meta.id}: ${meta.doc} has no rows for Budget_Year ${meta.fiscalYear}`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: arcgisSum(ctx, meta.total, meta.fiscalYear),
    lines,
  };
}
