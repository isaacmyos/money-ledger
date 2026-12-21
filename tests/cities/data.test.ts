// The committed city files: the right cities, valid files, parts that add up to the totals,
// receipts that resolve, and "who runs what" with a receipt for every known status.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SERVICES, type FinanceRecord, type PlaceFile } from "../../schema/types.ts";
import { validateMapping } from "../../schema/mappings.ts";
import { validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { MAPPING_ID } from "../../pipeline/census/mapping.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { checkCityFile } from "../../pipeline/cities/invariants.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { POPEST_2010S, SERIES_YEARS, SOURCE_IDS } from "../../pipeline/cities/config.ts";
import { REVENUE_FIELDS, SPENDING_FIELDS } from "../../pipeline/cities/mapping.ts";
import { fiscalYearEnding } from "../../shared/census-years.ts";
import { entryOf, firstOf, lastOf } from "../../shared/must.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));

const list = cityList.parse(readJson("data/cities.json"));
const files = new Map<string, PlaceFile>(
  list.cities.map((c) => [c.id, validatePlaceFile(readJson(`data/places/${c.id}.json`), c.id)]),
);
const sources = validateSources(readJson("data/sources/cities.json"));
const file = (id: string) => entryOf(files, id);
/** The newest record: the survey year the list names. */
const record = (id: string) => lastOf(file(id).records);
/** The survey year a record comes from, by the unit file its totals cite. */
const surveyYearOf = (r: FinanceRecord) =>
  Number(/^cities-census-aslgf-units-(\d{4})$/.exec(r.receipts["revenue.total"]!.sourceId)![1]);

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
    expect(entryOf(byName, "Nashville").id).toBe("4752004");
    expect(entryOf(byName, "Nashville").qualifying.placeId).toBe("4752006");
    expect(entryOf(byName, "Louisville").id).toBe("2148003");
    expect(entryOf(byName, "Indianapolis").id).toBe("1836000");
    expect(entryOf(byName, "Honolulu").financeUnit.name).toBe("HONOLULU CITY AND COUNTY");
    expect(entryOf(byName, "Honolulu").population).toMatchObject({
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
      for (const r of f.records) {
        for (const [path, ref] of Object.entries(r.receipts)) {
          expect(ids.has(ref.sourceId), `${f.place.name} ${r.fiscalYear} ${path}`).toBe(true);
        }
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
      // The shared table lists every item but the city-only codes (CITY_EXTRA_ITEMS)...
      expect([...(table[path]?.items ?? []), ...field.extraItems], path).toEqual([...field.items]);
      for (const f of files.values()) {
        for (const r of f.records) {
          const ref = r.receipts[path]!;
          expect(ref.mapping).toBe(MAPPING_ID);
          // ...so a record holding one of them lists the field's items in full.
          const listsAll = field.extraItems.length > 0 && ref.items.length > 0;
          expect(ref.items, `${f.place.name} ${r.fiscalYear} ${path}`).toEqual(
            listsAll ? [...field.items] : [],
          );
        }
      }
    }
  });
});

describe("how much Census estimated (site review I1, B2)", () => {
  it("is on every city record, with counts that match its note", () => {
    for (const f of files.values())
      for (const r of f.records) {
        const e = r.imputedShare;
        expect(e, `${f.place.name} ${r.fiscalYear}`).toBeDefined();
        expect(e!.imputedItems).toBeLessThanOrEqual(e!.totalItems);
        expect(e!.itemShare).toBe(Math.round((e!.imputedItems / e!.totalItems) * 10_000) / 10_000);
        expect(e!.mostlyEstimated).toBe(e!.itemShare >= 0.5 || e!.dollarShare >= 0.5);
        const note = r.notes.find(
          (n) => n.startsWith("Census estimated ") && n.includes(" items "),
        );
        if (e!.imputedItems === 0) expect(note).toBeUndefined();
        else {
          // "all 46 items ... for them", "1 of the 65 items ... for it" (QA cities-a P2).
          const count =
            e!.imputedItems === e!.totalItems
              ? `all ${e!.totalItems} items`
              : `${e!.imputedItems} of the ${e!.totalItems} items`;
          expect(note).toBe(
            `Census estimated ${count} in this record; it had no survey response from the city for ${e!.imputedItems === 1 ? "it" : "them"}.`,
          );
        }
      }
  });

  it("flags the records Census estimated entirely or mostly", () => {
    const flagged = (id: string, year: number) =>
      file(id).records.find((r) => r.fiscalYear === year)!.imputedShare!.mostlyEstimated;
    expect(flagged("4967000", 2024)).toBe(true); // Salt Lake City: 50 of 50 items
    expect(flagged("4805000", 2023)).toBe(true); // Austin: 70 of 73
    expect(flagged("4805000", 2022)).toBe(false); // Austin reported survey 2023
    expect(flagged("2743000", 2023)).toBe(false); // Minneapolis
  });
});

