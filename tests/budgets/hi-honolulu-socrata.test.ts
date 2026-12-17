// Honolulu's budget datasets reader (pipeline/budgets/hi-honolulu/socrata.ts) and place file: amounts
// as data.honolulu.gov stores them, edition names, row sums and the checks on the rows, and the
// FY 2027 adopted snapshot that waits for an approved stage alias.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  EDITIONS,
  FY2027_ADOPTED_READY,
  RESTATEMENTS,
} from "../../pipeline/budgets/hi-honolulu/1517000.ts";
import {
  columnOf,
  datasetNameOf,
  editionStage,
  parseAmount,
  rowsUrl,
  sumRows,
  sumTable,
  type Edition,
} from "../../pipeline/budgets/hi-honolulu/socrata.ts";

const ED: Edition = {
  fiscalYear: 2027,
  stage: "proposed",
  dataset: "puaw-t6sa",
  field: "fy_2027_proposed_budget",
  departmentCode: "department",
  fundCode: "fund",
};

const row = (dept: string, code: string, fund: string, fundCode: string, amount: string) => ({
  department_name: dept,
  department: code,
  fund_name: fund,
  fund: fundCode,
  fy_2027_proposed_budget: amount,
});

describe("parseAmount", () => {
  it("reads the text and number formats in whole dollars", () => {
    expect(parseAmount("$   8,063", "t")).toBe(8063);
    expect(parseAmount("$   1,089,604,465", "t")).toBe(1089604465);
    expect(parseAmount("$   (21,000,000)", "t")).toBe(-21000000);
    expect(parseAmount("$   - 0", "t")).toBe(0);
    expect(Object.is(parseAmount("-0", "t"), 0)).toBe(true);
    expect(parseAmount("42569", "t")).toBe(42569);
    expect(parseAmount("-1200", "t")).toBe(-1200);
    expect(parseAmount("1620764951.00", "t")).toBe(1620764951);
  });

  it("refuses cents, broken grouping and anything else", () => {
    for (const bad of ["$   8,063.50", "1234.5", "$ 1,23", "", "n/a", "$   (8,063"])
      expect(() => parseAmount(bad, "t"), bad).toThrow();
    expect(() => parseAmount(undefined, "t")).toThrow();
    expect(() => parseAmount(12, "t")).toThrow();
  });
});

describe("editionStage", () => {
  it("reads the stage and year from the dataset's name", () => {
    expect(editionStage("Proposed FY27 Budget")).toEqual({ stage: "proposed", fiscalYear: 2027 });
    expect(editionStage("Adopted FY25 Budget")).toEqual({ stage: "adopted", fiscalYear: 2025 });
  });

  it("refuses any other name", () => {
    for (const bad of [
      "HART Proposed Budget 2012",
      "Adopted Fiscal Year 2016 Budget",
      "FY27 Budget",
    ])
      expect(() => editionStage(bad), bad).toThrow();
  });

  it("names a restated edition by the dataset that holds it", () => {
    expect(datasetNameOf({ ...ED, fiscalYear: 2026, stage: "adopted", restatedIn: 2027 })).toBe(
      "Adopted FY27 Budget",
    );
  });

  it("downloads every row of the four fields in a stable order", () => {
    const url = rowsUrl(ED);
    expect(url).toContain("/resource/puaw-t6sa.json?");
    expect(decodeURIComponent(url)).toContain(
      "$select=department_name,department,fund_name,fund,fy_2027_proposed_budget",
    );
    expect(decodeURIComponent(url)).toContain("$order=:id");
  });
});

