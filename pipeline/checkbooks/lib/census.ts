// Census general expenditure by fiscal year, read from our own validated place file
// (data/places/<fips>.json, written by pipeline/census). Checkbook totals are compared with it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePlaceFile } from "../../../schema/validate.ts";

/**
 * The Census government a checkbook is compared with: a state's government, a city's, or state and
 * local combined. The last is only for a place Census reports in no other way: the District of
 * Columbia, whose state government records are all `not_applicable` (`censusScopeFor`). A check
 * against it must say so in its note and in the file's band justification.
 */
export type CensusScope = "state_government" | "city_government" | "state_and_local";

function readPlace(repoRoot: string, fips: string) {
  const path = join(repoRoot, "data", "places", `${fips}.json`);
  return { path, file: validatePlaceFile(JSON.parse(readFileSync(path, "utf8")), path) };
}

/**
 * Which Census scope a place's checkbook is compared with: a city's government for a city (seven
 * digits), else the state government, unless Census records no state government for the place at
 * all (every `state_government` record `not_applicable`, as for the District of Columbia) and does
 * record state and local together, which is then the only comparison there is.
 */
export function censusScopeFor(repoRoot: string, fips: string): CensusScope {
  if (fips.length === 7) return "city_government";
  const { file } = readPlace(repoRoot, fips);
  const state = file.records.filter((r) => r.scope === "state_government");
  const noStateGovernment =
    state.length > 0 && state.every((r) => r.spending.total.kind === "not_applicable");
  const stateAndLocal = file.records.some(
    (r) => r.scope === "state_and_local" && r.spending.total.kind === "value",
  );
  return noStateGovernment && stateAndLocal ? "state_and_local" : "state_government";
}

/** `fips` is the place file's name: a state's FIPS code, or a city's seven-digit place id. */
export function censusStateSpending(
  repoRoot: string,
  fips: string,
  scope: CensusScope = "state_government",
): Map<number, { amount: number; sourceId: string }> {
  const { path, file } = readPlace(repoRoot, fips);
  const out = new Map<number, { amount: number; sourceId: string }>();
  for (const r of file.records) {
    if (r.scope !== scope || r.spending.total.kind !== "value") continue;
    const sourceId = r.receipts["spending.total"]?.sourceId;
    if (!sourceId) throw new Error(`${path}: FY${r.fiscalYear} spending.total has no receipt`);
    out.set(r.fiscalYear, { amount: r.spending.total.amount, sourceId });
  }
  return out;
}
