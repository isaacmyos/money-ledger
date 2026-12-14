// San Francisco's queries. Each fiscal year of Vendor Payments (Vouchers) (data.sf.gov n9pm-xkyq)
// is summed on the portal by department, character, object and nonprofit flag (agencies and
// categories), City Grant Program payments again by payee (grants split by who was paid), by payee
// (payees and privacy), and with no grouping at all (the portal's own total for the year). The
// FY2024 ACFR is cached the same way. Everything is cached under data/raw/checkbooks/0667000/ and
// streamed back, so --offline reproduces a run. Requests are spaced by the portal's robots.txt
// crawl delay.
import { join } from "node:path";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { SF, SF_ACFR } from "./config.ts";

export const yearWhere = (fy: number) => `fiscal_year = '${fy}'`;

/** The character whose payments are split by payee for the category rules. */
export const GRANT_CHARACTER = "CITY_GR_PROG";

const LEDGER_GROUP = [
  "related_govt_units",
  "department_code",
  "department",
  "character_code",
  "character",
  "object_code",
  "object",
  "non_profit_indicator",
];

export function sfQueries(fy: number): Record<"ledger" | "grants" | "payees" | "total", SoqlQuery> {
  const base = { domain: SF.domain, dataset: SF.dataset };
  return {
    ledger: {
      ...base,
      select: [
        "related_govt_units AS related",
        "department_code AS dept_no",
        "department AS dept",
        "character_code AS char_no",
        "character AS char_label",
        "object_code AS obj_no",
        "object AS obj_label",
        "non_profit_indicator AS nonprofit",
        "sum(vouchers_paid) AS paid",
        "count(*) AS records",
      ],
      where: yearWhere(fy),
      group: LEDGER_GROUP,
      order: LEDGER_GROUP,
    },
    grants: {
      ...base,
      select: [
        "department_code AS dept_no",
        "department AS dept",
        "object_code AS obj_no",
        "object AS obj_label",
        "vendor AS payee",
        "non_profit_indicator AS nonprofit",
        "sum(vouchers_paid) AS paid",
        "count(*) AS records",
      ],
      where: `${yearWhere(fy)} AND character_code = '${GRANT_CHARACTER}'`,
      group: [
        "department_code",
        "department",
        "object_code",
        "object",
        "vendor",
        "non_profit_indicator",
      ],
      order: [
        "department_code",
        "department",
        "object_code",
        "object",
        "vendor",
        "non_profit_indicator",
      ],
    },
    payees: {
      ...base,
      select: [
        "vendor AS payee",
        "non_profit_indicator AS nonprofit",
        "sum(vouchers_paid) AS paid",
        "count(*) AS records",
      ],
      where: yearWhere(fy),
      group: ["vendor", "non_profit_indicator"],
      order: ["vendor", "non_profit_indicator"],
    },
    total: {
      ...base,
      select: [
        "sum(vouchers_paid) AS paid",
        "count(*) AS records",
        "sum(vouchers_pending) AS pending",
        "sum(vouchers_pending_retainage) AS retainage",
      ],
      where: yearWhere(fy),
      order: [],
    },
  };
}

/**
 * Dollars with up to four decimals as whole ten-thousandths of a dollar, exactly ("-12.3456" →
 * -123456). Portal sums carry the dataset's fractions of a cent, so years are summed in this unit
 * and rounded to cents once.
 */
export function parseUnits(text: string | undefined): number {
  const cleaned = (text ?? "").trim();
  if (cleaned === "") return 0;
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) throw new Error(`Not an amount: "${text}"`);
  const frac = m[3] ?? "";
  if (frac.length > 4 && /[1-9]/.test(frac.slice(4)))
    throw new Error(`More than four decimals: "${text}"`);
  const units =
    (m[2] === "" ? 0 : Number.parseInt(m[2]!, 10)) * 10_000 +
    Number.parseInt(frac.slice(0, 4).padEnd(4, "0"), 10);
  const signed = m[1] ? -units : units;
  if (!Number.isSafeInteger(signed)) throw new Error(`Amount out of range: "${text}"`);
  return signed;
}

