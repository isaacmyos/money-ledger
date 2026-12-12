// Chicago's queries. Each fiscal year is summed on data.cityofchicago.org by department, contract,
// payee and voucher prefix (agencies, categories), by payee, by month, and with no grouping but
// the date format (the independent total). The Contracts dataset gives each contract's department
// and type; each year's budget ordinance names the department numbers in voucher numbers; the
// City's ACFRs on chicago.gov give the audited totals, when the site serves them. All of it is
// cached under data/raw/checkbooks/1714000/ and streamed back, so --offline reproduces a run.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { CHI, CHI_ACFR, CHI_BUDGET_DATASETS } from "./config.ts";

/** Rows dated in fiscal (calendar) year `fy`: itemized "MM/DD/YYYY" and yearly rollups "YYYY". */
export const yearWhere = (fy: number) => `(check_date = '${fy}' OR check_date like '%/${fy}')`;

export function chiQueries(
  fy: number,
): Record<"ledger" | "payees" | "monthly" | "total", SoqlQuery> {
  const base = { domain: CHI.domain, dataset: CHI.dataset };
  return {
    ledger: {
      ...base,
      select: [
        "department_name AS dept",
        "contract_number AS contract_no",
        "vendor_name AS payee",
        "substring(voucher_number, 1, 4) AS voucher_prefix",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      where: yearWhere(fy),
      group: ["department_name", "contract_number", "vendor_name", "voucher_prefix"],
      order: ["department_name", "contract_number", "vendor_name", "voucher_prefix"],
    },
    payees: {
      ...base,
      select: ["vendor_name AS payee", "sum(amount) AS total_amount", "count(*) AS records"],
      where: yearWhere(fy),
      group: ["vendor_name"],
      order: ["vendor_name"],
    },
    monthly: {
      ...base,
      select: [
        "substring(check_date, 1, 2) AS month_no",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      where: `check_date like '%/${fy}'`,
      group: ["month_no"],
      order: ["month_no"],
    },
    total: {
      ...base,
      select: [
        "length(check_date) AS date_length",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      where: yearWhere(fy),
      group: ["date_length"],
      order: ["date_length"],
    },
  };
}

export interface ChiLedgerRow {
  /** The payment's own department, "" when blank. */
  dept: string;
  /** Contract number, "DV" for a direct voucher, "" when blank. */
  contract: string;
  payee: string;
  /** First four characters of the voucher number ("PV27"), "" for yearly rollups. */
  voucherPrefix: string;
  cents: number;
  records: number;
}

export interface ChiYearData {
  fiscalYear: number;
  ledger: ChiLedgerRow[];
  payees: { payee: string; cents: number; records: number }[];
  monthly: { month: number; cents: number; records: number }[];
  /** By date format: 10 = itemized "MM/DD/YYYY", 4 = yearly rollup "YYYY". */
  total: { dateLength: number; cents: number; records: number }[];
  receipts: Record<"ledger" | "payees" | "monthly" | "total", string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export async function fetchChiYear(options: CacheOptions, fy: number): Promise<ChiYearData> {
  const q = chiQueries(fy);
  const dir = `${CHI.rawDir}/fy${fy}`;
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: ChiLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      dept: (r.dept ?? "").trim(),
      contract: (r.contract_no ?? "").trim(),
      payee: r.payee ?? "",
      voucherPrefix: (r.voucher_prefix ?? "").trim(),
      cents: parseCents(r.total_amount ?? ""),
      records: int(r.records),
    });
  const payees: ChiYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      payee: r.payee ?? "",
      cents: parseCents(r.total_amount ?? ""),
      records: int(r.records),
    });
  const monthly: ChiYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      month: int(r.month_no),
      cents: parseCents(r.total_amount ?? ""),
      records: int(r.records),
    });
  const total: ChiYearData["total"] = [];
  for await (const r of pagedRecords(pages.total))
    total.push({
      dateLength: int(r.date_length),
      cents: parseCents(r.total_amount ?? ""),
      records: int(r.records),
    });
  return {
    fiscalYear: fy,
    ledger,
    payees,
    monthly,
    total,
    receipts: {
      ledger: soqlUrl(q.ledger),
      payees: soqlUrl(q.payees),
      monthly: soqlUrl(q.monthly),
      total: soqlUrl(q.total),
    },
  };
}

export function contractsQuery(): SoqlQuery {
  return {
    domain: CHI.domain,
    dataset: CHI.contractsDataset,
    select: [
      "purchase_order_contract_number AS contract_no",
      "department AS contract_dept",
      "contract_type AS ctype",
      "count(*) AS records",
    ],
    group: ["purchase_order_contract_number", "department", "contract_type"],
    order: ["purchase_order_contract_number", "department", "contract_type"],
  };
}

export interface ContractInfo {
  /** Departments recorded on the contract's records, with record counts. */
  departments: Map<string, number>;
  /** Contract types recorded on the contract's records, with record counts. */
  types: Map<string, number>;
}

