// Federal flows for the 64 cities (data/flows/<city id>.json, built by pipeline/flows from the
// city place files): one file per city, breakdowns that add up to totals, same-year per-person
// figures, and city amounts that fit inside their state's.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FLOW_TYPES, RECIPIENT_GROUPS, validateFlowsPlaceFile } from "../../schema/flows.ts";
import { validateSources } from "../../schema/validate.ts";
import { sumOf } from "../../pipeline/flows/rounding.ts";
import { cityList } from "../../pipeline/cities/list.ts";

const DATA = join(import.meta.dirname, "../../data");
const read = (path: string): unknown => JSON.parse(readFileSync(join(DATA, path), "utf8"));
const list = cityList.parse(read("cities.json"));
const flows = list.cities.map((c) => ({
  city: c,
  file: validateFlowsPlaceFile(read(`flows/${c.id}.json`), c.name),
  state: validateFlowsPlaceFile(read(`flows/${c.id.slice(0, 2)}.json`), c.state),
}));
const sourceIds = new Set(validateSources(read("sources/flows.json")).map((s) => s.id));

describe("city flows", () => {
  it("has one file for each of the 64 cities", () => {
    expect(flows).toHaveLength(64);
    for (const { city, file } of flows) {
      expect(file).toMatchObject({ placeId: city.id, placeKind: "city", name: city.name });
      for (const id of file.sourceIds) expect(sourceIds.has(id), id).toBe(true);
    }
  });

  it("finds grants for every city, so no name went unmatched", () => {
    for (const { city, file } of flows) expect(file.byType.grants, city.name).toBeGreaterThan(0);
  });

  it("makes each city's breakdowns add up to its totals", () => {
    for (const { city, file } of flows) {
      const label = city.name;
      expect(sumOf(FLOW_TYPES.map((type) => file.byType[type])), label).toBe(file.byType.total);
      const { byAgency, byProgram, byRecipientType } = file.grants;
      expect(file.grants.total, label).toBe(file.byType.grants);
      expect(sumOf(byAgency.rows.map((r) => r.amount)) + byAgency.other, label).toBe(
        file.grants.total,
      );
      expect(sumOf(byProgram.rows.map((r) => r.amount)) + byProgram.other, label).toBe(
        file.grants.total,
      );
      expect(sumOf(RECIPIENT_GROUPS.map((g) => byRecipientType.rows[g])), label).toBe(
        file.grants.total,
      );
    }
  });

  it("stays inside its state's grants and direct payments", () => {
    for (const { city, file, state } of flows) {
      expect(file.byType.grants, city.name).toBeLessThanOrEqual(state.byType.grants);
      expect(file.byType.direct_payments, city.name).toBeLessThanOrEqual(
        state.byType.direct_payments,
      );
    }
  });

  it("divides by the city's own same-year population", () => {
    for (const { city, file } of flows) {
      const places = read(`places/${city.id}.json`) as {
        place: { population: Record<string, number> };
      };
      expect(file.population).toEqual({
        year: file.fiscalYear,
        value: places.place.population[String(file.fiscalYear)],
      });
      for (const type of FLOW_TYPES) {
        expect(file.perPerson[type]).toBeCloseTo(file.byType[type] / file.population!.value, 2);
      }
    }
  });
});
