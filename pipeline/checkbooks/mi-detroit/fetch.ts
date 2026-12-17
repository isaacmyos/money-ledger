// Detroit's downloads, all cached under data/raw/checkbooks/2622000/ through cacheFile (sha256 in
// the manifest), so --offline reproduces a run:
// - the table's CSV export from the Hub's download API on hub.arcgis.com (the portal's own
//   download link redirects there). The Hub's robots.txt asks for 60 seconds between requests, so
//   every request to it (robots.txt included) waits for that, retries too;
// - the table's own count and sum of invoice_payment_dist_amount by fiscal_year, from a
//   statistics query of the feature service on services2.arcgis.com;
// - the item's metadata from ArcGIS Online (title, description, license, last edit).
import { join } from "node:path";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { DET, csvUrl, itemMetadataUrl, totalsUrl } from "./config.ts";
import { readTableTotals, type TableTotal } from "../lib/arcgis.ts";
import { tryHubCsv } from "../lib/hub.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";

export const csvRelPath = `${DET.rawDir}/${DET.csvFile}`;
export const totalsRelPath = `${DET.rawDir}/table-totals.json`;
export const itemRelPath = `${DET.rawDir}/item-metadata.json`;

const itemSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  modified: z.number(),
  licenseInfo: z.string().nullable(),
  description: z.string(),
});

export interface DetFiles {
  csvPath: string;
  /** The table's own count and sum by fiscal_year. */
  tableTotals: Map<number, TableTotal>;
  item: z.infer<typeof itemSchema>;
}

export async function fetchDetroit(options: FetchContext): Promise<DetFiles> {
  if (!(await tryHubCsv(options, DET, csvUrl, csvRelPath, "Detroit Open Checkbook Payments CSV")))
    throw new Error("The Hub is still generating the CSV; run again later");
  await cacheFile(options, totalsUrl, totalsRelPath, "Detroit Open Checkbook table totals");
  await cacheFile(options, itemMetadataUrl, itemRelPath, "Detroit Open Checkbook item metadata");
  const item = readJson(join(options.repoRoot, itemRelPath), itemSchema);
  if (item.id !== DET.item) throw new Error(`${itemRelPath}: not item ${DET.item}`);
  return {
    csvPath: join(options.repoRoot, csvRelPath),
    tableTotals: readTableTotals(join(options.repoRoot, totalsRelPath)),
    item,
  };
}
