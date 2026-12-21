// Cache Maryland's positions (config.ts) under data/raw/payroll/md/: every row of "State of Maryland
// Full Time Equivalents" (already a count by budget program, with no names), the server's own sums
// by year, the dataset's metadata, and the Department of Budget and Management's State Budget
// Highlights for fiscal 2022 to 2027, read for their position summaries. 1.5 seconds between
// requests (robots.txt Crawl-delay 1).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { MD, MD_BOOKS, metaUrl, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface MdRaw {
  rows: Cached;
  totals: Cached;
  meta: Cached;
  books: Map<number, Cached>;
}

export const rowsPath = "data/raw/payroll/md/positions.csv";
export const totalsPath = "data/raw/payroll/md/totals.json";
export const metaPath = "data/raw/payroll/md/metadata.json";

export async function fetchMaryland(o: PayrollFetchOptions): Promise<MdRaw> {
  const opts = { ...o, pauseMs: MD.pauseMs };
  const meta = await cachePayrollFile(
    opts,
    metaUrl,
    metaPath,
    "State of Maryland Full Time Equivalents: the dataset's metadata (opendata.maryland.gov)",
  );
  const rows = await cachePayrollFile(
    opts,
    rowsUrl,
    rowsPath,
    "State of Maryland Full Time Equivalents: every budget program's count, fiscal 2017 to 2027 (opendata.maryland.gov, SoQL)",
  );
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    totalsPath,
    "State of Maryland Full Time Equivalents: programs and full-time equivalents by fiscal year, summed on the State's server (SoQL)",
  );
  const books = new Map<number, Cached>();
  for (const b of MD_BOOKS)
    books.set(
      b.book,
      await cachePayrollFile(
        opts,
        b.url,
        b.path,
        `Maryland State Budget Highlights, fiscal ${b.book} (Department of Budget and Management)`,
      ),
    );
  return { rows, totals, meta, books };
}

// npx tsx pipeline/payroll/md/fetch.ts: download (or verify) the files, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(MD);
  await fetchMaryland(o);
  writeManifest(o, MD);
}
