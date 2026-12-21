// The shared payroll aggregation (pipeline/payroll/lib/aggregate.ts) on made-up rows: counting
// people once, the suppression rule, deduplication, pay-type mapping, year labels, and that no
// name or person key ever reaches the output.
import { describe, expect, it } from "vitest";
import {
  aggregateYear,
  earningsFromPayLines,
  personEarnings,
  primaryPosition,
  slugify,
  uniqueIds,
  yearPeriod,
} from "../../pipeline/payroll/lib/aggregate.ts";
import { assemblePayroll } from "../../pipeline/payroll/lib/assemble.ts";
import type { EarningsRow, PositionRow } from "../../pipeline/payroll/lib/types.ts";
import { MIN_GROUP, validatePayrollFile } from "../../schema/payroll.ts";
import { firstOf, itemAt, must } from "../../shared/must.ts";

const NAMES = ["Alice Quarrington", "Bartholomew Zyx", "Cordelia Vantwest"];

function pos(person: string, over: Partial<PositionRow> = {}): PositionRow {
  return {
    person,
    active: true,
    agency: { code: "A1", name: "Parks Dept" },
    division: "Trails",
    job: "Ranger",
    schedule: "full_time",
    temporary: false,
    annualRate: 60_000,
    fte: 1,
    hired: "2016-07-01",
    ...over,
  };
}

const pay = (person: string, regular: number, overtime = 0, other = 0): EarningsRow => ({
  person,
  regular,
  overtime,
  other,
  total: regular + overtime + other,
});

/** Ten rangers in Trails, four clerks in Office, two biologists (fewer than 3) and a tiny agency. */
function sample() {
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  for (let i = 0; i < 10; i++) {
    positions.push(pos(`R${i}`, { annualRate: 50_000 + i * 2_000 }));
    earnings.push(pay(`R${i}`, 50_000, 1_000));
  }
  for (let i = 0; i < 4; i++) {
    positions.push(
      pos(`C${i}`, { division: "Office", job: "Clerk", schedule: "part_time", fte: 0.5 }),
    );
    earnings.push(pay(`C${i}`, 20_000));
  }
  for (let i = 0; i < 2; i++) {
    positions.push(pos(`B${i}`, { division: "Science", job: "Biologist", annualRate: 90_000 }));
    earnings.push(pay(`B${i}`, 90_000));
  }
  positions.push(pos("T0", { agency: { code: "Z9", name: "Tiny Board" }, job: "Director" }));
  earnings.push(pay("T0", 120_000));
  // Someone who left during the year: paid, not counted on the headcount date.
  positions.push(pos("L0", { active: false }));
  earnings.push(pay("L0", 10_000, 0, 5_000));
  return { positions, earnings };
}

const period = yearPeriod({ kind: "fiscal", startMonth: 7 }, 2026);

function run(detail = true) {
  const { positions, earnings } = sample();
  return aggregateYear({
    period,
    headcountDate: period.periodEnd,
    positions,
    earnings,
    dedupe: "identical-repeats",
    detail,
  });
}

describe("years", () => {
  it("names a fiscal year for the calendar year it ends in", () => {
    expect(period).toEqual({
      year: 2026,
      label: "fiscal 2026 (July 2025 to June 2026)",
      periodStart: "2025-07-01",
      periodEnd: "2026-06-30",
    });
    expect(yearPeriod({ kind: "fiscal", startMonth: 10 }, 2025)).toMatchObject({
      periodStart: "2024-10-01",
      periodEnd: "2025-09-30",
      label: "fiscal 2025 (October 2024 to September 2025)",
    });
    expect(yearPeriod({ kind: "calendar" }, 2025)).toMatchObject({
      label: "calendar 2025",
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
    });
  });
});