/** Revision-record labels that say what happened to a contract, not what it buys. */
const REVISION_TYPES = new Set(["MODIFICATION", "TIME EXTENSION", "ADD LINE ITEM", "CONVERTED"]);

/** The contract's type: the most frequent type on its records other than revision labels. */
export function contractType(info: ContractInfo | undefined): string {
  if (!info) return "";
  const types = [...info.types.entries()]
    .filter(([t]) => t !== "" && !REVISION_TYPES.has(t.toUpperCase()))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return types[0]?.[0].toUpperCase() ?? "";
}

/** The contract's department, only when its records name exactly one. */
export function contractDepartment(info: ContractInfo | undefined): string {
  if (!info) return "";
  const depts = [...info.departments.keys()].filter((d) => d !== "");
  return depts.length === 1 ? depts[0]! : "";
}

export async function fetchContracts(
  options: CacheOptions,
): Promise<{ contracts: Map<string, ContractInfo>; receipt: string }> {
  const q = contractsQuery();
  const pages = await fetchSoqlPages(options, q, `${CHI.rawDir}/contracts`, "contracts");
  const contracts = new Map<string, ContractInfo>();
  for await (const r of pagedRecords(pages)) {
    const key = (r.contract_no ?? "").trim();
    if (key === "") continue;
    const info = contracts.get(key) ?? { departments: new Map(), types: new Map() };
    const n = int(r.records);
    const dept = (r.contract_dept ?? "").trim();
    const type = (r.ctype ?? "").trim();
    info.departments.set(dept, (info.departments.get(dept) ?? 0) + n);
    info.types.set(type, (info.types.get(type) ?? 0) + n);
    contracts.set(key, info);
  }
  return { contracts, receipt: soqlUrl(q) };
}

/** Department numbers and names in a year's budget ordinance ("27" → "Department of Finance"). */
export async function fetchBudgetDepartments(
  options: CacheOptions,
  fy: number,
): Promise<{ departments: Map<string, string>; receipt: string; dataset: string }> {
  const dataset = CHI_BUDGET_DATASETS[fy];
  if (!dataset) throw new Error(`No budget ordinance dataset listed for ${fy}`);
  const q: SoqlQuery = {
    domain: CHI.domain,
    dataset,
    select: [
      "department_number AS dept_no",
      "department_description AS dept_name",
      "count(*) AS lines",
    ],
    group: ["department_number", "department_description"],
    order: ["department_number", "department_description"],
  };
  const pages = await fetchSoqlPages(options, q, `${CHI.rawDir}/budget`, `departments-fy${fy}`);
  const departments = new Map<string, string>();
  for await (const r of pagedRecords(pages)) {
    const no = Number.parseInt(r.dept_no ?? "", 10);
    if (!Number.isInteger(no)) continue;
    const key = String(no).padStart(2, "0");
    if (departments.has(key) && departments.get(key) !== r.dept_name)
      throw new Error(`Budget ${fy}: department ${key} has two names`);
    departments.set(key, (r.dept_name ?? "").trim());
  }
  return { departments, receipt: soqlUrl(q), dataset };
}

export const acfrRawPath = (fy: number) => `${CHI.rawDir}/acfr/acfr-${fy}.pdf`;

export interface AcfrReport {
  fiscalYear: number;
  /** Absolute path of the cached PDF, or null when the City's site did not serve it. */
  path: string | null;
}

/**
 * Cache the City's ACFR PDF for each year from chicago.gov. A year whose PDF the site will not
 * serve (or, offline, that was never downloaded) comes back with a null path, and its comparison
 * is left out; nothing is fetched from anywhere else.
 */
export async function fetchAcfrReports(options: CacheOptions): Promise<AcfrReport[]> {
  const reports: AcfrReport[] = [];
  for (const [key, r] of Object.entries(CHI_ACFR)) {
    const fy = Number(key);
    const rel = acfrRawPath(fy);
    const known = options.manifest.entries.some((e) => e.url === r.url);
    if (options.offline && !known) {
      reports.push({ fiscalYear: fy, path: null });
      continue;
    }
    try {
      await cacheFile(options, r.url, rel, `City of Chicago ACFR ${fy}`);
      reports.push({ fiscalYear: fy, path: join(options.repoRoot, rel) });
    } catch (error) {
      if (options.offline) throw error;
      options.log?.(`ACFR ${fy} not downloaded from ${r.url}: ${String(error)}`);
      reports.push({ fiscalYear: fy, path: null });
    }
  }
  return reports;
}

/** Throw unless the ACFR PDF at `path` prints the year's audited total expenditures. */
export function checkAcfrTotal(fy: number, path: string): void {
  const text = execFileSync("pdftotext", ["-layout", path, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  const total = CHI_ACFR[fy]!.totalExpendituresThousands.toLocaleString("en-US");
  if (!text.includes(total))
    throw new Error(`ACFR ${fy}: the City's PDF does not show total expenditures of ${total}`);
}
