// Cached reads from the Federal Audit Clearinghouse API (https://api.fac.gov, public domain).
// The public DEMO_KEY allows only about ten requests an hour, so every request is a wide one
// (report_id=in.(...)) and every response is kept under data/raw/findings/ with its sha256 in
// data/raw-manifests/findings.json, through the shared fetch client.
import { join } from "node:path";
import { z } from "zod";
import { fetchCached } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { type Manifest, readManifest, sortedManifest } from "../lib/manifest.ts";
import { parseJson } from "../../shared/read-json.ts";
import { facApiKey } from "../lib/useragent.ts";

export const ROOT = join(import.meta.dirname, "..", "..");
export const MANIFEST_PATH = join(ROOT, "data/raw-manifests/findings.json");
export const API = "https://api.fac.gov";

export const readFindingsManifest = (): Manifest => readManifest(MANIFEST_PATH, "findings");

/** Each manifest is saved under its worker's name: findings, or findings-subrecipients. */
async function saveManifest(manifest: Manifest): Promise<void> {
  const path = join(ROOT, "data/raw-manifests", `${manifest.worker}.json`);
  await writeJsonIfChanged(path, sortedManifest(manifest));
}

/** One try per read: a failed request still counts against DEMO_KEY's hourly allowance. */
const FAC_OPTIONS = { headers: { "X-Api-Key": facApiKey() }, attempts: 1 };

export const PAGE = 20000;

/** One page of an endpoint read for a list of report IDs; the URL is built the same way every run. */
export function reportUrl(
  endpoint: string,
  reportIds: string[],
  select: string,
  order: string,
  page: number,
  extra = "",
): string {
  const sel = select === "*" ? "" : `&select=${select}`;
  const paging = `&order=${order}&limit=${PAGE}${page > 0 ? `&offset=${page * PAGE}` : ""}`;
  return `${API}/${endpoint}?report_id=in.(${reportIds.join(",")})${sel}${extra}${paging}`;
}

/** Every page of a read, one request per page, until a page comes back short. */
export async function cachedPages<S extends z.ZodType>(
  manifest: Manifest,
  urlForPage: (page: number) => string,
  relBase: string,
  label: string,
  offline: boolean,
  row: S,
): Promise<z.output<S>[]> {
  const rows: z.output<S>[] = [];
  for (let page = 0; ; page++) {
    const part = await cachedGet(
      manifest,
      urlForPage(page),
      `${relBase}-p${page + 1}.json`,
      `${label} (page ${page + 1})`,
      offline,
      row,
    );
    rows.push(...part);
    if (part.length < PAGE) return rows;
  }
}

/** One FAC read, served from the cache when made before; every row is checked against `row`. */
export async function cachedGet<S extends z.ZodType>(
  manifest: Manifest,
  url: string,
  relPath: string,
  label: string,
  offline: boolean,
  row: S,
): Promise<z.output<S>[]> {
  const ctx = { repoRoot: ROOT, manifest, today: new Date().toISOString().slice(0, 10), offline };
  const { bytes } = await fetchCached(ctx, url, relPath, label, FAC_OPTIONS);
  // Saved after every request, so a stop at DEMO_KEY's hourly limit keeps what was fetched; offline
  // too, where only a label the code has since changed can differ (writeJsonIfChanged).
  await saveManifest(manifest);
  return parseJson(bytes.toString("utf8"), z.array(row), relPath);
}