describe("counting", () => {
  it("counts active people once and everyone paid in the wages", () => {
    const y = run();
    expect(y.headcount).toBe(17);
    expect(y.peoplePaid).toBe(18);
    expect(y.wages.total).toBe(10 * 51_000 + 4 * 20_000 + 2 * 90_000 + 120_000 + 15_000);
    expect(y.wages.overtime).toBe(10_000);
    expect(y.wages.other).toBe(5_000);
    expect(y.schedule).toEqual({ fullTime: 13, partTime: 4, other: 0 });
    expect(y.fte).toBe(15);
  });

  it("counts a person with two positions in the one with the larger full-time equivalent", () => {
    const main = pos("X", { job: "Ranger", fte: 1 });
    const side = pos("X", { job: "Clerk", fte: 0.25, schedule: "part_time" });
    expect(primaryPosition([side, main])).toBe(main);
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: [side, main],
      earnings: [pay("X", 70_000)],
      dedupe: "identical-repeats",
      detail: true,
    });
    expect(y.headcount).toBe(1);
  });

  it("computes full-time salary per position and bins tenure and salary on the shared edges", () => {
    const y = run();
    const rates = [
      ...Array.from({ length: 10 }, (_, i) => 50_000 + i * 2_000),
      90_000,
      90_000,
      60_000,
    ];
    const sorted = rates.sort((a, b) => a - b);
    expect(y.fullTimeSalary?.count).toBe(13);
    expect(y.fullTimeSalary?.median).toBe(sorted[6]);
    const place = must(y.detail, "y.detail").place;
    expect(place.salaryHist.reduce((a, b) => a + b, 0)).toBe(13);
    expect(place.salaryHist[5]).toBe(5); // $50K-$60K: 50, 52, 54, 56, 58
    // Hired July 1, 2016, counted on June 30, 2026: just under 10 years, so "5-9".
    expect(place.tenureHist[2]).toBe(17);
    expect(place.averageTenure).toBe(10);
  });
});

describe("suppression", () => {
  it(`folds every group with fewer than ${MIN_GROUP} people into Other`, () => {
    const d = must(run().detail, "run().detail");
    expect(d.agencies.map((a) => a.name)).toEqual(["Parks Dept"]);
    expect(d.otherAgencies).toEqual({ groups: 1, n: 1, wages: 120_000, under: MIN_GROUP });
    expect(d.jobs.map((j) => j.name)).toEqual(["Ranger", "Clerk"]);
    expect(d.otherJobs).toMatchObject({ groups: 2, n: 3 });
    const parks = firstOf(d.agencies);
    expect(parks.jobs.map((j) => j.name)).toEqual(["Ranger", "Clerk"]);
    expect(parks.otherJobs).toMatchObject({ groups: 1, n: 2 });
    // Divisions are listed from 10 people: Trails (10) is; Office (4) and Science (2) fold.
    expect(parks.divisions?.map((x) => x.name)).toEqual(["Trails"]);
    expect(parks.otherDivisions).toMatchObject({ groups: 2, n: 6, under: 10 });
    // Every listed group, at every level, has at least MIN_GROUP people.
    const all = [
      ...d.agencies,
      ...d.jobs,
      ...d.agencies.flatMap((a) => [
        ...a.jobs,
        ...(a.divisions ?? []),
        ...(a.divisions ?? []).flatMap((x) => x.jobs),
      ]),
    ];
    for (const g of all) expect(g.n).toBeGreaterThanOrEqual(MIN_GROUP);
    // A job title's agencies list only agencies with MIN_GROUP or more in it.
    for (const j of d.jobs) for (const a of j.agencies) expect(a.n).toBeGreaterThanOrEqual(3);
  });

  it("keeps the year's agency list to agencies of 3 or more", () => {
    const y = run(false);
    expect(y.agencies.map((a) => a.name)).toEqual(["Parks Dept"]);
    expect(y.otherAgencies?.n).toBe(1);
    expect(y.detail).toBeNull();
  });
});

