// Cross-check an adopted all-funds budget against Census general expenditure for the same fiscal
// year (data/places/<placeId>.json). The two never match: a budget book counts appropriations,
// including transfers between funds, internal service funds and utilities, while Census counts
// spending after the year, on its general basis, without transfers. The comparison is kept as a
// sense check of scale, with the place's own list of differences; it never blocks a place. A
// biennium-only cycle has no fiscal-year figure, so it is never compared; a place whose every cycle
// is biennium-only records why the cross-check is unavailable.
import { existsSync, readFileSync } from "node:fs";
import type {
  BudgetCensusComparison,
  BudgetCensusCrosscheck,
  BudgetCycleFile,
} from "../../../schema/budgets.ts";
import { BUDGETS_SCHEMA_VERSION, isBienniumOnly } from "../../../schema/budgets.ts";
import { validatePlaceFile } from "../../../schema/validate.ts";
import type { PlaceBudgetSpec } from "./place.ts";

/**
 * Why a place whose every cycle is biennium-only has no comparison: Census reports one fiscal
 * year, the state prints only two-year figures, and a two-year figure is never halved.
 */
export const BIENNIUM_ONLY_UNAVAILABLE =
  "This state budgets for two years at a time and prints no single-year figure, while Census reports one fiscal year at a time; a two-year total is never halved or split, so there is no budget figure to set beside Census's.";

const CENSUS_BASIS =
  "Census general expenditure of the government itself (direct general spending plus payments to other governments); utilities, liquor stores and insurance trusts are outside it, and transfers between its own funds are not counted";

export function censusCrosscheck(
  spec: PlaceBudgetSpec,
  cycles: BudgetCycleFile[],
  placePath: string,
): BudgetCensusCrosscheck {
  const comparisons: BudgetCensusComparison[] = [];
  const place = existsSync(placePath)
    ? validatePlaceFile(JSON.parse(readFileSync(placePath, "utf8")), placePath)
    : null;
  for (const want of spec.census.comparisons) {
    if (!place) throw new Error(`No Census place file at ${placePath}`);
    const cycle = cycles.find((c) => c.cycle === want.cycle);
    if (cycle !== undefined && isBienniumOnly(cycle))
      throw new Error(
        `Census comparison: ${want.cycle} is biennium-only; Census is per fiscal year and a two-year figure is never compared with it`,
      );
    const snapshot = cycle?.snapshots.find((s) => s.id === want.snapshot);
    if (!snapshot || snapshot.stage !== "adopted")
      throw new Error(`Census comparison: no adopted snapshot ${want.cycle}/${want.snapshot}`);
    const total = snapshot.totals.find((t) => t.measure === "spending" && t.scope === "all_funds");
    if (!total) throw new Error(`Census comparison: ${want.snapshot} has no all-funds spending`);
    const record = place.records.find(
      (r) => r.fiscalYear === want.fiscalYear && r.basis === "census_general",
    );
    const spending = record?.spending.total;
    if (!record || spending?.kind !== "value")
      throw new Error(`Census comparison: no Census general expenditure for ${want.fiscalYear}`);
    comparisons.push({
      fiscalYear: want.fiscalYear,
      budget: {
        amount: total.value.amount,
        snapshot: snapshot.id,
        cycle: want.cycle,
        basis: total.basis,
      },
      census: {
        amount: spending.amount,
        sourceId: record.receipts["spending.total"]?.sourceId ?? "unknown",
        basis: CENSUS_BASIS,
      },
      ratio: Math.round((total.value.amount / spending.amount) * 1000) / 1000,
      differences: want.differences,
    });
  }
  // Every cycle biennium-only: the cross-check is skipped, with the place's reason or the general one.
  const twoYearOnly = cycles.length > 0 && cycles.every(isBienniumOnly);
  return {
    schemaVersion: BUDGETS_SCHEMA_VERSION,
    placeId: spec.placeId,
    comparisons,
    unavailable:
      comparisons.length > 0
        ? null
        : twoYearOnly
          ? (spec.census.unavailable ?? BIENNIUM_ONLY_UNAVAILABLE)
          : spec.census.unavailable,
  };
}
