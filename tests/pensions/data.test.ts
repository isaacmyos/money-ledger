// The committed pension files: shape, coverage, missing-is-never-zero, arithmetic, receipts, and
// reconciliation with Census's published state totals (its summary tables for 2012, 2017 and
// 2021, extracted to data/pensions/census-summary-tables.json). Runs without data/raw/.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PENSION_COUNT_MEASURES,
  PENSION_DOLLAR_MEASURES,
  PENSION_LEVELS,
  validateCityPensionFile,
  validatePublishedSummary,
  validateStatePensionFile,
  type PensionAmount,
  type PensionCount,
} from "../../schema/pensions.ts";
import { validateSources } from "../../schema/validate.ts";
import { STATES } from "../../pipeline/census/states.ts";
import { MEASURES, MEASURE_NAMES } from "../../pipeline/pensions/items.ts";
import { inSummaryUnits } from "../../pipeline/pensions/reconcile.ts";
import { RECONCILIATION_YEARS, SURVEY_YEARS, UNIT_YEARS } from "../../pipeline/pensions/sources.ts";
import { lastOf } from "../../shared/must.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");
const read = (path: string): unknown => JSON.parse(readFileSync(join(DATA, path), "utf8"));

const states = STATES.map((s) => validateStatePensionFile(read(`pensions/${s.fips}.json`), s.fips));
const cityList = (read("cities.json") as { cities: { id: string; name: string }[] }).cities;
const cities = cityList.map((c) => validateCityPensionFile(read(`pensions/${c.id}.json`), c.id));
const published = validatePublishedSummary(read("pensions/census-summary-tables.json"));
const sources = validateSources(read("sources/pensions.json"));
const manifest = read("raw-manifests/pensions.json") as {
  worker: string;
  entries: { url: string; sha256: string }[];
};

const num = (f: PensionAmount | PensionCount): number | null =>
  f.kind !== "value" ? null : "amount" in f ? f.amount : f.count;
const VALUE_MEASURES = [...PENSION_DOLLAR_MEASURES, ...PENSION_COUNT_MEASURES] as const;

