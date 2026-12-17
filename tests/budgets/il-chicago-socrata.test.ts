// Chicago's data.cityofchicago.org reader (pipeline/budgets/il-chicago/socrata.ts), its stage aliases
// (pipeline/budgets/il-chicago/aliases.ts) and the edition-based stage: query URLs, sums with and
// without decimals, grouped tables with their totals, and refusal of what it cannot read.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/il-chicago/aliases.ts";
import { chicagoDate } from "../../pipeline/budgets/il-chicago/1714000.ts";
import {
  datasetName,
  editionStage,
  metadataUrl,
  socrataSum,
  socrataTable,
  socrataUrl,
  sumValue,
} from "../../pipeline/budgets/il-chicago/socrata.ts";

const COLUMN = "Budget - 2026 Budget Ordinance - Appropriations: 2026 ORDINANCE (AMOUNT $)";

const DOCS: Record<string, unknown> = {
  department: [
    { department_description: "Chicago Police Department", amount: "2109811600" },
    { department_description: "License Appeal Commission", amount: "0" },
    { department_description: "Office of the Mayor", amount: "16419712.00" },
  ],
  total: [{ amount: "2126231312" }],
  short: [{ amount: "2126231311" }],
  unlabeled: [{ amount: "5" }],
  cents: [{ department_description: "X", amount: "12.50" }],
  positions: [
    { department_description: "Office of the Mayor", amount: "98" },
    { department_description: "Chicago Police Department", amount: "13671.00" },
  ],
  positionsTotal: [{ amount: "13769" }],
  metadata: { id: "6694-f78c", name: "Budget - 2026 Budget Ordinance - Appropriations" },
};

const ctx = { json: (doc: string) => DOCS[doc] } as unknown as PlaceContext;

const cite = (doc: string) => ({
  doc,
  pageLabel: "data.cityofchicago.org query: sum of all rows",
  table: "Budget - 2026 Budget Ordinance - Appropriations, sum of all rows",
  column: COLUMN,
});

const meta = (doc: string, total = "total") => ({
  id: "spending-all-funds-by-department",
  measure: "spending" as const,
  scope: "all_funds" as const,
  dimension: "department" as const,
  basisKey: "appropriations-all-funds",
  precision: 1,
  doc,
  page: null,
  pageLabel: "data.cityofchicago.org query: sum by DEPARTMENT DESCRIPTION",
  title: "Budget - 2026 Budget Ordinance - Appropriations, sum by DEPARTMENT DESCRIPTION",
  group: "department_description",
  column: COLUMN,
  total: cite(total),
});

describe("Chicago data.cityofchicago.org reader", () => {
  it("builds a grouped sum query ordered by the group, a filtered plain sum and a metadata URL", () => {
    expect(
      socrataUrl({ dataset: "6694-f78c", field: "_ordinance_amount_", group: "fund_type" }),
    ).toBe(
      "https://data.cityofchicago.org/resource/6694-f78c.json?$select=fund_type%2C%20sum(_ordinance_amount_)%20AS%20amount&$group=fund_type&$order=fund_type&$limit=5000",
    );
    expect(
      socrataUrl({
        dataset: "v2t2-vajc",
        field: "total_budgeted_unit",
        where: "position_control=1 AND fund_code='0100'",
      }),
    ).toBe(
      "https://data.cityofchicago.org/resource/v2t2-vajc.json?$select=sum(total_budgeted_unit)%20AS%20amount&$where=position_control%3D1%20AND%20fund_code%3D'0100'",
    );
    expect(metadataUrl("6694-f78c")).toBe(
      "https://data.cityofchicago.org/api/views/metadata/v1/6694-f78c",
    );
  });

  it("reads sums with or without zero decimals, and refuses cents and junk", () => {
    expect(sumValue("14798710460", "x", "dollars")).toBe(14798710460);
    expect(sumValue("13337397000.00", "x", "dollars")).toBe(13337397000);
    expect(sumValue("34428.00", "x", "count")).toBe(34428);
    expect(sumValue("12.5", "x", "count")).toBe(12.5);
    expect(() => sumValue("12.50", "x", "dollars")).toThrow(/not whole dollars/);
    expect(() => sumValue("1.234", "x", "count")).toThrow(/two decimals/);
    expect(() => sumValue(undefined, "x", "dollars")).toThrow(/numeric sum/);
    expect(() => sumValue("1e9", "x", "dollars")).toThrow(/numeric sum/);
  });

  it("reads a grouped table with its total, leaving out zero groups", () => {
    const t = socrataTable(ctx, meta("department"));
    expect(t.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Chicago Police Department", 2109811600],
      ["Office of the Mayor", 16419712],
    ]);
    expect(t.total.amount).toBe(2126231312);
    expect(t.lines[0]?.receipt).toMatchObject({
      page: null,
      column: COLUMN,
      row: "Chicago Police Department",
    });
  });

  it("reads positions to the hundredth", () => {
    const t = socrataTable(ctx, {
      ...meta("positions", "positionsTotal"),
      measure: "authorized_positions",
      precision: 0.01,
    });
    expect(t.lines.map((l) => l.amount)).toEqual([98, 13671]);
    expect(t.total.amount).toBe(13769);
  });

  it("refuses rows without a label, cents in money, and a sum with more than one row", () => {
    expect(() => socrataTable(ctx, meta("unlabeled"))).toThrow(/no department_description/);
    expect(() => socrataTable(ctx, meta("cents"))).toThrow(/not whole dollars/);
    expect(() => socrataSum(ctx, cite("department"))).toThrow(/expected one row/);
    expect(socrataSum(ctx, cite("short")).amount).toBe(2126231311);
  });
});

