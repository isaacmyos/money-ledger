// Oklahoma's payroll comes from data.ok.gov's CKAN DataStore, summed on the portal with
// datastore_search_sql (config.ts). For every fiscal year read, three queries are cached as JSON:
// - months: each table's report months, as written, with lines and amounts (all rows, so a table
//   that holds more or other months than config.ts says shows up);
// - panel: lines and amounts by month, agency and account, with the agency's and account's names
//   (the year's totals, the accounts to map and the checks for missing agency-months);
// - people: people paid regular pay by month and agency (counts only).
// For a published year, and a complete one held back, the person list is read too, in pages of 32,000 rows: one row per person
// key and agency with the year's regular, overtime, other and non-pay sums, June's regular pay and
// the regular pay on each regular-pay account. The person key is the first 16 hex digits of an MD5
// hash the portal computes from a salt and the last name and initials; the salt is made up for each
// fetch of a year and never stored, so the key ties a person's lines together within that year and
// nothing else. Names never leave the portal. The portal echoes each query in its answer, so the
// salt is written as SALT in the cached page as soon as it arrives (the cache, the manifest's
// sha256 and everything after are of that masked copy), and the manifest records the person-list
// URLs the same way; a year's pages are reused only together, and fetched again together.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sha256OfFile } from "../../checkbooks/lib/stream-download.ts";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  OK,
  OK_CATEGORIES,
  OK_LAYOUTS,
  OK_PAY_TYPES,
  OK_YEARS,
  withPersons,
  type OkTable,
  type OkYear,
} from "./config.ts";

export const SALT_PLACEHOLDER = "SALT";

const sqlString = (s: string) => `'${s.replace(/'/g, "''")}'`;
const col = (name: string) => `"${name.replace(/"/g, '""')}"`;
/** A text field with the quotes some files wrap values in, and spaces, removed. */
const bare = (x: string) => `translate(${x},'" ','')`;
/** One initial, upper case; '' when the field is empty. */
const initial = (x: string) => `CASE WHEN ${x} IS NULL THEN '' ELSE left(upper(${bare(x)}),1) END`;
/** The amount as a number: "$1,234.50", "-12.5" and "(12.50)" all read. */
const amount = (x: string) =>
  `(CASE WHEN ${x} LIKE '%(%' THEN -1 ELSE 1 END)*(CASE WHEN translate(${x},'$,()" ','')='' THEN NULL ELSE translate(${x},'$,()" ','') END)::numeric`;

/** The columns a query needs from every table, as (alias, layout field). */
type Field =
  | "agency"
  | "agencyName"
  | "last"
  | "first"
  | "middle"
  | "account"
  | "accountName"
  | "amount"
  | "report";
const ALIAS: Record<Field, string> = {
  agency: "a",
  agencyName: "an",
  last: "l",
  first: "f",
  middle: "m",
  account: "ac",
  accountName: "ad",
  amount: "amt",
  report: "r",
};

/**
 * Every table's lines for the year, with the month index (0 = July) and the named fields as text.
 * Filtered to the months config.ts reads from each table, or all lines with the table's index.
 */
function union(y: OkYear, fields: readonly Field[], filtered: boolean): string {
  let before = 0;
  return y.tables
    .map((t, ti) => {
      const c = OK_LAYOUTS[t.layout];
      const report = `${col(c.report)}::text`;
      const mo =
        t.months.length === 1
          ? `${before}`
          : `CASE ${report} ${t.months.map((m, i) => `WHEN ${sqlString(m)} THEN ${before + i}`).join(" ")} ELSE -1 END`;
      before += t.months.length;
      const where = !filtered
        ? ""
        : t.months.length === 1
          ? ` WHERE ${report}=${sqlString(t.months[0]!)}`
          : ` WHERE ${report} IN(${t.months.map(sqlString).join(",")})`;
      const cols = fields.map((k) => `${col(c[k])}::text ${ALIAS[k]}`).join(",");
      return `SELECT ${filtered ? "" : `${ti} t,`}${mo} mo,${cols} FROM ${col(t.id)}${where}`;
    })
    .join(" UNION ALL ");
}

/** The year's lines, with the amount read, the agency and account bare and the name in parts. */
function lines(y: OkYear, fields: readonly Field[], filtered = true): string {
  const out: string[] = [filtered ? "mo" : "t,mo"];
  for (const k of fields) {
    if (k === "agency") out.push(`${bare("a")} a`);
    else if (k === "agencyName") out.push(`translate(an,'"','') an`);
    else if (k === "last") out.push(`upper(${bare("CASE WHEN l IS NULL THEN '' ELSE l END")}) l`);
    else if (k === "first") out.push(`${initial("f")} f`);
    else if (k === "middle") out.push(`${initial("m")} m`);
    else if (k === "account") out.push(`${bare("ac")} ac`);
    else if (k === "accountName") out.push(`translate(ad,'"','') ad`);
    else if (k === "amount") out.push(`${amount("amt")} v`);
    else out.push("r");
  }
  return `SELECT ${out.join(",")} FROM (${union(y, fields, filtered)}) u`;
}

