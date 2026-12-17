// Cached downloads for the capital pipeline, through the shared fetchRaw (robots.txt guard,
// honest User-Agent, sha256 manifest, --offline from the cache): whole files, and Socrata queries
// whose sums are made on the publisher's server, so a check's receipt is one URL. Every answer is
// kept under data/raw/capital/<place>/.
import { z } from "zod";
import type { Source } from "../../../schema/types.ts";
import { fetchRaw } from "../../lib/download.ts";
import type { Manifest, RawFileEntry } from "../../lib/manifest.ts";
import { checkJson, parseJsonText } from "../../lib/read-json.ts";
import { sodaMeta, sodaMetaUrl, sodaQueryUrl, sodaRows } from "../../lib/soda.ts";
import { RAW_REL_DIR, ROOT } from "../config.ts";

export interface CapitalContext {
  manifest: Manifest;
  today: string;
  offline: boolean;
}

export interface Fetched {
  bytes: Buffer;
  entry: RawFileEntry;
}

/** One GET, cached at data/raw/capital/<place>/<name>. */
export async function get(
  ctx: CapitalContext,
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
  return { bytes: raw.bytes, entry: raw.entry };
}

/** A SoQL query's rows; a full answer at its LIMIT stops the run, since rows may be missing. */
export async function sodaQuery(
  ctx: CapitalContext,
  place: string,
  name: string,
  host: string,
  dataset: string,
  query: string,
  label: string,
): Promise<{ rows: Record<string, string>[]; url: string; entry: RawFileEntry }> {
  const url = sodaQueryUrl(host, dataset, "json", query);
  const f = await get(ctx, place, `${name}.json`, url, label);
  const rows = checkJson(parseJsonText(f.bytes.toString("utf8"), url), sodaRows, url);
  const limit = /LIMIT (\d+)/.exec(query)?.[1];
  if (limit !== undefined && rows.length >= Number(limit))
    throw new Error(`${url}: the answer reached its LIMIT, so rows may be missing`);
  return { rows, url, entry: f.entry };
}

const meta = sodaMeta.extend({ license: z.string().nullable().optional() });

/** A dataset's metadata: its name, license and when its data last changed. */
export async function sodaMetadata(
  ctx: CapitalContext,
  place: string,
  host: string,
  dataset: string,
): Promise<z.output<typeof meta> & { asOf: string; entry: RawFileEntry }> {
  const url = sodaMetaUrl(host, dataset);
  const f = await get(ctx, place, `${dataset}-metadata.json`, url, `${dataset}: metadata`);
  const m = checkJson(parseJsonText(f.bytes.toString("utf8"), url), meta, url);
  return { ...m, asOf: m.dataUpdatedAt.slice(0, 10), entry: f.entry };
}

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

/** Cents from a number or numeric text ("1234.5", "-12", "1.5E7"), without floating-point drift. */
export function toCents(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return Math.round(v * 100);
  const t = String(v).replace(/[$,\s]/g, "");
  if (!/^-?\d*(\.\d*)?(e[+-]?\d+)?$/i.test(t)) throw new Error(`Not an amount: ${String(v)}`);
  if (/e/i.test(t)) return Math.round(Number(t) * 100);
  const neg = t.startsWith("-");
  const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
  const c = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
  const c3 = Number(frac[2] ?? "0") >= 5 ? c + 1 : c;
  return neg ? -c3 : c3;
}
