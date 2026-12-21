// The committed workforce files (data/workforce/): every place and year, valid files, functions
// that add up to the totals, derived figures that follow from them, missing never shown as zero,
// receipts that resolve, and totals that equal Census's per-year published state tables
// (data/workforce/published-totals.json, so this runs without the raw files).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SPENDING_FUNCTIONS, type Source } from "../../schema/types.ts";
import { validatePlaceFile, validateSources } from "../../schema/validate.ts";
import {
  NO_WORKFORCE_LINE,
  publishedTotals,
  validateWorkforceFile,
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  workforceFunctionTable,
  type WorkforceFile,
  type WorkforceRecord,
} from "../../schema/workforce.ts";
import { DC_FIPS, STATES } from "../../pipeline/census/states.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import {
  bySpendingFunction,
  fteGap,
  functionSum,
  sumProblems,
} from "../../pipeline/workforce/checks.ts";
import { YEARS } from "../../pipeline/workforce/config.ts";
import { PUBLISHED_REVISIONS } from "../../pipeline/workforce/known.ts";
import { reconcileTable } from "../../pipeline/workforce/reconcile.ts";
import type { PublishedTableLines } from "../../pipeline/workforce/published.ts";
import { entryOf } from "../../shared/must.ts";

const REPO = join(import.meta.dirname, "../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(REPO, path), "utf8"));

const cities = cityList.parse(readJson("data/cities.json")).cities;
const ids = [...STATES.map((s) => s.fips), ...cities.map((c) => c.id)];
const files = new Map<string, WorkforceFile>(
  ids.map((id) => [id, validateWorkforceFile(readJson(`data/workforce/${id}.json`), id)]),
);
const records = [...files.values()].flatMap((f) => f.records);
const sources = validateSources(readJson("data/sources/workforce.json"));
const recordOf = (id: string, scope: WorkforceRecord["scope"], year: number) =>
  entryOf(files, id).records.find((r) => r.scope === scope && r.year === year)!;

describe("coverage", () => {
  it("has one file per state and city, and nothing else but the two tables", () => {
    const names = readdirSync(join(REPO, "data/workforce")).sort();
    expect(names).toEqual(
      [...ids.map((id) => `${id}.json`), "functions.json", "published-totals.json"].sort(),
    );
  });

  it("has every state, both scopes, and every city, for every year 2012-2025", () => {
    expect(YEARS[0]).toBe(2012);
    expect(YEARS.at(-1)).toBe(2025);
    for (const s of STATES) {
      const file = entryOf(files, s.fips);
      expect(file.place).toEqual({ id: s.fips, kind: "state", name: s.name, stateId: null });
      for (const scope of ["state_government", "state_and_local"] as const) {
        expect(file.records.filter((r) => r.scope === scope).map((r) => r.year)).toEqual(YEARS);
      }
    }
    for (const c of cities) {
      const file = entryOf(files, c.id);
      expect(file.place).toEqual({
        id: c.id,
        kind: "city",
        name: c.name,
        stateId: c.id.slice(0, 2),
      });
      expect(file.records.map((r) => [r.scope, r.year])).toEqual(
        YEARS.map((y) => ["city_government", y]),
      );
    }
    expect(records).toHaveLength(51 * 2 * YEARS.length + 64 * YEARS.length);
  });

  it("labels every record with its March pay period", () => {
    for (const r of records) expect(r.payPeriod).toBe(`March ${r.year}`);
  });
});

describe("functions add up to the totals", () => {
  it("counts exactly and payroll within Census's per-line rounding, for every record", () => {
    expect(records.flatMap(sumProblems)).toEqual([]);
  });

  it("notes every record whose full-time equivalent total differs from its functions", () => {
    for (const r of records) {
      const gap = fteGap(r);
      const noted = r.notes.some((n) => n.startsWith("Census's total full-time equivalent"));
      expect(noted, `${r.placeId} ${r.scope} ${r.year}`).toBe(gap !== null && gap !== 0);
    }
  });

  it("groups into the site's spending functions without losing anyone", () => {
    for (const r of records.filter((x) => x.byFunction.kind === "value")) {
      const groups = bySpendingFunction(r.byFunction);
      let ft = 0;
      for (const sf of SPENDING_FUNCTIONS) {
        const g = groups[sf];
        if (NO_WORKFORCE_LINE.includes(sf)) expect(g.kind).toBe("not_applicable");
        else if (g.kind === "value") ft += g.ft;
      }
      expect(ft).toBe(functionSum(r, "fullTimeEmployees"));
    }
    expect(NO_WORKFORCE_LINE).toEqual(["interest_on_debt"]);
  });
});

describe("missing is never zero", () => {
  it("marks DC's state government not applicable, with a note, every year", () => {
    for (const r of entryOf(files, DC_FIPS).records.filter((x) => x.scope === "state_government")) {
      expect(r.byFunction.kind).toBe("not_applicable");
      expect(Object.values(r.totals).every((q) => q.kind === "not_applicable")).toBe(true);
      expect(Object.values(r.derived).every((q) => q.kind === "not_applicable")).toBe(true);
      expect(r.notes[0]).toMatch(/^Not applicable: /);
    }
  });

  it("reports full-time equivalents for cities through 2018 and not_reported after, with a note", () => {
    for (const r of records.filter((x) => x.scope === "city_government")) {
      const fte = r.totals.fullTimeEquivalent;
      const lines = r.byFunction.kind === "value" ? Object.values(r.byFunction.lines) : [];
      if (r.year <= 2018) {
        expect(fte.kind).toBe("value");
        expect(lines.every((l) => l.fte !== null)).toBe(true);
      } else {
        expect(fte.kind).toBe("not_reported");
        expect(lines.every((l) => l.fte === null)).toBe(true);
        expect(r.derived.fullTimeEquivalentPer10kResidents.kind).toBe("not_reported");
        expect(r.notes.some((n) => n.startsWith("Full-time equivalent: not reported"))).toBe(true);
      }
    }
  });

  it("has every state and city figure Census publishes (no other gaps)", () => {
    for (const r of records) {
      if (r.placeId === DC_FIPS && r.scope === "state_government") continue;
      expect(r.byFunction.kind, `${r.placeId} ${r.year}`).toBe("value");
      for (const [field, q] of Object.entries(r.totals)) {
        if (field === "fullTimeEquivalent" && r.scope === "city_government" && r.year > 2018)
          continue;
        expect(q.kind, `${r.placeId} ${r.scope} ${r.year} ${field}`).toBe("value");
      }
      expect(r.population, `${r.placeId} ${r.year}`).not.toBeNull();
    }
  });
});

describe("derived figures", () => {
  it("follow from the totals and the same-year population", () => {
    for (const r of records.filter((x) => x.byFunction.kind === "value")) {
      const t = r.totals;
      const pop = r.population!;
      expect(pop.year).toBe(r.year);
      const per10k = (n: number) => Math.round((n / pop.count) * 100_000) / 10;
      expect(r.derived.employeesPer10kResidents).toEqual({
        kind: "value",
        amount: per10k((t.totalEmployees as { amount: number }).amount),
      });
      if (t.fullTimeEquivalent.kind === "value") {
        expect(r.derived.fullTimeEquivalentPer10kResidents).toEqual({
          kind: "value",
          amount: per10k(t.fullTimeEquivalent.amount),
        });
      }
      const ft = (t.fullTimeEmployees as { amount: number }).amount;
      const pay = (t.fullTimeMarchPayroll as { amount: number }).amount;
      expect(r.derived.averageFullTimeMarchPay).toEqual({
        kind: "value",
        amount: Math.round(pay / ft),
      });
    }
  });

  it("uses the same state populations as the finance records (data/places)", () => {
    for (const s of STATES) {
      const place = validatePlaceFile(readJson(`data/places/${s.fips}.json`), s.fips);
      for (const r of entryOf(files, s.fips).records.filter((x) => x.population !== null)) {
        const theirs = place.place.population[String(r.year)];
        if (theirs !== undefined) expect(r.population!.count, `${s.postal} ${r.year}`).toBe(theirs);
      }
    }
  });

  it("uses the city list's population area", () => {
    for (const c of cities) {
      for (const r of entryOf(files, c.id).records)
        expect(r.population?.area).toBe(c.population.area);
    }
  });
});

describe("Census's published state tables", () => {
  const extract = publishedTotals.parse(readJson("data/workforce/published-totals.json"));

  it("cover 2012, 2013, 2020 and 2021, both scopes, every state (no DC state government)", () => {
    expect(extract.tables.map((t) => `${t.year} ${t.scope}`)).toEqual(
      [2012, 2013, 2020, 2021].flatMap((y) => [`${y} state_and_local`, `${y} state_government`]),
    );
    for (const t of extract.tables) {
      expect(Object.keys(t.totals)).toHaveLength(t.scope === "state_and_local" ? 51 : 50);
    }
  });

  it("equal the records' totals exactly, but for the one known revision", () => {
    for (const t of extract.tables) {
      // The extract holds total lines, keyed by Census's unit-file total item.
      const table: PublishedTableLines = new Map(
        Object.entries(t.totals).map(([fips, line]) => [
          `${t.scope} ${fips}`,
          new Map([["000", line]]),
        ]),
      );
      const result = reconcileTable(t.year, "item", table, (scope, fips) =>
        recordOf(fips, scope, t.year),
      );
      // The extract has no function lines; only those "no line" problems are expected.
      expect(result.problems.filter((p) => !/: no .* line$/.test(p))).toEqual([]);
      for (const { revision } of result.revisions) {
        expect(PUBLISHED_REVISIONS).toContain(revision);
      }
    }
  });

  it("notes the known revision on the records it touches", () => {
    for (const scope of ["state_government", "state_and_local"] as const) {
      const r = recordOf("40", scope, 2021);
      expect(r.notes.some((n) => n.startsWith("Census revised these figures"))).toBe(true);
    }
  });
});

describe("receipts and tables", () => {
  const ids = new Set(sources.map((s) => s.id));

  it("cite workforce sources only", () => {
    for (const r of records) {
      expect(ids.has(r.receipts.totals.sourceId)).toBe(true);
      expect(ids.has(r.receipts.byFunction.sourceId)).toBe(true);
      if (r.population) expect(ids.has(r.receipts.population!.sourceId)).toBe(true);
    }
    for (const s of sources) expect(s.id).toMatch(/^workforce-/);
  });

  it("don't reuse another pipeline's source ids", () => {
    const others = readdirSync(join(REPO, "data/sources"), { recursive: true, encoding: "utf8" })
      .filter((n) => n.endsWith(".json") && n !== "workforce.json")
      .flatMap((n) => (readJson(`data/sources/${n}`) as Source[]).map((s) => s.id));
    for (const s of sources) expect(others).not.toContain(s.id);
  });

  it("publish the function table the schema holds", () => {
    const table = workforceFunctionTable.parse(readJson("data/workforce/functions.json"));
    expect(table.functions.map((f) => f.id)).toEqual([...WORKFORCE_FUNCTIONS]);
    for (const f of table.functions) {
      const { id, ...info } = f;
      expect(info).toEqual(WORKFORCE_FUNCTION_INFO[id]);
    }
    expect(table.noWorkforceLine).toEqual([...NO_WORKFORCE_LINE]);
  });

  it("name each city's Census unit, the same one every year", () => {
    for (const c of cities) {
      const units = entryOf(files, c.id).records.map((r) => r.censusUnit!);
      expect(new Set(units.map((u) => u.id)).size).toBe(1);
      for (const u of units.filter((x) => x.newId !== null)) {
        expect(u.newId).toBe(c.financeUnit.censusId.slice(6));
      }
    }
  });
});
