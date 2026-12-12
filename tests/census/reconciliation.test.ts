// The reconciliation test: every state's totals equal Census's published totals exactly (after
// converting thousands to dollars), and every record's parts add up to its totals.
//
// It always checks the committed data against data/census/published-lines.json. When the raw files
// are cached under data/raw/ (after `npm run pipeline:census`), it also re-reads them, with their
// sha256 checked against the manifest, and confirms both the extract and the item-level sums.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { FinanceRecord, PlaceFile, Source } from "../../schema/types.ts";
import { validateIndex, validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { buildRecord, failedChecks, type Check } from "../../pipeline/census/build.ts";
import { checkRecordInvariants } from "../../pipeline/census/invariants.ts";
import { gs00Loader, loadYear } from "../../pipeline/census/load.ts";
import type { CensusScope } from "../../pipeline/census/mapping.ts";
import type { PublishedExtract } from "../../pipeline/census/published.ts";
import { DC_FIPS, STATES } from "../../pipeline/census/states.ts";
import { CENSUS_YEARS, LATEST_YEAR } from "../../pipeline/census/years.ts";
import type { FetchOptions } from "../../pipeline/lib/download.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = <T>(path: string): T => JSON.parse(readFileSync(join(REPO, path), "utf8")) as T;
const SCOPES: CensusScope[] = ["state_government", "state_and_local"];
const YEARS = CENSUS_YEARS.map((y) => y.year);

const places = new Map<string, PlaceFile>(
  STATES.map((s) => [s.fips, validatePlaceFile(readJson(`data/places/${s.fips}.json`), s.fips)]),
);
const extract = readJson<PublishedExtract>("data/census/published-lines.json");
const sources = validateSources(readJson<Source[]>("data/sources/census.json"));

function record(fips: string, year: number, scope: CensusScope): FinanceRecord {
  const r = places.get(fips)!.records.find((x) => x.fiscalYear === year && x.scope === scope);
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
    expect(places.get(DC_FIPS)!.place.slug).toBe("dc");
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

  it("are listed in data/index.json with same-year per-person spending", () => {
    const index = validateIndex(readJson("data/index.json")).filter((e) => e.kind === "state");
    expect(index).toHaveLength(51);
    const mn = index.find((e) => e.id === "27")!;
    const r = record("27", LATEST_YEAR, "state_and_local");
    const people = places.get("27")!.place.population[String(LATEST_YEAR)]!;
    expect(mn.latestYear).toBe(LATEST_YEAR);
    expect(mn.spendingPerResident).toBe(
      r.spending.total.kind === "value" ? Math.round(r.spending.total.amount / people) : null,
    );
  });
});

const manifest = readManifest(join(REPO, "data/raw-manifests/census.json"), "census");
const rawCached =
  manifest.entries.length > 0 && manifest.entries.every((e) => existsSync(join(REPO, e.path)));

describe.runIf(rawCached)("Census raw files (cached under data/raw/)", () => {
  it(
    "reproduce the published extract and reconcile item by item",
    { timeout: 120_000 },
    async () => {
      const options: FetchOptions = {
        repoRoot: REPO,
        manifest: structuredClone(manifest),
        today: "2000-01-01",
        offline: true,
      };
      const gs00 = gs00Loader(options);
      const checks: Check[] = [];
      for (const y of CENSUS_YEARS) {
        const data = {
          ...(await loadYear(options, y, gs00, [])),
          populationSourceId: `census-popest-state-${y.year}`,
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
            expect(built.record).toEqual(record(s.fips, y.year, scope));
          }
        }
      }
      expect(checks.length).toBeGreaterThan(20_000);
      expect(failedChecks(checks)).toEqual([]);
    },
  );
});
