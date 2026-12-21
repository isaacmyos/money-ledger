// Cache Utah's payroll (config.ts) under data/raw/payroll/ut/: the State of Utah's compensation file
// for each fiscal year, as Transparent Utah's Compensation Downloader loads it (a static JSON file on
// storage.googleapis.com), 2 seconds apart, without names (lib/transparent-utah.ts).
//
// The State's files carry each employee's name on every pay line ("employee_name"), with no
// employee ID, and the site has no service that sums them, so the files must stream through. They
// are never stored as published: `withoutNames` rewrites each file as it arrives, into CSV without
// the name, putting in its place two numbers, the line's own number and the number of the first line
// in the same file with the same name (the person key, as `min(row) OVER (PARTITION BY name)` would
// give on a server). The names live only in one map in memory while a file streams, and are gone
// when it ends. The cached file, the manifest's sha256 and everything after are of the rewritten
// file; no name is written to disk. (Phoenix's adapter does the same with its CSV files.)
import type { PayrollFetchOptions } from "../lib/fetch.ts";
import {
  fetchTransparentUtah,
  namesStripper,
  type TransparentUtahFiles,
} from "../lib/transparent-utah.ts";
import { entitiesUrl, fileUrl, UT, UT_COLUMNS, UT_YEARS } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

/**
 * What the State writes in place of a name it withholds: "NOT PROVIDED" in fiscal 2015 to 2024 and
 * "REDACTED" in fiscal 2025 (with a few "REDACTED" lines before). Each year one such "person" held
 * 25 to 52 titles in 10 to 23 agencies, $4.9 million to $9.3 million of regular pay. They were
 * found by comparing a hash of the names tied to the most titles with a list of likely
 * placeholders, and by the shape of the names (every other name is written "LAST, FIRST"), so no
 * name was read. Lines with one are tied together by agency, units and title instead.
 */
export const WITHHELD_NAMES: readonly string[] = ["NOT PROVIDED", "REDACTED"];

/**
 * The State's files without names. A withheld name's lines are tied by agency, units (org2 to org4)
 * and title; every other name is written "LAST, FIRST".
 */
export const withoutNames = namesStripper({
  columns: UT_COLUMNS,
  withheld: WITHHELD_NAMES,
  withheldKey: ["org1", "org2", "org3", "org4", "title"],
  isName: (name) => name.includes(","),
  odd: 'a name not written "LAST, FIRST" and not a known placeholder',
});

export const csvPath = (y: number) => `${UT.rawDir}/state-of-utah-${y}.csv`;
export const entitiesPath = `${UT.rawDir}/entities.json`;

export const fetchUtah = (
  o: PayrollFetchOptions,
  years: readonly number[] = UT_YEARS,
): Promise<TransparentUtahFiles> =>
  fetchTransparentUtah(o, {
    years,
    pauseMs: UT.pauseMs,
    stripper: withoutNames,
    year: (y) => ({
      url: fileUrl(y),
      path: csvPath(y),
      label: `State of Utah compensation, fiscal ${y} (Transparent Utah), stored as CSV without the employee_name key (a person key in its place)`,
    }),
    entities: {
      url: entitiesUrl,
      path: entitiesPath,
      label: "Transparent Utah's list of entities and the fiscal years each has compensation for",
    },
  });

// npx tsx pipeline/payroll/ut/fetch.ts [years...]: download (or verify) the years, and record the
// manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(UT);
  const asked = process.argv
    .slice(2)
    .filter((a) => /^\d{4}$/.test(a))
    .map(Number);
  await fetchUtah(o, asked.length > 0 ? asked : UT_YEARS);
  writeManifest(o, UT);
}
