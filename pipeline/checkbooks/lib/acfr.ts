// A city's annual comprehensive financial reports, read for the governmental funds' total
// expenditures its checkbook years are compared with (state_ledger_ratio). Each report's
// statistical section covers ten years, so a city whose checkbook is longer reads two. The reports
// are cached under <rawDir>/acfr/, and each gets a receipt listing the totals read from it.
import type { Source } from "../../../schema/types.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import type { Manifest } from "../../lib/manifest.ts";
import { must } from "../../../shared/must.ts";
import { acfrTotals } from "./city-ratios.ts";
import { sourceFromManifest } from "./sources.ts";

export interface AcfrReport {
  id: string;
  fiscalYear: number;
  title: string;
  url: string;
  file: string;
  /** The statistical section's table, and its printed pages. */
  table: string;
  /** The first and last fiscal years the table covers. */
  years: readonly [number, number];
}

export interface CityAcfr {
  /** The city's page listing its financial reports. */
  pageUrl: string;
  reports: readonly AcfrReport[];
  /** "Total expenditures" of the governmental funds, in thousands, by fiscal year. */
  totalExpendituresThousands: Readonly<Record<number, number>>;
}

/** Who publishes the reports, as the receipts name them. */
export interface AcfrPublisher {
  /** "City of Austin" */
  city: string;
  /** The office whose page lists the reports: "Financial Services". */
  office: string;
  /** The table's row label: "Total expenditures". */
  row: string;
}

/** The report whose table covers `fiscalYear`, if one does. */
export const acfrReportFor = (acfr: CityAcfr, fiscalYear: number): AcfrReport | undefined =>
  acfr.reports.find((r) => fiscalYear >= r.years[0] && fiscalYear <= r.years[1]);

const reportPath = (rawDir: string, r: AcfrReport) => `${rawDir}/acfr/${r.file}`;

export async function cacheAcfrReports(
  ctx: FetchContext,
  acfr: CityAcfr,
  rawDir: string,
  by: AcfrPublisher,
): Promise<void> {
  for (const r of acfr.reports)
    await cacheFile(ctx, r.url, reportPath(rawDir, r), `${by.city} ${r.title}`);
}

/** Each year's total in dollars, with the report it was read from as its source. */
export const acfrReportTotals = (
  acfr: CityAcfr,
): Map<number, { amount: number; sourceId: string }> =>
  acfrTotals(
    acfr.totalExpendituresThousands,
    (fy) => must(acfrReportFor(acfr, fy), `a report covering FY${fy}`).id,
  );

/** One receipt per report, listing the totals read from it. */
export function acfrReportSources(
  manifest: Manifest,
  acfr: CityAcfr,
  rawDir: string,
  by: AcfrPublisher,
): Source[] {
  return acfr.reports.map((r) => {
    const totals = Object.entries(acfr.totalExpendituresThousands)
      .filter(([fy]) => Number(fy) >= r.years[0] && Number(fy) <= r.years[1])
      .map(([fy, t]) => `FY${fy} $${t.toLocaleString("en-US")}`)
      .join(", ");
    return sourceFromManifest(manifest, reportPath(rawDir, r), {
      id: r.id,
      name: `${by.city}, Annual Comprehensive Financial Report`,
      dataset: `${r.title}, ${r.table}, ${by.row}, FY${r.years[0]}-FY${r.years[1]}, in thousands: ${totals}`,
      url: r.url,
      coversYear: r.fiscalYear,
      terms: `Public record (${by.city}, ${by.office}, ${acfr.pageUrl})`,
    });
  });
}
