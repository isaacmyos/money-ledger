// Cache New Mexico's payroll (config.ts) under data/raw/payroll/nm/: each fiscal year's employee
// snapshot from the Sunshine Portal's export (https://ssp.nm.gov/api/export/employees?year=<fy>,
// linked from https://ssp.nm.gov/data-download), two seconds apart.
//
// The export's first column is Name: "Classified Employee" for every classified employee, "***
// VACANT ***" for a vacant position, and the person's own name for everyone else (exempt staff,
// elected officials, judges). The portal offers no aggregate of its own by organization and title,
// so each file must stream through. It is never stored as published: `withoutNames` rewrites the
// file as it arrives, dropping the Name column and putting in its place a row number and the kind
// of name the row had (classified, vacant or named), never the name. Nothing else about the name
// is kept, not even a hash: a filled position is one person (config.ts). The cached file, the
// manifest's sha256 and everything after are of the rewritten file; no name is written to disk.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { NM, NM_NAME_KIND, branchesUrl, exportUrl } from "./config.ts";
import { curl, textTransform } from "../../lib/fetch/index.ts";
import { firstOf, itemAt } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

/** The export's name column, and the two columns put in its place. */
export const NAME_COLUMN = "Name";
export const KEY_COLUMNS = ["Row", "Name Kind"] as const;

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** The kind of name a row has: the two placeholders the State writes, or a person's name. */
export function nameKind(name: string): "classified" | "vacant" | "named" | "blank" {
  const n = name.replace(/\s+/g, " ").trim().toUpperCase();
  if (n === "") return "blank";
  if (n === NM_NAME_KIND.classified) return "classified";
  if (n === NM_NAME_KIND.vacant) return "vacant";
  return "named";
}

/**
 * CSV text without the Name column: "Row,Name Kind,<the other columns>". Row counts data rows from
 * 1. A file with no Name column, or with a second column whose header mentions a name, stops the
 * download, as does a row of the wrong width.
 */
export async function* withoutNames(chunks: AsyncIterable<string>): AsyncGenerator<string> {
  let nameAt = -1;
  let width = 0;
  let row = 0;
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
    if (cells.length === 1 && firstOf(cells).trim() === "") continue;
    row++;
    if (cells.length !== width) throw new Error(`Row ${row}: ${cells.length} cells, not ${width}`);
    const kind = nameKind(itemAt(cells, nameAt));
    const others = cells.filter((_, i) => i !== nameAt);
    yield `${[String(row), kind, ...others].map(quote).join(",")}\n`;
  }
  if (nameAt < 0) throw new Error("Empty file");
}

/**
 * A download through curl whose body is the file without names (`withoutNames`): the names never
 * reach the disk. The body errors if curl fails, so a cut file is never cached.
 */
export const strippingFetch = curl({ transform: textTransform(withoutNames) });

export interface NmRaw {
  years: { fy: number; path: string; entry: RawFileEntry }[];
  /** The portal's own summary by branch for each year (positions, filled, vacant, salaries). */
  branches: { fy: number; path: string; entry: RawFileEntry }[];
}

export const csvPath = (fy: number) => `${NM.rawDir}/employees-fy${fy}.csv`;
export const branchesPath = (fy: number) => `${NM.rawDir}/branches-fy${fy}.csv`;

export async function fetchNm(o: PayrollFetchOptions, years: readonly number[]): Promise<NmRaw> {
  const opts: PayrollFetchOptions = {
    ...o,
    pauseMs: NM.pauseMs,
    transport: o.transport ?? strippingFetch,
  };
  const out: NmRaw["years"] = [];
  for (const fy of years) {
    const { entry, path } = await cachePayrollFile(
      opts,
      exportUrl(fy),
      csvPath(fy),
      `Sunshine Portal employee export, fiscal ${fy}, stored without its Name column`,
    );
    out.push({ fy, path, entry });
  }
  // The branch summaries hold no names (counts and sums only), so they are cached as published.
  const branches: NmRaw["branches"] = [];
  for (const fy of years) {
    const { entry, path } = await cachePayrollFile(
      { ...o, pauseMs: NM.pauseMs },
      branchesUrl(fy),
      branchesPath(fy),
      `Sunshine Portal employee summary by branch, fiscal ${fy}`,
    );
    branches.push({ fy, path, entry });
  }
  return { years: out, branches };
}

// npx tsx pipeline/payroll/nm/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NM);
  const years = Array.from(
    { length: NM.lastYear - NM.fileFirstYear + 1 },
    (_, i) => NM.fileFirstYear + i,
  );
  await fetchNm(o, years);
  writeManifest(o, NM);
}
