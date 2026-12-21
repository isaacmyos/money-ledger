// The reconciliation test: every state's totals equal Census's published totals exactly (after
// converting thousands to dollars), and every record's parts add up to its totals.
//
// It always checks the committed data against data/census/published-lines.json. When the raw files
// are cached under data/raw/ and the run asks for them (`npm run test:raw`, or `npm run refresh --
// census`), it also re-reads them, with their sha256 checked against the manifest, and confirms
// both the extract and the item-level sums.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FinanceRecord, PlaceFile } from "../../schema/types.ts";
import { validateMapping } from "../../schema/mappings.ts";
import { validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { buildRecord, failedChecks, type Check } from "../../pipeline/census/build.ts";
import { annotateSeries, stateSeries } from "../../pipeline/census/data-notes.ts";
import { checkRecordInvariants } from "../../pipeline/census/invariants.ts";
import { gs00Loader, loadOtherRelease, loadYear } from "../../pipeline/census/load.ts";
import { MAPPING_ID, mappingTable, type CensusScope } from "../../pipeline/census/mapping.ts";
import type { PublishedExtract } from "../../pipeline/census/published.ts";
import { DC_FIPS, STATES } from "../../pipeline/census/states.ts";
import { itemKey } from "../../pipeline/census/statetype.ts";
import { CENSUS_YEARS, LATEST_YEAR } from "../../pipeline/census/years.ts";
import type { FetchContext } from "../../pipeline/lib/fetch/index.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf } from "../../shared/must.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));
const SCOPES: CensusScope[] = ["state_government", "state_and_local"];
const YEARS = CENSUS_YEARS.map((y) => y.year);

const places = new Map<string, PlaceFile>(
  STATES.map((s) => [s.fips, validatePlaceFile(readJson(`data/places/${s.fips}.json`), s.fips)]),
);
const extract = readJson("data/census/published-lines.json") as PublishedExtract;
const sources = validateSources(readJson("data/sources/census.json"));

function record(fips: string, year: number, scope: CensusScope): FinanceRecord {
  const r = entryOf(places, fips).records.find((x) => x.fiscalYear === year && x.scope === scope);
  if (!r) throw new Error(`No ${scope} record for ${fips} in ${year}`);
  return r;
}

const dollars = (thousands: number | null | undefined) =>
  thousands === null || thousands === undefined
    ? undefined
    : { kind: "value", amount: thousands * 1000 };

