// Arizona's downloads. The Fiscal Year Downloads dataset lists one to three files per fiscal year:
// ZIP archives of one CSV each (7 GB of CSV for FY2017 alone) or, for FY2024 and FY2026, plain CSV
// files of 3 to 7 GB. That is more than this workspace can keep, so each file is read once and
// summed while it streams, into three small "aggregate" CSVs under data/raw/checkbooks/04/ (by
// ledger line, by payee and by accounting period), with a sidecar JSON naming the source file, its
// sha256 and size as downloaded, its line counts and its totals. A ZIP is downloaded to a temporary
// file (unzip needs the archive's directory, which is at its end), read with `unzip -p` (which
// checks the CRC) and deleted; a CSV is never written to disk. Later runs (and --offline) read the
// aggregates; an aggregate is reused only while its sha256 matches its sidecar.
//
// Downloads use curl with the project's User-Agent. Run directly to fill the cache, in one or more
// processes (each uses one core): npx tsx pipeline/checkbooks/az/fetch.ts [--only FY2018] [--keep]
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { type RawFileEntry, upsertEntry } from "../../lib/manifest.ts";
import { assertRobotsAllowed } from "../../lib/fetch/robots.ts";
import { userAgent } from "../../lib/useragent.ts";
import { REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type FetchContext, hashFile } from "../../lib/fetch/index.ts";
import { AZ, COLUMNS, EXPENDITURE_TYPE } from "./config.ts";
import { azCsvRows, type RowStats } from "./csv.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, entryOf, firstOf, itemAt, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

/** Bump when the aggregation changes, so cached aggregates are rebuilt. */
export const AGGREGATE_VERSION = 1;

/** Columns of each aggregate, before "cents" and "lines". Expenditure lines only. */
export const LEDGER_KEYS = [
  "fiscal_year",
  "fiscal_period",
  "department_code",
  "agency",
  "category_level_1_code",
  "category_level_1_name",
  "category_level_2_code",
  "category_level_2_name",
  "category_level_3_code",
  "category_level_3_name",
  "payment_method",
] as const;
export const PAYEE_KEYS = ["fiscal_year", "payee"] as const;
export const PERIOD_KEYS = ["fiscal_year", "fiscal_period", "posting_month"] as const;

export interface AzFile {
  /** The resource's name in the dataset ("State_of_Arizona_FY22_000.zip"). */
  name: string;
  url: string;
  /** Size the dataset lists, in bytes. */
  listedBytes: number | null;
  fiscalYear: number;
  /** Part number within the year (0 when the year has one file). */
  part: number;
  kind: "zip" | "csv";
  /** Short id used in paths: "fy2022-000". */
  id: string;
}

const totals = z.object({ lines: z.number(), cents: z.number() });
export type Totals = z.infer<typeof totals>;
const aggregate = z.object({ path: z.string(), sha256: z.string(), groups: z.number() });

const sidecarSchema = z.object({
  version: z.number(),
  name: z.string(),
  url: z.string(),
  kind: z.enum(["zip", "csv"]),
  /** sha256 and size of the file as downloaded (the ZIP, or the CSV). */
  sha256: z.string(),
  bytes: z.number(),
  /** For a ZIP: its one entry and the entry's size. */
  zipEntry: z.object({ name: z.string(), bytes: z.number() }).nullable(),
  /** Bytes of CSV text read. */
  csvBytes: z.number(),
  header: z.array(z.string()),
  /** Columns this file does not have (FY2020 has no codes or periods); left empty. */
  missingColumns: z.array(z.string()),
  /** Lines whose text fields escape quotes with a backslash (read as quotes; see csv.ts). */
  backslashLines: z.number(),
  /** Lines with a bare quote inside a quoted field (read as text; see csv.ts). */
  bareQuoteLines: z.number(),
  /** Copies of the header line found part-way through the file (skipped). */
  repeatedHeaders: z.number(),
  /** Data lines (header excluded) and amounts by transaction_type, summed apart from the grouping. */
  byType: z.record(z.string(), totals),
  /** Expenditure lines by the fiscal_year column. */
  expenditureByYear: z.record(z.string(), totals),
  recordNumbers: z.object({ min: z.string(), max: z.string() }),
  /** Expenditure lines whose amount carries digits below a cent (rounded half away from zero). */
  subCentLines: z.number(),
  aggregates: z.object({ ledger: aggregate, payees: aggregate, periods: aggregate }),
  retrieved: z.string(),
  seconds: z.number(),
});
export type Sidecar = z.infer<typeof sidecarSchema>;

