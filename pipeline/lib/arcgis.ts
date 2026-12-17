// ArcGIS REST: the query URLs the pipelines cache, and the shapes of the answers they read.
// Statistics queries (outStatistics) sum and count on the publisher's server, so a figure's
// receipt is one URL. An ArcGIS error comes back as HTTP 200 with an `error` member, so every
// cached answer is read through readArcgis, which stops on one.
import { z } from "zod";
import type { RawFileEntry } from "./manifest.ts";
import { fetchPlaceFile, type PlaceContext } from "./place-layer.ts";
import { checkJson, parseJsonText, readJson } from "../../shared/read-json.ts";

/** One outStatistics entry: `{ statisticType: "sum", onStatisticField: "Amount", ... }`. */
export interface Statistic {
  statisticType: "count" | "sum" | "min" | "max" | "avg";
  onStatisticField: string;
  outStatisticFieldName: string;
}

/** `<layer>/<op>?<params>&f=json`, form-encoded (spaces as "+"). */
export const arcgisQueryUrl = (
  layer: string,
  params: Readonly<Record<string, string>>,
  op: "query" | "queryAnalytic" = "query",
): string => `${layer}/${op}?${new URLSearchParams({ ...params, f: "json" }).toString()}`;

/**
 * A statistics query over every row of a layer, `outStatistics` percent-encoded:
 * `<layer>/query?where=1%3D1&outStatistics=...<extra>&f=json`. `extra` is appended as written
 * ("&groupByFieldsForStatistics=fiscal_year").
 */
export const arcgisStatisticsUrl = (
  layer: string,
  statistics: readonly Statistic[],
  extra = "",
): string =>
  `${layer}/query?where=1%3D1&outStatistics=${encodeURIComponent(JSON.stringify(statistics))}${extra}&f=json`;

/** Any query answer, with the members the pipelines read; attributes keep every column. */
export const arcgisAnswer = z.object({
  error: z.unknown().optional(),
  fields: z.array(z.object({ name: z.string() })).optional(),
  features: z.array(z.object({ attributes: z.record(z.string(), z.unknown()) })).optional(),
  exceededTransferLimit: z.boolean().optional(),
  count: z.number().optional(),
});
export type ArcgisAnswer = z.infer<typeof arcgisAnswer>;

/** An answer that must have rows: `features` is required. */
export const arcgisRowsAnswer = arcgisAnswer.extend({
  features: z.array(z.object({ attributes: z.record(z.string(), z.unknown()) })),
});

/** Rows of numbers (sums and counts by year); a column the server left empty is null. */
export const arcgisNumberRows = z.object({
  features: z.array(z.object({ attributes: z.record(z.string(), z.number().nullable()) })),
});

/** A query's answer: its rows (`features[].attributes`) are checked by readArcgisRows. */
export const arcgisFeatures = z.object({
  features: z.array(z.object({ attributes: z.unknown() })),
  exceededTransferLimit: z.boolean().optional(),
});

/** A `returnCountOnly` answer. */
export const arcgisCount = z.object({ count: z.number().int().nonnegative() });

/** A layer's own description (`<layer>?f=json`): the columns, and when its data last changed. */
export const arcgisLayer = z.object({
  name: z.string().optional(),
  fields: z.array(z.object({ name: z.string(), type: z.string().optional() })).optional(),
  editingInfo: z
    .object({ dataLastEditDate: z.number().optional(), lastEditDate: z.number().optional() })
    .optional(),
});

/** An ArcGIS Online item (`/sharing/rest/content/items/<id>?f=json`). */
export const arcgisItem = z.object({
  id: z.string().optional(),
  title: z.string(),
  snippet: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  licenseInfo: z.string().nullable().optional(),
  accessInformation: z.string().nullable().optional(),
  modified: z.number().optional(),
});

/** A statistics answer: each row's group fields and statistics, as text, numbers or null. */
export const arcgisStatsAnswer = z.object({
  features: z.array(
    z.object({ attributes: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) }),
  ),
  exceededTransferLimit: z.boolean().optional(),
});

/** The item fields the checkbooks record: title, last change, license and access terms. */
export const arcgisItemSummary = z.object({
  id: z.string().optional(),
  title: z.string(),
  modified: z.number(),
  licenseInfo: z.string().nullable(),
  accessInformation: z.string().nullable(),
});

