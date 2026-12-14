// Kansas City's queries. A fiscal year (May to April) takes May-December from one calendar year's
// Vendor Payments dataset and January-April from the next. Each of those two slices is summed on
// the portal three ways: by payment and its fund, cost center, account and check total (the
// ledger: agencies, categories, payees and months), by payment and check total alone (the checks:
// the year's total, read separately), and in one row (row count, line sum and date range). Each
// dataset's whole date range is read once too, to show no payment sits outside its calendar year.
// Everything is cached under data/raw/checkbooks/2938000/ and streamed back, so --offline
// reproduces a run. The portal's robots.txt (Crawl-delay: 1) allows /resource/; every request
// waits KC.crawlDelayMs first.
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { type CacheOptions } from "../lib/stream-download.ts";
import { KC, KC_DATASETS, datasetFor, type KcDataset } from "./config.ts";

export interface Slice {
  dataset: KcDataset;
  /** "may-dec" (from the earlier calendar year) or "jan-apr". */
  part: "may-dec" | "jan-apr";
  from: string;
  to: string;
}

/** The two slices of fiscal year `fy`: May-December of fy-1 and January-April of fy. */
export function slicesOf(fy: number): Slice[] {
  return [
    {
      dataset: datasetFor(fy - 1),
      part: "may-dec",
      from: `${fy - 1}-05-01T00:00:00`,
      to: `${fy}-01-01T00:00:00`,
    },
    {
      dataset: datasetFor(fy),
      part: "jan-apr",
      from: `${fy}-01-01T00:00:00`,
      to: `${fy}-05-01T00:00:00`,
    },
  ];
}

export const sliceWhere = (s: Slice) => `payment_date >= '${s.from}' AND payment_date < '${s.to}'`;

/** Columns that identify where a line was charged. */
const LEDGER_KEYS = [
  "payment_no",
  "payment_date",
  "payment_method",
  "vendor_name",
  "fund",
  "fund_descr",
  "deptid",
  "deptid_descr",
  "account",
  "account_descr",
];

export type QueryName = "ledger" | "checks" | "span";

export function sliceQueries(s: Slice): Record<QueryName, SoqlQuery> {
  const base = { domain: KC.domain, dataset: s.dataset.id, where: sliceWhere(s) };
  const check = s.dataset.checkColumn;
  const line = s.dataset.lineColumn;
  return {
    ledger: {
      ...base,
      select: [
        ...LEDGER_KEYS,
        `${check} AS check_total`,
        "count(*) AS line_count",
        `sum(${line}) AS line_sum`,
      ],
      group: [...LEDGER_KEYS, check],
      order: [...LEDGER_KEYS, check],
    },
    checks: {
      ...base,
      select: ["payment_no", `${check} AS check_total`, "count(*) AS line_count"],
      group: ["payment_no", check],
      order: ["payment_no", check],
    },
    span: {
      ...base,
      select: [
        "count(*) AS line_count",
        `sum(${line}) AS line_sum`,
        "count(distinct payment_no) AS payments",
        "min(payment_date) AS first_paid",
        "max(payment_date) AS last_paid",
      ],
      order: [],
    },
  };
}

/** A whole dataset's row count and date range. */
export function datasetSpanQuery(d: KcDataset): SoqlQuery {
  return {
    domain: KC.domain,
    dataset: d.id,
    select: [
      "count(*) AS line_count",
      "min(payment_date) AS first_paid",
      "max(payment_date) AS last_paid",
    ],
    order: [],
  };
}

export interface LedgerRow {
  paymentNo: string;
  /** ISO date of the payment. */
  date: string;
  method: string;
  vendor: string;
  fund: string;
  fundName: string;
  deptid: string;
  deptName: string;
  account: string;
  accountName: string;
  checkCents: number;
  lines: number;
  lineCents: number;
}

export interface SliceData {
  slice: Slice;
  ledger: LedgerRow[];
  /** Rows of the checks query: payment, a check total it carries, and on how many lines. */
  checks: { paymentNo: string; checkCents: number; lines: number }[];
  span: { lines: number; lineCents: number; payments: number; first: string; last: string };
  receipts: Record<QueryName, string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);
const cents = (text: string | undefined) =>
  text === undefined || text === "" ? 0 : parseCents(text);
const tidy = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

export const yearDir = (fy: number) => `${KC.rawDir}/fy${fy}`;

export async function fetchSlice(options: CacheOptions, fy: number, s: Slice): Promise<SliceData> {
  const q = sliceQueries(s);
  const dir = yearDir(fy);
  const name = (n: QueryName) => `${s.part}-${s.dataset.calendarYear}-${n}`;
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, name("ledger")),
    checks: await fetchSoqlPages(options, q.checks, dir, name("checks")),
    span: await fetchSoqlPages(options, q.span, dir, name("span")),
  };
  const ledger: LedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      paymentNo: tidy(r.payment_no),
      date: (r.payment_date ?? "").slice(0, 10),
      method: tidy(r.payment_method),
      vendor: r.vendor_name ?? "",
      fund: tidy(r.fund),
      fundName: tidy(r.fund_descr),
      deptid: tidy(r.deptid),
      deptName: tidy(r.deptid_descr),
      account: tidy(r.account),
      accountName: tidy(r.account_descr),
      checkCents: cents(r.check_total),
      lines: int(r.line_count),
      lineCents: cents(r.line_sum),
    });
  const checks: SliceData["checks"] = [];
  for await (const r of pagedRecords(pages.checks))
    checks.push({
      paymentNo: tidy(r.payment_no),
      checkCents: cents(r.check_total),
      lines: int(r.line_count),
    });
  let span: SliceData["span"] | undefined;
  for await (const r of pagedRecords(pages.span))
    span = {
      lines: int(r.line_count),
      lineCents: cents(r.line_sum),
      payments: int(r.payments),
      first: (r.first_paid ?? "").slice(0, 10),
      last: (r.last_paid ?? "").slice(0, 10),
    };
  if (!span) throw new Error(`FY${fy} ${s.part}: the span query returned no row`);
  return {
    slice: s,
    ledger,
    checks,
    span,
    receipts: { ledger: soqlUrl(q.ledger), checks: soqlUrl(q.checks), span: soqlUrl(q.span) },
  };
}

export const datasetSpanDir = `${KC.rawDir}/datasets`;

export async function fetchDatasetSpans(
  options: CacheOptions,
): Promise<{ dataset: KcDataset; lines: number; first: string; last: string; receipt: string }[]> {
  const out = [];
  for (const d of KC_DATASETS) {
    const q = datasetSpanQuery(d);
    const pages = await fetchSoqlPages(options, q, datasetSpanDir, `cy${d.calendarYear}-span`);
    for await (const r of pagedRecords(pages))
      out.push({
        dataset: d,
        lines: int(r.line_count),
        first: (r.first_paid ?? "").slice(0, 10),
        last: (r.last_paid ?? "").slice(0, 10),
        receipt: soqlUrl(q),
      });
  }
  return out;
}

/**
 * A fetch that waits the crawl delay before every request it sends. Requests run one at a time and
 * each response is read to the end before the next call, so this keeps at least `delayMs` between
 * the end of one request and the start of the next.
 */
export function politeFetch(delayMs: number, inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return inner(input, init);
  };
}
