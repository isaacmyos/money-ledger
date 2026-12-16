// The comparisons every city checkbook makes: each complete year against Census city-government
// general expenditure (census_ratio) and, where the city's ACFR was read, against its governmental
// funds' total expenditures (state_ledger_ratio). Each city's run.ts keeps its own bands and the
// reasons for them; this is the shared plumbing.
import type { CheckbookReconciliation, CheckbookYear } from "../../../schema/checkbook.ts";
import { censusStateSpending } from "./census.ts";
import { REPO_ROOT } from "./output.ts";
import { ratioChecks, type RatioBand } from "./reconcile.ts";

type Totals = ReadonlyMap<number, { amount: number; sourceId: string }>;

/** A ratio band with its range written as the city's run.ts records it ({ min, max }). */
export interface CityBand extends Omit<RatioBand, "low" | "high"> {
  min: number;
  max: number;
}

const ratioBand = ({ min, max, ...rest }: CityBand): RatioBand => ({
  low: min,
  high: max,
  ...rest,
});

/** An ACFR's yearly totals, published in thousands, as whole dollars by fiscal year. */
export function acfrTotals(
  thousandsByYear: Readonly<Record<string, number>>,
  sourceId: string | ((fiscalYear: number) => string),
): Map<number, { amount: number; sourceId: string }> {
  const out = new Map<number, { amount: number; sourceId: string }>();
  for (const [key, thousands] of Object.entries(thousandsByYear)) {
    const fy = Number(key);
    out.set(fy, {
      amount: thousands * 1000,
      sourceId: typeof sourceId === "string" ? sourceId : sourceId(fy),
    });
  }
  return out;
}

export function cityRatioChecks(
  placeId: string,
  years: readonly CheckbookYear[],
  bands: { census: CityBand; acfr?: { totals: Totals; band: CityBand } },
  repoRoot: string = REPO_ROOT,
): CheckbookReconciliation[] {
  const census = censusStateSpending(repoRoot, placeId, "city_government");
  return [
    ...ratioChecks("census_ratio", years, census, ratioBand(bands.census)),
    ...(bands.acfr
      ? ratioChecks("state_ledger_ratio", years, bands.acfr.totals, ratioBand(bands.acfr.band))
      : []),
  ];
}
