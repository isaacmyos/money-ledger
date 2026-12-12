import { describe, expect, it } from "vitest";
import { parseMonths } from "../../pipeline/prices/run.ts";
import { fiscalYearIndex, validateCpi, type CpiFile } from "../../pipeline/prices/schema.ts";

function file(from: string, values: (number | null)[]): CpiFile {
  const [y0, m0] = from.split("-").map(Number) as [number, number];
  const months = values.map((value, i) => {
    const offset = m0 - 1 + i;
    const month = `${y0 + Math.floor(offset / 12)}-${String((offset % 12) + 1).padStart(2, "0")}`;
    return value === null ? { month, value, note: "BLS: unavailable." } : { month, value };
  });
  return validateCpi({ series: "S", title: "T", sourceIds: ["s"], months, notes: [] });
}

describe("fiscal-year price levels", () => {
  it("average the twelve months of each place's own fiscal year", () => {
    const cpi = file(
      "2023-01",
      Array.from({ length: 24 }, (_, i) => 100 + i),
    );
    // July 2023 (106) to June 2024 (117): average 111.5.
    expect(fiscalYearIndex(cpi, 2024, { startMonth: 7, endMonth: 6 })?.value).toBe(111.5);
    // Calendar 2023: January (100) to December (111).
    expect(fiscalYearIndex(cpi, 2023, { startMonth: 1, endMonth: 12 })?.value).toBe(105.5);
    // October 2023 (109) to September 2024 (120) runs past the data.
    expect(fiscalYearIndex(cpi, 2024, { startMonth: 10, endMonth: 9 })?.value).toBe(114.5);
    expect(fiscalYearIndex(cpi, 2025, { startMonth: 7, endMonth: 6 })).toBeNull();
  });

  it("skip one month BLS never published, and say so", () => {
    const values = Array.from({ length: 24 }, (_, i) => (i === 9 ? null : 100 + i));
    const cpi = file("2023-01", values);
    const fy = fiscalYearIndex(cpi, 2024, { startMonth: 7, endMonth: 6 });
    expect(fy?.skipped).toEqual(["2023-10"]);
    expect(fy?.value).toBeCloseTo((111.5 * 12 - 109) / 11);
  });

  it("refuse a gap in the months", () => {
    expect(() =>
      validateCpi({
        series: "S",
        title: "T",
        sourceIds: ["s"],
        months: [
          ...Array.from({ length: 12 }, (_, i) => ({
            month: `2020-${String(i + 1).padStart(2, "0")}`,
            value: 1,
          })),
          { month: "2021-02", value: 1 },
        ],
        notes: [],
      }),
    ).toThrow(/expected 2021-01/);
  });
});

describe("BLS responses", () => {
  it("keep monthly values, drop annual averages and keep an unpublished month as null", () => {
    const body = {
      status: "REQUEST_SUCCEEDED",
      Results: {
        series: [
          {
            seriesID: "CUUR0000SA0",
            data: [
              { year: "2025", period: "M13", value: "320.0" },
              { year: "2025", period: "M11", value: "324.122" },
              {
                year: "2025",
                period: "M10",
                value: "-",
                footnotes: [{ text: "Data unavailable due to the 2025 lapse in appropriations" }],
              },
            ],
          },
        ],
      },
    };
    const months = parseMonths(Buffer.from(JSON.stringify(body)));
    expect([...months.keys()]).toEqual(["2025-11", "2025-10"]);
    expect(months.get("2025-11")?.value).toBe(324.122);
    expect(months.get("2025-10")).toEqual({
      value: null,
      note: "BLS: Data unavailable due to the 2025 lapse in appropriations.",
    });
  });
});