describe("Census state place files", () => {
  it("cover 50 states and DC, every year 2012-2024, both scopes", () => {
    expect(places.size).toBe(51);
    for (const file of places.values()) {
      expect(file.place.kind).toBe("state");
      expect(file.place.slug).toMatch(/^[a-z]{2}$/);
      expect(file.responsibilities).toBeNull();
      expect(file.records).toHaveLength(YEARS.length * SCOPES.length);
      for (const y of YEARS) expect(file.place.population[String(y)]).toBeGreaterThan(0);
    }
    expect(entryOf(places, DC_FIPS).place.slug).toBe("dc");
  });

  it("have totals equal to Census's published totals, exactly, for every state and year", () => {
    let compared = 0;
    for (const y of YEARS) {
      for (const s of STATES) {
        for (const scope of SCOPES) {
          const r = record(s.fips, y, scope);
          if (s.fips === DC_FIPS && scope === "state_government") {
            expect(r.revenue.total.kind).toBe("not_applicable");
            continue;
          }
          const pub = extract[String(y)]?.[s.fips]?.[scope];
          expect(pub, `${y} ${s.fips} ${scope} published totals`).toBeDefined();
          expect(r.revenue.total).toEqual(dollars(pub!.generalRevenue));
          expect(r.spending.total).toEqual(dollars(pub!.generalExpenditure));
          expect(r.debtOutstanding).toEqual(dollars(pub!.debtOutstanding));
          expect(r.receipts["revenue.total"]!.sourceId).toBe(pub!.sourceId);
          compared++;
        }
      }
    }
    expect(compared).toBe(YEARS.length * 101);
  });

  it("have parts that add up to their totals, with the remainder in other", () => {
    const problems = [...places.values()].flatMap((p) => p.records.flatMap(checkRecordInvariants));
    expect(problems).toEqual([]);
  });

  it("are plausible per person, which a 1,000x unit slip would break", () => {
    for (const file of places.values()) {
      for (const r of file.records) {
        if (r.spending.total.kind !== "value" || r.revenue.total.kind !== "value") continue;
        const people = file.place.population[String(r.fiscalYear)]!;
        for (const total of [r.spending.total.amount, r.revenue.total.amount]) {
          const perPerson = total / people;
          expect(perPerson, `${r.fiscalYear} ${r.placeId} ${r.scope}`).toBeGreaterThan(2_000);
          expect(perPerson, `${r.fiscalYear} ${r.placeId} ${r.scope}`).toBeLessThan(60_000);
        }
      }
    }
  });

  it("match hand-checked published figures (Minnesota 2024, thousands to dollars)", () => {
    // GS00LOCALFIN 2024, Minnesota, State: LF0002 General revenue = 62,986,324 (thousands).
    expect(record("27", 2024, "state_government").revenue.total).toEqual({
      kind: "value",
      amount: 62_986_324_000,
    });
    // Wyoming has no individual income tax: a real zero, not a missing value.
    expect(record("56", 2024, "state_and_local").revenue.bySource.individual_income_tax).toEqual({
      kind: "value",
      amount: 0,
    });
  });

  it("label DC's year as its own fiscal year ending that September (review finding B2)", () => {
    // DC's ACFR, Exhibit S-1E, fiscal 2024 income and franchise taxes: $4,271,954 thousand, equal
    // to Census's 2024 T40 + T41. So Census's "2024" is DC's fiscal year ending Sept. 30, 2024.
    const dc = record(DC_FIPS, 2024, "state_and_local");
    const tax = (a: FinanceRecord["revenue"]["total"]) => (a.kind === "value" ? a.amount : NaN);
    expect(
      tax(dc.revenue.bySource.individual_income_tax) +
        tax(dc.revenue.bySource.corporate_income_tax),
    ).toBe(4_271_954_000);
    expect(dc.notes).toContain(
      "Census reports the District's finances as local government but on the state schedule: this is the District's fiscal year ending September 30, 2024.",
    );
    expect(dc.notes.join(" ")).not.toMatch(/prior calendar year|July 1 of the prior year/);
  });

  it("cite only sources that exist, with a sha256 for every downloaded file", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const file of places.values()) {
      for (const r of file.records) {
        for (const [path, ref] of Object.entries(r.receipts)) {
          expect(ids.has(ref.sourceId), `${r.placeId} ${r.fiscalYear} ${path}`).toBe(true);
        }
      }
    }
    for (const s of sources) {
      expect(s.terms).toMatch(/Public domain/);
      if (s.id.startsWith("census-")) expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("point receipts only to mapping entries that exist", () => {
    const table = validateMapping(readJson(`data/mappings/${MAPPING_ID}.json`), MAPPING_ID);
    expect(table).toEqual(mappingTable());
    let resolved = 0;
    for (const file of places.values()) {
      for (const r of file.records) {
        for (const [path, ref] of Object.entries(r.receipts)) {
          if (ref.mapping === undefined) continue;
          expect(ref.mapping, `${r.placeId} ${r.fiscalYear} ${path}`).toBe(MAPPING_ID);
          const entry = table[path];
          expect(entry, `${r.placeId} ${r.fiscalYear} ${path}`).toBeDefined();
          // A record keeps its own note only when it says something the mapping doesn't.
          if (ref.note !== undefined) expect(ref.note).not.toBe(entry!.note);
          resolved++;
        }
      }
    }
    // Every field of every record with figures: 51 places x 13 years x 2 scopes, less DC's
    // state government, times 12 revenue sources + 18 spending functions.
    expect(resolved).toBe((51 * YEARS.length * 2 - YEARS.length) * 30);
  });

  it("mark outside-basis fields apart from services a government doesn't provide", () => {
    const mn = record("27", LATEST_YEAR, "state_government");
    expect(mn.spending.byFunction.transit).toEqual({ kind: "outside_basis" });
    expect(mn.revenue.bySource.insurance_trust_revenue).toEqual({ kind: "outside_basis" });
    expect(mn.spending.byFunction.fire).toEqual({ kind: "not_applicable" });
    expect(record("27", LATEST_YEAR, "state_and_local").revenue.bySource.local_aid).toEqual({
      kind: "outside_basis",
    });
  });

  it("note Census revisions found in another release", () => {
    const revised = (fips: string, year: number) =>
      record(fips, year, "state_government").notes.some((n) => n.startsWith("Census revised"));
    expect(revised("18", 2020)).toBe(true); // Indiana federal aid, revised in GS00
    expect(revised("06", 2023)).toBe(true); // California, versus the 2023 ASFIN table
    for (const file of places.values()) {
      for (const r of file.records) {
        const hasNote = r.notes.some((n) => n.startsWith("Census revised"));
        if (hasNote) expect([2017, 2018, 2019, 2020, 2021, 2023]).toContain(r.fiscalYear);
      }
    }
  });
});

const manifest = readManifest(join(REPO, "data/raw-manifests/census.json"), "census");
const rawCached =
  manifest.entries.length > 0 && hasRaw(...manifest.entries.map((e) => join(REPO, e.path)));

describe.runIf(rawCached)("Census raw files (cached under data/raw/)", () => {
  it(
    "reproduce the published extract and reconcile item by item",
    { timeout: 120_000 },
    async () => {
      const options: FetchContext = {
        repoRoot: REPO,
        manifest: structuredClone(manifest),
        today: "2000-01-01",
        offline: true,
      };
      const gs00 = gs00Loader(options);
      const checks: Check[] = [];
      // Each series' records, and its debt for private borrowers (44T), for the review notes.
      const series = new Map<string, FinanceRecord[]>();
      const rawItems = new Map<string, ReadonlyMap<string, number>>();
      for (const y of CENSUS_YEARS) {
        const data = {
          ...(await loadYear(options, y, gs00, [])),
          populationSourceId: `census-popest-state-${y.year}`,
          otherRelease: await loadOtherRelease(options, y, gs00, []),
        };
        for (const s of STATES) {
          for (const scope of SCOPES) {
            const built = buildRecord(data, s.fips, scope);
            checks.push(...built.checks);
            const pub = extract[String(y.year)]?.[s.fips]?.[scope];
            if (!pub) continue;
            expect(built.totals).toEqual({
              generalRevenue: pub.generalRevenue,
              generalExpenditure: pub.generalExpenditure,
              debt: pub.debtOutstanding,
            });
            const key = `${s.fips} ${scope}`;
            series.set(key, [...(series.get(key) ?? []), built.record]);
            rawItems.set(`${key} ${y.year}`, data.items.get(itemKey(s.fips, scope)) ?? new Map());
          }
        }
      }
      // The run adds the anomaly-review notes (pipeline/census/data-notes.ts) once every year is
      // built; with them, every rebuilt record equals the committed one.
      for (const [key, records] of series) {
        annotateSeries(
          "state",
          stateSeries(records, (year) => rawItems.get(`${key} ${year}`)),
        );
        const [fips, scope] = key.split(" ") as [string, CensusScope];
        for (const r of records) expect(r).toEqual(record(fips, r.fiscalYear, scope));
      }
      expect(checks.length).toBeGreaterThan(20_000);
      expect(failedChecks(checks)).toEqual([]);
    },
  );
});
