// Census-based layers: state and city finances (data/places/), workforce, pensions and local
// governments. Each series is one scope's total by year, as the pages show it.
import type { LocalFile } from "../../../schema/local.ts";
import type { CityPensionFile, StatePensionFile } from "../../../schema/pensions.ts";
import type { PlaceFile } from "../../../schema/types.ts";
import type { WorkforceFile } from "../../../schema/workforce.ts";
import { fiscalYearEnds, settledButLatest, series, type Series } from "../series.ts";

const SCOPES: Record<string, string> = {
  federal: "federal government",
  state_government: "state government",
  state_and_local: "state and local governments",
  city_government: "city government",
};

/** Spending by scope and fiscal year; Census revises its newest years, so only older ones settle. */
export function summarizePlaceFile(file: PlaceFile): Series[] {
  const { id, fiscalYear } = file.place;
  return Object.keys(SCOPES).flatMap((scope) => {
    const points = file.records.flatMap((r) =>
      r.scope === scope && r.spending.total.kind === "value"
        ? [
            {
              period: `FY${r.fiscalYear}`,
              year: r.fiscalYear,
              ends: fiscalYearEnds(r.fiscalYear, fiscalYear.startMonth),
              value: r.spending.total.amount,
            },
          ]
        : [],
    );
    return series(
      id,
      `spending-${scope}`,
      `Spending, ${SCOPES[scope] ?? scope}`,
      settledButLatest(points),
    );
  });
}

/** Employees by scope and survey year (March counts). */
export function summarizeWorkforce(file: WorkforceFile): Series[] {
  const scopes = [...new Set(file.records.map((r) => r.scope))];
  return scopes.flatMap((scope) => {
    const points = file.records.flatMap((r) => {
      const total = r.totals.totalEmployees;
      return r.scope === scope && total.kind === "value"
        ? [{ period: r.payPeriod, year: r.year, ends: `${r.year}-12-31`, value: total.amount }]
        : [];
    });
    return series(
      file.place.id,
      `employees-${scope}`,
      `Employees, ${SCOPES[scope] ?? scope}`,
      settledButLatest(points),
      "count",
    );
  });
}

/** A state's unfunded pension liability by survey year; city files list systems, not totals. */
export function summarizePensions(file: StatePensionFile | CityPensionFile): Series[] {
  if (!("funded" in file)) return [];
  const points = file.funded.flatMap((f) =>
    f.unfundedLiability.kind === "value"
      ? [
          {
            period: String(f.surveyYear),
            year: f.surveyYear,
            ends: `${f.surveyYear}-12-31`,
            value: f.unfundedLiability.amount,
          },
        ]
      : [],
  );
  return series(file.place.id, "unfunded", "Unfunded pension liability", settledButLatest(points));
}

/** Census's published local spending by year (thousands of dollars, as Census publishes it). */
export function summarizeLocal(file: LocalFile): Series[] {
  const points = file.totals.map((t) => ({
    period: String(t.year),
    year: t.year,
    ends: `${t.year}-12-31`,
    value: t.published.spending * 1000,
  }));
  return [
    ...series(
      file.stateId,
      "local-spending",
      "Local governments' spending (Census)",
      settledButLatest(points),
    ),
    ...series(
      file.stateId,
      "local-units",
      "Local governments listed",
      [
        {
          period: String(Math.max(...file.financeYears)),
          year: Math.max(...file.financeYears),
          value: file.units.length,
          settled: true,
        },
      ],
      "count",
    ),
  ];
}
