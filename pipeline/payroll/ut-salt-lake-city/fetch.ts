// Cache Salt Lake City's payroll (config.ts) under data/raw/payroll/saltlakecity/: the City's
// compensation for each fiscal year, as Transparent Utah's Compensation Downloader loads it (a GET to
// the site's query service, `getEntityCompensation`, for entity 571), 2 seconds apart, and the
// page's own list of entities.
//
// Like the State's files, the City's carry each employee's name on every pay line, so they stream
// through and are stored without names (lib/transparent-utah.ts).
import type { PayrollFetchOptions } from "../lib/fetch.ts";
import {
  fetchTransparentUtah,
  namesStripper,
  type TransparentUtahFiles,
} from "../lib/transparent-utah.ts";
import {
  compensationUrl,
  entitiesUrl,
  SLC,
  SLC_COLUMNS,
  SLC_HELD_BACK,
  SLC_YEARS,
} from "./config.ts";
import { isMain } from "../../lib/cli.ts";

/**
 * What the City writes in place of a name it withholds. "REDACTED" (Transparent Utah's own word)
 * stands on one or two small lines a year through fiscal 2023. From fiscal 2024 the City writes
 * "EMPLOYEE EMPLOYEE" (fiscal 2024 and 2026) or "POLICE POLICE" (fiscal 2025) on the pay lines of a
 * group of police officers, sergeants and lieutenants: $2.3 million to $2.9 million of wages a year
 * under one "name", on a few lines per title, where no named employee is paid more than $520,000.
 * They were found by comparing a hash of the names paid the most with a list of likely placeholders
 * (in fiscal 2024 to 2026 they are the only names whose words repeat that are paid more than
 * $25,000), so no name was read. Their lines are tied together by department and title instead.
 */
export const WITHHELD_NAMES: readonly string[] = ["REDACTED", "EMPLOYEE EMPLOYEE", "POLICE POLICE"];

/**
 * The City's answers without names. A withheld name's lines are tied by department and title. The
 * City writes names "FIRST LAST"; a name of one word that isn't a known placeholder may be a new
 * placeholder that would tie many people together, so it stops the download. run.ts adds the other
 * guard: no one person key may be paid more than SLC.maxPersonWages in a year.
 */
export const withoutNames = namesStripper({
  columns: SLC_COLUMNS,
  withheld: WITHHELD_NAMES,
  withheldKey: ["org1", "title"],
  isName: (name) => name.includes(" "),
  odd: "a name of one word that is not a known placeholder",
});

export const csvPath = (y: number) => `${SLC.rawDir}/salt-lake-city-${y}.csv`;
export const entitiesPath = `${SLC.rawDir}/entities.json`;

/** Every year the run reads: the held-back years (for the notes) and the published ones. */
export const ALL_YEARS: readonly number[] = [...SLC_HELD_BACK, ...SLC_YEARS];

export const fetchSaltLakeCity = (
  o: PayrollFetchOptions,
  years: readonly number[] = ALL_YEARS,
): Promise<TransparentUtahFiles> =>
  fetchTransparentUtah(o, {
    years,
    pauseMs: SLC.pauseMs,
    stripper: withoutNames,
    year: (y) => ({
      url: compensationUrl(y),
      path: csvPath(y),
      label: `Salt Lake City compensation, fiscal ${y} (Transparent Utah, entity ${SLC.entity}), stored as CSV without the employee_name key (a person key in its place)`,
    }),
    entities: {
      url: entitiesUrl,
      path: entitiesPath,
      label:
        "Transparent Utah's list of entities and the fiscal years each has compensation for, as the Compensation Downloader loads it",
    },
  });

// npx tsx pipeline/payroll/ut-salt-lake-city/fetch.ts [years...]: download (or verify) the years, and
// record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(SLC);
  const asked = process.argv
    .slice(2)
    .filter((a) => /^\d{4}$/.test(a))
    .map(Number);
  await fetchSaltLakeCity(o, asked.length > 0 ? asked : ALL_YEARS);
  writeManifest(o, SLC);
}
