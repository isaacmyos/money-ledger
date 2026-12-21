// Virginia's downloads, cached under data/raw/checkbooks/51/ with their sha256, and the reader that
// sums a year's file. Each zip holds one CSV per month; a month is streamed through `unzip -p`, so
// the extracted text (1.4 GB for FY2016, 2.7 GB for FY2025) is never written to disk or held in
// memory. Text is read as Latin-1, one character per byte, so the fixed-width FY2025 files keep
// their widths; Windows-1252 punctuation is restored afterwards for display.
import { execFileSync, spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { GrantPayees } from "../lib/grant-rows.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { isVaGrant } from "./categories.ts";
import { VA, vaCleanName, vaPayeeKind, type PayeeKind } from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { MONTHS } from "../../../shared/months.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, firstOf, itemAt, lastOf } from "../../../shared/must.ts";

/** FY2003-FY2016: the "Downloadable Data Sets" ZIPs on legacyindex.php. */
export const vaLegacyUrl = (fy: number) =>
  `${VA.host}/historicaldata/FY%20${fy}%20Expenditures.zip`;
/** FY2017 onward: the dashboard's "Export all expenditures" file. */
export const vaExtractUrl = (fy: number) =>
  `${VA.host}/data/extracts/${fy}/All%20Expenditures%20for%20Fiscal%20Year%20${fy}.zip`;
export const vaUrl = (fy: number) => (fy <= VA.lastLegacyYear ? vaLegacyUrl(fy) : vaExtractUrl(fy));
/** The file name as the page names it. */
export const vaFileName = (fy: number) =>
  fy <= VA.lastLegacyYear
    ? `FY ${fy} Expenditures.zip`
    : `All Expenditures for Fiscal Year ${fy}.zip`;
export const vaRawPath = (fy: number) => `${VA.rawDir}/fy${fy}-expenditures.zip`;

/** The dashboard's first view for a year (expenditures by branch), as the page reads it. */
export const vaDashboardUrl = (fy: number) =>
  `${VA.host}/data/dashboard/dashboardExpendituresBranch${fy}.json`;
export const vaDashboardPath = (fy: number) => `${VA.rawDir}/dashboard/fy${fy}-branch.json`;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Cache a year's zip; pause after a download. */
export async function fetchVaYear(options: FetchContext, fy: number): Promise<RawFileEntry> {
  const before = options.manifest.entries.find((e) => e.url === vaUrl(fy))?.sha256;
  const entry = await cacheFile(
    options,
    vaUrl(fy),
    vaRawPath(fy),
    `Commonwealth Data Point expenditures, fiscal year ${fy} ("${vaFileName(fy)}")`,
  );
  if (!options.offline && entry.sha256 !== before) await pause(3000);
  return entry;
}

/** Cache the dashboard's branch totals for a year; pause after a download. */
export async function fetchVaDashboard(options: FetchContext, fy: number): Promise<RawFileEntry> {
  const before = options.manifest.entries.find((e) => e.url === vaDashboardUrl(fy))?.sha256;
  const entry = await cacheFile(
    options,
    vaDashboardUrl(fy),
    vaDashboardPath(fy),
    `Commonwealth Data Point expenditure dashboard, fiscal year ${fy}, expenditures by branch`,
  );
  if (!options.offline && entry.sha256 !== before) await pause(2000);
  return entry;
}

/** The dashboard's total for a year: the sum of its branch amounts, in cents. */
export function readDashboardTotal(repoRoot: string, fy: number): { cents: number; rows: number } {
  const rows = readJson(
    join(repoRoot, vaDashboardPath(fy)),
    z.array(z.object({ NAME: z.string(), amount: z.number() })),
  );
  if (rows.length === 0) throw new Error(`FY${fy}: empty dashboard file`);
  const cents = rows.reduce((s, r) => s + Math.round(r.amount * 100), 0);
  return { cents, rows: rows.length };
}

// ---------------------------------------------------------------------------------------------
// Reading the files
// ---------------------------------------------------------------------------------------------

/** Windows-1252 characters in 0x80-0x9F, which Latin-1 reads as control characters. */
const CP1252: Record<number, string> = {
  0x80: "€",
  0x82: "‚",
  0x83: "ƒ",
  0x84: "„",
  0x85: "…",
  0x86: "†",
  0x87: "‡",
  0x88: "ˆ",
  0x89: "‰",
  0x8a: "Š",
  0x8b: "‹",
  0x8c: "Œ",
  0x8e: "Ž",
  0x91: "‘",
  0x92: "’",
  0x93: "“",
  0x94: "”",
  0x95: "•",
  0x96: "–",
  0x97: "—",
  0x98: "˜",
  0x99: "™",
  0x9a: "š",
  0x9b: "›",
  0x9c: "œ",
  0x9e: "ž",
  0x9f: "Ÿ",
};
const C1 = /[\u0080-\u009f]/g;
export function fromCp1252(s: string): string {
  return C1.test(s) ? s.replace(C1, (c) => CP1252[c.charCodeAt(0)] ?? " ") : s;
}

export const LEGACY_COLUMNS = [
  "AGENCY_NAME",
  "AMOUNT",
  "FUND_NAME",
  "LOCALITY",
  "OBJECT_NAME",
  "PROGRAM_NAME",
  "VENDOR_NAME",
  "VOUCHER_NUMBER",
  "VOUCHER_DATE",
] as const;
export const CARDINAL_COLUMNS = [
  "BRANCH_NAME",
  "SECRETARIAT_NAME",
  "AGENCY_NAME",
  "FUNCTION_NAME",
  "PROGRAM_NAME",
  "SERVICE_AREA_NAME",
  "FUND_NAME",
  "FUND_DETAIL_NAME",
  "CATEGORY_NAME",
  "EXPENSE_TYPE",
  "TRANS_DATE",
  "FISCAL_YEAR",
  "AMOUNT",
  "VENDOR_NAME",
] as const;
/** Byte widths of the padded fields of the fixed-width (SQL*Plus) files, BRANCH_NAME to EXPENSE_TYPE. */
const FIXED_WIDTHS = [30, 35, 100, 100, 100, 100, 100, 100, 100, 100];
const FIXED_PREFIX = FIXED_WIDTHS.reduce((s, w) => s + w + 1, 0) - 1;
const FIXED_TAIL = /^,(\d\d-\d\d-\d\d), *(\d{4}), *(-?\d*\.?\d*),(.*)$/;
/** The SQL*Plus error message some fixed-width files carry after the header. */
const SQLPLUS_LINES = [
  /^SP2-0044: For a list of known commands enter HELP$/,
  /^and to leave enter EXIT\.$/,
];

/**
 * Fields of one quoted CSV line ("a",1.5,"b ""c"""), or null when a quoted field runs past the end
 * of the line (the record continues on the next line).
 */
export function parseCsvLine(line: string): string[] | null {
  const out: string[] = [];
  let i = 0;
  const n = line.length;
  for (;;) {
    if (i < n && line[i] === '"') {
      let field = "";
      i++;
      for (;;) {
        const q = line.indexOf('"', i);
        if (q === -1) return null;
        field += line.slice(i, q);
        if (line[q + 1] === '"') {
          field += '"';
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
      out.push(field);
      if (i >= n) return out;
      if (line[i] !== ",") throw new Error(`Text after a quoted field: ${line.slice(0, 120)}`);
      i++;
    } else {
      const c = line.indexOf(",", i);
      if (c === -1) {
        out.push(line.slice(i));
        return out;
      }
      out.push(line.slice(i, c));
      i = c + 1;
    }
  }
}

/** One payment line, as the reader passes it on. */
export interface VaRow {
  agency: string;
  /** Cardinal's expense category ("CONTRACTUAL SERVICES"); "" in the legacy files. */
  category: string;
  /** The expense object: OBJECT_NAME (legacy) or EXPENSE_TYPE (Cardinal). */
  expense: string;
  vendor: string;
  cents: number;
  /** "2015-08", from the transaction date. */
  month: string;
}

export interface VaFileStats {
  format: "legacy" | "cardinal";
  /** Monthly CSV files read, by name. */
  files: string[];
  /** Files in the fixed-width SQL*Plus layout. */
  fixedWidthFiles: number;
  /** SQL*Plus message lines skipped. */
  skippedLines: number;
}

const ABBREVIATIONS = MONTHS.map((m) => m.slice(0, 3).toUpperCase());
/** "08-16-18" (month-day-year) or, in some FY2020 lines, "08-OCT-19" (day-month-year). */
const monthOf = (date: string) => {
  const d = date.trim();
  const m = /^(\d{2})-\d{2}-(\d{2})$/.exec(d);
  if (m) return `20${m[2]}-${m[1]}`;
  const o = /^\d{2}-([A-Z]{3})-(\d{2})$/.exec(d);
  const month = o ? ABBREVIATIONS.indexOf(capture(o, 1)) + 1 : 0;
  if (!o || month === 0) throw new Error(`Not a date: "${date}"`);
  return `20${o[2]}-${String(month).padStart(2, "0")}`;
};

/** Lines of one zip entry, decoded as Latin-1. */
async function* entryLines(zipPath: string, entry: string): AsyncGenerator<string> {
  // unzip reads its file arguments as wildcard patterns; escape the ones that could appear.
  const pattern = entry.replace(/([[\]*?\\])/g, "\\$1");
  const child = spawn("unzip", ["-p", zipPath, pattern], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
  const exited = new Promise<number>((resolve) => child.on("close", (code) => resolve(code ?? 1)));
  child.stdout.setEncoding("latin1");
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of lines) yield line;
  const code = await exited;
  if (code !== 0) throw new Error(`unzip -p ${zipPath} ${entry} exited ${code}: ${stderr}`);
}

/** The CSV entries of a cached zip, in name order. */
export function zipEntries(zipPath: string): string[] {
  return execFileSync("unzip", ["-Z1", zipPath], { maxBuffer: 1 << 20 })
    .toString("latin1")
    .split("\n")
    .map((s) => s.replace(/\r$/, ""))
    .filter((s) => /\.csv$/i.test(s))
    .sort();
}

/**
 * Every payment line of a year's file, with the year checked (Cardinal's FISCAL_YEAR, and every
 * transaction date inside the fiscal year). `stats` is filled as the files are read.
 */
export async function* vaRows(
  repoRoot: string,
  fy: number,
  stats: VaFileStats,
): AsyncGenerator<VaRow> {
  const zipPath = join(repoRoot, vaRawPath(fy));
  const first = `${fy - 1}-07`;
  const last = `${fy}-06`;
  for (const entry of zipEntries(zipPath)) {
    stats.files.push(lastOf(entry.split("/")));
    let header: string[] | null = null;
    let fixed = false;
    let pending = "";
    for await (const raw of entryLines(zipPath, entry)) {
      if (header === null) {
        fixed = !raw.startsWith('"');
        header = fixed ? raw.split(",").map((h) => h.trim()) : parseCsvLine(raw);
        const expected =
          header?.length === LEGACY_COLUMNS.length ? LEGACY_COLUMNS : CARDINAL_COLUMNS;
        if (!header || header.join("|") !== expected.join("|"))
          throw new Error(`FY${fy} ${entry}: unexpected columns ${raw.slice(0, 200)}`);
        const format = expected === LEGACY_COLUMNS ? "legacy" : "cardinal";
        if (stats.files.length === 1) stats.format = format;
        else if (stats.format !== format) throw new Error(`FY${fy}: files mix layouts`);
        if (fixed) {
          if (format !== "cardinal") throw new Error(`FY${fy} ${entry}: unquoted legacy file`);
          stats.fixedWidthFiles += 1;
        }
        continue;
      }
      let row: VaRow;
      if (fixed) {
        if (raw === "") continue;
        if (SQLPLUS_LINES.some((re) => re.test(raw))) {
          stats.skippedLines += 1;
          continue;
        }
        const tail = FIXED_TAIL.exec(raw.slice(FIXED_PREFIX));
        if (!tail)
          throw new Error(`FY${fy} ${entry}: not a fixed-width line: ${raw.slice(0, 120)}`);
        const f: string[] = [];
        let o = 0;
        for (const w of FIXED_WIDTHS) {
          f.push(raw.slice(o, o + w).trim());
          if (o + w < FIXED_PREFIX && raw[o + w] !== ",")
            throw new Error(`FY${fy} ${entry}: field overruns its width: ${raw.slice(0, 120)}`);
          o += w + 1;
        }
        if (Number(tail[2]) !== fy) throw new Error(`FY${fy} ${entry}: FISCAL_YEAR ${tail[2]}`);
        row = {
          agency: itemAt(f, 2),
          category: itemAt(f, 8),
          expense: itemAt(f, 9),
          vendor: capture(tail, 4),
          cents: parseCents(capture(tail, 3)),
          month: monthOf(capture(tail, 1)),
        };
      } else {
        const line = pending === "" ? raw : `${pending}\n${raw}`;
        const f = parseCsvLine(line);
        if (f === null) {
          pending = line;
          continue;
        }
        pending = "";
        if (f.length !== header.length)
          throw new Error(`FY${fy} ${entry}: ${f.length} fields: ${line.slice(0, 160)}`);
        if (stats.format === "legacy") {
          row = {
            agency: firstOf(f),
            category: "",
            expense: itemAt(f, 4),
            vendor: itemAt(f, 6),
            cents: parseCents(itemAt(f, 1)),
            month: monthOf(itemAt(f, 8)),
          };
        } else {
          if (Number(f[11]) !== fy) throw new Error(`FY${fy} ${entry}: FISCAL_YEAR ${f[11]}`);
          row = {
            agency: itemAt(f, 2),
            category: itemAt(f, 8),
            expense: itemAt(f, 9),
            vendor: itemAt(f, 13),
            cents: parseCents(itemAt(f, 12)),
            month: monthOf(itemAt(f, 10)),
          };
        }
      }
      if (row.month < first || row.month > last)
        throw new Error(`FY${fy} ${entry}: date in ${row.month}, outside the fiscal year`);
      yield row;
    }
    if (pending !== "") throw new Error(`FY${fy} ${entry}: file ends inside a quoted field`);
    if (header === null) throw new Error(`FY${fy} ${entry}: empty file`);
  }
}

/** Ledger key: agency, expense category and object, and the kind of payee. */
export interface VaLedgerRow {
  /** The row's key in the year's ledger (raw agency, category, expense and payee kind). */
  key: string;
  agency: string;
  category: string;
  expense: string;
  payeeKind: PayeeKind;
  cents: number;
  payments: number;
}

export interface VaYearData {
  fiscalYear: number;
  stats: VaFileStats;
  payments: number;
  totalCents: number;
  ledger: VaLedgerRow[];
  /** The ledger's grant rows by agency and payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  payees: { name: string; kind: PayeeKind; cents: number }[];
  monthly: { month: string; cents: number }[];
}

const clean = (s: string) => fromCp1252(s.replace(/\s+/g, " ").trim());
/** A copy of a string that shares no memory with the line it was cut from: map keys made of
 *  slices would otherwise keep every whole line they came from alive. */
const own = (s: string) => Buffer.from(s, "utf8").toString("utf8");

/** Sum one year's file by agency, expense and payee kind; by payee; and by month. */
export async function readVaYear(repoRoot: string, fy: number): Promise<VaYearData> {
  const stats: VaFileStats = { format: "legacy", files: [], fixedWidthFiles: 0, skippedLines: 0 };
  const ledger = new Map<string, VaLedgerRow>();
  const grants = new GrantPayees();
  const payees = new Map<string, { name: string; kind: PayeeKind; cents: number }>();
  const months = new Map<string, number>();
  let payments = 0;
  let totalCents = 0;
  for await (const r of vaRows(repoRoot, fy, stats)) {
    let p = payees.get(r.vendor);
    if (!p) {
      const name = vaCleanName(clean(r.vendor));
      p = { name: own(name), kind: vaPayeeKind(name), cents: 0 };
      payees.set(own(r.vendor), p);
    }
    p.cents += r.cents;
    const lk = `${r.agency}\u0000${r.category}\u0000${r.expense}\u0000${p.kind}`;
    let l = ledger.get(lk);
    if (l) {
      l.cents += r.cents;
      l.payments += 1;
    } else {
      const key = own(lk);
      l = {
        key,
        agency: own(clean(r.agency)),
        category: own(clean(r.category)),
        expense: own(clean(r.expense)),
        payeeKind: p.kind,
        cents: r.cents,
        payments: 1,
      };
      ledger.set(key, l);
    }
    if (isVaGrant(l)) grants.add(l.key, l.agency, p.name, r.cents);
    const m = months.get(r.month);
    if (m === undefined) months.set(own(r.month), r.cents);
    else months.set(r.month, m + r.cents);
    payments += 1;
    totalCents += r.cents;
  }
  // Raw spellings that clean to the same name are one payee.
  const byName = new Map<string, { name: string; kind: PayeeKind; cents: number }>();
  for (const p of payees.values()) {
    const prev = byName.get(p.name);
    if (prev) prev.cents += p.cents;
    else byName.set(p.name, { ...p });
  }
  return {
    fiscalYear: fy,
    stats,
    payments,
    totalCents,
    ledger: [...ledger.values()],
    grants,
    payees: [...byName.values()],
    monthly: [...months.entries()].map(([month, cents]) => ({ month, cents })),
  };
}

/** A year's total and line count only (for the years compared but not built). */
export async function sumVaYear(
  repoRoot: string,
  fy: number,
): Promise<{ cents: number; payments: number; stats: VaFileStats }> {
  const stats: VaFileStats = { format: "legacy", files: [], fixedWidthFiles: 0, skippedLines: 0 };
  let cents = 0;
  let payments = 0;
  for await (const r of vaRows(repoRoot, fy, stats)) {
    cents += r.cents;
    payments += 1;
  }
  return { cents, payments, stats };
}