describe("privacy", () => {
  it("never puts a name or a person key in the output", () => {
    const { positions, earnings } = sample();
    // Even if an adapter wrongly passed names as keys, the output holds none of them.
    const named = positions.map((p, i) => ({ ...p, person: `${itemAt(NAMES, i % 3)}${i}` }));
    const pays = earnings.map((e, i) => ({ ...e, person: `${itemAt(NAMES, i % 3)}${i}` }));
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: named,
      earnings: pays,
      dedupe: "identical-repeats",
      detail: true,
    });
    const json = JSON.stringify(y);
    for (const n of NAMES) expect(json).not.toContain(firstOf(n.split(" ")));
    for (const p of positions) expect(json).not.toContain(`"${p.person}"`);
  });

  it("assembles a file that validates", () => {
    const y = run();
    const file = assemblePayroll(
      {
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
      },
      [y],
      () => ({
        headcount: { sourceId: "payroll-tl", query: "hr" },
        wages: { sourceId: "payroll-tl", query: "earnings" },
      }),
      [],
    );
    const valid = validatePayrollFile(file);
    expect(valid.latest.place.n).toBe(17);
    expect(firstOf(firstOf(valid.years).agencies).id).toBe(firstOf(valid.latest.agencies).id);
    // Rates and hire dates are read off the rows; schedule and appointment type default to published.
    expect(valid.fields).toEqual({
      payRates: true,
      hireDates: true,
      schedule: { kind: "published" },
      temporary: true,
      wages: true,
      payTypes: true,
      headcount: { kind: "date" },
    });
    expect(valid.labels.job.many).toBe("job titles");
    expect(valid.suppression.note).toMatch(/^Job titles, divisions and agencies/);
  });

  it("records what a file doesn't publish, and never keeps a count for it", () => {
    const { positions, earnings } = sample();
    const y = aggregateYear({
      period,
      headcountDate: period.periodEnd,
      positions: positions.map((x) => ({ ...x, annualRate: null, hired: null, temporary: true })),
      earnings: earnings.map((e) => ({ ...e, regular: e.total ?? 0, overtime: 0, other: 0 })),
      dedupe: "identical-repeats",
      detail: true,
    });
    const file = assemblePayroll(
      {
        placeId: "99",
        name: "Testland",
        kind: "city",
        publisher: "Testland Controller",
        yearBasis: { kind: "calendar" },
        definitions: { headcount: "h", salary: "s", wages: "w", tenure: "t" },
        coverage: { includes: ["Everyone"], excludes: ["Schools"] },
        gaps: [{ topic: "other", text: "No rates." }],
        aspepBand: { min: 0.4, max: 0.7, justification: "Different scopes." },
        notes: [],
        fields: {
          schedule: {
            kind: "proxy",
            from: "the pay basis",
            labels: { fullTime: "Salaried", partTime: null, other: "Hourly" },
          },
          temporary: false,
        },
        labels: { job: { one: "job category", many: "job categories" } },
      },
      [y],
      () => ({
        headcount: { sourceId: "payroll-tl", query: "hr" },
        wages: { sourceId: "payroll-tl", query: "earnings" },
      }),
      [],
    );
    const valid = validatePayrollFile(file);
    expect(valid.fields.payRates).toBe(false);
    expect(valid.fields.hireDates).toBe(false);
    expect(valid.fields.temporary).toBe(false);
    expect(valid.fields.schedule.kind).toBe("proxy");
    // Gross pay only (no overtime or other pay in any row): no split published.
    expect(valid.fields.payTypes).toBe(false);
    // Every adapter row said temporary; with no appointment type published, none is counted.
    expect(JSON.stringify(valid)).not.toMatch(/"temporary":[1-9]/);
    expect(valid.suppression.note).toMatch(/^Job categories, divisions and agencies/);
    expect(() =>
      validatePayrollFile({ ...valid, fields: { ...valid.fields, temporary: true } }),
    ).not.toThrow();
    const counted = { ...valid, years: valid.years.map((x) => ({ ...x, temporary: 1 })) };
    expect(() => validatePayrollFile(counted)).toThrow(/temporary/);
  });
});

describe("deduplication and pay types", () => {
  it("keeps one copy of a repeated row and adds rows that differ", () => {
    const rows = [pay("P", 100), pay("P", 100), pay("Q", 50), pay("Q", 25)];
    const { pay: byPerson, repeats, merged } = personEarnings(rows, "identical-repeats");
    expect(repeats).toBe(1);
    expect(merged).toBe(1);
    expect(byPerson.get("P")?.total).toBe(10_000);
    expect(byPerson.get("Q")?.total).toBe(7_500);
    const summed = personEarnings(rows, "sum");
    expect(summed.pay.get("P")?.total).toBe(20_000);
  });

  it("maps pay types through the place's hook and stops on an unmapped one", () => {
    const map = (t: string) =>
      ({ REG: "regular", OT: "overtime", SHIFT: "other", MILEAGE: null })[t] as
        "regular" | "overtime" | "other" | null | undefined;
    const rows = earningsFromPayLines(
      [
        { person: "P", payType: "REG", amount: 1000 },
        { person: "P", payType: "OT", amount: 200 },
        { person: "P", payType: "MILEAGE", amount: 50 },
        { person: "P", payType: "SHIFT", amount: 30 },
      ],
      map,
    );
    expect(rows).toEqual([{ person: "P", regular: 1000, overtime: 200, other: 30, total: null }]);
    expect(() => earningsFromPayLines([{ person: "P", payType: "BONUS", amount: 1 }], map)).toThrow(
      /BONUS/,
    );
  });

  it("makes stable, unique ids", () => {
    expect(slugify("Mn Management & Budget")).toBe("mn-management-and-budget");
    expect(uniqueIds(["A&B", "A and B", "C"])).toEqual(["a-and-b", "a-and-b-2", "c"]);
  });
});
