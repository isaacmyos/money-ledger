// California's downloads. Open FI$Cal publishes every spending transaction as monthly CSV files of
// about 1.4 GB each (115 GB for FY2017 to FY2026), more than this workspace can keep. Each file is
// therefore streamed once: its bytes are hashed (sha256, recorded in the manifest as the source
// file's) and its lines are summed on the fly into a small "aggregate" CSV under
// data/raw/checkbooks/06/, with a sidecar JSON naming the source file, its sha256 and byte count,
// its line count and its total. The source file itself is never written to disk. Later runs (and
// --offline) read the aggregates; an aggregate is reused only while its sidecar matches the
// manifest. The small pointer files that list the downloads are cached whole with cacheFile.
//
// Run directly to fill the cache: npx tsx pipeline/checkbooks/ca/fetch.ts [--concurrency 4]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest, type RawFileEntry, upsertEntry } from "../../lib/manifest.ts";
import { robotsFetch } from "../../lib/fetch/robots.ts";
import { requestHeaders } from "../../lib/useragent.ts";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { checkbookManifestPath, REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { CA, fileYear } from "./config.ts";
import { fastCsvRows } from "./fast-csv.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { parseCents } from "../../lib/money.ts";
import { entryOf, itemAt } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";
import { yearRange } from "../lib/place-runner.ts";

export type FileKind = "spending" | "vendor" | "dept";

/**
 * The columns each kind of aggregate is summed by. Names are the spending files' header names
 * without the "_1" / "_0" suffixes some of them carry (the vendor files have none).
 */
export const AGGREGATE_KEYS: Readonly<Record<FileKind, readonly string[]>> = {
  spending: [
    "fiscal_year_begin",
    "accounting_period",
    "accounting_month", // YYYY-MM of accounting_date
    "business_unit",
    "department_name",
    "agency_name",
    "account",
    "account_type",
    "account_category",
    "account_sub_category",
    "account_description",
    "fund_group",
    "budget_reference_category",
    "program_description",
  ],
  vendor: [
    "fiscal_year_begin",
    "accounting_period",
    "business_unit",
    "department_name",
    "VENDOR_NAME",
    "account_category",
    "budget_reference_category",
  ],
  dept: ["fiscal_year_begin", "accounting_period", "business_unit"],
};

/** Bump when the aggregation changes, so cached aggregates are rebuilt. */
export const AGGREGATE_VERSION = 1;

export const sidecarSchema = z.object({
  version: z.number(),
  kind: z.enum(["spending", "vendor", "dept"]),
  url: z.string(),
  file: z.string(),
  sha256: z.string(),
  bytes: z.number(),
  /** Data lines in the source file (the header excluded). */
  lines: z.number(),
  /** Sum of monetary_amount over every line, in cents, summed apart from the grouping. */
  cents: z.number(),
  /** Groups in the aggregate file. */
  groups: z.number(),
  retrieved: z.string(),
});
export type Sidecar = z.infer<typeof sidecarSchema>;

export interface PointerRow {
  fileName: string;
  uploadDate: string;
  fileSize: string;
  url: string;
}

const RETRIES = 3;

export const pointerPath = (kind: FileKind) =>
  `${CA.rawDir}/pointers/${kind === "dept" ? "department" : kind}-pointer.csv`;

/** The pointer file for a kind of download: every file's name, upload date, size and URL. */
export async function readPointer(options: FetchContext, kind: FileKind): Promise<PointerRow[]> {
  const label = `Open FI$Cal list of ${kind} files (${CA.pointerPages[kind]})`;
  const entry = await cacheFile(options, CA.pointers[kind], pointerPath(kind), label);
  const rows: PointerRow[] = [];
  for await (const r of csvFileRecords(join(REPO_ROOT, entry.path)))
    rows.push({
      fileName: r.FileName ?? "",
      uploadDate: r.UploadDate ?? "",
      fileSize: r.FileSize ?? "",
      url: r.Download ?? "",
    });
  return rows;
}

/** "Spending_FY24P06.csv" → "fy2025/Spending_FY24P06" (fiscal year 2025, period 6). */
export function aggregatePath(kind: FileKind, fileName: string): string {
  const m = /_FY(\d{2})(?:P\d{2})?\.csv$/i.exec(fileName);
  if (!m) throw new Error(`Unexpected Open FI$Cal file name ${fileName}`);
  const fy = 2000 + Number(m[1]) + 1;
  return `${CA.rawDir}/${kind}/fy${fy}/${fileName.replace(/\.csv$/i, "")}.agg.csv`;
}
export const sidecarPath = (aggPath: string) => aggPath.replace(/\.agg\.csv$/, ".agg.json");

/** The monthly files of one kind for fiscal year `fy`, P01 to P12, from the pointer list. */
export function monthlyFiles(
  pointer: readonly PointerRow[],
  kind: "spending" | "vendor",
  fy: number,
) {
  const prefix = kind === "spending" ? "Spending" : "Vendor";
  const files = pointer
    .filter((p) => new RegExp(`^${prefix}_FY${fileYear(fy)}P\\d{2}\\.csv$`).test(p.fileName))
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
  return files;
}

/** The department files of fiscal year `fy`. */
export function deptFiles(pointer: readonly PointerRow[], fy: number) {
  return pointer
    .filter((p) => p.fileName.endsWith(`_FY${fileYear(fy)}.csv`))
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** The value of `key` in a row, given the header's column positions. */
function keyGetters(kind: FileKind, header: readonly string[]): ((row: string[]) => string)[] {
  const index = new Map<string, number>();
  header.forEach((h, i) => index.set(h.trim().replace(/_[01]$/, ""), i));
  return AGGREGATE_KEYS[kind].map((k) => {
    if (k === "accounting_month") {
      const i = index.get("accounting_date");
      if (i === undefined) throw new Error(`${kind}: no accounting_date column`);
      return (row) => (row[i] ?? "").slice(0, 7);
    }
    const i = index.get(k);
    if (i === undefined) throw new Error(`${kind}: no ${k} column in ${header.join(",")}`);
    return (row) => (row[i] ?? "").trim();
  });
}

/** Stream one source file from `url`, hashing and summing it; return the aggregate's text. */
async function streamAggregate(
  kind: FileKind,
  url: string,
): Promise<{ text: string; sidecar: Omit<Sidecar, "retrieved" | "file" | "url"> }> {
  const hash = createHash("sha256");
  let bytes = 0;
  // Long transfers are sometimes cut off; the download then resumes where it stopped (an HTTP
  // range request, refused by the server if the file changed meanwhile), so the hash and the
  // sums carry on over the same bytes in order.
  let size: number | null = null;
  let etag: string | null = null;
  const open = async (from: number) => {
    const headers: Record<string, string> = { accept: "text/csv, */*;q=0.5" };
    if (from > 0) headers.range = `bytes=${from}-`;
    if (from > 0 && etag) headers["if-match"] = etag;
    const response = await robotsFetch(url, {
      headers: requestHeaders(headers),
      signal: AbortSignal.timeout(3_600_000),
    });
    const expected = from > 0 ? 206 : 200;
    if (response.status !== expected || !response.body)
      throw new Error(`HTTP ${response.status} for ${url} (from byte ${from})`);
    if (from > 0 && !response.headers.get("content-range")?.startsWith(`bytes ${from}-`))
      throw new Error(`${url}: the server did not resume at byte ${from}`);
    if (from === 0) {
      const length = response.headers.get("content-length");
      size = length === null ? null : Number(length);
      etag = response.headers.get("etag");
    }
    return Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>);
  };
  async function* tapped(): AsyncGenerator<Uint8Array> {
    let body = await open(0);
    let resumes = 0;
    for (;;) {
      try {
        for await (const chunk of body) {
          const b = chunk as Buffer;
          hash.update(b);
          bytes += b.length;
          yield b;
        }
        if (size !== null && bytes !== size)
          throw new Error(`${url}: ended at byte ${bytes} of ${size}`);
        return;
      } catch (error) {
        resumes += 1;
        if (resumes > 30) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2000 * Math.min(resumes, 10)));
        body = await open(bytes);
      }
    }
  }
  const groups = new Map<string, { cents: number; lines: number }>();
  let getters: ((row: string[]) => string)[] | null = null;
  let amountIndex = -1;
  let width = 0;
  let lines = 0;
  let cents = 0;
  for await (const row of fastCsvRows(tapped())) {
    if (getters === null) {
      getters = keyGetters(kind, row);
      amountIndex = row.findIndex((h) => h.trim() === "monetary_amount");
      if (amountIndex < 0) throw new Error(`${url}: no monetary_amount column`);
      width = row.length;
      continue;
    }
    if (row.length !== width)
      throw new Error(`${url}: line ${lines + 2} has ${row.length} fields, not ${width}`);
    const amount = parseCents(itemAt(row, amountIndex));
    lines += 1;
    cents += amount;
    let key = "";
    for (let i = 0; i < getters.length; i++) key += (i === 0 ? "" : "\t") + itemAt(getters, i)(row);
    const g = groups.get(key);
    if (g) {
      g.cents += amount;
      g.lines += 1;
    } else groups.set(key, { cents: amount, lines: 1 });
  }
  if (getters === null) throw new Error(`${url}: empty file`);
  const keys = [...groups.keys()].sort();
  const out = [[...AGGREGATE_KEYS[kind], "cents", "lines"].join(",")];
  let groupCents = 0;
  for (const k of keys) {
    const g = entryOf(groups, k);
    groupCents += g.cents;
    out.push([...k.split("\t").map(csvField), String(g.cents), String(g.lines)].join(","));
  }
  if (groupCents !== cents)
    throw new Error(`${url}: groups sum to ${groupCents}, lines to ${cents}`);
  return {
    text: `${out.join("\n")}\n`,
    sidecar: {
      version: AGGREGATE_VERSION,
      kind,
      sha256: hash.digest("hex"),
      bytes,
      lines,
      cents,
      groups: keys.length,
    },
  };
}

