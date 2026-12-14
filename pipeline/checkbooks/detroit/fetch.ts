// Detroit's downloads, all cached under data/raw/checkbooks/2622000/ through cacheFile (sha256 in
// the manifest), so --offline reproduces a run:
// - the table's CSV export from the Hub's download API on hub.arcgis.com (the portal's own
//   download link redirects there). The Hub's robots.txt asks for 60 seconds between requests, so
//   every request to it (robots.txt included) waits for that, retries too;
// - the table's own count and sum of invoice_payment_dist_amount by fiscal_year, from a
//   statistics query of the feature service on services2.arcgis.com;
// - the item's metadata from ArcGIS Online (title, description, license, last edit).
import { closeSync, existsSync, openSync, readFileSync, readSync, rmSync } from "node:fs";
import { join } from "node:path";
import { assertRobotsAllowed } from "../../lib/robots.ts";
import { parseCents } from "../lib/normalize.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { DET, csvUrl, itemMetadataUrl, totalsUrl } from "./config.ts";

export const csvRelPath = `${DET.rawDir}/${DET.csvFile}`;
export const totalsRelPath = `${DET.rawDir}/table-totals.json`;
export const itemRelPath = `${DET.rawDir}/item-metadata.json`;

export interface TableTotal {
  lines: number;
  cents: number;
}

export interface DetFiles {
  csvPath: string;
  /** The table's own count and sum by fiscal_year. */
  tableTotals: Map<number, TableTotal>;
  item: { title: string; modified: number; licenseInfo: string | null; description: string };
}

let lastHubRequest = 0;

/** Wait until the Hub's crawl delay has passed since the last request to it. */
async function hubPause(): Promise<void> {
  const wait = lastHubRequest + DET.hubCrawlDelaySeconds * 1000 - Date.now();
  if (lastHubRequest > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastHubRequest = Date.now();
}

/** fetch, spaced by the Hub's crawl delay (cacheFile's retries go through it too). */
const hubFetch: typeof fetch = async (input, init) => {
  await hubPause();
  return fetch(input, init);
};

/** The statistics query's answer: one row per fiscal_year with `lines` and `total`. */
export function readTableTotals(path: string): Map<number, TableTotal> {
  const json = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: { attributes: { fiscal_year: number; lines: number; total: number } }[];
  };
  if (json.error || !json.features?.length) throw new Error(`${path}: statistics query failed`);
  const out = new Map<number, TableTotal>();
  for (const { attributes: a } of json.features)
    // The service sums in floating point; its total is rounded to the cent here.
    out.set(a.fiscal_year, { lines: a.lines, cents: parseCents(a.total.toFixed(2)) });
  return out;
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

export async function fetchDetroit(options: CacheOptions): Promise<DetFiles> {
  const known = options.manifest.entries.some((e) => e.url === csvUrl);
  if (!options.offline && !(known && existsSync(join(options.repoRoot, csvRelPath)))) {
    // Read the Hub's robots.txt first (counted as a request), then download after the delay.
    await hubPause();
    await assertRobotsAllowed(csvUrl);
  }
  await cacheFile(
    { ...options, fetchImpl: hubFetch },
    csvUrl,
    csvRelPath,
    "Detroit Open Checkbook Payments CSV",
  );
  // While the Hub regenerates an export it answers with a JSON status instead of the CSV.
  const head = firstBytes(join(options.repoRoot, csvRelPath), 200);
  if (head.trimStart().startsWith("{")) {
    const entries = options.manifest.entries;
    entries.splice(
      entries.findIndex((e) => e.url === csvUrl),
      1,
    );
    rmSync(join(options.repoRoot, csvRelPath));
    throw new Error(`The Hub is still generating the CSV (${head}); run again later`);
  }
  await cacheFile(options, totalsUrl, totalsRelPath, "Detroit Open Checkbook table totals");
  await cacheFile(options, itemMetadataUrl, itemRelPath, "Detroit Open Checkbook item metadata");
  const item = JSON.parse(readFileSync(join(options.repoRoot, itemRelPath), "utf8")) as {
    id?: string;
    title: string;
    modified: number;
    licenseInfo: string | null;
    description: string;
  };
  if (item.id !== DET.item) throw new Error(`${itemRelPath}: not item ${DET.item}`);
  return {
    csvPath: join(options.repoRoot, csvRelPath),
    tableTotals: readTableTotals(join(options.repoRoot, totalsRelPath)),
    item,
  };
}
