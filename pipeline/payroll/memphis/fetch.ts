// Cache Memphis's payroll table (config.ts) under data/raw/payroll/memphis/: the item's metadata
// (snippet, description), its data dictionary (PDF), the table's fields and last edit, the row
// count, rows counted by division and by category (with their salaries summed), the counts of
// distinct names and of names on more than one row, and the rows counted by every column but the
// name, one division at a time. Two seconds between requests. No name is ever requested in an
// answer that returns rows: the name queries are counts, and an answer to them that carries
// anything but a count is deleted at once and stops the run.
import { readFileSync, rmSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { slugify } from "../lib/aggregate.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  countsByUrl,
  countUrl,
  groupsUrl,
  layerUrl,
  MEM,
  namesUrl,
  repeatedNamesUrl,
} from "./config.ts";

export type Cached = { path: string; entry: RawFileEntry };

export interface MemRaw {
  item: Cached;
  dictionary: Cached;
  layer: Cached;
  count: Cached;
  byDivision: Cached;
  byCategory: Cached;
  names: Cached;
  repeated: { all: Cached; regular: Cached; partTime: Cached; sameJob: Cached };
  /** One answer a division, every row of the table exactly once. */
  groups: { division: string; file: Cached }[];
}

interface ArcgisAnswer {
  error?: unknown;
  features?: { attributes: Record<string, unknown> }[];
  exceededTransferLimit?: boolean;
}

export function readAnswer(
  path: string,
): ArcgisAnswer & { features: { attributes: Record<string, unknown> }[] } {
  const d = JSON.parse(readFileSync(path, "utf8")) as ArcgisAnswer;
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  return d as ArcgisAnswer & { features: { attributes: Record<string, unknown> }[] };
}

/** The count a returnCountOnly query reports; anything else in the answer stops the run. */
export function readCount(path: string): number {
  const d = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (Object.keys(d).join() !== "count" || typeof d.count !== "number")
    throw new Error(`${path}: not a bare count`);
  return d.count;
}

/** Rows by one column, as the server counts them, with the annual salaries summed. */
export function readCountsBy(
  path: string,
  field: string,
): Map<string, { n: number; salaries: number }> {
  const out = new Map<string, { n: number; salaries: number }>();
  for (const f of readAnswer(path).features) {
    const a = f.attributes;
    const k = a[field];
    const n = a.n ?? a.N;
    const s = a.salaries ?? a.SALARIES ?? null;
    if (typeof k !== "string" || typeof n !== "number" || (s !== null && typeof s !== "number"))
      throw new Error(`${path}: bad count row`);
    out.set(k.trim(), { n, salaries: s ?? 0 });
  }
  return out;
}

/** Whether a grouped answer may have been cut short. */
export function cutShort(path: string): boolean {
  const d = readAnswer(path);
  return d.exceededTransferLimit === true || d.features.length >= MEM.maxRecords;
}

/** cachePayrollFile, tried again after a minute when the server answers with a gateway error. */
async function cache(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<Cached> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await cachePayrollFile(o, url, relPath, label);
    } catch (error) {
      const gateway = error instanceof Error && /^HTTP 50[234] /.test(error.message);
      if (!gateway || attempt === 3 || o.offline) throw error;
      o.log(`${(error as Error).message.slice(0, 12)}; trying again in a minute`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
}

/** A count of names: kept only if the answer is a bare count; otherwise deleted, and the run stops. */
async function cacheNameCount(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<Cached> {
  const c = await cache(o, url, relPath, label);
  try {
    readCount(c.path);
  } catch (error) {
    rmSync(c.path, { force: true });
    throw error;
  }
  return c;
}

const NAME = "COM Employee Titles and Salaries";

export async function fetchMemphis(o: PayrollFetchOptions): Promise<MemRaw> {
  const opts = { ...o, pauseMs: MEM.pauseMs };
  const R = MEM.rawDir;
  const item = await cache(
    opts,
    MEM.itemUrl,
    `${R}/item.json`,
    `${NAME}, ArcGIS item metadata (snippet, description, license)`,
  );
  const dictionary = await cache(
    opts,
    MEM.dictionaryUrl,
    `${R}/dictionary.pdf`,
    `${NAME}, data dictionary (PDF item linked from the description)`,
  );
  const layer = await cache(
    opts,
    layerUrl,
    `${R}/layer.json`,
    `${NAME}, the table's fields and last edit`,
  );
  const count = await cache(opts, countUrl, `${R}/count.json`, `${NAME}, row count`);
  const byDivision = await cache(
    opts,
    countsByUrl("Division_Name"),
    `${R}/by-division.json`,
    `${NAME}, rows by division with annual salaries summed, counted on the server (outStatistics)`,
  );
  const byCategory = await cache(
    opts,
    countsByUrl("Category"),
    `${R}/by-category.json`,
    `${NAME}, rows by category with annual salaries summed, counted on the server (outStatistics)`,
  );
  const names = await cacheNameCount(
    opts,
    namesUrl,
    `${R}/names-count.json`,
    `${NAME}, the number of distinct names (a count only; no name is returned)`,
  );
  const repeated = {
    all: await cacheNameCount(
      opts,
      repeatedNamesUrl(null),
      `${R}/repeated-names.json`,
      `${NAME}, the number of names on more than one row (a count only)`,
    ),
    regular: await cacheNameCount(
      opts,
      repeatedNamesUrl("Regular"),
      `${R}/repeated-names-regular.json`,
      `${NAME}, the number of names on more than one Regular row (a count only)`,
    ),
    partTime: await cacheNameCount(
      opts,
      repeatedNamesUrl("Part-Time"),
      `${R}/repeated-names-part-time.json`,
      `${NAME}, the number of names on more than one Part-Time row (a count only)`,
    ),
    sameJob: await cacheNameCount(
      opts,
      repeatedNamesUrl(null, "Division_Name,Job_Title"),
      `${R}/repeated-names-same-job.json`,
      `${NAME}, the number of names on more than one row in the same division and job title (a count only)`,
    ),
  };

  const groups: MemRaw["groups"] = [];
  for (const division of [...readCountsBy(byDivision.path, "Division_Name").keys()].sort()) {
    const file = await cache(
      opts,
      groupsUrl(division),
      `${R}/groups/${slugify(division)}.json`,
      `${NAME}, ${division} rows counted by division, title, category, salary and rate (outStatistics; no names)`,
    );
    if (cutShort(file.path)) throw new Error(`${division}: the answer may be cut short`);
    groups.push({ division, file });
  }
  return { item, dictionary, layer, count, byDivision, byCategory, names, repeated, groups };
}

// npx tsx pipeline/payroll/memphis/fetch.ts: download (or verify) every file, and record the
// manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(MEM.code);
  try {
    const raw = await fetchMemphis(o);
    console.log(`${raw.groups.length} answers`);
  } finally {
    writeManifest(o, MEM.code);
  }
}
