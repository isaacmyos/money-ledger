// The shared city comparisons (pipeline/checkbooks/lib/city-ratios.ts): the same checks as calling
// ratioChecks twice by hand, on Houston's committed checkbook years and the ACFR totals it reads.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { censusStateSpending } from "../../pipeline/checkbooks/lib/census.ts";
import { acfrTotals, cityRatioChecks } from "../../pipeline/checkbooks/lib/city-ratios.ts";
import { ratioChecks } from "../../pipeline/checkbooks/lib/reconcile.ts";
import { HOU, HOU_ACFR } from "../../pipeline/checkbooks/tx-houston/config.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const hou = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "4835000.json"), "utf8")),
);
const band = { maxDrift: 0.2, explanation: "Why.", explainedYears: { 2018: "Known." } };

describe("acfrTotals", () => {
  it("turns thousands into whole dollars by fiscal year, with one source or one per year", () => {
    const table = { "2024": 1_234, "2025": 5 };
    expect([...acfrTotals(table, "acfr")]).toEqual([
      [2024, { amount: 1_234_000, sourceId: "acfr" }],
      [2025, { amount: 5_000, sourceId: "acfr" }],
    ]);
    expect(acfrTotals(table, (fy) => `acfr-${fy}`).get(2025)?.sourceId).toBe("acfr-2025");
  });
});

describe("cityRatioChecks", () => {
  const census = censusStateSpending(ROOT, HOU.placeId, "city_government");
  const acfr = acfrTotals(HOU_ACFR.totalExpendituresThousands, "houston-acfr");

  it("compares with Census city-government spending, then with the ACFR", () => {
    const checks = cityRatioChecks(HOU.placeId, hou.years, {
      census: { min: 0.9, max: 1.3, ...band },
      acfr: { totals: acfr, band: { min: 1.2, max: 1.7, ...band } },
    });
    expect(checks).toEqual([
      ...ratioChecks("census_ratio", hou.years, census, { low: 0.9, high: 1.3, ...band }),
      ...ratioChecks("state_ledger_ratio", hou.years, acfr, { low: 1.2, high: 1.7, ...band }),
    ]);
    expect(checks.some((c) => c.check === "census_ratio")).toBe(true);
    expect(checks.some((c) => c.check === "state_ledger_ratio")).toBe(true);
  });

  it("makes only the Census comparison for a city whose ACFR could not be read", () => {
    const checks = cityRatioChecks(HOU.placeId, hou.years, { census: { min: 0, max: 9, ...band } });
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.every((c) => c.check === "census_ratio")).toBe(true);
  });
});
