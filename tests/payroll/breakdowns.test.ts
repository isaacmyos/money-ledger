// Breakdowns by county, bargaining unit and tier (schema/payroll.ts BREAKDOWN_KINDS) in the shared
// aggregation and assembly, on made-up rows: each person once in their main position's value,
// salaries by position, values under 3 people folded, a small remainder's wages withheld, and the
// schema's checks that they add up. Then the files built with them: Minnesota (county, bargaining
// unit, branch of government) and San Francisco (organization group).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { aggregateYear, yearPeriod } from "../../pipeline/payroll/lib/aggregate.ts";
import { assemblePayroll, type PlaceMeta } from "../../pipeline/payroll/lib/assemble.ts";
import type { EarningsRow, PositionRow } from "../../pipeline/payroll/lib/types.ts";
import {
  BREAKDOWN_KINDS,
  MIN_GROUP,
  validatePayrollFile,
  type PayrollFile,
} from "../../schema/payroll.ts";
import { firstOf, itemAt, must } from "../../shared/must.ts";

const period = yearPeriod({ kind: "fiscal", startMonth: 7 }, 2026);

function pos(person: string, county: string | null, over: Partial<PositionRow> = {}): PositionRow {
  return {
    person,
    active: true,
    agency: { code: "A1", name: "Parks Dept" },
    division: null,
    job: "Ranger",
    schedule: "full_time",
    temporary: false,
    annualRate: 60_000,
    fte: 1,
    hired: "2016-07-01",
    facets: { county, union: "Rangers Union" },
    ...over,
  };
}
const pay = (person: string, regular: number): EarningsRow => ({
  person,
  regular,
  overtime: 0,
  other: 0,
  total: regular,
});

/** Five in Ramsey, three in Hennepin, one in Wake, one in King, two with no county. */
function rows() {
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  const add = (person: string, county: string | null, wages: number, rate = 60_000) => {
    positions.push(pos(person, county, { annualRate: rate }));
    earnings.push(pay(person, wages));
  };
  for (let i = 0; i < 5; i++) add(`R${i}`, "Ramsey", 50_000, 50_000 + i * 1_000);
  for (let i = 0; i < 3; i++) add(`H${i}`, "Hennepin", 40_000);
  add("W0", "Wake", 77_777);
  add("K0", "King", 88_888);
  add("N0", null, 10_000);
  add("N1", "", 20_000);
  // A second, part-time position in Wake for R0: R0 counts in Ramsey, its main position.
  positions.push(pos("R0", "Wake", { schedule: "part_time", fte: 0.2 }));
  return { positions, earnings };
}

const year = (positions: PositionRow[], earnings: EarningsRow[], detail = true) =>
  aggregateYear({
    period,
    headcountDate: period.periodEnd,
    positions,
    earnings,
    dedupe: "identical-repeats",
    detail,
  });

const META: PlaceMeta = {
  placeId: "99",
  name: "Testland",
  kind: "state",
  publisher: "Testland Budget Office",
  yearBasis: { kind: "fiscal", startMonth: 7 },
  definitions: { headcount: "h", salary: "s", wages: "w", tenure: "t" },
  coverage: { includes: ["Everyone"], excludes: ["The university"] },
  gaps: [{ topic: "age", text: "No ages." }],
  aspepBand: { min: 0.4, max: 0.7, justification: "Different scopes." },
  notes: [],
  breakdowns: {
    county: { label: { one: "county", many: "counties" }, field: "COUNTY" },
    union: { label: { one: "bargaining unit", many: "bargaining units" }, field: "UNIT" },
  },
};
const receipts = () => ({
  headcount: { sourceId: "payroll-tl", query: "hr" },
  wages: { sourceId: "payroll-tl", query: "earnings" },
});

describe("aggregation", () => {
  it("counts each person once, in their main position's value, with salaries by position", () => {
    const { positions, earnings } = rows();
    const b = must(
      must(year(positions, earnings).detail, "year(positions, earnings).detail").breakdowns.county,
      "the detail",
    );
    expect(b.rows.map((r) => [r.name, r.n, r.wages])).toEqual([
      ["Ramsey", 5, 250_000],
      ["Hennepin", 3, 120_000],
    ]);
    expect(firstOf(b.rows).medianSalary).toBe(52_000);
    // Wake and King have one person each: folded, and two people's wages are never shown.
    expect(b.other).toEqual({ groups: 2, n: 2, wages: null });
    // No county (null or blank): counted apart, and also under 3 people.
    expect(b.unknown).toEqual({ groups: 0, n: 2, wages: null });
    const total =
      b.rows.reduce((s, r) => s + r.n, 0) +
      must(b.other, "b.other").n +
      must(b.unknown, "b.unknown").n;
    expect(total).toBe(12);
  });

  it("shows a remainder's wages from 3 people up, and builds nothing outside the latest year", () => {
    const { positions, earnings } = rows();
    positions.push(pos("N2", null));
    earnings.push(pay("N2", 30_000));
    expect(
      must(
        must(year(positions, earnings).detail, "year(positions, earnings).detail").breakdowns
          .county,
        "the detail",
      ).unknown,
    ).toEqual({
      groups: 0,
      n: 3,
      wages: 60_000,
    });
    expect(year(positions, earnings, false).detail).toBeNull();
  });

  it("leaves out a kind no row carries", () => {
    const { positions, earnings } = rows();
    const d = must(year(positions, earnings).detail, "year(positions, earnings).detail");
    expect(Object.keys(d.breakdowns).sort()).toEqual(["county", "union"]);
    const bare = must(
      year(
        positions.map(({ facets: _f, ...p }) => p),
        earnings,
      ).detail,
      "the detail",
    );
    expect(bare.breakdowns).toEqual({});
  });
});

