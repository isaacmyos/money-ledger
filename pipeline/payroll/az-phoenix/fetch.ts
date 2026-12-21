// Cache Phoenix's payroll (config.ts) under data/raw/payroll/phoenix/: each calendar year's
// "Employee Compensation Report" CSV, read from the portal's download link (which redirects to its
// file store on s3.amazonaws.com), with 10 seconds between downloads (robots.txt Crawl-delay).
//
// The City's files carry each employee's name in their first column. Phoenix's portal disallows
// its CKAN API and datastore in robots.txt, so nothing can be summed on the server, and the files
// must stream through. They are never stored as published: `withoutNames` rewrites each file as it
// arrives, dropping the Name column and putting in its place two numbers, the row's own number and
// the number of the first row in the same file with the same name (the person key, as
// `min(row) OVER (PARTITION BY name)` would give on a server). The names live only in one map in
// memory while a file streams, and are gone when it ends. The cached file, the manifest's sha256
// and everything after are of the rewritten file; no name is written to disk.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { PHX, PHX_RESOURCES, resourceUrl } from "./config.ts";
import { curl, textTransform } from "../../lib/fetch/index.ts";
import { itemAt } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

/** The name column the City's files open with, and the two columns put in its place. */
export const NAME_COLUMN = "Name";
export const KEY_COLUMNS = ["Row", "Person"] as const;

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/**
 * CSV text without the Name column: "Row,Person,<the other columns>". Row counts data rows from 1;
 * Person is the Row of the first row whose name, spaces collapsed and case ignored, is the same.
 * A blank name ties nothing together: Person is the row's own number. A file with no Name column,
 * or with a second column whose header mentions a name, stops the download.
 */
export async function* withoutNames(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let nameAt = -1;
  let width = 0;
  let row = 0;
  const firstRow = new Map<string, number>();
  for await (const cells of csvRows(chunks)) {
    if (nameAt < 0) {
      const header = cells.map((c) => c.trim());
      nameAt = header.indexOf(NAME_COLUMN);
      if (nameAt < 0) throw new Error(`No ${NAME_COLUMN} column: ${header.join(", ")}`);
      const others = header.filter((_, i) => i !== nameAt);
      const named = others.find((h) => /name/i.test(h));
      if (named !== undefined) throw new Error(`A second name column: ${named}`);
      width = header.length;
      yield `${[...KEY_COLUMNS, ...others].map(quote).join(",")}\n`;
      continue;
    }
    row++;
    if (cells.length !== width) throw new Error(`Row ${row}: ${cells.length} cells, not ${width}`);
    const name = itemAt(cells, nameAt).replace(/\s+/g, " ").trim().toUpperCase();
    let person = row;
    if (name !== "") {
      const seen = firstRow.get(name);
      if (seen === undefined) firstRow.set(name, row);
      else person = seen;
    }
    const others = cells.filter((_, i) => i !== nameAt);
    yield `${[String(row), String(person), ...others].map(quote).join(",")}\n`;
  }
  if (nameAt < 0) throw new Error("Empty file");
}

/**
 * A download through curl whose body is the file without names (`withoutNames`): the names never
 * reach the disk. Node's fetch through the workspace proxy crashed between crawl-delayed requests on
 * this portal (pipeline/checkbooks/az-phoenix/fetch.ts). The body errors if curl fails, so a cut file
 * is never cached.
 */
export const strippingFetch = curl({ transform: textTransform(withoutNames) });

export interface PhxRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
}

export const csvPath = (y: number) => `${PHX.rawDir}/compensation-${y}.csv`;

export async function fetchPhoenix(
  o: PayrollFetchOptions,
  years: readonly number[],
): Promise<PhxRaw> {
  const opts: PayrollFetchOptions = {
    ...o,
    pauseMs: PHX.pauseMs,
    transport: o.transport ?? strippingFetch,
  };
  const out: PhxRaw["years"] = [];
  for (const y of years) {
    const { entry, path } = await cachePayrollFile(
      opts,
      resourceUrl(y),
      csvPath(y),
      `Employee Compensation Report ${y} CSV (resource ${PHX_RESOURCES[y]}), stored without its Name column`,
    );
    out.push({ year: y, path, entry });
  }
  return { years: out };
}

// npx tsx pipeline/payroll/az-phoenix/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(PHX);
  await fetchPhoenix(
    o,
    Object.keys(PHX_RESOURCES).map((y) => Number(y)),
  );
  writeManifest(o, PHX);
}
