// Nevada: cache Open Budget's yearly expenditure CSV and the Statewide Expenditure Summary page for
// a fiscal year, and sum the CSV by department, object code and payee, streaming one record at a
// time. Every file goes through cacheFile, so `--offline` rebuilds from data/raw/checkbooks/32/
// with verified sha256s.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CheckbookCategory } from "../../../schema/checkbook.ts";
import { mapCategory } from "../lib/category-map.ts";
import { csvRows } from "../lib/csv-stream.ts";
import { GrantPayees } from "../lib/grant-rows.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { NV_CATEGORY_RULES, nvPayeeKind } from "./categories.ts";
import {
  NV_HEADER,
  NV_NO_VENDOR_LABEL,
  nvCsvPath,
  nvCsvUrl,
  nvSummaryPath,
  nvSummaryUrl,
  nvVendorType,
} from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, firstOf, itemAt } from "../../../shared/must.ts";

export interface NvCategoryRow {
  code: string;
  name: string;
  category: CheckbookCategory;
  rule: string;
  cents: number;
}

export interface NvYearData {
  fiscalYear: number;
  totalCents: number;
  /** Rows: one vendor's yearly total in one budget account, category and object code. */
  rows: number;
  negative: { rows: number; cents: number };
  /** Rows with no vendor name, and their dollars. */
  noVendor: { rows: number; cents: number };
  /** By the state's department label. */
  agencies: Map<string, number>;
  /** By payee name as recorded and the vendor type derived from its code (nvVendorType). */
  payees: Map<string, { name: string; type: string; cents: number }>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  /** By object code, object name and mapping rule. */
  categories: Map<string, NvCategoryRow>;
  /** The categories' grant rows by agency and payee (data/checkbooks/grants/). */
  grants: GrantPayees;
  /** The Statewide Expenditure Summary's total for the year, in cents. */
  summaryCents: number;
  csv: { url: string; path: string };
  summary: { url: string; path: string };
}

/**
 * Whole cents from an amount as the files print it: plain decimals ("5878.53") or Java's
 * scientific notation ("1.768323801E7", "-4.5E-14"), expanded exactly from its digits.
 */