describe("figures Census is known to understate (site review I1)", () => {
  const housing = "spending.byFunction.housing_community_development";

  it("flag only the checked cases: Minneapolis, Huntsville, Louisville's debt, Salt Lake City", () => {
    const flagged = Object.fromEntries(
      [...files.values()]
        .map((f): [string, string[]] => [
          f.place.id,
          f.records
            .filter((r) => r.understates !== undefined)
            .map((r) => `${r.fiscalYear} ${r.understates!.map((u) => u.field).join(",")}`),
        ])
        .filter(([, list]) => list.length > 0),
    );
    expect(flagged).toEqual({
      "2743000": [2021, 2022, 2023].map((y) => `${y} ${housing}`),
      "0137000": ["2022 spending.total", "2023 spending.total"],
      "2148003": ["2022 debtOutstanding", "2023 debtOutstanding"],
      "4967000": ["2024 spending.total"],
    });
  });

  it("say what Census counts and what the audit shows, in step with the record and its note", () => {
    const audited: Record<number, string> = {
      2021: "$194.2 million",
      2022: "$228.5 million",
      2023: "$198.4 million",
    };
    for (const r of file("2743000").records.filter((x) => x.understates !== undefined)) {
      expect(r.understates!.map((u) => u.field)).toEqual([housing]);
      const note = firstOf(r.understates!).note;
      const census = r.spending.byFunction.housing_community_development;
      expect(note).toContain(
        census.kind === "value"
          ? `Census counts $${(census.amount / 1e6).toFixed(1)} million`
          : "Census counts none",
      );
      expect(note).toContain(`were ${audited[r.fiscalYear]}.`);
      // The longer case note (census/data-notes.ts) gives the same audited figure.
      expect(r.notes.some((n) => n.includes(audited[r.fiscalYear]!))).toBe(true);
      expect(r.receipts[housing]).toBeDefined();
    }
  });
});

describe("the series", () => {
  it("has one record for every survey year 2012-2024 for all 64 cities, none missing", () => {
    expect(SERIES_YEARS).toEqual([
      2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
    ]);
    for (const f of files.values()) {
      expect(f.records.map(surveyYearOf), f.place.name).toEqual([...SERIES_YEARS]);
      // Every year is in Census's files for every city, so no record is the not-reported kind.
      for (const r of f.records) expect(r.revenue.total.kind, f.place.name).toBe("value");
    }
  });

  it("labels each year by when the city's fiscal year ends, with that year's population", () => {
    for (const f of files.values()) {
      for (const r of f.records) {
        const survey = surveyYearOf(r);
        expect(r.fiscalYear).toBe(fiscalYearEnding(survey, f.place.fiscalYear.endMonth));
        expect(r.notes.some((n) => n.includes(`Census survey year ${survey},`))).toBe(true);
        const pop = r.receipts.population!;
        expect(pop.items).toEqual([`POPESTIMATE${r.fiscalYear}`]);
        expect(pop.sourceId).toBe(
          r.fiscalYear <= POPEST_2010S.lastYear ? SOURCE_IDS.popest2010s : SOURCE_IDS.popest,
        );
        expect(f.place.population[String(r.fiscalYear)], f.place.name).toBeGreaterThan(40_000);
      }
    }
    // Minneapolis's fiscal year is the calendar year: survey 2012 holds calendar 2011.
    expect(file("2743000").records.map((r) => r.fiscalYear)).toEqual([
      2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023,
    ]);
    expect(file("2743000").place.population["2011"]).toBe(387_804);
  });

  it("are plausible per person in every year", () => {
    for (const f of files.values()) {
      for (const r of f.records) {
        const people = f.place.population[String(r.fiscalYear)]!;
        for (const total of [r.revenue.total, r.spending.total]) {
          const perPerson = total.kind === "value" ? total.amount / people : NaN;
          expect(perPerson, `${f.place.name} ${r.fiscalYear}`).toBeGreaterThan(500);
          expect(perPerson, `${f.place.name} ${r.fiscalYear}`).toBeLessThan(25_000);
        }
      }
    }
  });

  it("include Memphis City Schools only until it left the city in 2013", () => {
    const memphis = file("4748000").records;
    const said = memphis.filter((r) => r.notes.some((n) => n.startsWith("Includes Memphis City")));
    expect(said.map((r) => r.fiscalYear)).toEqual([2012, 2013]);
    for (const r of memphis) {
      const k12 = r.spending.byFunction.k12_education;
      const big = k12.kind === "value" && k12.amount > 500_000_000;
      expect(big, String(r.fiscalYear)).toBe(r.fiscalYear <= 2013);
    }
  });

  it("match hand-checked figures from the 2015 and 2019 raw files", () => {
    const mpls = file("2743000").records;
    const fy = (y: number) => mpls.find((r) => r.fiscalYear === y)!;
    // Survey 2015 (Fin_GID_2015), MINNEAPOLIS CITY 24202702000000, calendar 2014: T01 = 292,458.
    // (24202700100000 is Minneapolis, Kansas: Census's alphabetical state code 24 is Minnesota.)
    expect(fy(2014).revenue.bySource.property_tax).toEqual({ kind: "value", amount: 292_458_000 });
    expect(fy(2014).notes).toContain(
      "Census lists this government as “Minneapolis City” (Census government ID 24202702000000).",
    );
    // Survey 2019 (Fin_PID_2019), 272053193551, calendar 2018: T01 = 347,823; T15 = 34,772.
    expect(fy(2018).revenue.bySource.property_tax).toEqual({ kind: "value", amount: 347_823_000 });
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
