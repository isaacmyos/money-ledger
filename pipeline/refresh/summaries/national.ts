// National and federal-source layers: Treasury, USAspending, FAC audits, auditors' report lists,
// prices and the agency crosswalk.
import type { AgencyCrosswalk } from "../../../schema/agencies.ts";
import type { AuditorReportsFile } from "../../../schema/auditor-reports.ts";
import type { SummaryFile } from "../../../schema/federal.ts";
import type { PlaceFindings } from "../../../schema/findings.ts";
import type { FlowsPlaceFile, FlowsTrendFile } from "../../../schema/flows.ts";
import type { SubrecipientsFile } from "../../../schema/subrecipients.ts";
import type { CpiFile } from "../../../schema/prices.ts";
import { series, type Point, type Series } from "../series.ts";

const federalYear = (year: number) => ({ year, ends: `${year}-09-30` });

/** Debt held by the public on the latest date Treasury reports. */
export function summarizeFederalSummary(file: SummaryFile): Series[] {
  const { asOf, amount } = file.latestDebtHeldByPublic;
  return series("us", "debt-held", "Debt held by the public", [
    { period: asOf, year: Number(asOf.slice(0, 4)), value: amount, settled: true },
  ]);
}

/** Federal awards to a place in the fiscal year the layer is set to. */
export function summarizeFlowsPlace(file: FlowsPlaceFile): Series[] {
  return series(file.placeId, "awards", "Federal awards", [
    {
      period: `FFY${file.fiscalYear}`,
      ...federalYear(file.fiscalYear),
      value: file.byType.total,
      settled: true,
    },
  ]);
}

/** Federal awards by year for every place; the open year is still being reported. */
export function summarizeFlowsTrend(file: FlowsTrendFile): Series[] {
  return file.places.flatMap((place) =>
    series(
      place.placeId,
      "awards-trend",
      "Federal awards by year",
      file.years.flatMap((y, i): Point[] => {
        const value = place.amounts.total[i];
        return value === undefined || value === null
          ? []
          : [
              {
                period: `FFY${y.fiscalYear}`,
                ...federalYear(y.fiscalYear),
                value,
                settled: y.status === "complete",
              },
            ];
      }),
    ),
  );
}

/** Findings in each audit year's single audit. */
export function summarizeFindings(file: PlaceFindings): Series[] {
  return series(
    file.placeId,
    "findings",
    "Audit findings",
    file.audits.map((a) => ({
      period: `audit year ${a.auditYear}`,
      year: Number(a.auditYear),
      value: a.counts.findings,
      settled: true,
    })),
    "count",
  );
}

export function summarizeSubrecipients(file: SubrecipientsFile): Series[] {
  return series(
    file.placeId,
    "subrecipients",
    "Subrecipients with a single audit",
    file.years.map((y) => ({
      period: `audit year ${y.auditYear}`,
      year: y.auditYear,
      value: y.subrecipients,
      settled: true,
    })),
    "count",
  );
}

/** Reports in the auditor's list, by the year they are dated. */
export function summarizeAuditorReports(file: AuditorReportsFile): Series[] {
  const byYear = new Map<number, number>();
  for (const r of file.reports) {
    const year = Number(r.date.slice(0, 4));
    byYear.set(year, (byYear.get(year) ?? 0) + 1);
  }
  const latest = Math.max(...byYear.keys());
  return series(
    file.placeId,
    "reports",
    "Auditor's reports listed",
    [...byYear]
      .sort(([a], [b]) => a - b)
      .map(([year, value]) => ({ period: String(year), year, value, settled: year < latest })),
    "count",
  );
}

/** The CPI-U index by month; BLS doesn't revise the unadjusted index. */
export function summarizePrices(file: CpiFile): Series[] {
  return series(
    "us",
    "cpi-u",
    "CPI-U (1982-84 = 100)",
    file.months.flatMap((m) =>
      m.value === null
        ? []
        : [{ period: m.month, year: Number(m.month.slice(0, 4)), value: m.value, settled: true }],
    ),
    "index",
  );
}

/** Agencies joined across layers, and the names still waiting for a person to match them. */
export function summarizeAgencies(file: AgencyCrosswalk): Series[] {
  const now = { period: "now", year: 0, settled: false };
  const unmatched = Object.values(file.unmatched).reduce((n, names) => n + names.length, 0);
  return [
    ...series(
      file.placeId,
      "agencies",
      "Agencies joined",
      [{ ...now, value: file.agencies.length }],
      "count",
    ),
    {
      placeId: file.placeId,
      key: "unmatched",
      label: "Names not yet matched",
      unit: "count",
      points: [{ ...now, value: unmatched }],
      reviewWhenRising: `review the new names in docs/agencies-report.md and add aliases to ${file.aliasFile ?? `pipeline/agencies/aliases/${file.placeId}.json`}`,
    },
  ];
}