export function nvAmountCents(text: string): number {
  const t = text.trim();
  const m = /^(-)?(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(t);
  if (!m) return parseCents(t);
  const digits = `${m[2]}${m[3] ?? ""}`;
  const point = capture(m, 2).length + Number.parseInt(capture(m, 4), 10);
  let plain: string;
  if (point <= 0) plain = `0.${"0".repeat(-point)}${digits}`;
  else if (point >= digits.length) plain = digits + "0".repeat(point - digits.length);
  else plain = `${digits.slice(0, point)}.${digits.slice(point)}`;
  // Residue below half a cent ("-4.5E-14") is zero, never negative zero.
  return parseCents(`${m[1] ?? ""}${plain}`) || 0;
}

/** A code field as the files print it (="1000", read as "=1000"), without the "=". */
export const nvCode = (field: string): string => field.replace(/^=/, "").trim();

/**
 * The year's total on the Statewide Expenditure Summary by Function page: the grid's data are
 * embedded as JSON, and every row carries the same "totals" record, whose "expTotalAmount" is the
 * statewide total (a Java double in dollars).
 */
export function nvSummaryTotalCents(html: string): number {
  const m = /"totals":\{[^{}]*?"expTotalAmount":(-?[\d.]+(?:E-?\d+)?)/.exec(html);
  if (!m) throw new Error("Statewide summary: no totals record");
  const all = [...html.matchAll(/"totals":\{[^{}]*?"expTotalAmount":(-?[\d.]+(?:E-?\d+)?)/g)];
  if (all.some((x) => x[1] !== m[1])) throw new Error("Statewide summary: totals disagree");
  return nvAmountCents(capture(m, 1));
}

export async function cacheNvYear(
  options: FetchContext,
  fy: number,
): Promise<{ csvPath: string; summaryPath: string }> {
  await cacheFile(options, nvCsvUrl(fy), nvCsvPath(fy), `Nevada Open Budget expenditures FY${fy}`);
  await cacheFile(
    options,
    nvSummaryUrl(fy),
    nvSummaryPath(fy),
    `Nevada Open Budget statewide expenditure summary FY${fy}`,
  );
  return { csvPath: nvCsvPath(fy), summaryPath: nvSummaryPath(fy) };
}

/** The data rows of a cached CSV, after its title lines and header (checked). */
export async function* nvCsvRecords(
  absPath: string,
  fy: number,
): AsyncGenerator<Record<(typeof NV_HEADER)[number], string>> {
  let header = false;
  let yearSeen = false;
  const rows = csvRows(createReadStream(absPath, { encoding: "utf8", highWaterMark: 1 << 20 }));
  for await (const row of rows) {
    if (!header) {
      const first = firstOf(row).trim();
      if (first.startsWith("Fiscal Year:")) {
        if (first !== `Fiscal Year: ${fy}`) throw new Error(`${absPath}: "${first}"`);
        yearSeen = true;
      }
      if (first === NV_HEADER[0]) {
        if (row.map((h) => h.trim()).join(",") !== NV_HEADER.join(","))
          throw new Error(`${absPath}: unexpected columns ${row.join(",")}`);
        if (!yearSeen) throw new Error(`${absPath}: no "Fiscal Year:" line before the header`);
        header = true;
      }
      continue;
    }
    if (row.length !== NV_HEADER.length)
      throw new Error(`${absPath}: a row of ${row.length} fields: ${row.join(",")}`);
    const r = {} as Record<(typeof NV_HEADER)[number], string>;
    NV_HEADER.forEach((h, i) => (r[h] = itemAt(row, i)));
    yield r;
  }
  if (!header) throw new Error(`${absPath}: no header row`);
}

export async function fetchNvYear(options: FetchContext, fy: number): Promise<NvYearData> {
  const { csvPath, summaryPath } = await cacheNvYear(options, fy);
  const data: NvYearData = {
    fiscalYear: fy,
    totalCents: 0,
    rows: 0,
    negative: { rows: 0, cents: 0 },
    noVendor: { rows: 0, cents: 0 },
    agencies: new Map(),
    payees: new Map(),
    pairs: new Map(),
    categories: new Map(),
    grants: new GrantPayees(),
    summaryCents: nvSummaryTotalCents(readFileSync(join(options.repoRoot, summaryPath), "utf8")),
    csv: { url: nvCsvUrl(fy), path: csvPath },
    summary: { url: nvSummaryUrl(fy), path: summaryPath },
  };
  for await (const r of nvCsvRecords(join(options.repoRoot, csvPath), fy)) {
    const cents = nvAmountCents(r.Amount);
    data.totalCents += cents;
    data.rows += 1;
    if (cents < 0) {
      data.negative.rows += 1;
      data.negative.cents += cents;
    }
    const dept = r["Department Description"].trim();
    data.agencies.set(dept, (data.agencies.get(dept) ?? 0) + cents);

    const vendorCode = nvCode(r["Vendor Code"]);
    const rawName = r["Vendor Name"];
    // FY2006-FY2008 write "NONE" (vendor code "NONE") where later files leave the name blank.
    const named = rawName.trim() !== "" && rawName.trim() !== "NONE";
    if (!named) {
      data.noVendor.rows += 1;
      data.noVendor.cents += cents;
    }
    const name = named ? rawName : NV_NO_VENDOR_LABEL;
    const type = named ? nvVendorType(vendorCode, rawName.trim()) : "";
    const pkey = `${name}\u0000${type}`;
    const p = data.payees.get(pkey) ?? { name, type, cents: 0 };
    p.cents += cents;
    data.payees.set(pkey, p);
    const pair = `${dept}\u0000${name}`;
    data.pairs.set(pair, (data.pairs.get(pair) ?? 0) + cents);

    const code = nvCode(r["General Ledger Code"]);
    const glName = r["General Ledger Description"].trim();
    const { category, rule } = mapCategory(NV_CATEGORY_RULES, {
      code,
      name: glName,
      agency: dept,
      program: `${nvCode(r["Category Code"])} ${r["Category Description"].trim()} / ${nvCode(r["Budget Account Code"])} ${r["Budget Account Description"].trim()}`,
      payeeType: named ? nvPayeeKind(rawName, type) : "none",
    });
    const key = `${code}\u0000${glName}\u0000${rule}`;
    const c = data.categories.get(key) ?? { code, name: glName, category, rule, cents: 0 };
    c.cents += cents;
    data.categories.set(key, c);
    if (category === "grants_to_organizations") data.grants.add(key, dept, name, cents);
  }
  return data;
}
