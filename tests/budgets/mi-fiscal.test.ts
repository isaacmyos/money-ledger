// Michigan's reader for the fiscal agencies' summary tables (pipeline/budgets/mi/fiscal.ts): rows
// with dot leaders, "(0.0%)" and "--" figures, a row whose figures pdftotext sets above its label
// with the page folio between them, page footers, the printed folio, and the stage each report's
// edition names.
import { describe, expect, it } from "vitest";
import {
  cell,
  editionStage,
  figureValue,
  folio,
  readRows,
} from "../../pipeline/budgets/mi/fiscal.ts";
import { firstOf, itemAt, lastOf } from "../../shared/must.ts";

const row = (label: string, figures: string[]) =>
  `${label.padEnd(50)}${figures.map((f) => f.padStart(16)).join("")}`;

describe("figureValue", () => {
  it("reads dollars, parentheses, percents and dashes", () => {
    expect(figureValue("$1,234,500")).toBe(1234500);
    expect(figureValue("(1,769.5)")).toBe(-1769.5);
    expect(figureValue("(0.0%)")).toBe(-0);
    expect(figureValue("1.1%")).toBe(1.1);
    expect(figureValue("--")).toBeNull();
    expect(figureValue("-")).toBeNull();
    expect(() => figureValue("12a")).toThrow(/not a figure/);
  });
});

describe("readRows", () => {
  const SOURCE = [
    "                         TABLE 1",
    "      FY 2026-27 EXECUTIVE BUDGET RECOMMENDATION BY SOURCE OF FUNDS",
    "Department/Budget Area      Gross     IDG/IDT    GF/GP",
    "",
    row("Agriculture & Rural Development", ["$148,047,700", "$338,600", "$72,900,400"]),
    row("Capital Outlay", ["0", "0", "0"]),
    row("Tech., Mgmt. & Budget: Operations", ["1,636,704,300", "1,171,532,000", "309,952,800"]),
    "",
    row("TOTAL APPROPRIATIONS", ["$1,784,752,000", "$1,171,870,600", "$382,853,200"]),
    "",
    "Note: Appropriation figures include amounts designated as one-time.",
  ].join("\n");

  it("reads each row's label and figures, the total row last", () => {
    const rows = readRows(SOURCE, {
      start: /^\s*Department\/Budget Area\s+Gross\s+IDG\/IDT/,
      end: /^TOTAL APPROPRIATIONS$/,
      columns: 3,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Agriculture & Rural Development",
      "Capital Outlay",
      "Tech., Mgmt. & Budget: Operations",
      "TOTAL APPROPRIATIONS",
    ]);
    expect(cell(firstOf(rows), 0)).toBe(148047700);
    expect(cell(lastOf(rows), 2)).toBe(382853200);
    const sum = rows.slice(0, -1).reduce((a, r) => a + (cell(r, 0) ?? 0), 0);
    expect(sum).toBe(cell(lastOf(rows), 0));
  });

  const POSITIONS = [
    "                                FULL-TIME EQUATED CLASSIFIED POSITIONS",
    "      Department/Budget Area                    Positions   Positions   Change   Change",
    "      Judiciary ...............................      502.0       503.0      1.0     0.2",
    "                                                   2,327.3     2,347.3     20.0     0.9",
    "13",
    "",
    "      Licensing & Regulatory Affairs ............................",
    "      Capital Outlay                                    0.0         0.0      0.0       --",
    "      State Police                                  3,576.0     3,575.0    (1.0)   (0.0%)",
    "  HOUSE FISCAL AGENCY: FEBRUARY 2026                          OVERVIEW: PAGE 19",
    "      TOTAL POSITIONS ..........................  6,405.3     6,425.3     20.0      0.3%",
  ].join("\n");

  it("gives figures printed above their label that label, passing over folios and footers", () => {
    const rows = readRows(POSITIONS, {
      start: /^\s*Department\/Budget Area/,
      end: /^TOTAL POSITIONS$/,
      columns: 4,
    });
    expect(rows.map((r) => [r.label, r.figures[1]])).toEqual([
      ["Judiciary", "503.0"],
      ["Licensing & Regulatory Affairs", "2,347.3"],
      ["Capital Outlay", "0.0"],
      ["State Police", "3,575.0"],
      ["TOTAL POSITIONS", "6,425.3"],
    ]);
    expect(cell(itemAt(rows, 2), 3)).toBeNull();
    expect(cell(itemAt(rows, 3), 2)).toBe(-1);
  });

  it("refuses a row with the wrong number of figures, and a missing header or total", () => {
    const spec = { start: /^\s*Department\/Budget Area/, end: /^TOTAL POSITIONS$/, columns: 3 };
    expect(() => readRows(POSITIONS, spec)).toThrow(/has 4 figures, expected 3/);
    expect(() => readRows(POSITIONS, { ...spec, columns: 4, start: /^Agency/ })).toThrow(
      /table header/,
    );
    expect(() => readRows(POSITIONS, { ...spec, columns: 4, end: /^GRAND TOTAL$/ })).toThrow(
      /total row/,
    );
  });

  it("refuses figures that never get a label", () => {
    const text = [
      "Department/Budget Area   Gross",
      "                         1,000",
      "                         2,000",
      "TOTAL                    3,000",
    ].join("\n");
    expect(() => readRows(text, { start: /^Department/, end: /^TOTAL$/, columns: 1 })).toThrow(
      /figures but no label/,
    );
  });

  it("passes over subtotal rows named in skip", () => {
    const text = [
      "                    FY 2025-26      FY 2026-27     Change",
      "Individual Income Tax     $9,564.8        $9,604.9       $40.1      0.4%",
      "Other Taxes                  522.7           527.1          4.4      0.8%",
      "GF/GP Tax Revenue        $10,087.5       $10,132.0      $44.5      0.4%",
      "Non-Tax Revenue              736.4           667.1        (69.3)   (9.4%)",
      "Net GF/GP Revenue        $10,823.9       $10,799.1     ($24.8)    (0.2%)",
    ].join("\n");
    const rows = readRows(text, {
      start: /FY 2025-26\s+FY 2026-27/,
      end: /^Net GF\/GP Revenue$/,
      columns: 4,
      skip: /^GF\/GP Tax Revenue\b/,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Individual Income Tax",
      "Other Taxes",
      "Non-Tax Revenue",
      "Net GF/GP Revenue",
    ]);
  });
});

