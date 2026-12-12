// The checkbook schema refuses files that don't add up, hide a failed check, skip the redaction
// log, or label people any other way.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { roundingTolerance, validateCheckbookFile } from "../../schema/checkbook.ts";

const good = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "..", "data", "checkbooks", "09.json"), "utf8"),
) as Record<string, unknown> & { years: Record<string, unknown>[] };
const copy = () => structuredClone(good);

describe("validateCheckbookFile", () => {
  it("accepts a committed file", () => {
    expect(() => validateCheckbookFile(copy())).not.toThrow();
  });

  it("refuses a failed reconciliation check", () => {
    const f = copy();
    (f.reconciliation as { status: string }[])[0]!.status = "fail";
    expect(() => validateCheckbookFile(f)).toThrow(/reconciliation check failed/);
  });

  it("refuses categories that don't add up to the total", () => {
    const f = copy();
    (f.years[0]!.byCategory as { amount: number }[])[0]!.amount += 1;
    expect(() => validateCheckbookFile(f)).toThrow(/byCategory sums/);
  });

  it("refuses payees that don't add up", () => {
    const f = copy();
    (f.years[0]!.payees as { other: number }).other += 1;
    expect(() => validateCheckbookFile(f)).toThrow(/payee rows/);
  });

  it("refuses a year missing from the redaction log", () => {
    const f = copy();
    (f.redactionLog as { years: unknown[] }).years.pop();
    expect(() => validateCheckbookFile(f)).toThrow(/redaction log lacks/);
  });

  it("refuses any other label for payments to individuals", () => {
    const f = copy();
    (f.years[0]!.payees as { individuals: { label: string } }).individuals.label = "Individuals";
    expect(() => validateCheckbookFile(f)).toThrow();
  });

  it("refuses a person as a payee row kind", () => {
    const f = copy();
    (f.years[0]!.payees as { rows: { kind: string }[] }).rows[0]!.kind = "individual";
    expect(() => validateCheckbookFile(f)).toThrow();
  });

  it("allows half a published rounding step per row, and nothing for exact sources", () => {
    expect(roundingTolerance(1, 100)).toBe(0);
    expect(roundingTolerance(100_000, 12)).toBe(600_000);
  });
});
