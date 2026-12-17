// Cached reads from the Federal Audit Clearinghouse API (https://api.fac.gov, public domain).
// The public DEMO_KEY allows only about ten requests an hour, so every request is a wide one
// (report_id=in.(...)) and every response is kept under data/raw/findings/ with its sha256 in
// data/raw-manifests/findings.json. A URL already in the manifest, with a cached copy whose sha256
// matches, is never requested again. Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { sha256Hex } from "../lib/hash.ts";
import { formatJson } from "../lib/json.ts";
import { type Manifest, readManifest, sortedManifest, upsertEntry } from "../lib/manifest.ts";
import { robotsFetch } from "../lib/robots.ts";
import { facApiKey, requestHeaders } from "../lib/useragent.ts";
import { z } from "zod";
import { parseJson } from "../lib/read-json.ts";

export const ROOT = join(import.meta.dirname, "..", "..");
export const MANIFEST_PATH = join(ROOT, "data/raw-manifests/findings.json");
export const API = "https://api.fac.gov";

export const readFindingsManifest = (): Manifest => readManifest(MANIFEST_PATH, "findings");

/** Each manifest is saved under its worker's name: findings, or findings-subrecipients. */
async function saveManifest(manifest: Manifest): Promise<void> {
  const path = join(ROOT, "data/raw-manifests", `${manifest.worker}.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, await formatJson(sortedManifest(manifest)));
}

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
  const abs = join(ROOT, relPath);
  const known = manifest.entries.find((e) => e.url === url);
  if (known && existsSync(abs)) {
    const body = readFileSync(abs);
    if (sha256Hex(body) !== known.sha256) throw new Error(`${relPath} does not match its sha256`);
    return parseJson(body.toString("utf8"), z.array(row), relPath);
  }
  if (offline) throw new Error(`Offline and no cached copy of ${label}`);
  const response = await robotsFetch(url, {
    headers: requestHeaders({ "X-Api-Key": facApiKey() }),
    signal: AbortSignal.timeout(600_000),
  });
  const remaining = response.headers.get("x-ratelimit-remaining");
  console.log(`${label}: HTTP ${response.status}, rate limit remaining ${remaining ?? "?"}`);
  if (!response.ok)
    throw new Error(`HTTP ${response.status} for ${label}: ${await response.text()}`);
  const body = Buffer.from(await response.arrayBuffer());
  const rows = parseJson(body.toString("utf8"), z.array(row), url);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, body);
  // Replace, never add: a fresh checkout has the manifest but not data/raw/, so every URL in it is
  // fetched again, and a second entry for the same file would be a duplicate source id.
  const sha256 = sha256Hex(body);
  upsertEntry(manifest, {
    url,
    label,
    path: relPath,
    retrieved: known?.sha256 === sha256 ? known.retrieved : new Date().toISOString().slice(0, 10),
    sha256,
    bytes: body.length,
  });
  await saveManifest(manifest);
  return rows;
}