const ckanPath = `${AZ.rawDir}/ckan/package_show-fiscal-year-downloads.json`;

const ckanResource = z.object({ name: z.string(), url: z.string(), size: z.number().nullable() });

/** "State of Arizona FY2017.zip" → 2017, part 0; "State_of_Arizona_FY22_001.zip" → 2022, part 1. */
export function parseResourceName(name: string): { fiscalYear: number; part: number } {
  const m = /FY(\d{4}|\d{2})(?:_(\d{3}))?/i.exec(name);
  if (!m) throw new Error(`Unexpected resource name ${name}`);
  const year = capture(m, 1).length === 2 ? 2000 + Number(m[1]) : Number(m[1]);
  return { fiscalYear: year, part: m[2] ? Number(m[2]) : 0 };
}

/** The dataset's files, from its cached CKAN record. */
export async function listFiles(options: FetchContext): Promise<AzFile[]> {
  const entry = await cacheFile(
    options,
    AZ.packageApi,
    ckanPath,
    "CKAN package_show record of the Fiscal Year Downloads dataset (its list of files)",
  );
  const json = readJson(
    join(REPO_ROOT, entry.path),
    z.object({ result: z.object({ resources: z.array(ckanResource) }) }),
  );
  return json.result.resources
    .map((r) => {
      const { fiscalYear, part } = parseResourceName(r.name);
      const kind: AzFile["kind"] = /\.zip$/i.test(new URL(r.url).pathname) ? "zip" : "csv";
      return {
        name: r.name,
        url: r.url,
        listedBytes: r.size,
        fiscalYear,
        part,
        kind,
        id: `fy${fiscalYear}-${String(part).padStart(3, "0")}`,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

export const sidecarPath = (f: Pick<AzFile, "fiscalYear" | "id">) =>
  `${AZ.rawDir}/fy${f.fiscalYear}/${f.id}.json`;
const aggregatePath = (f: AzFile, what: string) =>
  `${AZ.rawDir}/fy${f.fiscalYear}/${f.id}.${what}.csv`;

export function readSidecar(f: Pick<AzFile, "fiscalYear" | "id">): Sidecar | null {
  const abs = join(REPO_ROOT, sidecarPath(f));
  return existsSync(abs) ? readJson(abs, sidecarSchema) : null;
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Columns some years' files lack: FY2020 has no codes, department codes or fiscal periods. */
const OPTIONAL_COLUMNS = new Set<string>([
  COLUMNS.period,
  COLUMNS.agencyCode,
  COLUMNS.cat1Code,
  COLUMNS.cat2Code,
  COLUMNS.cat3Code,
]);

/** The FY2018 file names its columns differently ("ORGANIZATION 1 NAME", "FISCAL MONTH"). */
const HEADER_ALIASES: Readonly<Record<string, string>> = {
  organization_1_name: COLUMNS.agency,
  category_1_name: COLUMNS.cat1,
  category_2_name: COLUMNS.cat2,
  category_3_name: COLUMNS.cat3,
  fiscal_month: COLUMNS.period,
};

/** A header cell as a column name: lowercased, punctuation and spaces as "_" (the FY2018 file
 *  writes `"Record_number", "FISCAL YEAR"`, with a space before each quoted name). */
export function headerName(cell: string): string {
  const name = cell
    .replace(/"/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return HEADER_ALIASES[name] ?? name;
}

/** "NULL" is how the FY2022 and later files write an empty value. */
const clean = (v: string | undefined) => {
  const t = (v ?? "").trim();
  return t === "NULL" ? "" : t;
};

/** "2026.0000" → "2026"; "10.0000" → "10". Throws on anything but a whole number. */
export function wholeNumber(text: string): string {
  const m = /^(\d+)(?:\.0*)?$/.exec(text.trim());
  if (!m) throw new Error(`Not a whole number: "${text}"`);
  return String(Number(m[1]));
}

function hasSubCent(amount: string): boolean {
  const dot = amount.indexOf(".");
  if (dot < 0) return false;
  for (let i = dot + 3; i < amount.length; i++) if (amount[i] !== "0") return true;
  return false;
}

const numericLess = (a: string, b: string) => (a.length !== b.length ? a.length < b.length : a < b);

type Groups = Map<string, Totals>;
const add = (m: Groups, key: string, cents: number) => {
  const g = m.get(key);
  if (g) {
    g.cents += cents;
    g.lines += 1;
  } else m.set(key, { cents, lines: 1 });
};

/** Sum the CSV rows of `chunks` into the three aggregates. */
export async function aggregateRows(chunks: AsyncIterable<Uint8Array | string>, label: string) {
  const ledger: Groups = new Map();
  const payees: Groups = new Map();
  const periods: Groups = new Map();
  const byType: Record<string, Totals> = {};
  const byYear: Record<string, Totals> = {};
  let header: string[] | null = null;
  let width = 0;
  let ix: Record<keyof typeof COLUMNS, number> | null = null;
  let csvBytes = 0;
  let subCentLines = 0;
  const missing: string[] = [];
  let repeatedHeaders = 0;
  let minRecord = "";
  let maxRecord = "";
  async function* counted(): AsyncGenerator<Uint8Array | string> {
    for await (const c of chunks) {
      csvBytes += typeof c === "string" ? Buffer.byteLength(c) : c.length;
      yield c;
    }
  }
  let line = 1;
  const rowStats: RowStats = { backslashLines: 0, bareQuoteLines: 0 };
  for await (const row of azCsvRows(counted(), rowStats)) {
    if (header === null) {
      header = row.map(headerName);
      width = row.length;
      const found = {} as Record<keyof typeof COLUMNS, number>;
      for (const [k, col] of Object.entries(COLUMNS)) {
        const i = header.indexOf(col);
        if (i < 0 && !OPTIONAL_COLUMNS.has(col)) throw new Error(`${label}: no ${col} column`);
        if (i < 0) missing.push(col);
        found[k as keyof typeof COLUMNS] = i;
      }
      ix = found;
      continue;
    }
    line += 1;
    // Some files repeat the header line part-way through (parts joined into one file).
    if (
      headerName(row[0] ?? "") === header[0] &&
      row.every((cell, k) => headerName(cell) === must(header, "header")[k])
    ) {
      repeatedHeaders += 1;
      continue;
    }
    if (row.length !== width)
      throw new Error(`${label}: line ${line} has ${row.length} fields, not ${width}`);
    const i = must(ix, "ix");
    const type = clean(row[i.type]);
    const amount = itemAt(row, i.amount).trim();
    const cents = parseCents(amount);
    const t = (byType[type] ??= { lines: 0, cents: 0 });
    t.lines += 1;
    t.cents += cents;
    const rec = itemAt(row, i.recordNumber).trim();
    if (minRecord === "" || numericLess(rec, minRecord)) minRecord = rec;
    if (maxRecord === "" || numericLess(maxRecord, rec)) maxRecord = rec;
    if (type !== EXPENDITURE_TYPE) continue;
    if (hasSubCent(amount)) subCentLines += 1;
    const fy = wholeNumber(itemAt(row, i.fiscalYear));
    const period = i.period < 0 ? "" : wholeNumber(itemAt(row, i.period));
    const y = (byYear[fy] ??= { lines: 0, cents: 0 });
    y.lines += 1;
    y.cents += cents;
    add(
      ledger,
      [
        fy,
        period,
        clean(row[i.agencyCode] ?? ""),
        clean(row[i.agency]),
        clean(row[i.cat1Code] ?? ""),
        clean(row[i.cat1]),
        clean(row[i.cat2Code] ?? ""),
        clean(row[i.cat2]),
        clean(row[i.cat3Code] ?? ""),
        clean(row[i.cat3]),
        clean(row[i.paymentMethod]),
      ].join("\t"),
      cents,
    );
    add(payees, `${fy}\t${clean(row[i.payee])}`, cents);
    add(periods, `${fy}\t${period}\t${clean(row[i.postingDate]).slice(0, 7)}`, cents);
  }
  if (header === null) throw new Error(`${label}: empty file`);
  const expenditure = byType[EXPENDITURE_TYPE] ?? { lines: 0, cents: 0 };
  const text = (keys: readonly string[], m: Groups) => {
    const sorted = [...m.keys()].sort();
    let sum = 0;
    const out = [[...keys, "cents", "lines"].join(",")];
    for (const k of sorted) {
      const g = entryOf(m, k);
      sum += g.cents;
      out.push([...k.split("\t").map(csvField), String(g.cents), String(g.lines)].join(","));
    }
    if (sum !== expenditure.cents)
      throw new Error(`${label}: groups sum to ${sum}, expenditure lines to ${expenditure.cents}`);
    return { text: `${out.join("\n")}\n`, groups: sorted.length };
  };
  return {
    header,
    missingColumns: missing,
    backslashLines: rowStats.backslashLines,
    bareQuoteLines: rowStats.bareQuoteLines,
    repeatedHeaders,
    csvBytes,
    byType,
    expenditureByYear: byYear,
    recordNumbers: { min: minRecord, max: maxRecord },
    subCentLines,
    ledger: text(LEDGER_KEYS, ledger),
    payees: text(PAYEE_KEYS, payees),
    periods: text(PERIOD_KEYS, periods),
  };
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d: Buffer) => (out += d.toString()));
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(0, 500)}`)),
    );
  });
}

const curlArgs = (url: string) => [
  "--silent",
  "--show-error",
  "--location",
  "--fail",
  "--user-agent",
  userAgent(),
  url,
];

/** A CSV streamed from `url` with curl, hashed as it passes; resumes a cut transfer by range. */
async function* streamCsv(
  url: string,
  hash: ReturnType<typeof createHash>,
  progress: { bytes: number },
): AsyncGenerator<Uint8Array> {
  await assertRobotsAllowed(url);
  let resumes = 0;
  for (;;) {
    const from = progress.bytes;
    const args = from > 0 ? ["--range", `${from}-`, ...curlArgs(url)] : curlArgs(url);
    const p = spawn("curl", args, { stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stderr.on("data", (d: Buffer) => (err += d.toString()));
    const closed = new Promise<number>((resolve) => p.on("close", (code) => resolve(code ?? 1)));
    for await (const chunk of p.stdout) {
      const b = chunk as Buffer;
      hash.update(b);
      progress.bytes += b.length;
      yield b;
    }
    const code = await closed;
    if (code === 0) return;
    resumes += 1;
    if (resumes > 20) throw new Error(`curl failed ${resumes} times on ${url}: ${err}`);
    console.log(`resuming ${url} at byte ${progress.bytes} (curl exit ${code}: ${err.trim()})`);
    await new Promise((resolve) => setTimeout(resolve, 3000 * Math.min(resumes, 10)));
  }
}

async function aggregateFile(f: AzFile, keep: boolean) {
  const label = f.name;
  if (f.kind === "csv") {
    const hash = createHash("sha256");
    const progress = { bytes: 0 };
    const agg = await aggregateRows(streamCsv(f.url, hash, progress), label);
    if (progress.bytes !== agg.csvBytes) throw new Error(`${label}: byte counts differ`);
    return { agg, sha256: hash.digest("hex"), bytes: progress.bytes, zipEntry: null };
  }
  const zipPath = join(REPO_ROOT, AZ.rawDir, "tmp", `${f.id}.zip`);
  mkdirSync(dirname(zipPath), { recursive: true });
  if (!existsSync(zipPath)) {
    await assertRobotsAllowed(f.url);
    await run("curl", ["--output", `${zipPath}.partial`, "--retry", "5", ...curlArgs(f.url)]);
    renameSync(`${zipPath}.partial`, zipPath);
  }
  const { sha256, bytes } = await hashFile(zipPath);
  // Exactly one entry, whose size is checked against the bytes read.
  const listing = (await run("unzip", ["-Zl", zipPath]))
    .split("\n")
    .filter((l) => l.startsWith("-"));
  if (listing.length !== 1) throw new Error(`${label}: ${listing.length} entries in the archive`);
  const parts = firstOf(listing).trim().split(/\s+/);
  const entry = { name: parts.slice(9).join(" "), bytes: Number(parts[3]) };
  const p = spawn("unzip", ["-p", zipPath], { stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  p.stderr.on("data", (d: Buffer) => (err += d.toString()));
  const closed = new Promise<number>((resolve) => p.on("close", (code) => resolve(code ?? 1)));
  const agg = await aggregateRows(p.stdout, label);
  const code = await closed;
  if (code !== 0) throw new Error(`${label}: unzip exited ${code}: ${err}`);
  if (agg.csvBytes !== entry.bytes)
    throw new Error(`${label}: read ${agg.csvBytes} bytes, the archive lists ${entry.bytes}`);
  if (!keep) rmSync(zipPath);
  return { agg, sha256, bytes, zipEntry: entry };
}

function fileSha(rel: string): string {
  return createHash("sha256")
    .update(readFileSync(join(REPO_ROOT, rel)))
    .digest("hex");
}

/** The sidecar of a file whose aggregates are cached and intact, or null. */
export function verifiedSidecar(f: Pick<AzFile, "fiscalYear" | "id" | "url">): Sidecar | null {
  const side = readSidecar(f);
  if (!side || side.version !== AGGREGATE_VERSION || side.url !== f.url) return null;
  for (const a of Object.values(side.aggregates))
    if (!existsSync(join(REPO_ROOT, a.path)) || fileSha(a.path) !== a.sha256) return null;
  return side;
}

/** Make sure the aggregates of one file are cached, and return the sidecar. */
export async function ensureAggregate(
  options: FetchContext,
  f: AzFile,
  keep = false,
): Promise<Sidecar> {
  const known = verifiedSidecar(f);
  if (known) return known;
  if (options.offline) throw new Error(`Offline and no verified aggregate of ${f.url}`);
  const started = Date.now();
  const previous = readSidecar(f);
  const { agg, sha256, bytes, zipEntry } = await aggregateFile(f, keep);
  const write = (what: "ledger" | "payees" | "periods") => {
    const rel = aggregatePath(f, what);
    const abs = join(REPO_ROOT, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(`${abs}.partial`, agg[what].text);
    renameSync(`${abs}.partial`, abs);
    return { path: rel, sha256: fileSha(rel), groups: agg[what].groups };
  };
  const side: Sidecar = {
    version: AGGREGATE_VERSION,
    name: f.name,
    url: f.url,
    kind: f.kind,
    sha256,
    bytes,
    zipEntry,
    csvBytes: agg.csvBytes,
    header: agg.header,
    missingColumns: agg.missingColumns,
    backslashLines: agg.backslashLines,
    bareQuoteLines: agg.bareQuoteLines,
    repeatedHeaders: agg.repeatedHeaders,
    byType: agg.byType,
    expenditureByYear: agg.expenditureByYear,
    recordNumbers: agg.recordNumbers,
    subCentLines: agg.subCentLines,
    aggregates: { ledger: write("ledger"), payees: write("payees"), periods: write("periods") },
    retrieved: previous?.sha256 === sha256 ? previous.retrieved : options.today,
    seconds: Math.round((Date.now() - started) / 1000),
  };
  writeFileSync(join(REPO_ROOT, sidecarPath(f)), `${JSON.stringify(side, null, 2)}\n`);
  options.log?.(
    `${f.name}: ${(bytes / 1e6).toFixed(0)} MB (${(agg.csvBytes / 1e9).toFixed(1)} GB of CSV), ${Object.values(agg.byType).reduce((s, t) => s + t.lines, 0)} lines, ${side.seconds} s`,
  );
  return side;
}

/** A manifest entry for a source file: its URL, sha256 and size; its path is its sidecar's. */
export function manifestEntry(f: AzFile, side: Sidecar): RawFileEntry {
  const size =
    side.zipEntry === null
      ? `${(side.bytes / 1e9).toFixed(2)} GB CSV`
      : `${(side.bytes / 1e6).toFixed(0)} MB ZIP of ${side.zipEntry.name}, ${(side.zipEntry.bytes / 1e9).toFixed(2)} GB`;
  return {
    url: f.url,
    label: `Fiscal Year Downloads, ${f.name} (${size}); not kept: summed while streaming into the aggregates beside this sidecar`,
    path: sidecarPath(f),
    retrieved: side.retrieved,
    sha256: side.sha256,
    bytes: side.bytes,
  };
}

/** Every file's aggregates, fetched (or reused) one at a time, with their manifest entries. */
export async function ensureAll(
  options: FetchContext,
  filter: (f: AzFile) => boolean = () => true,
  keep = false,
): Promise<{ file: AzFile; side: Sidecar }[]> {
  const files = (await listFiles(options)).filter(
    (f) => f.fiscalYear >= AZ.firstYear && f.fiscalYear <= AZ.lastYear,
  );
  const out: { file: AzFile; side: Sidecar }[] = [];
  for (const f of files.filter(filter)) {
    const side = await ensureAggregate(options, f, keep);
    out.push({ file: f, side });
    const entry = manifestEntry(f, side);
    upsertEntry(options.manifest, entry);
  }
  return out;
}

async function main(): Promise<void> {
  const options = runOptions(AZ);
  const i = process.argv.indexOf("--only");
  const only = i > 0 ? itemAt(process.argv, i + 1).split(",") : null;
  const keep = process.argv.includes("--keep");
  const done = await ensureAll(
    options,
    (f) => only === null || only.some((o) => f.id === o || f.id.startsWith(o)),
    keep,
  );
  for (const { file, side } of done)
    console.log(
      `${file.id}: EX ${side.byType[EXPENDITURE_TYPE]?.lines ?? 0} lines, $${((side.byType[EXPENDITURE_TYPE]?.cents ?? 0) / 1e11).toFixed(3)} billion; ${statSync(join(REPO_ROOT, sidecarPath(file))).size} byte sidecar`,
    );
}

if (isMain(import.meta)) await main();