describe("sumRows", () => {
  const rows = [
    row("Police", "OP_HPD", "General Fund", "110", "$   100"),
    row("Police", "OP_HPD", "Federal Grants Fund", "390", "$   (30)"),
    row("Fire", "OP_HFD", "General Fund", "110", "$   50"),
    row("Land Management", "OP_DLM", "General Fund", "110", "$   - 0"),
  ];

  it("adds the rows by department, by fund and for the General Fund", () => {
    const s = sumRows(rows, ED, "t");
    expect(s.rows).toBe(4);
    expect(s.total).toEqual({ amount: 120, rows: 4 });
    expect(s.generalFund).toEqual({ amount: 150, rows: 3 });
    expect(s.otherFunds).toEqual({ amount: -30, rows: 1 });
    expect(s.byDepartment.get("Police")).toEqual({ amount: 70, rows: 2 });
    expect(s.generalFundByDepartment.get("Police")).toEqual({ amount: 100, rows: 1 });
    expect(s.byFund.get("Federal Grants Fund")).toEqual({ amount: -30, rows: 1 });
    expect(s.totalRow).toBeNull();
  });

  it("refuses a General Fund code without its name, or the reverse", () => {
    expect(() => sumRows([row("Fire", "OP_HFD", "General Fund", "120", "$   1")], ED, "t")).toThrow(
      /General Fund/,
    );
    expect(() => sumRows([row("Fire", "OP_HFD", "Highway Fund", "110", "$   1")], ED, "t")).toThrow(
      /General Fund/,
    );
  });

  it("refuses a code printed with two names", () => {
    const two = [...rows, row("Police Department", "OP_HPD", "General Fund", "110", "$   1")];
    expect(() => sumRows(two, ED, "t")).toThrow(/named both/);
  });

  it("refuses an unlabeled row, unless the edition has a total row that equals the sum", () => {
    const blank = { fy_2027_proposed_budget: "120" };
    expect(() => sumRows([...rows, blank], ED, "t")).toThrow(/no department_name/);
    const s = sumRows([...rows, blank], { ...ED, totalRow: true }, "t");
    expect(s.totalRow).toBe(120);
    expect(s.total.amount).toBe(120);
    expect(s.rows).toBe(4);
    expect(() =>
      sumRows([...rows, { fy_2027_proposed_budget: "121" }], { ...ED, totalRow: true }, "t"),
    ).toThrow(/total row/);
    expect(() => sumRows([...rows, blank, blank], { ...ED, totalRow: true }, "t")).toThrow(
      /second unlabeled/,
    );
  });

  it("makes tables whose lines are derived sums naming the stage and the rows", () => {
    const s = sumRows(rows, ED, "t");
    const t = sumTable(
      {
        doc: "rows",
        dataset: "Proposed FY27 Budget",
        header: "FY 2027 Proposed Budget",
        column: "Proposed FY27 Budget: FY 2027 Proposed Budget",
        stage: "proposed",
        table: "Proposed FY27 Budget: all funds by Department Name (sum of rows)",
      },
      {
        id: "d",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "k",
        groups: s.byDepartment,
        groupLabel: "Department Name",
        filter: "all rows",
        total: s.total,
      },
    );
    // Land Management sums to zero and is left out.
    expect(t.lines.map((l) => [l.original, l.amount])).toEqual([
      ["Fire", 50],
      ["Police", 70],
    ]);
    expect(t.total.amount).toBe(120);
    const method = t.lines[1]?.receipt.derived?.method ?? "";
    expect(method).toMatch(/^Proposed budget figure = the sum of the 2 rows/);
    expect(method).toContain('Department Name "Police"');
    expect(t.lines[1]?.receipt.derived?.inputs[0]?.doc).toBe("rows");
  });
});

describe("columnOf", () => {
  it("reads the header and the row count from the column statistics", () => {
    const cols = [
      {
        fieldName: "fy_2027_proposed_budget",
        name: "FY 2027 Proposed Budget",
        cachedContents: { non_null: "12703", null: "1" },
      },
    ];
    expect(columnOf(cols, "fy_2027_proposed_budget", "t")).toEqual({
      name: "FY 2027 Proposed Budget",
      nonNull: 12704,
    });
    expect(() => columnOf(cols, "fy_2026_budget", "t")).toThrow();
  });
});

describe("Honolulu place file", () => {
  it("builds FY 2027 adopted only once an approved alias reads its column as adopted", () => {
    const label = "Adopted FY27 Budget: FY 2027 Proposed Budget";
    expect(FY2027_ADOPTED_READY).toBe(aliasStage(label) === "adopted");
    expect(EDITIONS.some((e) => e.fiscalYear === 2027 && e.stage === "adopted")).toBe(
      FY2027_ADOPTED_READY,
    );
  });

  it("checks the restatement of every adopted dataset, and of FY 2026 in both FY 2027 datasets", () => {
    const years = RESTATEMENTS.map((r) => r.a.fiscalYear);
    expect(years).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    for (const r of RESTATEMENTS) expect(r.b.restatedIn).toBe(r.b.fiscalYear + 1);
    const fy2026 = EDITIONS.find((e) => e.fiscalYear === 2026 && e.stage === "adopted");
    expect(fy2026?.restatedIn).toBe(2027);
    expect(fy2026?.field).toBe("fy_2026_budget");
  });
});
