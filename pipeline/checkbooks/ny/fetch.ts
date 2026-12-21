// New York's downloads, all cached under data/raw/checkbooks/36/ with their sha256:
// - Open Book New York's "Entire Fiscal Year" export: one zip of a tab-delimited text file per
//   fiscal year. The checkbook page's export form POSTs radPageChoice=entireDB and
//   selFiscalYear=<file name> to exportData.cfm (a GET is refused), so the cache key and receipt is
//   that form as a query string, and the request is sent as the same POST.
// - The State Payments search, summary by agency, for the fiscal year's dates: its "Total Amount"
//   is the Comptroller's own total, from a separate query (the independent total).
// - The State's ACFRs (PDF), for the governmental funds' total expenditures.
// The zips are read by streaming `unzip -p` into a line reader: the extracted text (about 650 MB a
// year) is never written to disk or held in memory.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { GrantPayees } from "../lib/grant-rows.ts";
import { cacheFile, type FetchContext, nodeFetch, type Transport } from "../../lib/fetch/index.ts";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { isNyGrant } from "./categories.ts";
import { NY, nyAcfrUrl, nyPayeeKind, PAYEE_KINDS, type PayeeKind } from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { capture } from "../../../shared/must.ts";

/** "Fiscal Year 2025 - 2026.txt.zip" for fiscal year 2026 (April 2025 to March 2026). */
export function nyExportFileName(fy: number): string {
  return `Fiscal Year ${fy - 1} - ${fy}.txt.zip`;
}

const formUrl = (base: string, fields: Record<string, string>) =>
  `${base}?${new URLSearchParams(fields).toString().replace(/\+/g, "%20")}`;

/** The export form's fields as a URL: the cache key and the receipt for a year's file. */
export function nyExportUrl(fy: number): string {
  return formUrl(NY.exportUrl, { radPageChoice: "entireDB", selFiscalYear: nyExportFileName(fy) });
}

const mmddyyyy = (y: number, m: number, d: number) =>
  `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}`;

/** The State Payments search, summary by agency, for every payment date in the fiscal year. */
export function nySummaryUrl(fy: number): string {
  return formUrl(NY.reportUrl, {
    fromDate: mmddyyyy(fy - 1, 4, 1),
    toDate: mmddyyyy(fy, 3, 31),
    radRptType: "byAgency",
    radDetail: "summary",
    hdnCurrentPage: "chkbkMain.cfm",
    hdnAgencies: "",
    hdnPayees: "",
    hdnPurposes: "",
    hdnAmounts: "",
    hdnPageNum: "1",
    hdnSortCol: "",
    hdnSortOrd: "",
  });
}

