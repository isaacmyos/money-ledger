// `npm run export`: the bulk export of everything the site knows, for research and AI projects.
// It reads the data/ folder of a commit (HEAD by default, through `git archive`, so uncommitted
// and raw files never get in) and writes, under export/ (gitignored):
//   etd-<date>-<shortsha>/                   the full bundle
//   etd-<date>-<shortsha>-commercial-safe/   the same without NonCommercial rows (NoDerivatives
//                                            rows are in neither: columns.ts, WITHHELD)
//   etd-<date>-<shortsha>.zip, etd-<date>-<shortsha>-commercial-safe.zip
// Each bundle holds a Parquet and a gzipped CSV file per table, etd.duckdb, facts.jsonl, the
// datasheet (README.md), datapackage.json, CHANGES.md, CITATION.cff, the license notes and a
// manifest. docs/export.md says how it is built and refreshed.
//
// Flags: --out <dir> (export), --date <YYYY-MM-DD> (the bundle's date; the commit's date by
// default, so the same commit gives the same bytes), --commit <rev> (HEAD), --data <dir> (read
// <dir>/data instead of a commit; for tests), --places <ids> (only files named for these places,
// plus national files: a quick check), --no-zip.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
} from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isMain } from "../../pipeline/lib/cli.ts";
import { isOneOf } from "../../shared/must.ts";
import { columnsOf, NON_COMMERCIAL, WITHHELD, type Row, type TableDef } from "./columns.ts";
import { Context } from "./context.ts";
import { CsvGz } from "./csv.ts";
import { writeDocs, type TableCount } from "./docs.ts";
import { fixIdentifier, writeDuckdb, writeParquet } from "./duck.ts";
import { factLine } from "./facts.ts";
import { EXTRACTORS } from "./tables/index.ts";
import { PLACES, placeRows, SOURCES, sourceRows } from "./tables/reference.ts";
import { writeZip } from "./zip.ts";

export interface ExportOptions {
  out: string;
  date: string | null;
  commit: string;
  data: string | null;
  places: readonly string[] | null;
  zip: boolean;
  log: (line: string) => void;
}

export interface ExportResult {
  name: string;
  bundles: {
    variant: "full" | "commercial-safe";
    dir: string;
    zip: string | null;
    zipBytes: number | null;
  }[];
  tables: TableCount[];
  facts: { full: number; safe: number };
  seconds: number;
}

const git = (args: string[], cwd: string): string =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Extracts a commit's data/ folder into a new temporary folder; returns that folder. */
/**
 * The commit the export is built from, and its date. In a git checkout, git answers. A snapshot
 * of one commit (a release tarball, or the pre-push check's exported tree) has no .git: it names
 * itself with ML_COMMIT and ML_COMMIT_DATE (YYYY-MM-DD), and its own data/ is that commit's.
 */
export function commitOf(
  root: string,
  ref: string,
): { commit: string; date: string; git: boolean } {
  if (existsSync(join(root, ".git"))) {
    const commit = git(["rev-parse", ref], root);
    return { commit, date: git(["show", "-s", "--format=%cs", commit], root), git: true };
  }
  const commit = process.env.ML_COMMIT;
  const date = process.env.ML_COMMIT_DATE;
  if (commit === undefined || date === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(
      "Not a git checkout: set ML_COMMIT (the full commit id) and ML_COMMIT_DATE (YYYY-MM-DD) to name the snapshot.",
    );
  }
  return { commit, date, git: false };
}

function checkoutData(root: string, commit: string): string {
  const dir = mkdtempSync(join(tmpdir(), "etd-export-data-"));
  execFileSync(
    "bash",
    ["-c", `git archive --format=tar "$1" data | tar -x -C "$2"`, "x", commit, dir],
    {
      cwd: root,
      stdio: ["ignore", "inherit", "inherit"],
    },
  );
  return dir;
}

/**
 * Writes one table to both bundles; returns its row counts. The full bundle's file is written as
 * the rows come; the commercial-safe file is the same file when no row is NonCommercial, and
 * otherwise a second pass over the same rows, leaving those out.
 */
