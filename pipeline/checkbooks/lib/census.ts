// Census state- or city-government general expenditure by fiscal year, read from our own validated place
// file (data/places/<fips>.json, written by pipeline/census). Checkbook totals are compared with it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePlaceFile } from "../../../schema/validate.ts";

/** `fips` is the place file's name: a state's FIPS code, or a city's seven-digit place id. */
export function censusStateSpending(
  repoRoot: string,
  fips: string,
  scope: "state_government" | "city_government" = "state_government",
): Map<number, { amount: number; sourceId: string }> {
  const path = join(repoRoot, "data", "places", `${fips}.json`);
  const file = validatePlaceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const out = new Map<number, { amount: number; sourceId: string }>();
  for (const r of file.records) {
    if (r.scope !== scope || r.spending.total.kind !== "value") continue;
    const sourceId = r.receipts["spending.total"]?.sourceId;
    if (!sourceId) throw new Error(`${path}: FY${r.fiscalYear} spending.total has no receipt`);
    out.set(r.fiscalYear, { amount: r.spending.total.amount, sourceId });
  }
  return out;
}
