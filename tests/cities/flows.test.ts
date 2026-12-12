// Federal flows for the 64 cities (data/flows/<city id>.json, built by pipeline/flows from the
// city place files): one file per city, breakdowns that add up to totals, same-year per-person
// figures, and city amounts that fit inside their state's.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FLOW_TYPES,
  RECIPIENT_GROUPS,
  RECIPIENT_SPLIT,
  validateFlowsPlaceFile,
} from "../../schema/flows.ts";
import { validateSources } from "../../schema/validate.ts";
import { sumOf } from "../../pipeline/flows/rounding.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { normalizeName, STATE_CAPITALS } from "../../pipeline/flows/recipients.ts";

/** The recipient-name abbreviations pipeline/flows/run.ts accepts. */
const ABBREVIATIONS: Record<string, string[]> = {
  "0667000": ["SAN FRAN"],
  "2938000": ["KCMO"],
  "3651000": ["NYC"],
  "4260000": ["PHILA"],
  "4967000": ["SALT LAKE"],
};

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

  it("stays inside its state's grants and contracts", () => {
    for (const { city, file, state } of flows) {
      expect(file.byType.grants, city.name).toBeLessThanOrEqual(state.byType.grants);
      expect(file.byType.contracts, city.name).toBeLessThanOrEqual(state.byType.contracts);
    }
  });

  it("splits every city's total by recipient exactly, and leads with the city government", () => {
    for (const { city, file } of flows) {
      const split = file.byRecipient!;
      expect(split.total, city.name).toBe(file.byType.total);
      expect(sumOf(RECIPIENT_SPLIT.map((k) => split.rows[k])), city.name).toBe(split.total);
      expect(file.headline, city.name).toBe(split.rows.city_government);
    }
  });

  it("counts only the city government itself, never a state agency (review I7)", () => {
    for (const { city, file } of flows) {
      const words = [
        normalizeName(city.name === "New York City" ? "New York" : city.name),
        ...(ABBREVIATIONS[city.id] ?? []),
      ];
      const stateName = normalizeName(STATES.find((s) => s.postal === city.state)!.name);
      for (const r of file.byRecipient!.cityGovernmentRecipients) {
        const name = ` ${normalizeName(r.name)} `;
        expect(
          words.some((w) => name.includes(` ${w} `)),
          `${city.name}: ${r.name}`,
        ).toBe(true);
        // State agencies' names start with the state ("NORTH CAROLINA DEPARTMENT OF ...");
        // the city's may end with it ("CITY OF JACKSONVILLE, FLORIDA").
        if (!words.some((w) => w.startsWith(stateName))) {
          expect(name.startsWith(` ${stateName} `), `${city.name}: ${r.name}`).toBe(false);
        }
        expect(name).not.toMatch(/ STATE OF | DEPARTMENT OF PUBLIC SAFETY /);
      }
    }
  });

  it("names every state capital as one, so state agencies aren't read as the city's", () => {
    for (const { city, file } of flows) {
      const capitalNote = file.notes.some((n) => n.includes("is the state capital"));
      expect(capitalNote, city.name).toBe(STATE_CAPITALS.has(city.id));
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