describe("folio", () => {
  it("reads the fiscal agencies' page footers", () => {
    expect(folio("x\nHOUSE FISCAL AGENCY: AUGUST 2026        OVERVIEW: PAGE 15\n")).toBe(
      "Overview, printed page 15",
    );
    expect(folio("x\nPAGE 16: OVERVIEW        HOUSE FISCAL AGENCY: AUGUST 2026\n")).toBe(
      "Overview, printed page 16",
    );
    expect(folio("x\n\n       8                      OVERVIEW\n\n")).toBe(
      "Overview, printed page 8",
    );
    expect(folio("x\n                     OVERVIEW                    1\n")).toBe(
      "Overview, printed page 1",
    );
    expect(folio("x\nPAGE 5\n")).toBe("printed page 5");
    expect(() => folio("no footer here")).toThrow(/no folio/);
  });
});

describe("editionStage", () => {
  it("takes the stage from the report's edition", () => {
    expect(
      editionStage("Review and Analysis of the FY 2026-27 Executive Budget Recommendation"),
    ).toBe("proposed");
    expect(
      editionStage("State of Michigan Fiscal Year 2026-27 Appropriations Summary and Analysis"),
    ).toBe("adopted");
    expect(editionStage("FY 2019-20 Appropriations Report, Part II - Initial Appropriations")).toBe(
      "adopted",
    );
  });

  it("refuses an edition it does not know", () => {
    expect(() =>
      editionStage("FY 2025-26 Appropriations Report, Part III - Year-End Appropriations"),
    ).toThrow(/no stage/);
    expect(() =>
      editionStage(
        "Overview of Governor Whitmer's FY 2026-2027 Budget, Appropriations Report - Part 1",
      ),
    ).toThrow(/no stage/);
  });
});
