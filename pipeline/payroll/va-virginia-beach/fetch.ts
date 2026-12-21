// Cache Virginia Beach's payroll (config.ts) under data/raw/payroll/virginiabeach/: the item's
// metadata (description, data dictionary, use constraints), the layer's description (fields and
// last edit), the table's row count, the count of distinct position numbers, the rows counted by
// department on the server, and every 1,000-row page of the table without Position_ID. Two seconds
// between requests.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { type PayrollFetchOptions, cachePayrollFileWithRetry as cache } from "../lib/fetch.ts";
import { countUrl, departmentsUrl, layerUrl, positionsUrl, rowsUrl, VB } from "./config.ts";
import { arcgisCount, readArcgis } from "../../lib/arcgis.ts";
import { isMain } from "../../lib/cli.ts";

export interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface VbRaw {
  item: Cached;
  layer: Cached;
  count: Cached;
  positions: Cached;
  departments: Cached;
  pages: Cached[];
}

export const pagePath = (page: number) => `${VB.rawDir}/rows-${String(page).padStart(3, "0")}.json`;

/** The count a returnCountOnly query reports. */
export function readCount(path: string): number {
  return readArcgis(path, arcgisCount).count;
}

export async function fetchVirginiaBeach(o: PayrollFetchOptions): Promise<VbRaw> {
  const opts = { ...o, pauseMs: VB.pauseMs };
  const NAME = "Employee_Salaries";
  const item = await cache(
    opts,
    VB.itemUrl,
    `${VB.rawDir}/item.json`,
    `${NAME}, ArcGIS item metadata (description, data dictionary, use constraints)`,
  );
  const layer = await cache(
    opts,
    layerUrl,
    `${VB.rawDir}/layer.json`,
    `${NAME}, the table's fields and last edit`,
  );
  const count = await cache(opts, countUrl, `${VB.rawDir}/count.json`, `${NAME}, row count`);
  const positions = await cache(
    opts,
    positionsUrl,
    `${VB.rawDir}/positions.json`,
    `${NAME}, the number of distinct position numbers (a count only)`,
  );
  const departments = await cache(
    opts,
    departmentsUrl,
    `${VB.rawDir}/departments.json`,
    `${NAME}, rows by department, counted on the server (outStatistics)`,
  );
  const n = readCount(count.path);
  const pages: Cached[] = [];
  for (let p = 0; p * VB.pageSize < n; p++)
    pages.push(
      await cache(
        opts,
        rowsUrl(p),
        pagePath(p),
        `${NAME}, rows ${p * VB.pageSize + 1} to ${Math.min(n, (p + 1) * VB.pageSize)} in the table's order, without Position_ID`,
      ),
    );
  return { item, layer, count, positions, departments, pages };
}

// npx tsx pipeline/payroll/va-virginia-beach/fetch.ts: download (or verify) every file, and record the
// manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(VB);
  try {
    await fetchVirginiaBeach(o);
  } finally {
    writeManifest(o, VB);
  }
}
