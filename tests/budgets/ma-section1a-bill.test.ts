// Section 1A of a Massachusetts General Appropriations bill (pipeline/budgets/ma/section1a-bill.ts):
// rows read from pdftotext -raw text, wrapped labels and split figures joined, headings dropped,
// subtotals left out of the lines and checked against them.
import { describe, expect, it } from "vitest";
import { columnProblems, readSection1A } from "../../pipeline/budgets/ma/section1a-bill.ts";

// Shaped like H.4040 (FY 2024) and H.5555 (FY 2027): a row whose label precedes its figures, a
// negative figure split into "-" and "$1,463.5", a label wrapped over two lines, headings between
// blocks, and a subtotal whose first figure is split.
const RAW = [
  "SECTION 1A. In accordance with Articles LXIII and CVII ...",
  "Revenue Source",
  "All",
  "Budgeted",
  "Funds",
  "General",
  "Fund",
  "Other",
  "Funds",
  "Alcoholic Beverages $99.6 $99.6 $0.0",
  "Sales - Regular $6,882.1 $4,544.6 $2,337.5",
  "Fiscal Year 2024 Base Tax Revenue Estimate $6,981.7 $4,644.2 $2,337.5",
  "Statutory Tax Transfers",
  "Sales Tax Transfer to the MBTA",
  "-$1,463.5 $0.0",
  "-",
  "$1,463.5",
  "Excess Capital Gains to the State Retiree Benefits",
  "Trust Fund",
  "-$29.2 -$29.2 $0.0",
  "Total Statutory Tax Transfers",
  "-",
  "$1,492.7",
  "-$29.2 -$1,463.5",
  "Non-Tax Revenue",
  "Federal Reimbursements $13,735.3 $13,726.7 $8.6",
  "Total Non-Tax Revenue $13,735.3 $13,726.7 $8.6",
  "Fiscal Year 2024 Grand Total $19,224.3 $18,341.7 $882.6",
].join("\n");

describe("readSection1A", () => {
  const table = readSection1A([{ page: 4, text: RAW }]);

  it("reads every source row, wrapped and split ones included, and leaves subtotals out", () => {
    expect(table.columns).toBe(3);
    expect(table.header).toBe("Revenue Source All Budgeted Funds General Fund Other Funds");
    expect(table.rows.map((r) => [r.label, r.figures])).toEqual([
      ["Alcoholic Beverages", [99.6, 99.6, 0]],
      ["Sales - Regular", [6882.1, 4544.6, 2337.5]],
      ["Sales Tax Transfer to the MBTA", [-1463.5, 0, -1463.5]],
      ["Excess Capital Gains to the State Retiree Benefits Trust Fund", [-29.2, -29.2, 0]],
      ["Federal Reimbursements", [13735.3, 13726.7, 8.6]],
    ]);
    expect(table.grandTotal.figures).toEqual([19224.3, 18341.7, 882.6]);
    expect(table.subtotals.map((r) => r.label)).toEqual([
      "Fiscal Year 2024 Base Tax Revenue Estimate",
      "Total Statutory Tax Transfers",
      "Total Non-Tax Revenue",
      "Fiscal Year 2024 Grand Total",
    ]);
  });

  it("accepts subtotals that add up as a block or as a running total", () => {
    expect(columnProblems(table, 0)).toEqual([]);
    expect(columnProblems(table, 1)).toEqual([]);
  });

  it("reports a subtotal that is off by more than its rounding", () => {
    const off = readSection1A([
      {
        page: 3,
        text: RAW.replace("$13,735.3 $13,726.7 $8.6\nTotal", "$13,735.3 $13,727.7 $8.6\nTotal"),
      },
    ]);
    expect(columnProblems(off, 0)).toEqual([]);
    expect(columnProblems(off, 1).join(" ")).toMatch(/"Total Non-Tax Revenue" prints 13726\.7/);
  });

  it("refuses label text that is neither a heading nor part of a row's label", () => {
    expect(() =>
      readSection1A([{ page: 4, text: RAW.replace("Non-Tax Revenue\n", "Something Else\n") }]),
    ).toThrow(/Something Else/);
  });

  it("refuses a section with no table", () => {
    expect(() => readSection1A([{ page: 2, text: "SECTION 1A. In accordance ..." }])).toThrow(
      /no Alcoholic Beverages row/,
    );
  });
});