function readSidecar(path: string): Sidecar | null {
  const abs = join(REPO_ROOT, path);
  return existsSync(abs) ? readJson(abs, sidecarSchema) : null;
}

/**
 * Make sure the aggregate of one source file is cached, and return its manifest entry. The entry
 * records the source file's URL, sha256 and size; its path is the aggregate's (the source is not
 * kept). Offline, a missing or mismatched aggregate is an error.
 */
export async function ensureAggregate(
  options: FetchContext,
  kind: FileKind,
  file: PointerRow,
): Promise<RawFileEntry> {
  const path = aggregatePath(kind, file.fileName);
  const entries = options.manifest.entries;
  const known = entries.find((e) => e.url === file.url);
  const side = readSidecar(sidecarPath(path));
  const label = `Open FI$Cal ${file.fileName} (${file.fileSize}, uploaded ${file.uploadDate}); not kept: summed while streaming into the aggregate at this path`;
  if (
    known &&
    side &&
    side.version === AGGREGATE_VERSION &&
    side.sha256 === known.sha256 &&
    existsSync(join(REPO_ROOT, path))
  ) {
    const entry = { ...known, label, path };
    entries.splice(entries.indexOf(known), 1, entry);
    return entry;
  }
  if (options.offline) throw new Error(`Offline and no verified aggregate of ${file.url}`);
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const started = Date.now();
      const { text, sidecar } = await streamAggregate(kind, file.url);
      const abs = join(REPO_ROOT, path);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(`${abs}.partial`, text);
      renameSync(`${abs}.partial`, abs);
      const retrieved = known?.sha256 === sidecar.sha256 ? known.retrieved : options.today;
      const full: Sidecar = { ...sidecar, url: file.url, file: file.fileName, retrieved };
      writeFileSync(join(REPO_ROOT, sidecarPath(path)), `${JSON.stringify(full, null, 2)}\n`);
      const entry: RawFileEntry = {
        url: file.url,
        label,
        path,
        retrieved,
        sha256: sidecar.sha256,
        bytes: sidecar.bytes,
      };
      upsertEntry(options.manifest, entry);
      options.log?.(
        `${file.fileName}: ${(sidecar.bytes / 1e6).toFixed(0)} MB, ${sidecar.lines} lines, ${sidecar.groups} groups, ${Math.round((Date.now() - started) / 1000)} s`,
      );
      return entry;
    } catch (error) {
      lastError = error;
      options.log?.(`${file.fileName}: attempt ${attempt} failed: ${String(error)}`);
      await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
    }
  }
  throw lastError;
}

