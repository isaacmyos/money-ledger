// Cached downloads for the contracts pipeline, through the shared helpers: fetchRaw (robots.txt
// guard, honest User-Agent, sha256 manifest, --offline from the cache), the Socrata, ArcGIS and
// CKAN answer shapes, and CSV. Every answer is kept under data/raw/contracts/<place>/.
import { z } from "zod";
import type { Source } from "../../../schema/types.ts";
import { arcgisCount, arcgisStatsAnswer } from "../../lib/arcgis.ts";
import { ckanAnswer } from "../../lib/ckan.ts";
import { fetchRaw } from "../../lib/download.ts";
import type { Manifest, RawFileEntry } from "../../lib/manifest.ts";
import { checkJson, parseJsonText } from "../../lib/read-json.ts";
import { sodaMeta, sodaMetaUrl, sodaQueryUrl, sodaRows } from "../../lib/soda.ts";
import { RAW_REL_DIR, ROOT } from "../config.ts";

export interface ContractsContext {
  manifest: Manifest;
  today: string;
  offline: boolean;
}

export interface Fetched {
  text: string;
  entry: RawFileEntry;
}

/** One GET, cached at data/raw/contracts/<place>/<name>. */
export async function get(
  ctx: ContractsContext,
  place: string,
  name: string,
  url: string,
  label: string,
): Promise<Fetched> {
  const raw = await fetchRaw(
    { repoRoot: ROOT, manifest: ctx.manifest, today: ctx.today, offline: ctx.offline },
    url,
    `${RAW_REL_DIR}/${place}/${name}`,
    label,
  );
  return { text: raw.bytes.toString("utf8"), entry: raw.entry };
}

/** One GET of a binary file (a workbook, a PDF), cached at data/raw/contracts/<place>/<name>. */
export async function getBytes(
  ctx: ContractsContext,
  place: string,
  name: string,
  url: string,
  label: string,
): Promise<{ bytes: Buffer; path: string; entry: RawFileEntry }> {
  const rel = `${RAW_REL_DIR}/${place}/${name}`;
  const raw = await fetchRaw(
    { repoRoot: ROOT, manifest: ctx.manifest, today: ctx.today, offline: ctx.offline },
    url,
    rel,
    label,
  );
  return { bytes: raw.bytes, path: `${ROOT}/${rel}`, entry: raw.entry };
}

// ---------- Socrata ----------

/** A SoQL query's rows, summed on the publisher's server; the URL is the receipt. */
export async function sodaQuery(
  ctx: ContractsContext,
  place: string,
  name: string,
  host: string,
  dataset: string,
  query: string,
  label: string,
): Promise<{ rows: Record<string, string>[]; url: string; entry: RawFileEntry }> {
  const url = sodaQueryUrl(host, dataset, "json", query);
  const f = await get(ctx, place, `${name}.json`, url, label);
  const rows = checkJson(parseJsonText(f.text, url), sodaRows, url);
  // SODA stops at the query's LIMIT without saying so; a full answer is the sign of a cut.
  const limit = /LIMIT (\d+)/.exec(query)?.[1];
  if (limit !== undefined && rows.length >= Number(limit))
    throw new Error(`${url}: the answer reached its LIMIT, so rows may be missing`);
  return { rows, url, entry: f.entry };
}

const meta = sodaMeta.extend({
  license: z.string().nullable().optional(),
  attribution: z.string().nullable().optional(),
});

/** A dataset's metadata: its name, license and when its data last changed. */
export async function sodaMetadata(
  ctx: ContractsContext,
  place: string,
  host: string,
  dataset: string,
): Promise<z.output<typeof meta> & { asOf: string }> {
  const url = sodaMetaUrl(host, dataset);
  const f = await get(ctx, place, `${dataset}-metadata.json`, url, `${dataset}: metadata`);
  const m = checkJson(parseJsonText(f.text, url), meta, url);
  return { ...m, asOf: m.dataUpdatedAt.slice(0, 10) };
}

// ---------- ArcGIS ----------