async function writeTable(
  def: TableDef,
  rows: () => Iterable<Row>,
  dirs: { full: string; safe: string },
  onRow?: (row: Row) => Promise<void> | void,
  onWithheld?: (row: Row) => void,
): Promise<TableCount> {
  const cols = columnsOf(def);
  const fullPath = `${dirs.full}/tables/${def.name}.csv.gz`;
  const safePath = `${dirs.safe}/tables/${def.name}.csv.gz`;
  const full = new CsvGz(fullPath, def.name, cols);
  const classes: Record<string, number> = {};
  let excluded = 0;
  let withheld = 0;
  for (const row of rows()) {
    const cls = row.license_class;
    // NoDerivatives rows go in neither bundle (columns.ts, WITHHELD); the datasheet lists them.
    if (isOneOf(WITHHELD, cls)) {
      withheld++;
      onWithheld?.(row);
      continue;
    }
    if (full.add(row)) await full.flush();
    if (typeof cls === "string") classes[cls] = (classes[cls] ?? 0) + 1;
    if (isOneOf(NON_COMMERCIAL, cls)) excluded++;
    if (onRow) await onRow(row);
  }
  await full.close();
  if (excluded === 0) {
    copyFileSync(fullPath, safePath);
    return {
      name: def.name,
      rows: full.rows,
      safeRows: full.rows,
      withheld,
      classes,
      copied: true,
    };
  }
  const safe = new CsvGz(safePath, def.name, cols);
  for (const row of rows())
    if (!isOneOf(NON_COMMERCIAL, row.license_class) && safe.add(row)) await safe.flush();
  await safe.close();
  return { name: def.name, rows: full.rows, safeRows: safe.rows, withheld, classes, copied: false };
}

class Jsonl {
  lines = 0;
  private readonly stream;
  constructor(path: string) {
    this.stream = createWriteStream(path);
  }
  async add(value: unknown): Promise<void> {
    this.lines++;
    if (!this.stream.write(`${JSON.stringify(value)}\n`)) await once(this.stream, "drain");
  }
  async close(): Promise<void> {
    this.stream.end();
    await once(this.stream, "finish");
  }
}