/** Run `tasks` with at most `limit` at a time. */
async function pool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results = new Array<T>(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await itemAt(tasks, i)();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

export interface CaFiles {
  spending: Map<number, RawFileEntry[]>;
  vendor: Map<number, RawFileEntry[]>;
  dept: Map<number, RawFileEntry[]>;
}

/** Every aggregate the run needs, fetched (or reused) `concurrency` files at a time. */
export async function ensureAllAggregates(
  options: FetchContext,
  concurrency: number,
  saveManifest: () => Promise<void> = () => Promise.resolve(),
): Promise<CaFiles> {
  const pointers = {
    spending: await readPointer(options, "spending"),
    vendor: await readPointer(options, "vendor"),
    dept: await readPointer(options, "dept"),
  };
  const out: CaFiles = { spending: new Map(), vendor: new Map(), dept: new Map() };
  const tasks: (() => Promise<void>)[] = [];
  const add = (kind: FileKind, fy: number, files: PointerRow[]) => {
    const list: RawFileEntry[] = [];
    out[kind].set(fy, list);
    files.forEach((f, i) =>
      tasks.push(async () => {
        list[i] = await ensureAggregate(options, kind, f);
        await saveManifest();
      }),
    );
  };
  for (const fy of yearRange(CA.firstFileYear, CA.lastYear)) {
    const spending = monthlyFiles(pointers.spending, "spending", fy);
    const vendor = monthlyFiles(pointers.vendor, "vendor", fy);
    if (spending.length !== 12 || vendor.length !== 12)
      throw new Error(`FY${fy}: ${spending.length} spending and ${vendor.length} vendor files`);
    add("spending", fy, spending);
    add("vendor", fy, vendor);
  }
  for (const fy of CA.deptTotalYears) add("dept", fy, deptFiles(pointers.dept, fy));
  await pool(tasks, concurrency);
  return out;
}

async function main(): Promise<void> {
  const options = runOptions(CA);
  const i = process.argv.indexOf("--concurrency");
  const concurrency = i > 0 ? Number(process.argv[i + 1]) : 4;
  const manifestFile = checkbookManifestPath(CA);
  let saving = Promise.resolve();
  const save = () => {
    saving = saving.then(async () => {
      await writeJsonIfChanged(manifestFile, sortedManifest(options.manifest));
    });
    return saving;
  };
  await ensureAllAggregates(options, concurrency, save);
  await save();
  console.log(`${options.manifest.entries.length} files in the manifest`);
}

if (isMain(import.meta)) await main();
