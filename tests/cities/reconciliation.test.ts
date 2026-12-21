// Re-read the raw Census files (when cached under data/raw/cities after a pipeline run, with
// their sha256 checked against the manifest) and confirm every committed city record, every survey
// year, against them: the government is the city's (by FIPS state and place, name, county and
// population), and its items give every field and total, using Census's own letter rules for the
// totals rather than the field lists.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type PlaceFile,
} from "../../schema/types.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { findEntry, readZip } from "../../pipeline/lib/zip.ts";
import { parseStateType } from "../../pipeline/census/statetype.ts";
import { CENSUS_YEARS } from "../../pipeline/census/years.ts";
import {
  MUNICIPAL_LEVEL_CHECK,
  POPEST,
  POPEST_2010S,
  PUBLISHED_CHECK,
  SERIES_YEARS,
  unitZipUrl,
} from "../../pipeline/cities/config.ts";
import { COUNTY_LEVEL_GOVERNMENTS } from "../../pipeline/cities/governments.ts";
import { identityProblems } from "../../pipeline/cities/identity.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import {
  DEBT_ITEMS,
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
  REVENUE_FIELDS,
  SPENDING_FIELDS,
  type CityField,
} from "../../pipeline/cities/mapping.ts";
import { parseMunicipalLines, publishedTotals } from "../../pipeline/cities/published.ts";
import { parseSubEst, type PopRow } from "../../pipeline/cities/popest.ts";
import {
  directoryFileFor,
  isCity,
  parseDirectory,
  parseUnitItems,
  type UnitItems,
} from "../../pipeline/cities/units.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf } from "../../shared/must.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const manifest = readManifest(join(REPO, "data/raw-manifests/cities.json"), "cities");
const verified = (url: string): Buffer | null => {
  const entry = manifest.entries.find((e) => e.url === url);
  if (!entry || !hasRaw(join(REPO, entry.path))) return null;
  const bytes = readFileSync(join(REPO, entry.path));
  return sha256Hex(bytes) === entry.sha256 ? bytes : null;
};
const list = cityList.parse(readJson("data/cities.json"));
const rawCached =
  [...SERIES_YEARS, PUBLISHED_CHECK.year].every((y) => verified(unitZipUrl(y)) !== null) &&
  verified(POPEST.url) !== null &&
  verified(POPEST_2010S.url) !== null;

const dollars = (thousands: number): Amount => ({ kind: "value", amount: thousands * 1000 });

const zipEntries = (year: number) => readZip(verified(unitZipUrl(year))!);
function itemFile(year: number): string {
  return findEntry(zipEntries(year), new RegExp(`^${year}FinEstDAT.*\\.txt$`))
    .read()
    .toString("latin1");
}
const directoryOf = (year: number) =>
  parseDirectory(
    findEntry(zipEntries(year), directoryFileFor(year)).read().toString("latin1"),
    year,
  );

/** The survey year and Census government ID a record says it comes from. */
function provenance(r: PlaceFile["records"][number]) {
  const survey = Number(/(\d{4})$/.exec(r.receipts["revenue.total"]!.sourceId)![1]);
  const id = r.notes
    .map((n) => /\(Census government ID (\d{12,14})\)\.$/.exec(n)?.[1])
    .find((x) => x !== undefined)!;
  return { survey, id };
}