const featurePage = z.object({
  features: z.array(z.object({ attributes: z.record(z.string(), z.unknown()) })),
  exceededTransferLimit: z.boolean().optional(),
});

/**
 * Every row of a layer, `pageSize` at a time in OBJECTID order; each page is cached. The pages
 * must add up to the layer's own count, or the run stops.
 */
export async function arcgisAllRows(
  ctx: ContractsContext,
  place: string,
  layer: string,
  outFields: readonly string[],
  pageSize: number,
  idField = "OBJECTID",
): Promise<{ rows: Record<string, unknown>[]; countUrl: string; entries: RawFileEntry[] }> {
  const countUrl = `${layer}/query?where=1%3D1&returnCountOnly=true&f=json`;
  const c = await get(ctx, place, "count.json", countUrl, "Rows in the layer");
  const total = checkJson(parseJsonText(c.text, countUrl), arcgisCount, countUrl).count;
  const rows: Record<string, unknown>[] = [];
  const entries = [c.entry];
  for (let offset = 0; offset < total; offset += pageSize) {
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
    const p = await get(ctx, place, `rows-${offset}.json`, url, `Rows from ${offset}`);
    const page = checkJson(parseJsonText(p.text, url), featurePage, url);
    rows.push(...page.features.map((f) => f.attributes));
    entries.push(p.entry);
  }
  if (rows.length !== total) throw new Error(`${layer}: read ${rows.length} rows, not ${total}`);
  return { rows, countUrl, entries };
}

/** A statistics query's rows (sums and counts by group), summed on the publisher's server. */
export async function arcgisStats(
  ctx: ContractsContext,
  place: string,
  name: string,
  url: string,
  label: string,
): Promise<{ rows: Record<string, string | number | null>[]; entry: RawFileEntry }> {
  const f = await get(ctx, place, `${name}.json`, url, label);
  const a = checkJson(parseJsonText(f.text, url), arcgisStatsAnswer, url);
  if (a.exceededTransferLimit === true) throw new Error(`${url}: more rows than one answer`);
  return { rows: a.features.map((x) => x.attributes), entry: f.entry };
}

// ---------- CKAN ----------

/** A CKAN DataStore answer's records (datastore_search or datastore_search_sql). */
export async function ckanRecords(
  ctx: ContractsContext,
  place: string,
  name: string,
  url: string,
  label: string,
): Promise<{ records: Record<string, unknown>[]; entry: RawFileEntry }> {
  const f = await get(ctx, place, `${name}.json`, url, label);
  const body = checkJson(parseJsonText(f.text, url), ckanAnswer, url);
  if (!body.success || body.result === undefined) throw new Error(`${url}: not a DataStore answer`);
  if (body.result.records_truncated === true) throw new Error(`${url}: the answer was cut short`);
  const records = body.result.records.map((r, i) =>
    checkJson(r, z.record(z.string(), z.unknown()), `${url} records.${i}`),
  );
  return { records, entry: f.entry };
}

// ---------- Receipts ----------

export function sourceOf(
  id: string,
  o: { publisher: string; dataset: string; url: string; coversYear: number; terms: string },
  entry: RawFileEntry,
): Source {
  return {
    id,
    name: o.publisher,
    dataset: o.dataset,
    url: o.url,
    coversYear: o.coversYear,
    retrieved: entry.retrieved,
    sha256: entry.sha256,
    terms: o.terms,
  };
}

/** Cents from a number or numeric text ("1234.5", "-12"), without floating-point drift. */
export function toCents(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return Math.round(v * 100);
  const t = String(v).replace(/[$,\s]/g, "");
  if (!/^-?\d*(\.\d*)?(e[+-]?\d+)?$/i.test(t)) throw new Error(`Not an amount: ${String(v)}`);
  if (/e/i.test(t)) return Math.round(Number(t) * 100);
  const neg = t.startsWith("-");
  const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
  const c = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
  // A third decimal place rounds half away from zero, as the publishers' own sums do.
  const c3 = Number(frac[2] ?? "0") >= 5 ? c + 1 : c;
  return neg ? -c3 : c3;
}