export async function runExport(root: string, o: ExportOptions): Promise<ExportResult> {
  const started = Date.now();
  const at = commitOf(root, o.commit);
  const { commit } = at;
  const commitDate = at.date;
  const date = o.date ?? commitDate;
  const name = `etd-${date}-${commit.slice(0, 7)}`;
  // A snapshot's own data/ is its commit's; a checkout reads the commit's data, not the tree's.
  const copied = o.data === null && at.git;
  const dataRoot = o.data ?? (copied ? checkoutData(root, commit) : join(root, "data"));
  try {
    const only = o.places === null ? null : new Set(["us", ...o.places]);
    const ctx = new Context(dataRoot, { commit, commitDate }, only);
    mkdirSync(o.out, { recursive: true });
    const dirs = { full: resolve(o.out, name), safe: resolve(o.out, `${name}-commercial-safe`) };
    for (const d of Object.values(dirs)) {
      rmSync(d, { recursive: true, force: true });
      mkdirSync(`${d}/tables`, { recursive: true });
    }
    const factsFull = new Jsonl(`${dirs.full}/facts.jsonl`);
    const factsSafe = new Jsonl(`${dirs.safe}/facts.jsonl`);
    const tables: TableCount[] = [];
    for (const x of EXTRACTORS) {
      const t0 = Date.now();
      const count = await writeTable(
        x.def,
        () => x.rows(ctx),
        dirs,
        async (row) => {
          const text = x.fact?.(row) ?? null;
          if (text === null) return;
          const line = factLine(ctx, text, row);
          await factsFull.add(line);
          if (!isOneOf(NON_COMMERCIAL, row.license_class)) await factsSafe.add(line);
        },
      );
      tables.push(count);
      o.log(
        `${x.def.name}: ${count.rows} rows (${count.safeRows} commercial-safe), ${((Date.now() - t0) / 1000).toFixed(1)} s`,
      );
    }
    await factsFull.close();
    await factsSafe.close();
    // The reference tables last: the extractors add compiled receipts and places as they read.
    const refs = [SOURCES, PLACES];
    const withheldSources: Row[] = [];
    for (const def of refs) {
      const rows = def === SOURCES ? [...sourceRows(ctx)] : [...placeRows(ctx)];
      const count = await writeTable(
        def,
        () => rows,
        dirs,
        undefined,
        (row) => withheldSources.push(row),
      );
      tables.unshift(count);
      o.log(`${def.name}: ${count.rows} rows`);
    }
    const defs = EXTRACTORS.map((x) => x.def);
    const all = [...refs, ...defs];
    const copied = new Set(tables.filter((t) => t.copied).map((t) => t.name));
    for (const variant of ["full", "safe"] as const) {
      const d = dirs[variant];
      const t0 = Date.now();
      // A table the commercial-safe bundle has whole is the full bundle's Parquet file, copied.
      const own = variant === "full" ? all : all.filter((t) => !copied.has(t.name));
      await writeParquet(`${d}/tables`, own);
      if (variant === "safe")
        for (const t of all)
          if (copied.has(t.name))
            copyFileSync(`${dirs.full}/tables/${t.name}.parquet`, `${d}/tables/${t.name}.parquet`);
      await writeDuckdb(d, `${d}/tables`, defs, refs);
      fixIdentifier(`${d}/etd.duckdb`, `${commit} ${variant}`);
      o.log(`${d}: Parquet and etd.duckdb, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    }
    const result: ExportResult = {
      name,
      bundles: [],
      tables,
      facts: { full: factsFull.lines, safe: factsSafe.lines },
      seconds: 0,
    };
    for (const variant of ["full", "commercial-safe"] as const) {
      const dir = variant === "full" ? dirs.full : dirs.safe;
      const files = await writeDocs({
        dir,
        root,
        dataRoot,
        name,
        variant,
        date,
        commit,
        commitDate,
        tables: [...refs, ...defs],
        counts: tables,
        facts: variant === "full" ? factsFull.lines : factsSafe.lines,
        withheldSources,
        places: o.places,
      });
      let zip: string | null = null;
      let zipBytes: number | null = null;
      if (o.zip) {
        zip = resolve(o.out, `${variant === "full" ? name : `${name}-commercial-safe`}.zip`);
        const prefix = variant === "full" ? name : `${name}-commercial-safe`;
        zipBytes = await writeZip(
          zip,
          files.map((f) => [`${prefix}/${f}`, `${dir}/${f}`] as const),
          date,
        );
        o.log(`${zip}: ${(zipBytes / 1e6).toFixed(1)} MB`);
      }
      result.bundles.push({ variant, dir, zip, zipBytes });
    }
    result.seconds = (Date.now() - started) / 1000;
    return result;
  } finally {
    // Only the temporary copy of a commit's data/ goes; never the snapshot's own.
    if (copied) rmSync(dataRoot, { recursive: true, force: true });
  }
}

function parseArgs(argv: readonly string[]): ExportOptions {
  const o: ExportOptions = {
    out: "export",
    date: null,
    commit: "HEAD",
    data: null,
    places: null,
    zip: true,
    log: (line) => console.log(line),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--out") o.out = next();
    else if (a === "--date") {
      o.date = next();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error("--date takes YYYY-MM-DD");
    } else if (a === "--commit") o.commit = next();
    else if (a === "--data") o.data = resolve(next());
    else if (a === "--places")
      o.places = next()
        .split(",")
        .filter((s) => s !== "");
    else if (a === "--no-zip") o.zip = false;
    else throw new Error(`Unknown flag ${a}`);
  }
  return o;
}

if (isMain(import.meta)) {
  const o = parseArgs(process.argv.slice(2));
  const r = await runExport(process.cwd(), o);
  for (const b of r.bundles)
    if (b.zip !== null)
      console.log(
        `${b.variant}: ${b.zip} (${((b.zipBytes ?? statSync(b.zip).size) / 1e6).toFixed(1)} MB)`,
      );
  console.log(`facts.jsonl: ${r.facts.full} lines (${r.facts.safe} commercial-safe)`);
  console.log(`Done in ${r.seconds.toFixed(0)} s.`);
}
