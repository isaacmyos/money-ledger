// Baltimore's downloads. The table's CSV comes from the portal's Hub download API, which answers
// with a redirect to the file the feature service exports (services1.arcgis.com/.../
// replicafilescache/...), which redirects to a signed URL on Esri's file storage, or with a JSON
// status while it is still generating the file. The CSV is streamed to
// data/raw/checkbooks/2404000/ through cacheFile (sha256 in the manifest). Each fiscal year's own
// count and sum come from a separate statistics query of the feature service, cached as JSON. The
// FY2025 ACFR is cached as a PDF. Everything is read back from the cache, so --offline reproduces
// a run.
//
// Pacing: data.baltimorecity.gov's robots.txt sets "Crawl-delay: 60", kept between runs too, and
// redirects are followed by hand, each after the robots.txt check of the target (../lib/hub.ts).
// Requests to the feature service are spaced a second apart. A 403 from any host stops the run: we
// never route around a block.
//
//   npx tsx pipeline/checkbooks/md-baltimore/fetch.ts   (fetch everything without building)
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { hubContext, type HubSite, tryHubCsv } from "../lib/hub.ts";
import { checkbookManifestPath, runOptions } from "../lib/output.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { BAL, BAL_ACFR, csvUrl, totalUrl } from "./config.ts";
import { readTableTotal, type TableTotal } from "../lib/arcgis.ts";
import { isMain } from "../../lib/cli.ts";
import { yearRange } from "../lib/place-runner.ts";

export type { TableTotal };

export const csvRelPath = `${BAL.rawDir}/${BAL.csvFile}`;
export const totalRelPath = (fy: number) => `${BAL.rawDir}/totals/${fy}.json`;
export const acfrRelPath = `${BAL.rawDir}/${BAL_ACFR.file}`;

/** The Hub, and the feature service its exports come from, a second apart. */
const SITE: HubSite = { ...BAL, serviceHost: "services1.arcgis.com" };

/** How many times to ask the Hub while it generates an export (a minute or more apart). */
const EXPORT_ATTEMPTS = 20;

const tryCsv = (options: FetchContext): Promise<boolean> =>
  tryHubCsv(
    options,
    SITE,
    csvUrl,
    csvRelPath,
    "Open Baltimore, Open Checkbook FY2022 Through Present, CSV",
  );

export async function fetchCsv(options: FetchContext): Promise<string> {
  for (let attempt = 1; !(await tryCsv(options)); attempt++)
    if (attempt >= EXPORT_ATTEMPTS)
      throw new Error("The Hub is still generating the CSV; run again later");
  return join(options.repoRoot, csvRelPath);
}

export async function fetchYearTotal(options: FetchContext, fy: number): Promise<TableTotal> {
  const opts = hubContext(options, SITE);
  await cacheFile(opts, totalUrl(fy), totalRelPath(fy), `Open Checkbook FY${fy} count and sum`);
  return readTableTotal(join(opts.repoRoot, totalRelPath(fy)));
}

export async function fetchAcfr(options: FetchContext): Promise<void> {
  const opts = hubContext(options, SITE);
  await cacheFile(opts, BAL_ACFR.url, acfrRelPath, `City of Baltimore ${BAL_ACFR.title}`);
}

export const saveManifest = (manifest: FetchContext["manifest"]) =>
  writeJsonIfChanged(checkbookManifestPath(BAL), sortedManifest(manifest));

/** Fetch everything without building. */
async function main(): Promise<void> {
  const options = runOptions(BAL);
  await fetchCsv(options);
  if (!options.offline) await saveManifest(options.manifest);
  for (const fy of yearRange(BAL.firstYear, BAL.lastYear)) {
    const t = await fetchYearTotal(options, fy);
    console.log(`FY${fy}: table ${t.lines} lines, $${(t.cents / 100).toFixed(2)}`);
  }
  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
}

if (isMain(import.meta)) await main();