/** Ten-thousandths of a dollar to whole cents, half away from zero. */
export const unitsToCents = (units: number): number =>
  Math.sign(units) * Math.round(Math.abs(units) / 100);

export interface SfLedgerRow {
  /** related_govt_units: "YES" for fiduciary funds and component units. */
  related: string;
  deptNo: string;
  /** Department as published ("AIR Airport Commission"). */
  dept: string;
  charNo: string;
  charName: string;
  objNo: string;
  objName: string;
  nonprofit: string;
  units: number;
  records: number;
}

export interface SfGrantRow {
  deptNo: string;
  dept: string;
  objNo: string;
  objName: string;
  payee: string;
  nonprofit: string;
  units: number;
  records: number;
}

export interface SfYearData {
  fiscalYear: number;
  ledger: SfLedgerRow[];
  grants: SfGrantRow[];
  payees: { payee: string; nonprofit: string; units: number; records: number }[];
  /** The portal's own sums for the year, with no grouping. */
  total: { units: number; records: number; pendingUnits: number; retainageUnits: number };
  receipts: Record<"ledger" | "grants" | "payees" | "total", string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);
const text = (value: string | undefined) => (value ?? "").replace(/\s+/g, " ").trim();

export const yearDir = (fy: number) => `${SF.rawDir}/fy${fy}`;

export async function fetchSfYear(options: CacheOptions, fy: number): Promise<SfYearData> {
  const q = sfQueries(fy);
  const dir = yearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    grants: await fetchSoqlPages(options, q.grants, dir, "grants"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: SfLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      related: text(r.related).toUpperCase(),
      deptNo: text(r.dept_no),
      dept: text(r.dept),
      charNo: text(r.char_no),
      charName: text(r.char_label),
      objNo: text(r.obj_no),
      objName: text(r.obj_label),
      nonprofit: text(r.nonprofit),
      units: parseUnits(r.paid),
      records: int(r.records),
    });
  const grants: SfGrantRow[] = [];
  for await (const r of pagedRecords(pages.grants))
    grants.push({
      deptNo: text(r.dept_no),
      dept: text(r.dept),
      objNo: text(r.obj_no),
      objName: text(r.obj_label),
      payee: r.payee ?? "",
      nonprofit: text(r.nonprofit),
      units: parseUnits(r.paid),
      records: int(r.records),
    });
  const payees: SfYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      payee: r.payee ?? "",
      nonprofit: text(r.nonprofit),
      units: parseUnits(r.paid),
      records: int(r.records),
    });
  const totals: SfYearData["total"][] = [];
  for await (const r of pagedRecords(pages.total))
    totals.push({
      units: parseUnits(r.paid),
      records: int(r.records),
      pendingUnits: parseUnits(r.pending),
      retainageUnits: parseUnits(r.retainage),
    });
  if (totals.length !== 1)
    throw new Error(`FY${fy}: the total query returned ${totals.length} rows`);
  return {
    fiscalYear: fy,
    ledger,
    grants,
    payees,
    total: totals[0]!,
    receipts: {
      ledger: soqlUrl(q.ledger),
      grants: soqlUrl(q.grants),
      payees: soqlUrl(q.payees),
      total: soqlUrl(q.total),
    },
  };
}

export const acfrRelPath = () => `${SF.rawDir}/acfr/${SF_ACFR.file}`;

/** Cache the FY2024 ACFR (its statistical section holds ten years of government-wide expenses). */
export async function fetchAcfr(options: CacheOptions): Promise<string> {
  await cacheFile(
    options,
    SF_ACFR.url,
    acfrRelPath(),
    "City and County of San Francisco FY2024 ACFR",
  );
  return join(options.repoRoot, acfrRelPath());
}

/** A fetch that waits the portal's crawl delay before every request it sends. */
export function politeFetch(delayMs: number, inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return inner(input, init);
  };
}
