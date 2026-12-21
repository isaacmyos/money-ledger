// Missing is never zero (review finding B3): a field a government plainly didn't report is
// not_reported with a note, the same rule for cities and states (shared/missing.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  REVENUE_SOURCES,
  SERVICES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
  type PlaceFile,
  type Responsibilities,
} from "../../schema/types.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { applyMissingRule } from "../../pipeline/census/missing.ts";
import { checkCityFile } from "../../pipeline/cities/invariants.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { REVENUE_FIELDS, SPENDING_FIELDS } from "../../pipeline/cities/mapping.ts";
import {
  buildCityRecord,
  buildMissingRecord,
  type RecordInputs,
} from "../../pipeline/cities/record.ts";
import type { UnitItem } from "../../pipeline/cities/units.ts";
import { isMissingNote, missingNote } from "../../shared/missing.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));

describe("the rule", () => {
  const base = { what: "debt outstanding", isDebt: true, population: 50_000, adjacent: [] };

  it("keeps a field with items, and a field never reported, as Census has it", () => {
    expect(missingNote({ ...base, hasItems: true, population: 900_000 })).toBeNull();
    expect(missingNote({ ...base, hasItems: false })).toBeNull();
  });

  it("marks a field that held a material amount the year before", () => {
    const note = missingNote({
      ...base,
      hasItems: false,
      adjacent: [{ label: "Census survey 2023", amount: 5_332_245_000, base: 2_275_000_000 }],
    });
    expect(note).toMatch(/^Not reported: .*\$5,332,245,000 in Census survey 2023/);
    expect(isMissingNote(note ?? undefined)).toBe(true);
  });

  it("keeps a real zero when last year's amount was immaterial (under 1% of the total)", () => {
    const tiny = [{ label: "Census survey 2023", amount: 116_000, base: 900_000_000 }];
    expect(
      missingNote({ ...base, what: "federal aid", isDebt: false, hasItems: false, adjacent: tiny }),
    ).toBeNull();
  });

  it("never lets a government of 100,000 people or more have no debt at all", () => {
    expect(missingNote({ ...base, hasItems: false, population: 99_999 })).toBeNull();
    expect(missingNote({ ...base, hasItems: false, population: 100_000 })).toMatch(
      /^Not reported: .*no debt items/,
    );
  });
});

const items = (entries: Record<string, number>) =>
  new Map<string, UnitItem>(Object.entries(entries).map(([k, v]) => [k, { amount: v, flag: "R" }]));

const responsibilities: Responsibilities = {
  placeId: "3918000",
  services: Object.fromEntries(SERVICES.map((s) => [s, "unknown"])) as Responsibilities["services"],
  receipts: Object.fromEntries(SERVICES.map((s) => [s, null])) as Responsibilities["receipts"],
};

const inputs = (over: Partial<RecordInputs>): RecordInputs => ({
  placeId: "3918000",
  surveyYear: 2024,
  fiscalYear: 2023,
  // A city like Columbus in 2024: flows, but no debt items at all.
  items: items({ T01: 1_000, T40: 900_000, E62: 400_000, E89: 200_000 }),
  responsibilities,
  unitsSourceId: "units-2024",
  mappingId: "census-general",
  population: { sourceId: "pop", column: "POPESTIMATE2023", area: "Columbus", count: 913_175 },
  adjacent: [
    {
      label: "Census survey 2023",
      items: items({ T01: 1_000, T40: 850_000, B89: 40_000, E62: 380_000, "49U": 5_332_245 }),
    },
  ],
  notes: [],
  ...over,
});

describe("a city record", () => {
  it("shows no debt items after billions the year before as not reported, not $0 (Columbus)", () => {
    const r = buildCityRecord(inputs({}));
    expect(r.debtOutstanding).toEqual({ kind: "not_reported" });
    expect(r.receipts.debtOutstanding?.note).toMatch(/^Not reported: .*\$5,332,245,000/);
  });

  it("does the same for a flow field, and still adds the reported parts up to the total", () => {
    const r = buildCityRecord(inputs({}));
    expect(r.revenue.bySource.federal_aid).toEqual({ kind: "not_reported" });
    const sum = REVENUE_SOURCES.reduce((s, k) => {
      const a = r.revenue.bySource[k];
      return s + (a.kind === "value" ? a.amount : 0);
    }, 0);
    expect(r.revenue.total).toEqual({ kind: "value", amount: sum });
  });

  it("keeps a real zero with no year before to go on, for a small government", () => {
    const r = buildCityRecord(
      inputs({
        adjacent: [],
        population: { sourceId: "pop", column: "P", area: "Town", count: 20_000 },
      }),
    );
    expect(r.debtOutstanding).toEqual({ kind: "value", amount: 0 });
    expect(r.revenue.bySource.federal_aid).toEqual({ kind: "value", amount: 0 });
  });
});

