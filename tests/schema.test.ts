import { describe, expect, it } from "vitest";
import { validatePlaceFile } from "../schema/validate.ts";
import { REVENUE_SOURCES, SERVICES, SPENDING_FUNCTIONS, type PlaceFile } from "../schema/types.ts";
import { firstOf } from "../shared/must.ts";

type Json = Record<string, unknown>;

function filled(keys: readonly string[], value: unknown): Json {
  return Object.fromEntries(keys.map((k) => [k, value]));
}

function sample(): PlaceFile {
  const value = { kind: "value", amount: 1000 };
  return {
    schemaVersion: 1,
    place: {
      id: "27",
      kind: "state",
      name: "Minnesota",
      stateId: null,
      slug: "mn",
      population: { "2022": 5700000 },
      fiscalYear: { startMonth: 7, endMonth: 6 },
    },
    records: [
      {
        placeId: "27",
        scope: "state_government",
        fiscalYear: 2022,
        basis: "census_general",
        revenue: {
          total: { kind: "value", amount: 1000 },
          bySource: filled(
            REVENUE_SOURCES,
            value,
          ) as PlaceFile["records"][0]["revenue"]["bySource"],
        },
        spending: {
          total: { kind: "value", amount: 1000 },
          byFunction: filled(
            SPENDING_FUNCTIONS,
            value,
          ) as PlaceFile["records"][0]["spending"]["byFunction"],
        },
        debtOutstanding: { kind: "not_reported" },
        receipts: { "spending.total": { sourceId: "census-aslgf-2022", items: ["E00"] } },
        notes: [],
      },
    ],
    responsibilities: {
      placeId: "27",
      services: filled(SERVICES, "direct") as never,
      receipts: filled(SERVICES, null) as never,
    },
  };
}

function clone(): PlaceFile & Json {
  return structuredClone(sample()) as PlaceFile & Json;
}

describe("validatePlaceFile", () => {
  it("accepts a valid sample", () => {
    expect(validatePlaceFile(sample()).place.slug).toBe("mn");
  });

  it("accepts 0 as a real value, but rejects a missing key", () => {
    const zero = clone();
    const record = firstOf(zero.records);
    record.spending.byFunction.police = { kind: "value", amount: 0 };
    expect(() => validatePlaceFile(zero)).not.toThrow();

    const missing = clone();
    delete (firstOf(missing.records).spending.byFunction as Partial<Json>).police;
    expect(() => validatePlaceFile(missing)).toThrow(/police/);
  });

  it("rejects an unknown spending function", () => {
    const bad = clone();
    (firstOf(bad.records).spending.byFunction as Json).space_program = { kind: "not_reported" };
    expect(() => validatePlaceFile(bad)).toThrow(/space_program/);
  });

  it("rejects a bare number where an Amount is required", () => {
    const bad = clone();
    (firstOf(bad.records).spending.byFunction as Json).police = 0;
    expect(() => validatePlaceFile(bad)).toThrow();
  });
});
