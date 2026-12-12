// New York's data.ny.gov reader (pipeline/budgets/ny/socrata.ts): query URLs, grouped tables with
// their totals from a separate sum query, and refusal of rows it cannot read.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import {
  socrataSum,
  socrataTable,
  socrataUrl,
  wholeDollars,
} from "../../pipeline/budgets/ny/socrata.ts";

const DOCS: Record<string, unknown> = {
  agency: [
    { agency_name: "Health, Department of", amount: "145789606650" },
    { agency_name: "Additional Statewide Counter-Terrorism", amount: "0" },
    { agency_name: "Adirondack Park Agency", amount: "8450000" },
  ],
  total: [{ amount: "145798056650" }],
  short: [{ amount: "145798056649" }],
  unlabeled: [{ amount: "5" }],
  decimal: [{ agency_name: "X", amount: "12.50" }],
};

const ctx = {
  json: (doc: string) => DOCS[doc],
} as unknown as PlaceContext;

const cite = (doc: string) => ({
  doc,
  pageLabel: "data.ny.gov query: sum of all rows",
  table: "Dataset, sum of all rows",
  column: "Enacted Appropriations 2026-27",
});

const meta = (doc: string, total = "total") => ({
  id: "spending-all-funds-by-agency",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "department" as const,
  basisKey: "dob-noncapital-appropriations",
  precision: 1,
  doc,
  page: null,
  pageLabel: "data.ny.gov query: sum by Agency Name",
  title: "Dataset, sum by Agency Name",
  group: "agency_name",
  column: "Enacted Appropriations 2026-27",
  total: cite(total),
});

describe("New York data.ny.gov reader", () => {
  it("builds a grouped sum query ordered by the group, and a filtered plain sum", () => {
    expect(
      socrataUrl({
        dataset: "ctxp-cw4g",
        field: "enacted_appropriations_2026",
        group: "fund_type",
      }),
    ).toBe(
      "https://data.ny.gov/resource/ctxp-cw4g.json?$select=fund_type%2C%20sum(enacted_appropriations_2026)%20AS%20amount&$group=fund_type&$order=fund_type&$limit=5000",
    );
    expect(
      socrataUrl({ dataset: "ctxp-cw4g", field: "x", where: "fund_type='General Fund'" }),
    ).toBe(
      "https://data.ny.gov/resource/ctxp-cw4g.json?$select=sum(x)%20AS%20amount&$where=fund_type%3D'General%20Fund'",
    );
  });

  it("reads lines from the grouped query and the total from the sum query, leaving out zero rows", () => {
    const table = socrataTable(ctx, meta("agency"));
    expect(table.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Health, Department of", 145789606650],
      ["Adirondack Park Agency", 8450000],
    ]);
    expect(table.lines[0]?.receipt).toMatchObject({
      doc: "agency",
      page: null,
      row: "Health, Department of",
      column: "Enacted Appropriations 2026-27",
    });
    expect(table.total.amount).toBe(145798056650);
    expect(table.total.receipt).toMatchObject({ doc: "total", row: null, page: null });
  });

  it("keeps the sum query's total as printed even when the lines disagree (the sum check catches it)", () => {
    const table = socrataTable(ctx, meta("agency", "short"));
    const sum = table.lines.reduce((a, l) => a + l.amount, 0);
    expect(sum - table.total.amount).toBe(1);
  });

  it("refuses rows without a group label, fractional sums and a sum query with several rows", () => {
    expect(() => socrataTable(ctx, meta("unlabeled"))).toThrow(/has no agency_name/);
    expect(() => socrataTable(ctx, meta("decimal"))).toThrow(/whole-dollar/);
    expect(() => socrataSum(ctx, cite("agency"))).toThrow(/expected one row/);
    expect(wholeDollars("-42", "x")).toBe(-42);
    expect(() => wholeDollars(42, "x")).toThrow();
  });
});
