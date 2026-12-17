// Socrata (SODA 2.1) JSON queries: the URLs the pipelines cache, the shapes of the answers, and
// the place layers' cached queries. SoQL sums and counts on the publisher's server, so a figure's
// receipt is one URL. (pipeline/checkbooks/lib/socrata.ts pages CSV results instead, with its own
// URL form.)
import { z } from "zod";
import type { RawFileEntry } from "./manifest.ts";
import { fetchPlaceFile, type PlaceContext } from "./place-layer.ts";
import { checkJson, parseJsonText, readJson } from "../../shared/read-json.ts";

/**
 * `<host>/resource/<dataset>.<format>?$query=...`, the query form-encoded with spaces as "%20",
 * which is the form every cached receipt URL has.
 */
export const sodaQueryUrl = (
  host: string,
  dataset: string,
  format: "csv" | "json",
  query: string,
): string =>
  `${host}/resource/${dataset}.${format}?${new URLSearchParams({ $query: query }).toString().replace(/\+/g, "%20")}`;

/** A dataset's metadata document (name, description, license, when its data last changed). */
export const sodaMetaUrl = (host: string, dataset: string): string =>
  `${host}/api/views/metadata/v1/${dataset}`;

/** The metadata fields the pipelines read; `extend` it for a portal's custom fields. */
export const sodaMeta = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  license: z.string().nullable().optional(),
  attribution: z.string(),
  dataUpdatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T/, "an ISO date and time"),
});

/** SoQL JSON rows: SODA writes every value as a string, and leaves a null column out. */
export const sodaRows = z.array(z.record(z.string(), z.string()));

/** Reads a cached SoQL JSON answer's rows. */
export const readSodaRows = (path: string): Record<string, string>[] => readJson(path, sodaRows);

/** A SoQL sum as the portal writes it ("5397507982.01") to cents, without floating-point drift. */
export function soqlCents(s: string | undefined): number {
  const t = (s ?? "0").trim();
  const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
  const v = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return t.startsWith("-") ? -v : v;
}

/**
 * A SoQL query's rows, cached as <folder>/<name>.json. SODA stops at the query's LIMIT without
 * saying so, so a full answer stops the run: rows may be missing.
 */
export async function sodaQuery(
  ctx: PlaceContext,
  folder: string,
  name: string,
  host: string,
  dataset: string,
  query: string,
  label: string,
): Promise<{ rows: Record<string, string>[]; url: string; entry: RawFileEntry }> {
  const url = sodaQueryUrl(host, dataset, "json", query);
  const f = await fetchPlaceFile(ctx, folder, `${name}.json`, url, label);
  const rows = checkJson(parseJsonText(f.bytes.toString("utf8"), url), sodaRows, url);
  const limit = /LIMIT (\d+)/.exec(query)?.[1];
  if (limit !== undefined && rows.length >= Number(limit))
    throw new Error(`${url}: the answer reached its LIMIT, so rows may be missing`);
  return { rows, url, entry: f.entry };
}

/** The metadata fields the place layers read; a portal may leave the license or attribution out. */
const placeMeta = sodaMeta.extend({
  license: z.string().nullable().optional(),
  attribution: z.string().nullable().optional(),
});

/** A dataset's metadata (name, license, when its data last changed), cached in `folder`. */
export async function sodaMetadata(
  ctx: PlaceContext,
  folder: string,
  host: string,
  dataset: string,
): Promise<z.output<typeof placeMeta> & { asOf: string; entry: RawFileEntry }> {
  const url = sodaMetaUrl(host, dataset);
  const f = await fetchPlaceFile(
    ctx,
    folder,
    `${dataset}-metadata.json`,
    url,
    `${dataset}: metadata`,
  );
  const m = checkJson(parseJsonText(f.bytes.toString("utf8"), url), placeMeta, url);
  return { ...m, asOf: m.dataUpdatedAt.slice(0, 10), entry: f.entry };
}