export function monthsSql(y: OkYear): string {
  return `SELECT t,r,count(*) n,sum(v) s FROM (${lines(y, ["report", "amount"], false)}) x GROUP BY 1,2 ORDER BY 1,2`;
}
export function panelSql(y: OkYear): string {
  return `SELECT mo,a,ac,count(*) n,sum(v) s,max(an) an,max(ad) ad FROM (${lines(y, ["agency", "agencyName", "account", "accountName", "amount"])}) x GROUP BY 1,2,3 ORDER BY 1,2,3`;
}
const NAME_FIELDS: readonly Field[] = ["agency", "last", "first", "middle", "account", "amount"];

const REGULAR = Object.entries(OK_PAY_TYPES)
  .filter(([, k]) => k === "regular")
  .map(([a]) => a);
const inList = (accounts: readonly string[]) => `ac IN(${accounts.map(sqlString).join(",")})`;
const ofKind = (kind: string) =>
  Object.entries(OK_PAY_TYPES)
    .filter(([, k]) => k === kind)
    .map(([a]) => a);

export function peopleSql(y: OkYear): string {
  return `SELECT mo,a,count(*) n FROM (SELECT mo,a,l,f,m,sum(CASE WHEN ${inList(REGULAR)} THEN v ELSE 0 END) r FROM (${lines(y, NAME_FIELDS)}) x GROUP BY 1,2,3,4,5) p WHERE r>0 GROUP BY 1,2 ORDER BY 1,2`;
}

/** The person list's columns, in the order of each row's comma-separated value. */
export const PERSON_COLUMNS = [
  "key",
  "agency",
  "regular",
  "overtime",
  "other",
  "notPay",
  "juneRegular",
  ...OK_CATEGORIES.map((c) => `a${c.account}`),
] as const;

export function personSql(y: OkYear, salt: string, page: number): string {
  const june = y.tables.reduce((s, t) => s + t.months.length, 0) - 1;
  const paid = [...REGULAR, ...ofKind("overtime"), ...ofKind("other")];
  const sums = [
    `sum(CASE WHEN ${inList(REGULAR)} THEN v ELSE 0 END)`,
    `sum(CASE WHEN ${inList(ofKind("overtime"))} THEN v ELSE 0 END)`,
    `sum(CASE WHEN ${inList(ofKind("other"))} THEN v ELSE 0 END)`,
    `sum(CASE WHEN ${inList(paid)} THEN 0 ELSE v END)`,
    `sum(CASE WHEN mo = ${june} AND ${inList(REGULAR)} THEN v ELSE 0 END)`,
    ...OK_CATEGORIES.map((c) => `sum(CASE WHEN ac = ${sqlString(c.account)} THEN v ELSE 0 END)`),
  ];
  const key = `left(md5(concat_ws('|',${sqlString(salt)},l,f,m)),16)`;
  return `SELECT concat_ws(',',k,a,${sums.map((_, i) => `s${i}`).join(",")}) v FROM (SELECT ${key} k,a,${sums.map((s, i) => `${s} s${i}`).join(",")} FROM (${lines(y, NAME_FIELDS)}) x GROUP BY 1,2) g ORDER BY 1 LIMIT ${OK.pageRows} OFFSET ${page * OK.pageRows}`;
}

/** The API URL for a query; spaces written "+" (the portal's query string reads them so), to keep
 * the longest queries under the host's URL limit of about 8,000 characters. */
export const sqlUrl = (sql: string) =>
  `${OK.portal}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(sql).replace(/%20/g, "+")}`;

const yearDir = (fy: number) => `${OK.rawDir}/fy${fy}`;
export const monthsPath = (fy: number) => `${yearDir(fy)}/months.json`;
export const panelPath = (fy: number) => `${yearDir(fy)}/panel.json`;
export const peoplePath = (fy: number) => `${yearDir(fy)}/people.json`;
export const personPath = (fy: number, page: number) => `${yearDir(fy)}/persons-${page + 1}.json`;

export interface OkRawYear {
  year: OkYear;
  months: { entry: RawFileEntry; path: string };
  panel: { entry: RawFileEntry; path: string };
  people: { entry: RawFileEntry; path: string };
  /** The person list's pages, for a published year or a complete one held back. */
  persons: { entry: RawFileEntry; path: string }[];
}