describe("assembly and the schema", () => {
  const build = () => {
    const { positions, earnings } = rows();
    return assemblePayroll(META, [year(positions, earnings)], receipts, []);
  };

  it("labels each breakdown and validates", () => {
    const f = validatePayrollFile(build());
    expect(f.latest.breakdowns?.county?.label.one).toBe("county");
    expect(f.latest.breakdowns?.union?.rows).toEqual([
      { name: "Rangers Union", n: 12, wages: 566_665, medianSalary: 60_000 },
    ]);
    expect(f.latest.breakdowns?.tier).toBeUndefined();
  });

  it("refuses a kind the rows carry without a label, or a label without rows", () => {
    const { positions, earnings } = rows();
    const y = year(positions, earnings);
    const { union: _u, ...countyOnly } = must(META.breakdowns, "META.breakdowns");
    expect(() => assemblePayroll({ ...META, breakdowns: countyOnly }, [y], receipts, [])).toThrow(
      /union/,
    );
    expect(() =>
      assemblePayroll(
        {
          ...META,
          breakdowns: { ...META.breakdowns, tier: { label: { one: "t", many: "ts" }, field: "T" } },
        },
        [y],
        receipts,
        [],
      ),
    ).toThrow(/tier/);
  });

  it("refuses breakdowns that don't add up, repeat a name, show a small group's wages or go out of order", () => {
    const good = build();
    const county = must(
      must(good.latest.breakdowns, "good.latest.breakdowns").county,
      "the county breakdown",
    );
    const broken = (c: typeof county): PayrollFile => ({
      ...good,
      latest: { ...good.latest, breakdowns: { county: c } },
    });
    const bad: [typeof county, RegExp][] = [
      [{ ...county, unknown: null }, /add up/],
      [
        { ...county, rows: [firstOf(county.rows), { ...itemAt(county.rows, 1), name: "Ramsey" }] },
        /unique/,
      ],
      [{ ...county, other: { groups: 2, n: 2, wages: 166_665 } }, /remainder shows wages/],
      [{ ...county, rows: [...county.rows].reverse() }, /largest first/],
      [
        {
          ...county,
          rows: [{ ...firstOf(county.rows), n: MIN_GROUP - 1 }, itemAt(county.rows, 1)],
        },
        /./,
      ],
    ];
    for (const [c, why] of bad) expect(() => validatePayrollFile(broken(c))).toThrow(why);
  });
});

describe("the files built with breakdowns", () => {
  const read = (id: string) =>
    validatePayrollFile(
      JSON.parse(
        readFileSync(
          join(import.meta.dirname, "..", "..", "data", "payroll", `${id}.json`),
          "utf8",
        ),
      ),
    );

  it("Minnesota: county, bargaining unit and branch, adding up to the headcount", () => {
    const f = read("27");
    const b = must(f.latest.breakdowns, "f.latest.breakdowns");
    expect(Object.keys(b).sort()).toEqual([...BREAKDOWN_KINDS].sort());
    expect(must(b.county, "b.county").field).toBe("LOCATION_COUNTY_NAME");
    expect(must(b.union, "b.union").field).toBe("BARGAINING_UNIT_NAME");
    expect(must(b.tier, "b.tier").field).toBe("BRANCH_NAME");
    expect(must(b.tier, "b.tier").rows.map((r) => r.name)).toEqual([
      "Executive",
      "Judicial",
      "Legislative",
      "Other",
    ]);
    // Fiscal 2026: Ramsey County has the most employees; the original site counted 23,960 there
    // and 1,995 with no county (its own rule for people with two positions; ours puts them in
    // their main position, so the counts differ slightly).
    expect(firstOf(must(b.county, "b.county").rows).name).toBe("Ramsey");
    expect(Math.abs(firstOf(must(b.county, "b.county").rows).n - 23_960)).toBeLessThan(25);
    expect(
      Math.abs(
        must(must(b.county, "b.county").unknown, "must(b.county, 'b.county').unknown").n - 1_995,
      ),
    ).toBeLessThan(25);
    expect(firstOf(must(b.union, "b.union").rows).name).toBe("MN Assoc of Professional Empl");
    expect(Math.abs(firstOf(must(b.union, "b.union").rows).n - 18_910)).toBeLessThan(25);
    // Out-of-state counties of one person each are folded, never named.
    for (const name of ["Wake", "San Diego", "King"])
      expect(must(b.county, "b.county").rows.some((r) => r.name === name)).toBe(false);
  });

  it("San Francisco: organization group only", () => {
    const f = read("0667000");
    const b = must(f.latest.breakdowns, "f.latest.breakdowns");
    expect(Object.keys(b)).toEqual(["tier"]);
    expect(must(b.tier, "b.tier").rows.map((r) => r.name)).toContain("Public Protection");
    expect(must(b.tier, "b.tier").rows.every((r) => r.medianSalary === null)).toBe(true);
  });
});