/** A layer's name and when its data last changed. */
export const arcgisLayerSummary = z.object({
  name: z.string(),
  editingInfo: z.object({ dataLastEditDate: z.number().optional() }).optional(),
});

/** A fetch `verify` check: refuses an error answer, so it is never cached as data. */
export function refuseArcgisError(path: string): void {
  const json = readJson(path, z.looseObject({ error: z.unknown().optional() }));
  if (json.error !== undefined)
    throw new Error(`${path}: the service answered ${JSON.stringify(json.error)}`);
}

/** Reads a cached ArcGIS answer: stops on an `error` member, then checks it against `schema`. */
export function readArcgis<S extends z.ZodType>(path: string, schema: S): z.output<S> {
  const json = readJson(path, z.looseObject({ error: z.unknown().optional() }));
  if (json.error !== undefined) throw new Error(`${path}: ${JSON.stringify(json.error)}`);
  return checkJson(json, schema, path);
}

/** A cached query's rows (`features[].attributes`), each checked against `attributes`. */
export function readArcgisRows<A extends z.ZodType>(path: string, attributes: A): z.output<A>[] {
  return readArcgis(path, arcgisFeatures).features.map((f, i) =>
    checkJson(f.attributes, attributes, `${path} features.${i}.attributes`),
  );
}

/** A cached answer's text checked against `schema`, with the URL named in its errors. */
async function placeAnswer<S extends z.ZodType>(
  ctx: PlaceContext,
  folder: string,
  name: string,
  url: string,
  label: string,
  schema: S,
): Promise<{ answer: z.output<S>; entry: RawFileEntry }> {
  const f = await fetchPlaceFile(ctx, folder, name, url, label);
  return {
    answer: checkJson(parseJsonText(f.bytes.toString("utf8"), url), schema, url),
    entry: f.entry,
  };
}

/**
 * Every row of a layer, `pageSize` at a time in `idField` order, each page cached in `folder`. The
 * pages must add up to the layer's own count, or the run stops.
 */
export async function arcgisAllRows(
  ctx: PlaceContext,
  folder: string,
  layer: string,
  outFields: readonly string[],
  pageSize: number,
  idField = "OBJECTID",
): Promise<{ rows: Record<string, unknown>[]; countUrl: string; entries: RawFileEntry[] }> {
  const countUrl = `${layer}/query?where=1%3D1&returnCountOnly=true&f=json`;
  const count = await placeAnswer(
    ctx,
    folder,
    "count.json",
    countUrl,
    "Rows in the layer",
    arcgisCount,
  );
  const rows: Record<string, unknown>[] = [];
  const entries = [count.entry];
  for (let offset = 0; offset < count.answer.count; offset += pageSize) {
    const params = new URLSearchParams({
      where: "1=1",
      outFields: outFields.join(","),
      orderByFields: idField,
      resultOffset: String(offset),
      resultRecordCount: String(pageSize),
      returnGeometry: "false",
      f: "json",
    });
    const url = `${layer}/query?${params.toString()}`;
    const name = `rows-${offset}.json`;
    const page = await placeAnswer(ctx, folder, name, url, `Rows from ${offset}`, arcgisRowsAnswer);
    rows.push(...page.answer.features.map((f) => f.attributes));
    entries.push(page.entry);
  }
  if (rows.length !== count.answer.count)
    throw new Error(`${layer}: read ${rows.length} rows, not ${count.answer.count}`);
  return { rows, countUrl, entries };
}

/** A statistics query's rows (sums and counts by group), cached as <folder>/<name>.json. */
export async function arcgisStats(
  ctx: PlaceContext,
  folder: string,
  name: string,
  url: string,
  label: string,
): Promise<{ rows: Record<string, string | number | null>[]; entry: RawFileEntry }> {
  const { answer, entry } = await placeAnswer(
    ctx,
    folder,
    `${name}.json`,
    url,
    label,
    arcgisStatsAnswer,
  );
  if (answer.exceededTransferLimit === true) throw new Error(`${url}: more rows than one answer`);
  return { rows: answer.features.map((x) => x.attributes), entry };
}
