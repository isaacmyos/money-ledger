// Execution tables from an ArcGIS feature layer that holds budget and actual columns on the same
// rows (Nashville's Metro Budget to Actual Expenses). Each table is two statistics queries the
// layer answers: the sums grouped by agency (or by agency and program), and the same sums over all
// the rows, which the lines must add up to. The column definitions are the layer's own field
// descriptions, and the as-of date is the layer's own date of its last data edit.
import { z } from "zod";
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { checkJson } from "../../../shared/read-json.ts";
import type { ExecutionContext, ExecutionDocSpec } from "./execution.ts";
import { docId, tableFromSums, type SodaTableSpec } from "./execution-soda.ts";
import { firstOf, scalarText } from "../../../shared/must.ts";

export interface ArcgisLayer {
  /** The layer's REST address, ending in /FeatureServer/<n>. */
  url: string;
  name: string;
}

/** A table on an ArcGIS layer: `where` is the layer's SQL, the fields are its field names. */
export type ArcgisTableSpec = SodaTableSpec;

function statistics(t: ArcgisTableSpec): string {
  const sum = (field: string, as: string) => ({
    statisticType: "sum",
    onStatisticField: field,
    outStatisticFieldName: as,
  });
  const out = [
    sum(t.columns.budget.field, "budget"),
    ...(t.columns.spent === null ? [] : [sum(t.columns.spent.field, "spent")]),
    ...(t.columns.encumbered === null ? [] : [sum(t.columns.encumbered.field, "encumbered")]),
    { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "rows" },
  ];
  return JSON.stringify(out);
}

/** The statistics query of a table's grouped sums (ordered, so the bytes repeat) or its total. */
export function arcgisQueryUrl(
  layer: ArcgisLayer,
  t: ArcgisTableSpec,
  part: "lines" | "total",
): string {
  const groups = t.parent === undefined ? [t.group] : [t.parent, t.group];
  const params = new URLSearchParams({
    where: t.where,
    outStatistics: statistics(t),
    ...(part === "lines"
      ? { groupByFieldsForStatistics: groups.join(","), orderByFields: groups.join(",") }
      : {}),
    f: "json",
  });
  return `${layer.url}/query?${params.toString()}`;
}

export function arcgisDocuments(layer: ArcgisLayer, t: ArcgisTableSpec): ExecutionDocSpec[] {
  return (["lines", "total"] as const).map((part) => ({
    id: docId(t, part),
    title: `${layer.name} (ArcGIS layer): ${t.title}, fiscal year ${t.fiscalYear}, ${part === "lines" ? `sums by ${t.parent === undefined ? t.group : `${t.parent} and ${t.group}`}` : "sums over the same rows"} (statistics query)`,
    url: arcgisQueryUrl(layer, t, part),
    format: "json" as const,
    file: `${docId(t, part)}.json`,
    coversYear: t.fiscalYear,
  }));
}

/** The layer's own description: its fields with their definitions, and its last data edit. */
export const arcgisLayerDocument = (layer: ArcgisLayer, year: number): ExecutionDocSpec => ({
  id: "layer",
  title: `${layer.name} (ArcGIS layer): the layer's fields, their descriptions and the date its data was last edited`,
  url: `${layer.url}?f=json`,
  format: "json",
  file: "layer.json",
  coversYear: year,
});

const layerShape = z.object({
  editingInfo: z.object({ dataLastEditDate: z.number().int().positive() }),
  fields: z.array(z.object({ name: z.string(), description: z.string().nullable().optional() })),
});

/** The date the layer's data was last edited (YYYY-MM-DD, UTC). */
export function arcgisAsOf(ctx: ExecutionContext): string {
  const l = checkJson(ctx.json("layer"), layerShape, "layer");
  return new Date(l.editingInfo.dataLastEditDate).toISOString().slice(0, 10);
}

/** A field description as the layer stores it: plain text, or JSON with the text in `value`. */
export function fieldDefinition(description: string | null | undefined): string {
  const d = (description ?? "").trim();
  if (d.startsWith("{")) {
    const v = z.object({ value: z.string() }).safeParse(JSON.parse(d));
    if (v.success) return v.data.value.replace(/\s+/g, " ").trim();
  }
  return d.replace(/\s+/g, " ");
}

function confirmFieldDefinitions(ctx: ExecutionContext, t: ArcgisTableSpec): void {
  const l = checkJson(ctx.json("layer"), layerShape, "layer");
  for (const c of [t.columns.budget, t.columns.spent, t.columns.encumbered]) {
    if (c === null) continue;
    const f = l.fields.find((x) => x.name === c.field);
    if (f === undefined) throw new Error(`${t.id}: the layer has no field ${c.field}`);
    const own = fieldDefinition(f.description);
    if (c.definition === null ? own !== "" : own !== c.definition)
      throw new Error(`${t.id}: ${c.field}'s definition is "${own}", not "${c.definition ?? ""}"`);
  }
}

const answer = z.object({
  features: z.array(z.object({ attributes: z.record(z.string(), z.unknown()) })),
  exceededTransferLimit: z.boolean().optional(),
});

/** An answer's rows as the shared table reader takes them: values as text, nulls left out. */
function sumsOf(ctx: ExecutionContext, id: string, t: ArcgisTableSpec): Record<string, string>[] {
  const a = checkJson(ctx.json(id), answer, id);
  if (a.exceededTransferLimit === true) throw new Error(`${id}: more groups than one answer`);
  return a.features.map((f) => {
    const r: Record<string, string> = {};
    const set = (k: string, v: unknown) => {
      if (v !== null && v !== undefined) r[k] = scalarText(v, k);
    };
    set("label", f.attributes[t.group]);
    if (t.parent !== undefined) set("parent", f.attributes[t.parent]);
    for (const k of ["budget", "spent", "encumbered", "rows"]) set(k, f.attributes[k]);
    return r;
  });
}

export function arcgisTable(
  ctx: ExecutionContext,
  t: ArcgisTableSpec,
  asOf: { date: string; basis: string; startMonth: number },
): ExecutionTable | null {
  confirmFieldDefinitions(ctx, t);
  const total = sumsOf(ctx, docId(t, "total"), t);
  if (total.length !== 1) throw new Error(`${t.id}: the total query answered ${total.length} rows`);
  return tableFromSums(t, sumsOf(ctx, docId(t, "lines"), t), firstOf(total), asOf);
}