describe.runIf(rawCached)("city records against the raw Census files", () => {
  const files = list.cities.map((c) => ({
    c,
    file: validatePlaceFile(readJson(`data/places/${c.id}.json`)),
  }));
  // Vitest collects skipped suites too, so read the raw files only when they're cached.
  const years = rawCached ? SERIES_YEARS : [];
  const directories = new Map(years.map((y) => [y, directoryOf(y)]));
  const items = new Map<number, UnitItems>();
  for (const y of years) {
    const wanted = new Set(
      files.flatMap(({ file }) =>
        file.records.map(provenance).flatMap((p) => (p.survey === y ? [p.id] : [])),
      ),
    );
    items.set(y, parseUnitItems(itemFile(y), y, wanted));
  }

  it("come from the city's own government every year: place, name, county and population", () => {
    const pop2020s = parseSubEst(verified(POPEST.url)!);
    const pop2010s = parseSubEst(verified(POPEST_2010S.url)!);
    const estimate = (rows: PopRow[], year: number, keep: (r: PopRow) => boolean) =>
      rows.filter(keep).reduce((s, r) => s + (r.population.get(year) ?? 0), 0);
    for (const { c, file } of files) {
      const latest = entryOf(
        entryOf(directories, c.financeUnit.surveyYear),
        c.financeUnit.censusId,
      );
      const gov = COUNTY_LEVEL_GOVERNMENTS.find((g) => g.placeId === c.id);
      for (const r of file.records) {
        const { survey, id } = provenance(r);
        const unit = entryOf(directories, survey).get(id);
        const label = `${c.name} ${survey}`;
        expect(unit, label).toBeDefined();
        expect(isCity(unit!), label).toBe(true);
        expect(unit!.fipsState, label).toBe(c.id.slice(0, 2));
        expect([c.id.slice(2), c.qualifying.placeId.slice(2)], label).toContain(unit!.fipsPlace);
        const year = Math.min(Math.max(unit!.population!.year, 2011), POPEST.vintage);
        const rows = year <= POPEST_2010S.lastYear ? pop2010s : pop2020s;
        const place = (pid: string) => (row: PopRow) =>
          (row.sumlev === "162" || row.sumlev === "170") && row.state + row.place === pid;
        const estimates = [
          estimate(rows, year, place(c.id)),
          estimate(rows, year, place(c.qualifying.placeId)),
          gov ? estimate(rows, year, (row) => gov.counties.includes(row.state + row.county)) : 0,
        ];
        expect(
          identityProblems({
            city: c.name,
            placeId: c.id,
            surveyYear: survey,
            unit: unit!,
            expected: latest,
            estimates,
          }),
        ).toEqual([]);
      }
      // Census's ID scheme changed in 2017; within each scheme a city keeps its ID.
      const ids = file.records.map(provenance);
      expect(new Set(ids.filter((p) => p.survey <= 2016).map((p) => p.id)).size).toBe(1);
      expect(new Set(ids.filter((p) => p.survey >= 2017).map((p) => p.id)).size).toBe(1);
    }
  });

  it("would catch a wrong match: Minneapolis, Kansas is not Minneapolis", () => {
    const kansas = entryOf(entryOf(directories, 2015), "17207200400000");
    expect(kansas.name).toBe("MINNEAPOLIS CITY");
    const mpls = list.cities.find((c) => c.id === "2743000")!;
    const latest = entryOf(entryOf(directories, 2024), mpls.financeUnit.censusId);
    const problems = identityProblems({
      city: "Minneapolis",
      placeId: "2743000",
      surveyYear: 2015,
      unit: kansas,
      expected: latest,
      estimates: [407_207],
    });
    expect(problems.join(" ")).toMatch(/county Ottawa/);
    expect(problems.join(" ")).toMatch(/more than 15%/);
  });

  it("equal the raw items, field by field and total by total, every year", () => {
    for (const { c, file } of files) {
      for (const r of file.records) {
        const { survey, id } = provenance(r);
        const own = entryOf(entryOf(items, survey), id);
        const label = `${c.name} ${survey}`;
        const sum = (keep: (code: string) => boolean) =>
          [...own].reduce((s, [code, i]) => s + (keep(code) ? i.amount : 0), 0);
        expect(r.revenue.total, label).toEqual(dollars(sum(isGeneralRevenueItem)));
        expect(r.spending.total, label).toEqual(dollars(sum(isGeneralExpenditureItem)));
        const debt = sum((x) => DEBT_ITEMS.includes(x));
        // Not reported (the missing-value rule) only where Census has no debt items at all.
        if (r.debtOutstanding.kind === "not_reported") expect(debt, label).toBe(0);
        else expect(r.debtOutstanding, label).toEqual(dollars(debt));
        const fields: (readonly [Amount, CityField])[] = [
          ...REVENUE_SOURCES.map((k) => [r.revenue.bySource[k], REVENUE_FIELDS[k]] as const),
          ...SPENDING_FUNCTIONS.map((k) => [r.spending.byFunction[k], SPENDING_FIELDS[k]] as const),
        ];
        for (const [amount, field] of fields) {
          const raw = sum((x) => field.items.includes(x));
          if (amount.kind === "value") expect(amount.amount, label).toBe(raw * 1000);
          // Anything not shown as a value must have nothing to show.
          else if (amount.kind === "not_applicable" || amount.kind === "not_reported")
            expect(raw, label).toBe(0);
          else expect(field.outsideBasis).toBe(true);
        }
      }
    }
  });

  it("reproduce Hawaii's 2012 and 2017 municipal estimates, item by item, from Honolulu", () => {
    const honolulu = files.find(({ c }) => c.id === "1517000")!.file;
    for (const year of MUNICIPAL_LEVEL_CHECK.years) {
      const cy = CENSUS_YEARS.find((y) => y.year === year)!;
      const levels = parseStateType(
        findEntry(zipEntries(year), cy.stateTypeFile).read().toString("latin1"),
        year,
        cy.stateCodes,
      );
      const r = honolulu.records.find((x) => provenance(x).survey === year)!;
      const own = entryOf(entryOf(items, year), provenance(r).id);
      const published = entryOf(
        levels,
        `${MUNICIPAL_LEVEL_CHECK.state}|${MUNICIPAL_LEVEL_CHECK.level}`,
      );
      expect(new Map([...own].map(([code, i]) => [code, i.amount]))).toEqual(published);
    }
  });

  it("reproduce Census's published Honolulu totals", { timeout: 60_000 }, () => {
    const year = PUBLISHED_CHECK.year;
    const own = entryOf(
      parseUnitItems(itemFile(year), year, new Set([PUBLISHED_CHECK.unitId])),
      PUBLISHED_CHECK.unitId,
    );
    const gs00 = verified(PUBLISHED_CHECK.url)!;
    const lines = entryOf(
      parseMunicipalLines(
        findEntry(readZip(gs00), /^GS00LOCALFIN\.dat$/)
          .read()
          .toString("latin1"),
        year,
      ),
      PUBLISHED_CHECK.state,
    );
    const sum = (keep: (code: string) => boolean) =>
      [...own].reduce((s, [code, i]) => s + (keep(code) ? i.amount : 0), 0);
    expect({
      generalRevenue: sum(isGeneralRevenueItem),
      generalExpenditure: sum(isGeneralExpenditureItem),
      debtOutstanding: sum((x) => DEBT_ITEMS.includes(x)),
    }).toEqual(publishedTotals(lines));
    expect(list.publishedCheck.honolulu.published).toEqual(publishedTotals(lines));
  });
});
