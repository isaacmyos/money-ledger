import { describe, expect, it } from "vitest";
import { flowsPlaceFile } from "../../schema/flows.ts";
import { buildNational, buildPlace } from "../../pipeline/flows/build.ts";
import { apportionTo, centsToDollars } from "../../pipeline/flows/rounding.ts";

const zeroTypes = {
  grants: 100,
  loans: -5,
  contracts: 20,
  other_financial_assistance: 0,
};

describe("apportionTo", () => {
  it("rounds half away from zero and makes parts add up to the target", () => {
    expect(centsToDollars(-250)).toBe(-3);
    const parts = [3333, 3333, 3334]; // 99.99 dollars of cents
    const dollars = apportionTo(parts, 100);
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(100);
    expect(dollars.every((d) => Math.abs(d - 33.33) < 1)).toBe(true);
  });

  it("refuses a target that is far from the parts", () => {
    expect(() => apportionTo([100, 100], 50)).toThrow();
  });
});

describe("buildPlace", () => {
  const input = {
    id: "99",
    kind: "state" as const,
    name: "Testland",
    typeDollars: zeroTypes,
    grantsCents: 10_000,
    agencies: [
      { code: "A", name: "Agency A", cents: 6_000 },
      { code: "B", name: "Agency B", cents: 3_000 },
    ],
    programs: [{ code: "1.1", name: "Program", cents: 9_000 }],
    recipientCents: {
      state_government: 7_000,
      local_government: 1_000,
      tribal_government: 0,
      territory_government: 0,
      regional_organization: 0,
      authorities_and_commissions: 0,
    },
    publicHigherEducationCents: 500,
  };

  it("makes per-person null, not zero, without a same-year population", () => {
    const file = buildPlace({ ...input, population: null }, ["s"], []);
    expect(flowsPlaceFile.parse(file).perPerson.grants).toBeNull();
    expect(file.perPerson.total).toBeNull();
  });

  it("divides by the population and puts the remainder in other", () => {
    const file = buildPlace({ ...input, population: { year: 2025, value: 10 } }, ["s"], []);
    expect(file.perPerson.grants).toBe(10);
    expect(file.byType.total).toBe(115);
    expect(file.grants.byAgency.other).toBe(10);
    expect(file.grants.byRecipientType.rows.all_other_recipients).toBe(20);
    expect(file.grants.byRecipientType.stateGovernmentShare).toBe(0.7);
  });
});

describe("buildNational", () => {
  it("leaves the unlocated money in an unattributed row so rows add to the total", () => {
    const type = (cents: number, foreign: number, national: number) => ({
      geo: new Map([["MN", cents]]),
      foreign,
      national,
    });
    const t = type(500_000, 20_000, 530_000);
    const file = buildNational(
      [{ id: "27", name: "Minnesota", code: "MN" }],
      {
        nationalCents: {
          grants: t.national,
          direct_payments: t.national,
          loans: t.national,
          contracts: t.national,
          other_financial_assistance: t.national,
        },
        geographyCents: {
          grants: t.geo,
          loans: t.geo,
          contracts: t.geo,
          other_financial_assistance: t.geo,
        },
        foreignCents: {
          grants: t.foreign,
          loans: t.foreign,
          contracts: t.foreign,
          other_financial_assistance: t.foreign,
        },
      },
      { sourceIds: ["s"], yearChoice: "y", notes: [] },
    );
    const rows = file.byType.grants;
    expect(rows.find((r) => r.kind === "unattributed")?.amount).toBe(100);
    expect(rows.reduce((a, r) => a + r.amount, 0)).toBe(5300);
    // Direct payments keep a national total but no place rows.
    expect(file.nationalTotals.direct_payments).toBe(5300);
    expect(Object.keys(file.byType)).not.toContain("direct_payments");
  });
});