/** Send a GET for a form URL as the POST the checkbook page's form makes. */
export const postFormFetch: Transport = (input, init) => {
  const url = new URL(input);
  const body = url.search.slice(1);
  url.search = "";
  return nodeFetch(url.href, {
    ...init,
    method: "POST",
    headers: {
      ...(init.headers as Record<string, string>),
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
};

export const nyRawPath = (fy: number) => `${NY.rawDir}/fy${fy}.txt.zip`;
export const nySummaryPath = (fy: number) => `${NY.rawDir}/summary/fy${fy}-by-agency.html`;
export const nyAcfrPath = (fy: number) => `${NY.rawDir}/acfr/acfr-fy${fy}.pdf`;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Cache a year's export zip and its summary page; pause between network requests. */
export async function fetchNyYear(
  options: FetchContext,
  fy: number,
): Promise<{ zip: RawFileEntry; summary: RawFileEntry }> {
  const post = { ...options, transport: postFormFetch };
  const before = options.manifest.entries.length;
  const zip = await cacheFile(
    post,
    nyExportUrl(fy),
    nyRawPath(fy),
    `Open Book New York State Payments, entire fiscal year ${fy} (${nyExportFileName(fy)})`,
  );
  const summary = await cacheFile(
    post,
    nySummaryUrl(fy),
    nySummaryPath(fy),
    `Open Book New York State Payments search, summary by agency, fiscal year ${fy}`,
  );
  if (!options.offline && options.manifest.entries.length > before) await pause(5000);
  return { zip, summary };
}

/** The Comptroller's "Total Amount" and agency count from a cached summary page. */
export function parseSummaryPage(html: string): { cents: number; agencies: number } {
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  const total = /Total Amount \$(-?[\d,]+\.\d{2})/.exec(text);
  const rows = /Showing \d+ to \d+ of ([\d,]+) rows/.exec(text);
  if (!total || !rows) throw new Error("Summary page has no Total Amount");
  return {
    cents: parseCents(capture(total, 1)),
    agencies: Number(capture(rows, 1).replace(/,/g, "")),
  };
}

/** Lines of the text file inside a cached zip, streamed through `unzip -p`. */
export async function* zipLines(repoRoot: string, relPath: string): AsyncGenerator<string> {
  const child = spawn("unzip", ["-p", join(repoRoot, relPath)], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
  const exited = new Promise<number>((resolve) => child.on("close", (code) => resolve(code ?? 1)));
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  for await (const line of lines) yield line;
  const code = await exited;
  if (code !== 0) throw new Error(`unzip -p ${relPath} exited ${code}: ${stderr}`);
}

export const NY_COLUMNS = [
  "Vendor ID",
  "Payee/Vendor",
  "Payment Date",
  "Agency/Business Unit",
  "Document ID",
  "Amount",
  "Purpose",
  "Contract ID",
] as const;

/**
 * Fields of one payment line: every field is quoted and followed by a tab. Split on the quote-tab-
 * quote between fields, not on every tab: one FY2025 payee name holds a tab.
 */
export function parseNyLine(line: string): string[] {
  const s = line.endsWith("\t") ? line.slice(0, -1) : line;
  if (!s.startsWith('"') || !s.endsWith('"'))
    throw new Error(`Unquoted line: ${line.slice(0, 80)}`);
  const fields = s.slice(1, -1).split('"\t"');
  if (fields.length !== NY_COLUMNS.length)
    throw new Error(
      `Expected ${NY_COLUMNS.length} fields, got ${fields.length}: ${line.slice(0, 80)}`,
    );
  return fields;
}

/** Ledger key: agency, purpose and payee kind. */
export interface NyLedgerRow {
  agency: string;
  purpose: string;
  payeeKind: PayeeKind;
  cents: number;
  payments: number;
}
export interface NyPayeeRow {
  name: string;
  kind: PayeeKind;
  cents: number;
}
export interface NyYearData {
  fiscalYear: number;
  /** "Number of records" from the file's header. */
  headerRecords: number;
  payments: number;
  totalCents: number;
  ledger: NyLedgerRow[];
  /** The ledger's grant rows by payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  payees: NyPayeeRow[];
  monthly: { month: string; cents: number }[];
  pooledNames: string[];
  bulkNames: string[];
}

/** Sum one year's export by agency, purpose and payee kind; by payee; and by month of payment. */
export async function readNyYear(repoRoot: string, fy: number): Promise<NyYearData> {
  const ledger = new Map<string, NyLedgerRow>();
  const grants = new GrantPayees();
  const payees = new Map<string, NyPayeeRow>();
  const months = new Map<string, number>();
  const kinds = new Map<string, PayeeKind>();
  const pooled = new Set<string>();
  const bulk = new Set<string>();
  let headerRecords = -1;
  let header = false;
  let payments = 0;
  let totalCents = 0;
  for await (const line of zipLines(repoRoot, nyRawPath(fy))) {
    if (!header) {
      const m = /^Number of records: (\d+)/.exec(line);
      if (m) headerRecords = Number(m[1]);
      const p = /^Payments made during: Fiscal Year (\d{4}) - (\d{4})/.exec(line);
      if (p && Number(p[2]) !== fy) throw new Error(`FY${fy}: file is for ${p[1]}-${p[2]}`);
      if (line.startsWith('"Vendor ID"')) {
        if (parseNyLine(line).join("|") !== NY_COLUMNS.join("|"))
          throw new Error(`FY${fy}: unexpected columns ${line}`);
        header = true;
      }
      continue;
    }
    if (line === "") continue;
    const [vendorId, name, date, agency, , amount, purpose] = parseNyLine(line) as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const cents = parseCents(amount);
    const d = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(date);
    if (!d) throw new Error(`FY${fy}: bad payment date ${date}`);
    const month = `${d[3]}-${d[1]}`;
    const kindKey = `${vendorId.slice(0, 2)}\u0000${name}`;
    let kind = kinds.get(kindKey);
    if (kind === undefined) {
      kind = nyPayeeKind(vendorId, name);
      kinds.set(kindKey, kind);
      if (kind === PAYEE_KINDS.pooled) pooled.add(name);
      if (kind === PAYEE_KINDS.refund || kind === PAYEE_KINDS.refundOfAppropriation) bulk.add(name);
    }
    const lk = `${agency}\u0000${purpose}\u0000${kind}`;
    const l = ledger.get(lk);
    if (l) {
      l.cents += cents;
      l.payments += 1;
    } else ledger.set(lk, { agency, purpose, payeeKind: kind, cents, payments: 1 });
    if (isNyGrant(lk, agency, purpose, kind)) grants.add(lk, agency, name, cents);
    const p = payees.get(kindKey);
    if (p) p.cents += cents;
    else payees.set(kindKey, { name, kind, cents });
    months.set(month, (months.get(month) ?? 0) + cents);
    payments += 1;
    totalCents += cents;
  }
  if (!header) throw new Error(`FY${fy}: no header row`);
  if (payments !== headerRecords)
    throw new Error(`FY${fy}: read ${payments} payments, the file says ${headerRecords}`);
  return {
    fiscalYear: fy,
    headerRecords,
    payments,
    totalCents,
    ledger: [...ledger.values()],
    grants,
    payees: [...payees.values()],
    monthly: [...months.entries()].map(([month, c]) => ({ month, cents: c })),
    pooledNames: [...pooled].sort(),
    bulkNames: [...bulk].sort(),
  };
}

/** Cache the ACFR for a fiscal year. */
export async function fetchNyAcfr(options: FetchContext, fy: number): Promise<RawFileEntry> {
  const before = options.manifest.entries.length;
  const entry = await cacheFile(
    options,
    nyAcfrUrl(fy),
    nyAcfrPath(fy),
    `New York State ACFR, fiscal year ended March 31, ${fy}`,
  );
  if (!options.offline && options.manifest.entries.length > before) await pause(3000);
  return entry;
}

/**
 * Total expenditures of all governmental funds, in millions, from the ACFR's "Statement of
 * Revenues, Expenditures and Changes in Fund Balances — Governmental Funds" (the Total column).
 * Read with pdftotext; the statement's year is checked against `fy`.
 */
export function acfrGovernmentalExpenditures(repoRoot: string, fy: number): number {
  const text = execFileSync("pdftotext", ["-layout", join(repoRoot, nyAcfrPath(fy)), "-"], {
    maxBuffer: 256 * 1024 * 1024,
  }).toString("utf8");
  const head =
    /Statement of Revenues,\s+Expenditures,?\s+and\s+Changes\s+in\s+Fund\s+Balances(?:\s*\(Deficits\))?\s*\n\s*Governmental\s+Funds\s*\n/i.exec(
      text,
    );
  if (!head) throw new Error(`ACFR FY${fy}: governmental funds statement not found`);
  const section = text.slice(head.index + head[0].length, head.index + head[0].length + 20_000);
  const year = /Year Ended March 31,\s*(\d{4})/.exec(section);
  if (Number(year?.[1]) !== fy) throw new Error(`ACFR FY${fy}: statement is for ${year?.[1]}`);
  const line = /Total expenditures[ .…]*([^\n]*)/.exec(section);
  const last = line?.[1]?.trim().split(/\s+/).at(-1) ?? "";
  if (!/^[\d,]+$/.test(last)) throw new Error(`ACFR FY${fy}: no total expenditures (${line?.[0]})`);
  return Number(last.replace(/,/g, ""));
}

export function readSummary(repoRoot: string, fy: number): { cents: number; agencies: number } {
  return parseSummaryPage(readFileSync(join(repoRoot, nySummaryPath(fy)), "utf8"));
}
