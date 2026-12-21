// The shared row checks in pipeline/payroll/lib/rows.ts: ArcGIS cells and fields, and the exact
// columns of a CSV answer (a name column, or any column not asked for, stops the read).
import { describe, expect, it } from "vitest";
import {
  amountCell,
  checkRowFields,
  exactColumns,
  textCell,
} from "../../pipeline/payroll/lib/rows.ts";

describe("exactColumns", () => {
  const COLUMNS = ["agency", "title", "pay"] as const;

  it("reads cells by column name, whatever the header's order and padding", () => {
    const cell = exactColumns([" pay", "agency ", "title"], COLUMNS);
    const row = ["100.00", "Transportation", "Engineer"];
    expect(cell(row, "agency")).toBe("Transportation");
    expect(cell(row, "pay")).toBe("100.00");
    expect(cell(["1"], "title")).toBeUndefined();
  });

  it("stops on a missing column", () => {
    expect(() => exactColumns(["agency", "pay"], COLUMNS, "fiscal 2024")).toThrow(
      "fiscal 2024: no title column (columns: agency, pay)",
    );
  });

  it("stops on any other column, such as a name", () => {
    expect(() => exactColumns(["agency", "title", "pay", "name"], COLUMNS)).toThrow(
      "unexpected column name: the answer must hold no other",
    );
  });
});

describe("ArcGIS cells", () => {
  it("collapses text and reads blanks as absent", () => {
    expect(textCell("  Fire   Department ")).toBe("Fire Department");
    expect(textCell("  ")).toBeNull();
    expect(textCell(null)).toBeNull();
    expect(() => textCell(3)).toThrow("not text: 3");
  });

  it("reads a blank amount as 0 and fails on anything not a number", () => {
    expect(amountCell(12.5, "row 1")).toBe(12.5);
    expect(amountCell(null, "row 1")).toBe(0);
    expect(() => amountCell("12", "row 1")).toThrow("row 1: not a number");
  });

  it("fails on a name field or a missing field", () => {
    expect(() => checkRowFields({ EmployeeName: "x", Pay: 1 }, ["Pay"], "row 2")).toThrow(
      "row 2: a name field (EmployeeName)",
    );
    expect(() => checkRowFields({ Pay: 1 }, ["Pay", "Title"], "row 2")).toThrow(
      "row 2: no Title field",
    );
    expect(() => {
      checkRowFields({ Pay: 1, Title: "Clerk" }, ["Pay", "Title"], "row 2");
    }).not.toThrow();
  });
});
