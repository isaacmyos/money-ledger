// The checkbook schema refuses files that don't add up, hide a failed check, skip the redaction
// log, or label people any other way.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roundingTolerance, validateCheckbookFile } from "../../schema/checkbook.ts";
import { firstOf } from "../../shared/must.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

/** A committed file, as plain JSON for the tests below to break. */
const good = readJson(
  join(import.meta.dirname, "..", "..", "data", "checkbooks", "09.json"),
  z.looseObject({ years: z.array(z.record(z.string(), z.unknown())) }),
);
const copy = () => structuredClone(good);

describe("validateCheckbookFile", () => {
  it("accepts a committed file", () => {
    expect(() => validateCheckbookFile(copy())).not.toThrow();
  });

  it("refuses a failed reconciliation check", () => {
    const f = copy();
    firstOf(f.reconciliation as { status: string }[]).status = "fail";
    expect(() => validateCheckbookFile(f)).toThrow(/reconciliation check failed/);
  });

  it("refuses categories that don't add up to the total", () => {
    const f = copy();
    firstOf(firstOf(f.years).byCategory as { amount: number }[]).amount += 1;
    expect(() => validateCheckbookFile(f)).toThrow(/byCategory sums/);
  });

  it("refuses payees that don't add up", () => {
    const f = copy();
    (firstOf(f.years).payees as { other: number }).other += 1;
    expect(() => validateCheckbookFile(f)).toThrow(/payee rows/);
  });

  it("refuses a year missing from the redaction log", () => {
    const f = copy();
    (f.redactionLog as { years: unknown[] }).years.pop();
    expect(() => validateCheckbookFile(f)).toThrow(/redaction log lacks/);
  });

  it("refuses any other label for payments to individuals", () => {
    const f = copy();
    (firstOf(f.years).payees as { individuals: { label: string } }).individuals.label =
      "Individuals";
    expect(() => validateCheckbookFile(f)).toThrow();
  });

  it("refuses a person as a payee row kind", () => {
    const f = copy();
    firstOf((firstOf(f.years).payees as { rows: { kind: string }[] }).rows).kind = "individual";
    expect(() => validateCheckbookFile(f)).toThrow();
  });

  it("allows half a published rounding step per row, and nothing for exact sources", () => {
    expect(roundingTolerance(1, 100)).toBe(0);
    expect(roundingTolerance(100_000, 12)).toBe(600_000);
  });
});
