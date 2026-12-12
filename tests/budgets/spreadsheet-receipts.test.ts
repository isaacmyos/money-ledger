// Spreadsheet documents (xlsx, xls): receipts name a sheet and a cell range instead of a PDF page.
import { describe, expect, it } from "vitest";
import {
  validateBudgetCycle,
  type BudgetCite,
  type BudgetCycleFile,
} from "../../schema/budgets.ts";
import { lineOf } from "../../pipeline/budgets/lib/build.ts";

const base = {
  doc: "wb",
  table: "Table I-A",
  row: "Aging",
  column: "FY27 Enacted Operations Budget",
};
const sheetCite = {
  ...base,
  page: null,
  pageLabel: 'sheet "TableTrack", row 455',
  sheet: "TableTrack",
  range: "F455",
};

function file(format: "pdf" | "xlsx" | "xls", cite: Record<string, unknown>) {
  const receipt = cite as unknown as BudgetCite;
  const snapshot = {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    stageLabel: "Enacted",
    role: "budget_year",
    columnLabel: "FY27 Enacted Operations Budget",
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: "all",
        basis: "all funds",
        value: { amount: 100, receipt },
      },
    ],
    tables: [],
    notes: [],
  };
  return {
    schemaVersion: 1,
    placeId: "17",
    placeName: "Illinois",
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027",
    fiscalYearStartMonth: 7,
    cadence: "annual",
    documents: [
      {
        id: "wb",
        title: "FY27 Enacted Table I-A",
        publisher: "GOMB",
        url: "https://example.gov/wb",
        format,
        sha256: "0".repeat(64),
        bytes: 1,
        retrieved: "2026-12-12",
        pages: format === "pdf" ? 3 : null,
        sourceId: "budgets-17-wb",
      },
    ],
    events: [],
    snapshots: [snapshot],
    checks: [{ id: "x", description: "x", passed: true }],
    notes: [],
  } as unknown as BudgetCycleFile;
}

describe("spreadsheet receipts", () => {
  it.each(["xlsx", "xls"] as const)(
    "accept a %s document with a sheet and a cell range",
    (format) => {
      expect(() => validateBudgetCycle(file(format, sheetCite))).not.toThrow();
      expect(() =>
        validateBudgetCycle(file(format, { ...sheetCite, range: "B455:F455" })),
      ).not.toThrow();
    },
  );

  it("refuse a spreadsheet receipt without a sheet, without a range, or with a page", () => {
    const { sheet: _s, ...noSheet } = sheetCite;
    const { range: _r, ...noRange } = sheetCite;
    expect(() => validateBudgetCycle(file("xlsx", noSheet))).toThrow(
      /needs a sheet and a cell range/,
    );
    expect(() => validateBudgetCycle(file("xls", noRange))).toThrow(
      /needs a sheet and a cell range/,
    );
    expect(() => validateBudgetCycle(file("xlsx", { ...sheetCite, page: 2 }))).toThrow(
      /needs a sheet and a cell range, and no page/,
    );
  });

  it("refuse a malformed cell range", () => {
    expect(() => validateBudgetCycle(file("xlsx", { ...sheetCite, range: "row 455" }))).toThrow();
  });

  it("refuse a sheet or range on a document that is not a spreadsheet", () => {
    const pdf = {
      ...base,
      page: 2,
      pageLabel: "printed page 2",
      sheet: "TableTrack",
      range: "F455",
    };
    expect(() => validateBudgetCycle(file("pdf", pdf))).toThrow(/only for spreadsheet documents/);
    const plain = { ...base, page: 2, pageLabel: "printed page 2" };
    expect(() => validateBudgetCycle(file("pdf", plain))).not.toThrow();
  });

  it("let a table's meta carry the sheet and range into its lines, and leave other receipts unchanged", () => {
    const meta = {
      id: "t",
      measure: "spending" as const,
      scope: "all_funds" as const,
      dimension: "department" as const,
      basisKey: "all",
      precision: 1,
      doc: "wb",
      page: null,
      pageLabel: 'sheet "TableTrack", row 455',
      title: "Table I-A",
    };
    const withSheet = lineOf({ ...meta, sheet: "TableTrack", range: "F455" }, "Aging", 5, "col");
    expect(withSheet.receipt).toMatchObject({ page: null, sheet: "TableTrack", range: "F455" });
    expect(Object.keys(lineOf(meta, "Aging", 5, "col").receipt)).not.toContain("sheet");
  });
});
