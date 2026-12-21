// The pension pipeline's rules on small inputs: which years a system is expected, the GASB
// checks, the zero rule, the 2019 id file and the city attribution.
import { describe, expect, it } from "vitest";
import { citySystems } from "../../pipeline/pensions/cities.ts";
import { expectedYears } from "../../pipeline/pensions/city-years.ts";
import { bulkKey, type BulkCell } from "../../pipeline/pensions/bulk.ts";
import { duplicateNote, findDuplicates } from "../../pipeline/pensions/duplicates.ts";
import { parseIdFile } from "../../pipeline/pensions/ids.ts";
import { buildStateYears } from "../../pipeline/pensions/state-years.ts";
import { systemYear } from "../../pipeline/pensions/systems.ts";
import type { UnitItem, UnitSystem } from "../../pipeline/pensions/units.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

function unit(year: number, items: Record<string, number | null>, type = 2): UnitSystem {
  const map = new Map<string, UnitItem>(
    Object.entries(items).map(([code, value]) => [
      code,
      { value, valueText: String(value ?? ""), weightText: "1", weight: 1, edit: "R", source: "W" },
    ]),
  );
  return { year, pid: "123456", name: "TEST", state: "MN", type, weight: 1, items: map };
}

describe("expected years", () => {
  it("run from first to last appearance, and on to 2025 after the 2022 census", () => {
    expect(expectedYears([2017, 2019])).toEqual([2017, 2018, 2019]);
    expect(expectedYears([2017, 2022])).toEqual([
      2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025,
    ]);
    expect(expectedYears([2023])).toEqual([2023]);
  });
});

describe("system years", () => {
  it("sum items, keep blanks as not_reported and compute the funded ratio", () => {
    const { year, fundedUsable } = systemYear(
      unit(2025, {
        RZ01: 900,
        RX51: 10,
        RX52: null,
        RX60: 5,
        RX40: 70,
        RJ10: 3,
        RP01: 900,
        RP15: 1000,
      }),
    );
    expect(year.assets).toEqual({ kind: "value", amount: 900 });
    expect(year.employeeContributions).toEqual({ kind: "value", amount: 10 });
    expect(year.beneficiaries).toEqual({ kind: "not_reported" });
    expect(year.gasb.fundedRatio).toBe(0.9);
    expect(fundedUsable).toBe(true);
  });

  it("treat a zero net position beside real assets as not reported", () => {
    const { year } = systemYear(unit(2025, { RZ01: 900, RP01: 0, RP15: 1000 }));
    expect(year.gasb.fiduciaryNetPosition).toEqual({ kind: "not_reported" });
    expect(year.gasb.fundedRatio).toBeNull();
  });

  it("keep a net position far from the assets out of the totals, with a note", () => {
    const { year, fundedUsable } = systemYear(
      unit(2025, { RZ01: 900, RP01: 9_000_000, RP15: 1000 }),
    );
    expect(fundedUsable).toBe(false);
    expect(year.notes[0]).toContain("wrong units");
  });
});

describe("state years", () => {
  const cell = (amount: number | null, flag = ""): BulkCell => ({ amount, flag, cvPercent: 0 });
  const bulk = new Map<string, BulkCell>();
  for (const [year, active] of [
    [2020, 40_000],
    [2021, 0],
  ] as const) {
    for (const [level, systems, act] of [
      ["001", 3, active + 100],
      ["002", 2, active],
      ["003", 1, 100],
    ] as const) {
      bulk.set(bulkKey(year, "46", "PP0037", level), cell(systems));
      bulk.set(bulkKey(year, "46", "PP0039", level), cell(act));
    }
  }
  const years = buildStateYears(bulk, "46", [2020, 2021], () => "x");

  it("show a reported zero after a material figure as not reported, and its total too", () => {
    const y = itemAt(years, 1);
    expect(y.levels.state.activeMembers).toEqual({ kind: "not_reported" });
    expect(y.levels.state_and_local.activeMembers).toEqual({ kind: "not_reported" });
    expect(y.levels.local.activeMembers).toEqual({ kind: "value", count: 100 });
    expect(y.notes.some((n) => n.includes("after 40,000 in 2020"))).toBe(true);
  });

  it("show figures Census doesn't give as not reported", () => {
    expect(firstOf(years).levels.local.assets).toEqual({ kind: "not_reported" });
  });
});

describe("duplicate listings", () => {
  const listing = (censusId: string, assets: number, benefits: number) => {
    const y = systemYear(unit(2025, { RZ01: assets, RX40: benefits }, 0)).year;
    return {
      censusId,
      name: `FUND ${censusId}`,
      state: "IL",
      governmentType: "state" as const,
      administeredBy: "state" as const,
      years: [y],
    };
  };

  it("finds a large fund listed twice, and not two small ones with imputed twins", () => {
    const found = findDuplicates([
      listing("250759", 10_219_714_179, 604_759_988),
      listing("251547", 10_219_714_179, 604_759_988),
      listing("100001", 340_068, 110_693),
      listing("100002", 340_068, 110_693),
    ]);
    expect(found.map((d) => [d.a.censusId, d.b.censusId])).toEqual([["250759", "251547"]]);
    expect(duplicateNote(firstOf(found))).toContain("may count it twice");
  });
});

describe("city attribution", () => {
  const ids = Buffer.from(
    "172119832 14201601610300 CHICAGO POLICEMENS ANNUITY BENEFIT FUND\n" +
      "174185125 14401603010000 CHICAGO TRANSIT AUTHORITY EMPLOYEE RETIREMENT PLAN\n",
  );
  it("follows Census's parent code, not the name", () => {
    const parents = parseIdFile(ids);
    expect(parents.get("119832")).toBe("142016016");
    expect(citySystems("1714000", "142016016", parents, new Map())).toEqual([
      { pid: "119832", attribution: "census_parent_id" },
    ]);
  });

  it("checks systems added by name against the unit files", () => {
    expect(() => citySystems("5363000", "482017021", new Map(), new Map())).toThrow(/no unit-file/);
  });
});
