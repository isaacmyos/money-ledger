// Denver's downloads. Each year's CSV comes from the portal's Hub download API (which redirects to
// the file the feature service exports) and is streamed to data/raw/checkbooks/0820000/<year>/
// through cacheFile (sha256 in the manifest). The table's own count and sum of Amount come from a
// separate statistics query of the feature service, cached as JSON. Everything is read back from
// the cache, so --offline reproduces a run. The Hub's robots.txt asks for 60 seconds between
// requests, so a download that is not cached yet waits for that (../lib/hub.ts).
import { join } from "node:path";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { DEN, DEN_ACFR, DEN_TABLES, csvFileName, csvUrl, totalUrl } from "./config.ts";
import { readTableTotal, type TableTotal } from "../lib/arcgis.ts";
import { tryHubCsv } from "../lib/hub.ts";

export const yearDir = (fy: number) => `${DEN.rawDir}/${fy}/`;

export interface DenYearFiles {
  fiscalYear: number;
  csvPath: string;
  csvUrl: string;
  tableTotal: TableTotal;
  totalUrl: string;
}

export async function fetchDenYear(options: FetchContext, fy: number): Promise<DenYearFiles> {
  if (!DEN_TABLES[fy]) throw new Error(`No table for ${fy}`);
  const csvRel = `${yearDir(fy)}${csvFileName(fy)}`;
  if (!(await tryHubCsv(options, DEN, csvUrl(fy), csvRel, `Denver ${fy} Checkbook CSV`)))
    throw new Error(`${fy}: the Hub is still generating the CSV; run again later`);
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
export async function fetchAcfr(options: FetchContext): Promise<string> {
  await cacheFile(options, DEN_ACFR.url, acfrRelPath(), "City and County of Denver 2025 ACFR");
  return join(options.repoRoot, acfrRelPath());
}