/** Records in a cached DataStore answer; a truncated or failed answer stops the run. */
export async function records<T>(path: string): Promise<T[]> {
  const { readFile } = await import("node:fs/promises");
  const body = JSON.parse(await readFile(path, "utf8")) as {
    success?: boolean;
    result?: { records?: T[]; records_truncated?: boolean };
  };
  if (body.success !== true || !Array.isArray(body.result?.records))
    throw new Error(`${path}: not a successful DataStore answer`);
  if (body.result.records_truncated === true) throw new Error(`${path}: the answer was cut short`);
  return body.result.records;
}

/**
 * Write the salt as SALT in a cached person-list page (the portal echoes the query) and return
 * the masked copy's sha256 and size.
 */
export async function maskSalt(
  path: string,
  salt: string,
): Promise<{ sha256: string; bytes: number }> {
  const text = readFileSync(path, "utf8");
  if (!/^[0-9a-f]{32}$/.test(salt)) throw new Error("Not a salt");
  writeFileSync(path, text.split(salt).join(SALT_PLACEHOLDER));
  return sha256OfFile(path);
}

/** A year's person-list pages, reused when every page is cached and verified, else fetched. */
async function cachePersons(
  o: PayrollFetchOptions,
  y: OkYear,
): Promise<{ entry: RawFileEntry; path: string }[]> {
  const masked = (page: number) => sqlUrl(personSql(y, SALT_PLACEHOLDER, page));
  const label = (page: number) =>
    `State of Oklahoma payroll, fiscal ${y.fy}: person list page ${page + 1} (DataStore SQL; key hashed on the portal with a salt not stored)`;
  // Reuse: consecutive pages from the first, every one verified, the last one short.
  const cached: { entry: RawFileEntry; path: string }[] = [];
  for (let page = 0; ; page++) {
    const entry = o.manifest.entries.find((e) => e.url === masked(page));
    const path = join(o.repoRoot, personPath(y.fy, page));
    if (entry === undefined || !existsSync(path)) break;
    if ((await sha256OfFile(path)).sha256 !== entry.sha256) break;
    cached.push({ entry: { ...entry, label: label(page), path: personPath(y.fy, page) }, path });
    if ((await records(path)).length < OK.pageRows) {
      const extra = o.manifest.entries.find((e) => e.url === masked(page + 1));
      if (extra === undefined) return cached;
      break;
    }
  }
  if (o.offline) throw new Error(`Offline and no verified cached person list for fiscal ${y.fy}`);
  // Fetch every page again with a new salt; drop the year's old page entries first.
  const salt = randomBytes(16).toString("hex");
  o.manifest.entries = o.manifest.entries.filter(
    (e) => !e.path.startsWith(`${yearDir(y.fy)}/persons-`),
  );
  const out: { entry: RawFileEntry; path: string }[] = [];
  for (let page = 0; ; page++) {
    const real = sqlUrl(personSql(y, salt, page));
    const got = await cachePayrollFile(
      { ...o, pauseMs: OK.pauseMs },
      real,
      personPath(y.fy, page),
      label(page),
    );
    // The cached page and the manifest keep the query with the salt masked.
    const i = o.manifest.entries.findIndex((e) => e.url === real);
    const entry = {
      ...o.manifest.entries[i]!,
      url: masked(page),
      ...(await maskSalt(got.path, salt)),
    };
    o.manifest.entries.splice(i, 1, entry);
    out.push({ entry, path: got.path });
    const n = (await records(got.path)).length;
    if (n < OK.pageRows) break;
    if (page > 20) throw new Error(`Fiscal ${y.fy}: more person-list pages than expected`);
  }
  return out;
}

export async function fetchOk(o: PayrollFetchOptions): Promise<OkRawYear[]> {
  const out: OkRawYear[] = [];
  const opts = { ...o, pauseMs: OK.pauseMs };
  const used = new Set<string>();
  for (const y of OK_YEARS) {
    const what = `State of Oklahoma payroll, fiscal ${y.fy}`;
    const months = await cachePayrollFile(
      opts,
      sqlUrl(monthsSql(y)),
      monthsPath(y.fy),
      `${what}: lines and amounts by file and report month (DataStore SQL)`,
    );
    const panel = await cachePayrollFile(
      opts,
      sqlUrl(panelSql(y)),
      panelPath(y.fy),
      `${what}: lines and amounts by report month, agency and account (DataStore SQL)`,
    );
    const people = await cachePayrollFile(
      opts,
      sqlUrl(peopleSql(y)),
      peoplePath(y.fy),
      `${what}: people paid regular pay by report month and agency (DataStore SQL, counts only)`,
    );
    const persons = withPersons(y) ? await cachePersons(o, y) : [];
    for (const x of [months, panel, people, ...persons]) used.add(x.entry.url);
    out.push({ year: y, months, panel, people, persons });
  }
  // Entries of queries no longer made (an earlier form of a query) leave the manifest.
  o.manifest.entries = o.manifest.entries.filter((e) => used.has(e.url));
  return out;
}

export type { OkTable };
