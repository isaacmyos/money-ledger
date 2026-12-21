// Cache the District's payroll table (config.ts) under data/raw/payroll/dc/: the item's metadata
// (description, license), the table's fields, DCHR's page and search tool (how often the data are
// updated, and when they last were), the District's agency list, the row count, rows counted by
// agency and by appointment, and the rows counted by every column but the names, one agency at a
// time. An answer that may be cut short (as many groups as the service's maxRecordCount, or
// exceededTransferLimit) is asked again in two halves of its span of hire dates, until every
// answer is whole. Two seconds between requests.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { type PayrollFetchOptions, cachePayrollFileWithRetry as cache } from "../lib/fetch.ts";
import { slugify } from "../lib/aggregate.ts";
import {
  agencyTableUrl,
  ALL_DATES,
  countsByUrl,
  countUrl,
  DC,
  groupsUrl,
  layerUrl,
  type Span,
} from "./config.ts";
import { arcgisCount, arcgisRowsAnswer, readArcgis } from "../../lib/arcgis.ts";
import { isMain } from "../../lib/cli.ts";

export interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface DcRaw {
  item: Cached;
  layer: Cached;
  dchrPage: Cached;
  dchrTool: Cached;
  agencyTable: Cached;
  count: Cached;
  byAgency: Cached;
  byAppointment: Cached;
  /** The whole answers, every row of the table exactly once. */
  groups: { agency: string; span: Span | null; file: Cached }[];
  /** Answers that were split because they may have been cut short. */
  splits: number;
}

/** An answer with its rows; an error answer, or one without rows, stops the run. */
export const readAnswer = (path: string) => readArcgis(path, arcgisRowsAnswer);

/** The count a returnCountOnly query reports. */
export function readCount(path: string): number {
  return readArcgis(path, arcgisCount).count;
}

/** Rows by one column, as the server counts them. The service writes the count as N. */
export function readCountsBy(path: string, field: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const f of readAnswer(path).features) {
    const k = f.attributes[field];
    const n = f.attributes.N ?? f.attributes.n;
    if (typeof k !== "string" || typeof n !== "number") throw new Error(`${path}: bad count row`);
    out.set(k, n);
  }
  return out;
}

/** Whether a grouped answer may have been cut short. */
export function cutShort(path: string): boolean {
  const d = readAnswer(path);
  return d.exceededTransferLimit === true || d.features.length >= DC.maxRecords;
}

const DAY = 86_400_000;
/** The day halfway through a span. */
export function midpoint(s: Span): string {
  const a = Date.parse(`${s.from}T00:00:00Z`);
  const b = Date.parse(`${s.to}T00:00:00Z`);
  const mid = a + Math.floor((b - a) / DAY / 2) * DAY;
  return new Date(mid).toISOString().slice(0, 10);
}

const NAME = "DC Public Employee Salary";
const spanWords = (s: Span) => `hired from ${s.from} up to ${s.to}`;

export async function fetchDc(o: PayrollFetchOptions): Promise<DcRaw> {
  const opts = { ...o, pauseMs: DC.pauseMs };
  const R = DC.rawDir;
  const item = await cache(
    opts,
    DC.itemUrl,
    `${R}/item.json`,
    `${NAME}, ArcGIS item metadata (description, license)`,
  );
  const layer = await cache(opts, layerUrl, `${R}/layer.json`, `${NAME}, the table's fields`);
  const dchrPage = await cache(
    opts,
    DC.dchrPage,
    `${R}/dchr-page.html`,
    "DCHR, Public Employee Salary Information (how often the data are updated)",
  );
  const dchrTool = await cache(
    opts,
    DC.dchrTool,
    `${R}/dchr-tool.html`,
    "DCHR, Public Body Information Search Tool page (its last update; the page only, no search)",
  );
  const agencyTable = await cache(
    opts,
    agencyTableUrl,
    `${R}/agency-table.json`,
    "District Government Agencies (acronyms, names and budget codes)",
  );
  const count = await cache(opts, countUrl, `${R}/count.json`, `${NAME}, row count`);
  const byAgency = await cache(
    opts,
    countsByUrl("DESCRSHORT"),
    `${R}/by-agency.json`,
    `${NAME}, rows by agency, counted on the server (outStatistics)`,
  );
  const byAppointment = await cache(
    opts,
    countsByUrl("GVT_TYPE_OF_APPT"),
    `${R}/by-appointment.json`,
    `${NAME}, rows by type of appointment, counted on the server (outStatistics)`,
  );

  const groups: DcRaw["groups"] = [];
  let splits = 0;
  const agencies = [...readCountsBy(byAgency.path, "DESCRSHORT").keys()].sort();
  for (const agency of agencies) {
    const slug = slugify(agency);
    const ask = async (span: Span | null): Promise<void> => {
      const file = await cache(
        opts,
        groupsUrl(agency, span),
        `${R}/groups/${slug}${span === null ? "" : `-${span.from}-${span.to}`}.json`,
        `${NAME}, ${agency} rows${span === null ? "" : ` ${spanWords(span)}`} counted by every column but the names (outStatistics)`,
      );
      if (!cutShort(file.path)) {
        groups.push({ agency, span, file });
        return;
      }
      const s = span ?? ALL_DATES;
      const mid = midpoint(s);
      if (mid === s.from) throw new Error(`${agency}: a single day's answer is cut short`);
      splits++;
      await ask({ from: s.from, to: mid });
      await ask({ from: mid, to: s.to });
    };
    await ask(null);
  }
  return {
    item,
    layer,
    dchrPage,
    dchrTool,
    agencyTable,
    count,
    byAgency,
    byAppointment,
    groups,
    splits,
  };
}

// npx tsx pipeline/payroll/dc/fetch.ts: download (or verify) every file, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(DC);
  try {
    const raw = await fetchDc(o);
    console.log(`${raw.groups.length} answers, ${raw.splits} split`);
  } finally {
    writeManifest(o, DC);
  }
}
