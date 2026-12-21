// Phoenix's downloads. Every CSV resource of the two City Checkbook datasets is streamed to
// data/raw/checkbooks/0455000/<dataset>/<resource id>.csv through cacheFile (sha256 in the
// manifest; the portal answers the download link with a redirect to its file store, which fetch
// follows), then read back one record at a time, so --offline reproduces a run. Requests to the
// portal are spaced by its robots.txt crawl delay (10 seconds).
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { csvRows } from "../lib/csv-stream.ts";
import {
  cacheFile,
  curl,
  type FetchContext,
  paced,
  type Transport,
} from "../../lib/fetch/index.ts";
import { PHX, PHX_RESOURCES, resourceUrl, type PhxDataset } from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, lastOf, must } from "../../../shared/must.ts";

export interface PhxFile {
  dataset: PhxDataset;
  resourceId: string;
  url: string;
  relPath: string;
  path: string;
}

export const fileRelPath = (dataset: PhxDataset, id: string) =>
  `${PHX.rawDir}/${dataset}/${id}.csv`;

/** Every resource, in sitemap order, cached. */
export async function fetchPhxFiles(options: FetchContext): Promise<PhxFile[]> {
  const out: PhxFile[] = [];
  for (const dataset of Object.keys(PHX_RESOURCES) as PhxDataset[])
    for (const id of PHX_RESOURCES[dataset]) {
      const url = resourceUrl(dataset, id);
      const relPath = fileRelPath(dataset, id);
      await cacheFile(options, url, relPath, `Phoenix ${dataset} resource ${id}`);
      out.push({ dataset, resourceId: id, url, relPath, path: join(options.repoRoot, relPath) });
    }
  return out;
}

/**
 * Downloads through curl: Node's fetch through the workspace proxy crashed (an undici assertion
 * when an idle connection closed) between the portal's crawl-delayed requests. Only requests to
 * the portal wait its crawl delay; the file store its download links redirect to does not.
 */
export const portalTransport = (delayMs: number): Transport =>
  paced(delayMs, { inner: curl(), host: PHX.domain });

/** One payment line, with the fields the pipeline uses. */
export interface PhxLine {
  /** Check or payment date, "YYYY-MM-DD". */
  date: string;
  dept: string;
  vendor: string;
  /** Commitment item name (in the earliest files, "Description" or "G/L Description"). */
  item: string;
  cents: number;
}

/**
 * The column headers the files use, by position of date, department, vendor, item and amount.
 * The January-June 2017 file adds Vendor ID Number, Document Nbr and Fund Center, which are not
 * used.
 */
export const HEADERS: readonly { header: string; columns: readonly number[] }[] = [
  {
    header: "Check/Payment Date|Dept. Descrptn|Vendor Name|Commitmt Item Name|Invoice Net Amt",
    columns: [0, 1, 2, 3, 4],
  },
  {
    header: "Chk/ACH Dt|Dept. Descrptn|Vendor Name|Commitmt Item Name|Invoice Net Amt",
    columns: [0, 1, 2, 3, 4],
  },
  { header: "Date|Department|Vendor Display|Description|Amount", columns: [0, 1, 2, 3, 4] },
  { header: "Date|Department|Vendor Display|G/L Description|Amount", columns: [0, 1, 2, 3, 4] },
  {
    header:
      "Check/Payment Date|Vendor ID Number|Document Nbr|Fund Center|Dept. Descrptn|Vendor Name|Commitmt Item Name|Invoice Net Amt",
    columns: [0, 4, 5, 6, 7],
  },
];

/** "2014-01-02T00:00:00", "2014-01-02" or "1/9/2019" → "YYYY-MM-DD". */
export function paymentDate(text: string): string {
  const t = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(T00:00:00)?$/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (us) return `${us[3]}-${capture(us, 1).padStart(2, "0")}-${capture(us, 2).padStart(2, "0")}`;
  throw new Error(`Not a payment date: "${text}"`);
}

/** Amounts as the files write them: "1,395.66", "$138.11", "-$7.17", " (1,040.26) ", "26". */
export function amountCents(text: string): number {
  const t = text.trim();
  const paren = /^\((.*)\)$/.exec(t);
  if (paren) return -parseCents(capture(paren, 1));
  if (!/^-?\$?[\d,]+(\.\d{1,2})?$/.test(t)) throw new Error(`Not an amount: "${text}"`);
  return parseCents(t);
}

export interface PhxFileRead {
  lines: number;
  cents: number;
  /** A closing row with only an amount (six files carry one): the file's own total. */
  totalRow: number | null;
  /** Rows with every field empty. */
  blankRows: number;
}

/**
 * Every payment line of a cached file, streamed one record at a time. Blank rows are skipped; a
 * closing row with only an amount is the file's own total, returned in `read` and not counted.
 */
export async function* phxLines(path: string, read: PhxFileRead): AsyncGenerator<PhxLine> {
  let cols: readonly number[] | null = null;
  const chunks = createReadStream(path, { encoding: "utf8", highWaterMark: 1 << 20 });
  for await (const row of csvRows(chunks as AsyncIterable<string>)) {
    if (!cols) {
      const header = row.map((h) => h.trim()).join("|");
      const known = HEADERS.find((h) => h.header === header);
      if (!known) throw new Error(`${path}: unexpected header ${header}`);
      cols = known.columns;
      continue;
    }
    if (row.every((f) => f.trim() === "")) {
      read.blankRows += 1;
      continue;
    }
    if (row.slice(0, -1).every((f) => f.trim() === "")) {
      if (read.totalRow !== null) throw new Error(`${path}: two total rows`);
      read.totalRow = amountCents(lastOf(row));
      continue;
    }
    if (row.length !== Math.max(...cols) + 1)
      throw new Error(`${path}: a row of ${row.length} fields`);
    const [d, dept, vendor, item, amount] = cols.map((i) => row[i] ?? "");
    const line: PhxLine = {
      date: paymentDate(must(d, "d")),
      dept: must(dept, "dept").replace(/\s+/g, " ").trim(),
      vendor: must(vendor, "vendor"),
      item: must(item, "item").replace(/\s+/g, " ").trim(),
      cents: amountCents(must(amount, "amount")),
    };
    read.lines += 1;
    read.cents += line.cents;
    yield line;
  }
}
