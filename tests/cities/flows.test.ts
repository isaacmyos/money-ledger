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
import { centsToDollars, sumOf } from "../../pipeline/flows/rounding.ts";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { STATES } from "../../pipeline/census/states.ts";
import {
  isCityDepartment,
  isSeparateBody,
  normalizeName,
  STATE_CAPITALS,
} from "../../pipeline/flows/recipients.ts";
import { hasRaw } from "../support/raw.ts";
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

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
// A city's population source is the cities pipeline's (QA cities-a I7), so its id is there.
const sourceIds = new Set(
  [
    ...validateSources(read("sources/flows.json")),
    ...validateSources(read("sources/cities.json")),
  ].map((s) => s.id),
);

/** The filter in a recorded USAspending request body (its manifest label): where it asked about. */
const countyRequest = z.looseObject({
  filters: z.looseObject({
    place_of_performance_locations: z
      .array(z.looseObject({ state: z.string(), county: z.string().optional() }))
      .optional(),
  }),
});
/** A cached USAspending answer: its rows' amounts. */
const amounts = z.looseObject({ results: z.array(z.looseObject({ amount: z.number() })) });

describe("city flows", () => {
  it("cites the city's own population source and says how much state agencies hold", () => {
    for (const { city, file } of flows) {
      expect(file.sourceIds, city.name).toContain("cities-census-popest-sub-est2025");
      expect(
        file.sourceIds.some((id) => id.startsWith("census-popest")),
        city.name,
      ).toBe(false);
      const r = file.byRecipient!;
      expect(r.stateGovernmentShare).toBeCloseTo(r.rows.state_government / r.total, 4);
    }
    const raleigh = flows.find(({ city }) => city.name === "Raleigh")!.file.byRecipient!;
    expect(raleigh.stateCapital).toBe(true);
    expect(raleigh.stateGovernmentShare).toBeGreaterThan(0.9);
  });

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

describe("New York City flows (review M5)", () => {
  // The city is exactly its five boroughs: Bronx, Kings, New York, Queens and Richmond counties.
  const NYC = "3651000";
  const COUNTIES = ["005", "047", "061", "081", "085"];
  const REPO = join(DATA, "..");
  const manifest = readManifest(join(DATA, "raw-manifests/flows.json"), "flows");
  const nyc = flows.find((f) => f.city.id === NYC)!;
  const countyRequests = (type: string) =>
    manifest.entries.filter((e) => {
      // The grants request is the same as the by-agency detail request, which relabels it.
      const label = new RegExp(
        `^${type} New York City FY${nyc.file.fiscalYear}(, by awarding agency)?; POST body `,
      ).exec(e.label);
      if (!label || !e.url.includes("/awarding_agency/")) return false;
      const body = parseJson(e.label.slice(label[0].length), countyRequest, e.label);
      const where = body.filters.place_of_performance_locations ?? [];
      return (
        where.every((l) => l.state === "NY" && !("city" in l)) &&
        JSON.stringify(where.map((l) => l.county)) === JSON.stringify(COUNTIES)
      );
    });

  it("says on the page that awards are matched by the five boroughs' counties", () => {
    for (const { city, file } of flows) {
      const county = file.notes.some((n) =>
        n.includes("(Bronx, Kings, New York, Queens and Richmond counties)"),
      );
      const byName = file.notes.some((n) =>
        n.startsWith("City figures use the place-of-performance city name"),
      );
      expect(county, city.name).toBe(city.id === NYC);
      expect(byName, city.name).toBe(city.id !== NYC);
    }
  });

  it("builds each award type from a request on those five counties, not a city name", () => {
    for (const type of FLOW_TYPES) {
      const entries = countyRequests(type);
      expect(entries.length, type).toBeGreaterThan(0);
      // When the raw responses are cached, they add up to the file's figure.
      const texts = entries.map((e) => {
        const path = join(REPO, e.path);
        if (!hasRaw(path)) return null;
        const bytes = readFileSync(path);
        return sha256Hex(bytes) === e.sha256 ? bytes.toString("utf8") : null;
      });
      const cached = texts.filter((t) => t !== null);
      if (cached.length < texts.length) continue;
      const cents = sumOf(
        cached.flatMap((t) =>
          parseJson(t, amounts, type).results.map((r) => Math.round(r.amount * 100)),
        ),
      );
      expect(centsToDollars(cents), type).toBe(nyc.file.byType[type]);
    }
  });
});

describe("who counts as the city government (review round 2, R2-I6 and R2-M1)", () => {
  const recipientsOf = (id: string) =>
    flows
      .find((f) => f.city.id === id)!
      .file.byRecipient!.cityGovernmentRecipients.map((r) => r.name);

  it("names a city department written 'NYC ...' or 'New York City Department of ...'", () => {
    expect(isCityDepartment("NYC CONSUMER AFFAIRS DEPT", ["NEW YORK CITY", "NYC"])).toBe(true);
    expect(
      isCityDepartment("NEW YORK CITY DEPARTMENT OF CITYWIDE ADMINISTRATIVE SERVICES", [
        "NEW YORK CITY",
        "NYC",
      ]),
    ).toBe(true);
    for (const separate of [
      "NEW YORK CITY HOUSING AUTHORITY",
      "NYC HEALTH + HOSPITALS",
      "NEW YORK CITY ECONOMIC DEVELOPMENT CORPORATION",
      "NEW YORK CITY TRANSIT",
    ])
      expect(isCityDepartment(separate, ["NEW YORK CITY", "NYC"]), separate).toBe(false);
    const nyc = recipientsOf("3651000");
    expect(nyc).toContain("NYC CONSUMER AFFAIRS DEPT");
    expect(nyc).toContain("NEW YORK CITY DEPARTMENT OF CITYWIDE ADMINISTRATIVE SERVICES");
  });

  it("never counts a hospital, housing authority, firm or trust as the city government", () => {
    for (const name of [
      "BANNER-UNIVERSITY MEDICAL CENTER TUCSON CAMPUS LLC",
      "BURLINGTON HOUSING AUTHORITY",
      "CITY OF PHILADELPHIA TRUSTEE UNDER THE WILL OF JAMES WILLS",
    ])
      expect(isSeparateBody(name), name).toBe(true);
    expect(isSeparateBody("CITY OF PHOENIX AVIATION DEPARTMENT")).toBe(false);
    for (const { file } of flows)
      for (const r of file.byRecipient?.cityGovernmentRecipients ?? [])
        expect(isSeparateBody(r.name), r.name).toBe(false);
    expect(
      flows.find((f) => f.city.id === "0477000")!.file.byRecipient!.cityGovernmentUeis,
    ).not.toContain("Q6HJMJLAGKZ6");
  });
});