describe("Chicago edition stage", () => {
  it("reads the stage from the dataset's name, never from a column", () => {
    expect(editionStage("Budget - 2026 Budget Ordinance - Appropriations")).toEqual({
      stage: "adopted",
      fiscalYear: 2026,
    });
    expect(editionStage("Budget - 2027 Budget Recommendations - Positions and Salaries")).toEqual({
      stage: "proposed",
      fiscalYear: 2027,
    });
    expect(() => editionStage("Budget Transfer Report Source Data")).toThrow(
      /not a Budget Ordinance/,
    );
    expect(() => editionStage("2027 RECOMMENDATION")).toThrow();
    expect(datasetName(ctx, "metadata")).toBe("Budget - 2026 Budget Ordinance - Appropriations");
  });

  it("dates eLMS timestamps in Chicago time", () => {
    expect(chicagoDate("2025-12-20T06:00:00+00:00")).toBe("2025-12-20");
    expect(chicagoDate("2021-10-22T23:00:00+00:00")).toBe("2021-10-22");
    expect(chicagoDate("2026-10-21T04:59:00+00:00")).toBe("2026-10-20");
  });
});

describe("Chicago stage aliases", () => {
  it("declares two anchored aliases, one per edition", () => {
    expect(ALIASES.map((a) => a.stage)).toEqual(["adopted", "proposed"]);
  });

  it("reads each edition's budget-year columns as its stage", () => {
    for (const part of [
      "Appropriations: 2026 ORDINANCE (AMOUNT $)",
      "Revenue: ESTIMATED_REVENUE",
      "Positions and Salaries: TOTAL BUDGETED UNIT",
    ])
      expect(aliasStage(`Budget - 2026 Budget Ordinance - ${part}`)).toBe("adopted");
    for (const part of [
      "Appropriations: 2027 RECOMMENDATION",
      "Revenue: ESTIMATED_REVENUE",
      "Positions and Salaries: TOTAL BUDGETED UNIT",
    ])
      expect(aliasStage(`Budget - 2027 Budget Recommendations - ${part}`)).toBe("proposed");
  });

  it("does not match the recommendations' prior-year columns, another year's column, or a bare header", () => {
    for (const header of [
      "Budget - 2027 Budget Recommendations - Appropriations: 2026 APPROPRIATION",
      "Budget - 2027 Budget Recommendations - Appropriations: 2026 REVISED APPROPRIATION",
      "Budget - 2027 Budget Recommendations - Appropriations: 2026 RECOMMENDATION",
      "Budget - 2026 Budget Ordinance - Appropriations: 2025 ORDINANCE (AMOUNT $)",
      "Budget - 2026 Budget Ordinance - Appropriations: 2026 RECOMMENDATION",
      "2026 ORDINANCE (AMOUNT $)",
      "ESTIMATED_REVENUE",
    ])
      expect(aliasStage(header), header).toBeNull();
  });
});
