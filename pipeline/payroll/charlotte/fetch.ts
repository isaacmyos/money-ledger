// Cache Charlotte's salary table (config.ts) under data/raw/payroll/charlotte/: the item's metadata
// (description, license), the service's item information (its credit), the table's fields, the
// rows counted by year and quarter and by year, quarter and department, the full-time regular rows
// under each minimum-pay level, each read year's count of different names (a number), and each
// read year's fourth-quarter rows counted by every column but the name, one department at a time.
// An answer that may be cut short (as many groups as the layer's maxRecordCount, or
// exceededTransferLimit) is asked again in two halves of its span of annual rates, until every
// answer is whole. Two seconds between requests; an answer that is the server's "Error performing
// query operation" is dropped and asked again after twenty seconds.
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { slugify } from "../lib/aggregate.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  ALL_RATES,
  byQuarterUrl,
  byUnitUrl,
  CLT,
  CLT_MINIMUM_PAY,
  CLT_YEARS,
  groupsUrl,
  layerUrl,
  namesCountUrl,
  underUrl,
  type Span,
} from "./config.ts";
import { arcgisAnswer, type ArcgisAnswer } from "../../lib/arcgis.ts";
import { readJson } from "../../lib/read-json.ts";

export type Cached = { path: string; entry: RawFileEntry };

export interface CltRaw {
  item: Cached;
  serviceInfo: Cached;
  layer: Cached;
  byQuarter: Cached;
  byUnit: Cached;
  under: { rate: number; file: Cached }[];
  names: Map<number, Cached>;
  /** The whole answers, every row of each read year's snapshot exactly once. */
  groups: { year: number; unit: string; span: Span | null; file: Cached }[];
  /** Answers that were split because they may have been cut short. */
  splits: number;
}

type Attrs = Record<string, unknown>;

/** Any answer, error or not: the error member is checked where it is read. */
const readAnswerFile = (path: string): ArcgisAnswer => readJson(path, arcgisAnswer);

export function readAnswer(path: string): { fields: string[]; features: Attrs[]; cut: boolean } {
  const d = readAnswerFile(path);
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  return {
    fields: (d.fields ?? []).map((f) => f.name),
    features: d.features.map((f) => f.attributes),
    cut: d.exceededTransferLimit === true || d.features.length >= CLT.maxRecords,
  };
}

/** The count a returnCountOnly query reports. */
export function readCount(path: string): number {
  const d = readAnswerFile(path);
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (typeof d.count !== "number") throw new Error(`${path}: no count`);
  return d.count;
}

