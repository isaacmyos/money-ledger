// The committed city files: the right cities, valid files, parts that add up to the totals,
// receipts that resolve, and "who runs what" with a receipt for every known status.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SERVICES, type PlaceFile, type Source } from "../../schema/types.ts";
import { validateMapping } from "../../schema/mappings.ts";
import { validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { MAPPING_ID } from "../../pipeline/census/mapping.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { checkCityFile } from "../../pipeline/cities/invariants.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { REVENUE_FIELDS, SPENDING_FIELDS } from "../../pipeline/cities/mapping.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));

const list = cityList.parse(readJson("data/cities.json"));
const files = new Map<string, PlaceFile>(
  list.cities.map((c) => [c.id, validatePlaceFile(readJson(`data/places/${c.id}.json`), c.id)]),
);
const sources = validateSources(readJson("data/sources/cities.json") as Source[]);
const file = (id: string) => files.get(id)!;
const record = (id: string) => file(id).records[0]!;

describe("the city list", () => {
  it("has 64 cities: every place of 500,000+ and the largest in each state but DC", () => {
    expect(list.cities).toHaveLength(64);
    const states = new Set(list.cities.map((c) => c.state));
    expect(states.size).toBe(50);
    expect(states.has("DC")).toBe(false);
    for (const c of list.cities) {
      expect(c.reasons.length).toBeGreaterThan(0);
      if (c.qualifying.population >= 500_000 && c.id !== "1517000") {
        expect(c.reasons.some((r) => r.includes("500,000 or more"))).toBe(true);
      }
    }
    expect(list.cities.filter((c) => c.reasons.some((r) => r.startsWith("Largest")))).toHaveLength(
      50,
    );
  });

  it("notes DC and the Urban Honolulu CDP as excluded", () => {
    expect(list.excluded.map((e) => e.id)).toEqual(["1150000", "1571550"]);
  });

  it("records consolidated governments under their own government, not the balance", () => {
    const byName = new Map(list.cities.map((c) => [c.name, c]));
    expect(byName.get("Nashville")!.id).toBe("4752004");
    expect(byName.get("Nashville")!.qualifying.placeId).toBe("4752006");
    expect(byName.get("Louisville")!.id).toBe("2148003");
    expect(byName.get("Indianapolis")!.id).toBe("1836000");
    expect(byName.get("Honolulu")!.financeUnit.name).toBe("HONOLULU CITY AND COUNTY");
    expect(byName.get("Honolulu")!.population).toMatchObject({
      basis: "counties",
      fips: ["15003"],
    });
  });

  it("matches one place file per city, with unique slugs under the right state", () => {
    expect(new Set(list.cities.map((c) => c.slug)).size).toBe(64);
    for (const c of list.cities) {
      const f = file(c.id);
      expect(f.place).toMatchObject({ id: c.id, kind: "city", name: c.name, slug: c.slug });
      const state = STATES.find((s) => s.postal === c.state)!;
      expect(f.place.stateId).toBe(state.fips);
      expect(c.slug.startsWith(`${state.postal.toLowerCase()}/`)).toBe(true);
    }
    const onDisk = readdirSync(join(REPO, "data/places")).filter((n) => /^\d{7}\.json$/.test(n));
    expect(onDisk.sort()).toEqual([...files.keys()].map((id) => `${id}.json`).sort());
  });

  it("matches Census's published Honolulu totals exactly", () => {
    const { honolulu } = list.publishedCheck;
    expect(honolulu.ours).toEqual(honolulu.published);
  });
});

describe("city records", () => {
  it("meet every rule, including parts that sum exactly to the totals", () => {
    expect([...files.values()].flatMap(checkCityFile)).toEqual([]);
  });

  it("use the finance year and same-year population named in the list", () => {
    for (const c of list.cities) {
      const r = record(c.id);
      expect(r.fiscalYear).toBe(c.financeUnit.fiscalYear);
      expect(r.receipts.population!.items).toEqual([`POPESTIMATE${r.fiscalYear}`]);
      expect(file(c.id).place.population[String(r.fiscalYear)]).toBeGreaterThan(40_000);
      expect(c.financeUnit.fiscalYearEnds.slice(0, 4)).toBe(String(r.fiscalYear));
    }
  });

  it("say on the record when per-person figures use a county's population", () => {
    for (const c of list.cities) {
      const said = record(c.id).notes.some((n) =>
        /^This government serves all of .+, so per-person figures use the county's population\.$/.test(
          n,
        ),
      );
      expect(said, c.name).toBe(c.population.basis === "counties");
    }
  });

  it("are plausible per person, which a 1,000x unit slip would break", () => {
    for (const c of list.cities) {
      const r = record(c.id);
      const people = file(c.id).place.population[String(r.fiscalYear)]!;
      for (const total of [r.revenue.total, r.spending.total]) {
        expect(total.kind).toBe("value");
        const perPerson = total.kind === "value" ? total.amount / people : NaN;
        expect(perPerson, c.name).toBeGreaterThan(500);
        expect(perPerson, c.name).toBeLessThan(25_000);
      }
    }
  });

  it("match hand-checked figures from the raw file", () => {
    // 2024 unit file, MINNEAPOLIS CITY 272053193551: T01 = 400,685; E62 = 260,449 (thousands).
    expect(record("2743000").revenue.bySource.property_tax).toEqual({
      kind: "value",
      amount: 400_685_000,
    });
    expect(record("2743000").spending.byFunction.police).toEqual({
      kind: "value",
      amount: 260_449_000,
    });
    // Minneapolis levies no income tax: a real zero. It runs no schools: not applicable.
    expect(record("2743000").revenue.bySource.individual_income_tax).toEqual({
      kind: "value",
      amount: 0,
    });
    expect(record("2743000").spending.byFunction.k12_education).toEqual({
      kind: "not_applicable",
    });
    expect(record("2743000").spending.byFunction.transit).toEqual({ kind: "outside_basis" });
  });

  it("cite only sources that exist", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const f of files.values()) {
      for (const [path, ref] of Object.entries(f.records[0]!.receipts)) {
        expect(ids.has(ref.sourceId), `${f.place.name} ${path}`).toBe(true);
      }
      for (const ref of Object.values(f.responsibilities!.receipts)) {
        if (ref) expect(ids.has(ref.sourceId)).toBe(true);
      }
    }
    for (const s of sources) {
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(s.id.startsWith("cities-")).toBe(true);
    }
  });

  it("point receipts to the shared mapping, which lists exactly the items summed", () => {
    const table = validateMapping(readJson(`data/mappings/${MAPPING_ID}.json`), MAPPING_ID);
    const fields = [
      ...Object.entries(REVENUE_FIELDS).map(([k, f]) => [`revenue.bySource.${k}`, f] as const),
      ...Object.entries(SPENDING_FIELDS).map(([k, f]) => [`spending.byFunction.${k}`, f] as const),
    ];
    for (const [path, field] of fields) {
      expect(table[path]?.items, path).toEqual([...field.items]);
      for (const f of files.values()) {
        const ref = f.records[0]!.receipts[path]!;
        expect(ref.mapping).toBe(MAPPING_ID);
        expect(ref.items).toEqual([]);
      }
    }
  });
});

describe("who runs what", () => {
  it("never guesses: no not_provided, and a receipt for every known status", () => {
    for (const f of files.values()) {
      for (const service of SERVICES) {
        const status = f.responsibilities!.services[service];
        expect(status).not.toBe("not_provided");
        expect(f.responsibilities!.receipts[service] === null).toBe(status === "unknown");
      }
    }
  });

  it("counts schools as the city's only where Census does", () => {
    const direct = [...files.values()]
      .filter((f) => f.responsibilities!.services.k12_schools === "direct")
      .map((f) => f.place.name)
      .sort();
    expect(direct).toEqual([
      "Anchorage",
      "Baltimore",
      "Boston",
      "Bridgeport",
      "Manchester",
      "Nashville",
      "New York City",
      "Portland",
      "Providence",
      "Virginia Beach",
    ]);
    // Seattle funds education programs but runs no school system.
    expect(file("5363000").responsibilities!.services.k12_schools).toBe("separate_body");
    expect(record("5363000").spending.byFunction.k12_education.kind).toBe("value");
  });
});