describe("a survey year without the city", () => {
  const missing = () =>
    buildMissingRecord({
      placeId: "3918000",
      surveyYear: 2015,
      fiscalYear: 2014,
      unitsSourceId: "units-2015",
      mappingId: "census-general",
      population: { sourceId: "pop", column: "POPESTIMATE2014", area: "Columbus", count: 835_957 },
      notes: [],
    });

  it("shows every figure as not reported, never zero, and says why", () => {
    const r = missing();
    expect(r.revenue.total).toEqual({ kind: "not_reported" });
    expect(r.spending.total).toEqual({ kind: "not_reported" });
    expect(r.debtOutstanding).toEqual({ kind: "not_reported" });
    for (const k of REVENUE_SOURCES)
      expect(r.revenue.bySource[k].kind).toBe(
        REVENUE_FIELDS[k].outsideBasis ? "outside_basis" : "not_reported",
      );
    for (const k of SPENDING_FUNCTIONS)
      expect(r.spending.byFunction[k].kind).toBe(
        SPENDING_FIELDS[k].outsideBasis ? "outside_basis" : "not_reported",
      );
    expect(r.receipts["revenue.total"]?.note).toMatch(/^Not reported: Census's survey 2015/);
  });

  it("passes the file rules beside a reported year, and fails them if a part is zero", () => {
    const file: PlaceFile = {
      schemaVersion: 1,
      place: {
        id: "3918000",
        kind: "city",
        name: "Columbus",
        stateId: "39",
        slug: "oh/columbus",
        population: { "2014": 835_957, "2023": 913_175 },
        fiscalYear: { startMonth: 1, endMonth: 12 },
      },
      records: [missing(), buildCityRecord(inputs({}))],
      responsibilities,
    };
    expect(checkCityFile(validatePlaceFile(file))).toEqual([]);
    firstOf(file.records).revenue.bySource.property_tax = { kind: "value", amount: 0 };
    expect(checkCityFile(file)).toEqual([
      "3918000 Columbus: fiscal 2014: revenue.property_tax is value",
    ]);
    file.records.reverse();
    expect(checkCityFile(file).some((p) => p.includes("not in fiscal-year order"))).toBe(true);
  });
});

describe("a state series", () => {
  const amount = (n: number): Amount => ({ kind: "value", amount: n });
  const rec = (year: number, sales: number): FinanceRecord => ({
    placeId: "41",
    scope: "state_government",
    fiscalYear: year,
    basis: "census_general",
    revenue: {
      total: amount(40_000_000_000),
      bySource: Object.fromEntries(
        REVENUE_SOURCES.map((k) => [k, amount(k === "sales_tax" ? sales : 0)]),
      ) as FinanceRecord["revenue"]["bySource"],
    },
    spending: {
      total: amount(1),
      byFunction: Object.fromEntries(
        SPENDING_FUNCTIONS.map((k) => [k, amount(0)]),
      ) as FinanceRecord["spending"]["byFunction"],
    },
    debtOutstanding: amount(1),
    receipts: { "revenue.bySource.sales_tax": { sourceId: "u", items: [], mapping: "m" } },
    notes: [],
  });
  const label = (y: number) => `Census's ${y} figures`;

  it("doesn't mark the year before a new or newly classified tax (Oregon 2021)", () => {
    const series = [2021, 2022].map((y) => ({
      record: rec(y, y === 2021 ? 0 : 1_216_538_000),
      itemless: y === 2021 ? ["revenue.bySource.sales_tax"] : [],
    }));
    expect(applyMissingRule(series, { "2021": 4_000_000 }, label)).toEqual([]);
    expect(firstOf(series).record.revenue.bySource.sales_tax).toEqual(amount(0));
  });

  it("marks a material field that disappears", () => {
    const series = [2022, 2023].map((y) => ({
      record: rec(y, y === 2022 ? 1_216_538_000 : 0),
      itemless: y === 2023 ? ["revenue.bySource.sales_tax"] : [],
    }));
    const changes = applyMissingRule(series, { "2023": 4_000_000 }, label);
    expect(changes.map((c) => `${c.year} ${c.path}`)).toEqual(["2023 revenue.bySource.sales_tax"]);
    expect(itemAt(series, 1).record.revenue.bySource.sales_tax).toEqual({ kind: "not_reported" });
    expect(itemAt(series, 1).record.receipts["revenue.bySource.sales_tax"]?.note).toMatch(
      /^Not reported: .*Census's 2022 figures/,
    );
  });
});

describe("the committed files", () => {
  const list = cityList.parse(readJson("data/cities.json"));
  const files = list.cities.map((c) =>
    validatePlaceFile(readJson(`data/places/${c.id}.json`), c.id),
  );
  const byName = (name: string): PlaceFile => files.find((f) => f.place.name === name)!;

  it("show Columbus's 2024 debt as not reported, not $0", () => {
    const r = byName("Columbus").records.find((x) => x.fiscalYear === 2023)!;
    expect(r.debtOutstanding).toEqual({ kind: "not_reported" });
    expect(r.receipts.debtOutstanding?.note).toMatch(/\$5,332,245,000 in Census survey 2023/);
    expect(checkCityFile(byName("Columbus"))).toEqual([]);
  });

  it("give every city of 100,000 people or more some debt, or say it isn't reported", () => {
    for (const f of files) {
      for (const r of f.records) {
        if ((f.place.population[String(r.fiscalYear)] ?? 0) < 100_000) continue;
        const debt = r.debtOutstanding;
        expect(
          debt.kind === "not_reported" || (debt.kind === "value" && debt.amount > 0),
          `${f.place.name} ${r.fiscalYear}`,
        ).toBe(true);
      }
    }
  });

  it("mark exactly the cases listed in docs/cities-method.md, each with its reason", () => {
    const marked = files.flatMap((f) =>
      f.records.flatMap((r) =>
        Object.entries(r.receipts)
          .filter(([, ref]) => isMissingNote(ref.note))
          .map(([path]) => `${f.place.slug} ${r.fiscalYear} ${path}`),
      ),
    );
    expect(marked.sort()).toEqual([
      "al/huntsville 2016 spending.byFunction.k12_education",
      "az/mesa 2022 revenue.bySource.local_aid",
      "az/mesa 2024 revenue.bySource.federal_aid",
      "az/tucson 2017 revenue.bySource.local_aid",
      "ca/san-francisco 2018 spending.byFunction.higher_education",
      "de/wilmington 2017 revenue.bySource.individual_income_tax",
      "de/wilmington 2022 revenue.bySource.federal_aid",
      "ga/atlanta 2013 spending.byFunction.k12_education",
      "ga/atlanta 2016 spending.byFunction.housing_community_development",
      "ks/wichita 2018 revenue.bySource.local_aid",
      "ks/wichita 2021 revenue.bySource.federal_aid",
      "la/new-orleans 2016 spending.byFunction.health",
      "la/new-orleans 2017 spending.byFunction.corrections",
      "la/new-orleans 2020 spending.byFunction.corrections",
      "mi/detroit 2017 revenue.bySource.local_aid",
      "mn/minneapolis 2016 revenue.bySource.local_aid",
      "mn/minneapolis 2018 revenue.bySource.local_aid",
      "mn/minneapolis 2023 spending.byFunction.housing_community_development",
      "nv/las-vegas 2021 spending.byFunction.natural_resources",
      "oh/columbus 2023 debtOutstanding",
      "ok/oklahoma-city 2013 spending.byFunction.k12_education",
      "pa/philadelphia 2022 spending.byFunction.k12_education",
      "sc/charleston 2017 debtOutstanding",
      "sc/charleston 2018 spending.byFunction.natural_resources",
      "sd/sioux-falls 2014 spending.byFunction.natural_resources",
      "ut/salt-lake-city 2014 revenue.bySource.federal_aid",
      "ut/salt-lake-city 2014 revenue.bySource.state_aid",
      "ut/salt-lake-city 2014 spending.byFunction.highways",
      "ut/salt-lake-city 2014 spending.byFunction.parks_recreation",
      "wy/cheyenne 2013 revenue.bySource.federal_aid",
    ]);
  });

  it("leave Oregon's 2021 general sales tax a real zero: Census coded its new tax elsewhere", () => {
    const oregon = validatePlaceFile(readJson("data/places/41.json"), "41");
    const r = oregon.records.find((x) => x.fiscalYear === 2021 && x.scope === "state_government");
    expect(r?.revenue.bySource.sales_tax).toEqual({ kind: "value", amount: 0 });
  });
});
