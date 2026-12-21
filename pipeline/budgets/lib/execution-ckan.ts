// Execution tables from a CKAN DataStore resource (Boston's operating budget on Analyze Boston).
// Each table is two datastore_search_sql queries the portal answers: the sums grouped by agency (or
// by agency and program), and the same sums over all the rows, which the lines must add up to. The
// as-of date is the resource's own last-modified date from the dataset's record.
import { z } from "zod";
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { checkJson } from "../../../shared/read-json.ts";
import type { ExecutionContext, ExecutionDocSpec } from "./execution.ts";
import { docId, tableFromSums, type SodaTableSpec } from "./execution-soda.ts";
import { firstOf, scalarText } from "../../../shared/must.ts";

export interface CkanResource {
  /** "https://data.boston.gov/api/3/action" */
  api: string;
  /** The dataset's name (package id) and the DataStore resource id. */
  pkg: string;
  id: string;
  name: string;
}

/**
 * A table on a DataStore resource: `where` is SQL with its columns quoted; `group`, `parent` and the
 * columns' fields are the resource's column names as they are, quoted here.
 */
export type CkanTableSpec = SodaTableSpec;

const quoted = (column: string): string => `"${column.replace(/"/g, '""')}"`;

/** A numeric sum of a text column; `where` must keep only rows whose text is a number. */
const sum = (column: string, as: string) => `sum(${quoted(column)}::numeric) AS ${as}`;

function sums(t: CkanTableSpec): string {
  return [
    sum(t.columns.budget.field, "budget"),
    ...(t.columns.spent === null ? [] : [sum(t.columns.spent.field, "spent")]),
    ...(t.columns.encumbered === null ? [] : [sum(t.columns.encumbered.field, "encumbered")]),
    "count(*) AS rows",
  ].join(", ");
}

export function ckanSql(r: CkanResource, t: CkanTableSpec, part: "lines" | "total"): string {
  if (part === "total") return `SELECT ${sums(t)} FROM "${r.id}" WHERE ${t.where}`;
  const groups = t.parent === undefined ? [t.group] : [t.parent, t.group];
  const select = groups.map(
    (g, i) => `${quoted(g)} AS ${i === groups.length - 1 ? "label" : "parent"}`,
  );
  const by = groups.map((_, i) => String(i + 1)).join(", ");
  return `SELECT ${select.join(", ")}, ${sums(t)} FROM "${r.id}" WHERE ${t.where} GROUP BY ${by} ORDER BY ${by}`;
}

export const ckanSqlUrl = (r: CkanResource, sql: string): string =>
  `${r.api}/datastore_search_sql?${new URLSearchParams({ sql }).toString()}`;

export function ckanDocuments(r: CkanResource, t: CkanTableSpec): ExecutionDocSpec[] {
  return (["lines", "total"] as const).map((part) => ({
    id: docId(t, part),
    title: `${r.name} (DataStore resource ${r.id}): ${t.title}, fiscal year ${t.fiscalYear}, ${part === "lines" ? "sums by department and program" : "sums over the same rows"} (SQL query)`,
    url: ckanSqlUrl(r, ckanSql(r, t, part)),
    format: "json" as const,
    file: `${docId(t, part)}.json`,
    coversYear: t.fiscalYear,
  }));
}

/** The dataset's record: its description (the definitions) and the resource's last change. */
export const ckanPackageDocument = (r: CkanResource, year: number): ExecutionDocSpec => ({
  id: "package",
  title: `${r.name}: the dataset's record (its description and the resource's last change)`,
  url: `${r.api}/package_show?id=${r.pkg}`,
  format: "json",
  file: "package.json",
  coversYear: year,
});

const pkg = z.object({
  result: z.object({
    notes: z.string(),
    resources: z.array(z.object({ id: z.string(), last_modified: z.string().nullable() })),
  }),
});

/** The resource's last change (YYYY-MM-DD) and the dataset's description, whitespace flattened. */
export function ckanPackage(
  ctx: ExecutionContext,
  r: CkanResource,
): { asOf: string; notes: string } {
  const p = checkJson(ctx.json("package"), pkg, "package").result;
  const res = p.resources.find((x) => x.id === r.id);
  if (res?.last_modified == null) throw new Error(`${r.pkg}: no last change for ${r.id}`);
  return { asOf: res.last_modified.slice(0, 10), notes: p.notes.replace(/\s+/g, " ").trim() };
}

const answer = z.object({
  success: z.literal(true),
  result: z.object({ records: z.array(z.record(z.string(), z.unknown())) }),
});

function sumsOf(ctx: ExecutionContext, id: string): Record<string, string>[] {
  return checkJson(ctx.json(id), answer, id).result.records.map((rec) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec))
      if (v !== null && v !== undefined) out[k] = scalarText(v, k);
    return out;
  });
}

/**
 * A table whose column definitions are quoted from the dataset's own description: each must be
 * printed there word for word.
 */
export function ckanTable(
  ctx: ExecutionContext,
  r: CkanResource,
  t: CkanTableSpec,
  asOf: { date: string; basis: string; startMonth: number },
): ExecutionTable | null {
  const { notes } = ckanPackage(ctx, r);
  for (const c of [t.columns.budget, t.columns.spent, t.columns.encumbered])
    if (c?.definition != null && !notes.includes(c.definition))
      throw new Error(`${t.id}: the dataset's description doesn't say "${c.definition}"`);
  const total = sumsOf(ctx, docId(t, "total"));
  if (total.length !== 1) throw new Error(`${t.id}: the total query answered ${total.length} rows`);
  return tableFromSums(t, sumsOf(ctx, docId(t, "lines")), firstOf(total), asOf);
}
