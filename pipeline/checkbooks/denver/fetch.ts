// Denver's downloads. Each year's CSV comes from the portal's Hub download API (which redirects to
// the file the feature service exports) and is streamed to data/raw/checkbooks/0820000/<year>/
// through cacheFile (sha256 in the manifest). The table's own count and sum of Amount come from a
// separate statistics query of the feature service, cached as JSON. Everything is read back from
// the cache, so --offline reproduces a run. The Hub's robots.txt asks for 60 seconds between
// requests, so a download that is not cached yet waits for that.
import { closeSync, existsSync, openSync, readFileSync, readSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { DEN, DEN_ACFR, DEN_TABLES, csvFileName, csvUrl, totalUrl } from "./config.ts";

export const yearDir = (fy: number) => `${DEN.rawDir}/${fy}/`;

export interface TableTotal {
  lines: number;
  cents: number;
}

export interface DenYearFiles {
  fiscalYear: number;
  csvPath: string;
  csvUrl: string;
  tableTotal: TableTotal;
  totalUrl: string;
}

let lastHubRequest = 0;

/** Wait until the Hub's crawl delay has passed since the last request to it. */
async function hubPause(): Promise<void> {
  const wait = lastHubRequest + DEN.hubCrawlDelaySeconds * 1000 - Date.now();
  if (lastHubRequest > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHubRequest = Date.now();
}

/** The sum query's answer: one row, `lines` and `total`. */
export function readTableTotal(path: string): TableTotal {
  const json = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: { attributes: { lines: number; total: number } }[];
  };
  const a = json.features?.[0]?.attributes;
  if (json.error || !a) throw new Error(`${path}: statistics query failed`);
  // The service sums in floating point; its total is rounded to the cent here.
  return { lines: a.lines, cents: parseCents(a.total.toFixed(2)) };
}

function firstBytes(path: string, n: number): string {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(n);
    const read = readSync(fd, buf, 0, n, 0);
    return buf.subarray(0, read).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

export async function fetchDenYear(options: CacheOptions, fy: number): Promise<DenYearFiles> {
  if (!DEN_TABLES[fy]) throw new Error(`No table for ${fy}`);
  const csvRel = `${yearDir(fy)}${csvFileName(fy)}`;
  const known = options.manifest.entries.some((e) => e.url === csvUrl(fy));
  if (!options.offline && !(known && existsSync(join(options.repoRoot, csvRel)))) await hubPause();
  await cacheFile(options, csvUrl(fy), csvRel, `Denver ${fy} Checkbook CSV`);
  // While the Hub regenerates an export it answers with a JSON status instead of the CSV.
  const head = firstBytes(join(options.repoRoot, csvRel), 200);
  if (head.startsWith("{")) {
    const entries = options.manifest.entries;
    entries.splice(
      entries.findIndex((e) => e.url === csvUrl(fy)),
      1,
    );
    rmSync(join(options.repoRoot, csvRel));
    throw new Error(`${fy}: the Hub is still generating the CSV (${head}); run again later`);
  }
  const totalRel = `${yearDir(fy)}table-total.json`;
  await cacheFile(options, totalUrl(fy), totalRel, `Denver ${fy} Checkbook table total`);
  return {
    fiscalYear: fy,
    csvPath: join(options.repoRoot, csvRel),
    csvUrl: csvUrl(fy),
    tableTotal: readTableTotal(join(options.repoRoot, totalRel)),
    totalUrl: totalUrl(fy),
  };
}

export const acfrRelPath = () => `${DEN.rawDir}/acfr/${DEN_ACFR.file}`;

/** Cache the 2025 ACFR (its statistical section holds ten years of governmental-fund totals). */
export async function fetchAcfr(options: CacheOptions): Promise<string> {
  await cacheFile(options, DEN_ACFR.url, acfrRelPath(), "City and County of Denver 2025 ACFR");
  return join(options.repoRoot, acfrRelPath());
}
