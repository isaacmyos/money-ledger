// Louisville's downloads. Each year's CSV comes from the portal's Hub download API, which answers
// with a redirect to the file the feature service exports (services1.arcgis.com/.../
// replicafilescache/...), or with a JSON status while it is still generating the file. The CSV is
// streamed to data/raw/checkbooks/2148003/<year>/ through cacheFile (sha256 in the manifest). The
// table's own count and sum come from a separate statistics query of the feature service, cached
// as JSON. Everything is read back from the cache, so --offline reproduces a run.
//
// Pacing: data.louisvilleky.gov's robots.txt sets "Crawl-delay: 60", kept between runs too, and
// redirects are followed by hand (the Hub sends the download to services1.arcgis.com, which sends
// it to a signed URL on Esri's file storage, *.az.arcgis.com, whose robots.txt answers HTTP 409:
// none), each after the robots.txt check of the target (../lib/hub.ts). A 403 from any host stops
// the run: we never route around a block.
//
//   npx tsx pipeline/checkbooks/ky-louisville/fetch.ts   (fetch every year without building)
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { hubContext, tryHubCsv } from "../lib/hub.ts";
import { checkbookManifestPath, runOptions } from "../lib/output.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { LOU, LOU_TABLES, csvFileName, csvUrl, totalUrl } from "./config.ts";
import { readTableTotal, type TableTotal } from "../lib/arcgis.ts";
import { isMain } from "../../lib/cli.ts";
import { yearRange } from "../lib/place-runner.ts";

export const yearDir = (fy: number) => `${LOU.rawDir}/${fy}/`;

export interface LouYearFiles {
  fiscalYear: number;
  csvPath: string;
  csvUrl: string;
  tableTotal: TableTotal;
  totalUrl: string;
}

/** How many times to ask the Hub while it generates an export (60 seconds apart). */
const EXPORT_ATTEMPTS = 20;

/**
 * One try at a year's CSV: true when the verified file is cached, false when the Hub answered
 * that it is still generating the export (nothing is cached then).
 */
export async function tryLouCsv(options: FetchContext, fy: number): Promise<boolean> {
  const csvRel = `${yearDir(fy)}${csvFileName(fy)}`;
  const label = `Louisville Metro FY${fy} expenditures CSV`;
  return tryHubCsv(options, LOU, csvUrl(fy), csvRel, label);
}

export async function fetchLouYear(options: FetchContext, fy: number): Promise<LouYearFiles> {
  if (!LOU_TABLES[fy]) throw new Error(`No table for FY${fy}`);
  for (let attempt = 1; !(await tryLouCsv(options, fy)); attempt++)
    if (attempt >= EXPORT_ATTEMPTS)
      throw new Error(`FY${fy}: the Hub is still generating the CSV; run again later`);
  const opts = hubContext(options, LOU);
  const totalRel = `${yearDir(fy)}table-total.json`;
  await cacheFile(opts, totalUrl(fy), totalRel, `Louisville Metro FY${fy} expenditures total`);
  return {
    fiscalYear: fy,
    csvPath: join(opts.repoRoot, `${yearDir(fy)}${csvFileName(fy)}`),
    csvUrl: csvUrl(fy),
    tableTotal: readTableTotal(join(opts.repoRoot, totalRel)),
    totalUrl: totalUrl(fy),
  };
}

export const saveManifest = (manifest: FetchContext["manifest"]) =>
  writeJsonIfChanged(checkbookManifestPath(LOU), sortedManifest(manifest));

/**
 * Fetch every year without building. The Hub generates exports slowly, so years are asked in
 * turn (one request a minute to the Hub), letting several exports generate at once.
 */
async function main(): Promise<void> {
  const options = runOptions(LOU);
  const only = process.argv
    .slice(2)
    .filter((a) => /^\d{4}$/.test(a))
    .map(Number);
  const pending: number[] = [];
  for (const fy of yearRange(LOU.firstYear, LOU.lastYear))
    if (only.length === 0 || only.includes(fy)) pending.push(fy);
  for (let round = 1; pending.length > 0; round++) {
    if (round > EXPORT_ATTEMPTS) throw new Error(`Still generating: ${pending.join(", ")}`);
    for (const fy of [...pending]) {
      if (!(await tryLouCsv(options, fy))) continue;
      const files = await fetchLouYear(options, fy);
      if (!options.offline) await saveManifest(options.manifest);
      pending.splice(pending.indexOf(fy), 1);
      console.log(
        `FY${fy}: cached; table ${files.tableTotal.lines} lines, $${(files.tableTotal.cents / 100).toFixed(2)}`,
      );
    }
  }
}

if (isMain(import.meta)) await main();