describe("state pension files", () => {
  it("cover the 50 states and DC for every survey year 2012-2025", () => {
    expect(states).toHaveLength(51);
    for (const f of states) {
      expect(f.years.map((y) => y.surveyYear)).toEqual([...SURVEY_YEARS]);
      expect(f.funded.map((y) => y.surveyYear)).toEqual([...UNIT_YEARS]);
      for (const s of f.systems) expect(s.administeredBy).toBe("state");
    }
  });

  it("equal Census's published state totals for 2012, 2017 and 2021", () => {
    expect(Object.keys(published).sort()).toEqual(RECONCILIATION_YEARS.map(String));
    let compared = 0;
    for (const year of RECONCILIATION_YEARS) {
      for (const f of states) {
        const y = f.years.find((x) => x.surveyYear === year)!;
        const table = published[String(year)]![f.place.id]!;
        for (const level of PENSION_LEVELS) {
          for (const [m, value] of Object.entries(table[level])) {
            const measure = m as (typeof MEASURE_NAMES)[number];
            const ours = y.levels[level][measure];
            const n = num(ours);
            if (n !== null) {
              expect(inSummaryUnits(measure, n), `${year} ${f.place.id} ${level} ${m}`).toBe(value);
              compared++;
            } else if (ours.kind === "not_applicable") {
              expect(value, `${year} ${f.place.id} ${level} ${m}`).toBe(0);
            } else {
              // A reported zero shown as not reported, with the note that says why; the
              // state-and-local total that includes it is not reported either.
              if (level !== "state_and_local") expect(value).toBe(0);
              expect(y.notes.some((n) => n.endsWith("as not reported rather than zero."))).toBe(
                true,
              );
            }
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(3 * 51 * 3 * 6);
  });

  it("never use zero for a missing figure: levels without systems are not_applicable, blanks are noted", () => {
    for (const f of states) {
      for (const y of f.years) {
        for (const level of PENSION_LEVELS) {
          const l = y.levels[level];
          if (l.systems.kind === "not_applicable")
            for (const m of VALUE_MEASURES) expect(l[m].kind).toBe("not_applicable");
          const blank = VALUE_MEASURES.some((m) => l[m].kind === "not_reported");
          if (blank) expect(y.notes.some((n) => n.startsWith("Not reported:"))).toBe(true);
        }
      }
    }
  });

  it("have state and local parts that add up to the state-and-local total", () => {
    for (const f of states) {
      for (const y of f.years) {
        for (const m of [...VALUE_MEASURES, "systems"] as const) {
          const [all, st, lo] = PENSION_LEVELS.map((l) => y.levels[l][m]);
          const part = (x: PensionAmount | PensionCount) =>
            x.kind === "not_applicable" ? 0 : num(x);
          const [a, s, l] = [num(all!), part(st!), part(lo!)];
          // Nevada's one local system in 2018 has no figures; Census's total leaves it out.
          if (a === null || s === null || l === null) continue;
          expect(Math.abs(a - s - l), `${f.place.id} ${y.surveyYear} ${m}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("give the state's share of systems and assets from the published counts", () => {
    const mn = lastOf(states.find((f) => f.place.id === "27")!.years);
    expect(mn.administration.stateShareOfSystems).toBeCloseTo(9 / 421, 4);
    expect(mn.administration.stateShareOfAssets).toBeCloseTo(101541152000 / 103807581269, 4);
    const hi = lastOf(states.find((f) => f.place.id === "15")!.years);
    expect(hi.administration).toEqual({ stateShareOfSystems: 1, stateShareOfAssets: 1 });
  });
});

describe("funded status", () => {
  const all = [
    ...states.flatMap((f) => f.funded),
    ...cities.flatMap((c) => c.years.map((y) => y.funded)),
  ];
  it("adds up: unfunded = liability - net position, ratio = net position / liability", () => {
    for (const y of all) {
      expect(y.systemsReporting + y.excluded.length).toBe(y.systemsTotal);
      const [fnp, tpl, gap] = [
        num(y.fiduciaryNetPosition),
        num(y.totalPensionLiability),
        num(y.unfundedLiability),
      ];
      if (y.systemsReporting === 0) {
        expect([fnp, tpl, gap, y.fundedRatio]).toEqual([null, null, null, null]);
        continue;
      }
      expect(gap).toBe(tpl! - fnp!);
      expect(y.fundedRatio).toBeCloseTo(fnp! / tpl!, 4);
    }
  });

  it("sums only systems that reported both figures and passed the checks", () => {
    for (const f of states) {
      for (const y of f.funded) {
        const ids = new Set(y.excluded.map((e) => e.censusId));
        let fnp = 0;
        for (const s of f.systems) {
          const sy = s.years.find((x) => x.surveyYear === y.surveyYear);
          if (!sy || ids.has(s.censusId)) continue;
          fnp += num(sy.gasb.fiduciaryNetPosition)!;
        }
        if (y.systemsReporting > 0) expect(fnp).toBe(num(y.fiduciaryNetPosition));
      }
    }
  });
});

describe("city pension files", () => {
  it("exist for all 64 cities, with only local systems", () => {
    expect(cities).toHaveLength(64);
    for (const c of cities) {
      for (const s of c.systems) {
        expect(s.administeredBy).toBe("local");
        expect(s.attribution).toBeDefined();
      }
    }
  });

  it("add up the city's systems, or say which one is missing", () => {
    for (const c of cities) {
      for (const y of c.years) {
        const rows = c.systems.flatMap((s) => s.years.filter((x) => x.surveyYear === y.surveyYear));
        expect(rows).toHaveLength(y.systemsInFile);
        for (const m of VALUE_MEASURES) {
          const total = num(y[m]);
          if (total === null) {
            expect(y.notes.some((n) => n.startsWith("Not reported:"))).toBe(true);
            continue;
          }
          expect(y.systemsInFile).toBe(y.systemsExpected);
          expect(rows.reduce((s, r) => s + num(r[m])!, 0)).toBe(total);
        }
      }
    }
  });

  it("tie Chicago's four funds and New York City's six systems to the city government", () => {
    const byId = (id: string) => cities.find((c) => c.place.id === id)!;
    expect(byId("1714000").systems.map((s) => s.censusId)).toEqual([
      "102598",
      "119832",
      "188815",
      "215050",
    ]);
    expect(byId("3651000").systems).toHaveLength(6);
    expect(byId("2743000").systems).toEqual([]);
    expect(byId("4459000").systems.map((s) => s.name)).toEqual(["EMPLOYEES RETIREMENT SYSTEM"]);
  });
});

describe("pension receipts", () => {
  it("name only sources in data/sources/pensions.json, each fingerprinted in the manifest", () => {
    const ids = new Set(sources.map((s) => s.id));
    const used = [...states, ...cities].flatMap((f) => f.sourceIds);
    const stateYearIds = states.flatMap((f) => f.years.map((y) => y.sourceId));
    for (const id of [...used, ...stateYearIds]) expect(ids.has(id), id).toBe(true);
    expect(manifest.worker).toBe("pensions");
    for (const s of sources) {
      const entry = manifest.entries.find((e) => e.url === s.url);
      expect(entry?.sha256, s.id).toBe(s.sha256);
      expect(s.terms).toBe("Public domain (US government work)");
    }
  });

  it("use every measure Census publishes a line for", () => {
    for (const m of MEASURE_NAMES) expect(MEASURES[m].line).toMatch(/^PP00\d\d$/);
  });
});