/** Counts keyed by the given fields joined with "|". */
export function readCounts(path: string, keys: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of readAnswer(path).features) {
    const n = a.n ?? a.N;
    if (typeof n !== "number") throw new Error(`${path}: bad count row`);
    out.set(keys.map((k) => String(a[k] ?? "")).join("|"), n);
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * cachePayrollFile, asked again when the server answers with a gateway error or with its own
 * query error (which comes as HTTP 200): the bad answer is dropped from the cache and the manifest.
 */
async function cache(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
  json = true,
): Promise<Cached> {
  for (let attempt = 1; ; attempt++) {
    let got: Cached | null = null;
    let problem = "";
    try {
      got = await cachePayrollFile(o, url, relPath, label);
      if (json && readAnswerFile(got.path).error !== undefined)
        problem = `server error ${JSON.stringify(readAnswerFile(got.path).error).slice(0, 80)}`;
    } catch (error) {
      const gateway = error instanceof Error && /^HTTP 50[234] /.test(error.message);
      if (!gateway || o.offline) throw error;
      problem = (error as Error).message.slice(0, 12);
    }
    if (problem === "" && got !== null) return got;
    if (o.offline || attempt === 6) throw new Error(`${url}: ${problem}`);
    const i = o.manifest.entries.findIndex((e) => e.url === url);
    if (i >= 0) o.manifest.entries.splice(i, 1);
    const abs = join(o.repoRoot, relPath);
    if (existsSync(abs)) unlinkSync(abs);
    o.log(`${problem}; asking again in twenty seconds`);
    await sleep(20_000);
  }
}

const NAME = "City of Charlotte Salary Data";
const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const spanWords = (s: Span) =>
  `with an annual rate from ${money(Math.max(0, s.from))} up to ${money(s.to)}`;

export async function fetchCharlotte(o: PayrollFetchOptions): Promise<CltRaw> {
  const opts = { ...o, pauseMs: CLT.pauseMs };
  const R = CLT.rawDir;
  const item = await cache(
    opts,
    CLT.itemUrl,
    `${R}/item.json`,
    `City of Charlotte Employee Salaries, ArcGIS item metadata (description, license)`,
  );
  const serviceInfo = await cache(
    opts,
    CLT.serviceInfoUrl,
    `${R}/service-info.json`,
    `${NAME}, the map service's item information (its credit)`,
  );
  const layer = await cache(opts, layerUrl, `${R}/layer.json`, `${NAME}, the table's fields`);
  const byQuarter = await cache(
    opts,
    byQuarterUrl,
    `${R}/by-quarter.json`,
    `${NAME}, rows by year and quarter, counted on the server (outStatistics)`,
  );
  const byUnit = await cache(
    opts,
    byUnitUrl,
    `${R}/by-unit.json`,
    `${NAME}, rows by year, quarter and department, counted on the server (outStatistics)`,
  );
  const under: CltRaw["under"] = [];
  for (const m of CLT_MINIMUM_PAY)
    under.push({
      rate: m.rate,
      file: await cache(
        opts,
        underUrl(m.rate),
        `${R}/under-${m.rate}.json`,
        `${NAME}, full-time regular rows with an annual rate under ${money(m.rate)}, by year and quarter from 2024 (outStatistics)`,
      ),
    });
  const names = new Map<number, Cached>();
  for (const year of CLT_YEARS)
    names.set(
      year,
      await cache(
        opts,
        namesCountUrl(year),
        `${R}/names-${year}.json`,
        `${NAME}, how many different names the ${year} fourth-quarter snapshot holds (returnCountOnly: a number, no name)`,
      ),
    );

  const counts = readCounts(byUnit.path, ["Year", "Quarter", "Unit"]);
  const groups: CltRaw["groups"] = [];
  let splits = 0;
  for (const year of CLT_YEARS) {
    const units = [...counts.keys()]
      .map((k) => k.split("|"))
      .filter(([y, q]) => Number(y) === year && Number(q) === CLT.quarter)
      .map(([, , u]) => u!)
      .sort();
    if (units.length === 0) throw new Error(`No fourth-quarter snapshot for ${year}`);
    for (const unit of units) {
      const slug = slugify(unit);
      const ask = async (span: Span | null): Promise<void> => {
        const file = await cache(
          opts,
          groupsUrl(year, unit, span),
          `${R}/groups/${year}/${slug}${span === null ? "" : `-${span.from}-${span.to}`}.json`,
          `${NAME}, ${year} fourth quarter, ${unit} rows${span === null ? "" : ` ${spanWords(span)}`} counted by every column but the name (outStatistics)`,
        );
        if (!readAnswer(file.path).cut) {
          groups.push({ year, unit, span, file });
          return;
        }
        const s = span ?? ALL_RATES;
        const mid = Math.floor((s.from + s.to) / 2);
        if (mid <= s.from) throw new Error(`${year} ${unit}: a single rate's answer is cut short`);
        splits++;
        await ask({ from: s.from, to: mid });
        await ask({ from: mid, to: s.to });
      };
      await ask(null);
    }
  }
  return { item, serviceInfo, layer, byQuarter, byUnit, under, names, groups, splits };
}

// npx tsx pipeline/payroll/charlotte/fetch.ts: download (or verify) every file, and record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(CLT.code);
  try {
    const raw = await fetchCharlotte(o);
    console.log(`${raw.groups.length} answers, ${raw.splits} split`);
  } finally {
    writeManifest(o, CLT.code);
  }
}
