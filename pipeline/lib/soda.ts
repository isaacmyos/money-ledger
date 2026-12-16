// Socrata (SODA 2.1) JSON queries: the URLs the payroll pipelines cache, and the shapes of the
// answers. SoQL sums and counts on the publisher's server, so a figure's receipt is one URL.
// (pipeline/checkbooks/lib/socrata.ts pages CSV results instead, with its own URL form.)
import { z } from "zod";
import { readJson } from "./read-json.ts";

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
