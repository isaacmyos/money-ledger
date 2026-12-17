// Portland's budget-book readers (pipeline/budgets/or-portland/books.ts) and its stage alias
// (pipeline/budgets/or-portland/aliases.ts): dollar and FTE figures; the web book's wrapped labels,
// centered on their figures, with a label carried over a page break; levels by indentation; the
// FrameMaker books' one-line rows and the Appropriation Schedule's three ways of printing a
// bureau's subtotal; and refusals.
import { describe, expect, it } from "vitest";
import {
  amountOf,
  appropriationSchedule,
  centeredRows,
  checkTwoLevels,
  flatRows,
  joinWrapped,
  levelsOf,
  singleIndentPages,
  splitLine,
} from "../../pipeline/budgets/or-portland/books.ts";
import { ALIASES } from "../../pipeline/budgets/or-portland/aliases.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

describe("figures", () => {
  it("reads dollars, negatives in either form, FTE and dashes", () => {
    expect(amountOf("$1,234,567")).toBe(1234567);
    expect(amountOf("($554,803)")).toBe(-554803);
    expect(amountOf("$(160,325)")).toBe(-160325);
    expect(amountOf("(943,638,430)")).toBe(-943638430);
    expect(amountOf("1,158.9")).toBe(1158.9);
    expect(amountOf("(0)")).toBe(0);
    expect(amountOf("-")).toBe(0);
    expect(() => amountOf("2023-24")).toThrow(/not a figure/);
  });

  it("splits a line into its label, indent and right-hand figures", () => {
    const r = splitLine("   Grants Fund                  $1,092,000         $ 5,000", 7);
    expect(r.label).toBe("Grants Fund");
    expect(r.indent).toBe(3);
    expect(r.figures.map((f) => f.text)).toEqual(["$1,092,000", "5,000"]);
    expect(r.line).toBe(7);
    expect(splitLine("            FY 2023-24 Adopted   FY 2024-25 Adopted", 1).figures).toEqual([]);
  });

  it("joins a hyphen-wrapped label without a space", () => {
    expect(joinWrapped(["Office of Community-", "Based Police", "Accountability"])).toBe(
      "Office of Community-Based Police Accountability",
    );
  });
});

const WEB_P1 = `
                           City of Portland Fiscal Year 2026-27 Adopted Budget

                           Bureau Program                                    Interfund Cash
                                 Expenses                                          Transfers
 Bureau of Emergency
                               $37,369,378        $1,917,544       $39,286,922
 Communications

   Emergency
   Communication               $37,369,378        $1,917,544       $39,286,922
   Fund

 Bureau of Fleet &
                              $100,000,000                        $100,000,000
 Facilities
   CityFleet Operating
                               $60,000,000                         $60,000,000
   Fund
   Facilities Services         $40,000,000                         $40,000,000

                                                     66
`;

const WEB_P2 = `
                           City of Portland Fiscal Year 2026-27 Adopted Budget

                           Bureau Program                                    Interfund Cash
                                 Expenses                                          Transfers
   Operating Fund
 Grand Total                  $137,369,378        $1,917,544      $139,286,922
`;

describe("centeredRows (web books)", () => {
  const pages = [
    { page: 66, text: WEB_P1 },
    { page: 67, text: WEB_P2 },
  ];
  const spec = { start: /^\s+Expenses\s+Transfers\s*$/, end: /^Grand Total$/ };

  it("splits label lines between rows, and carries a label over a page break", () => {
    const rows = centeredRows(pages, { ...spec, carry: { 67: 1 } });
    expect(rows.map((r) => r.label)).toEqual([
      "Bureau of Emergency Communications",
      "Emergency Communication Fund",
      "Bureau of Fleet & Facilities",
      "CityFleet Operating Fund",
      "Facilities Services Operating Fund",
      "Grand Total",
    ]);
    expect(rows.map((r) => r.page)).toEqual([66, 66, 66, 66, 66, 67]);
    const levels = levelsOf(rows.slice(0, -1));
    expect(levels).toEqual([0, 1, 0, 1, 1]);
    const leveled = rows.slice(0, -1).map((r, k) => ({
      label: r.label,
      amount: amountOf(r.figures.at(-1)?.text ?? ""),
      figure: r.figures.at(-1)?.text ?? "",
      level: levels[k] ?? -1,
      page: r.page ?? 0,
    }));
    expect(() => checkTwoLevels(leveled, 139286922, 1, "t")).not.toThrow();
    expect(() => checkTwoLevels(leveled, 139286921, 1, "t")).toThrow(/top rows add up/);
  });

  it("names the carry a page needs when none is declared", () => {
    expect(() => centeredRows(pages, spec)).toThrow(/p67 reads with a carry of 1/);
  });

  it("refuses label lines of two levels in one row", () => {
    const text = `
      Expenses     Transfers
 Bureau of X
                $10        $10
     Fund A
`;
    expect(() => centeredRows([{ page: 1, text }], { start: /Expenses\s+Transfers/ })).toThrow(
      /are not one row/,
    );
  });

  it("finds pages printed at one indentation", () => {
    const rows = [
      { label: "a", figures: [], line: 1, indent: 0, page: 1 },
      { label: "b", figures: [], line: 2, indent: 3, page: 1 },
      { label: "c", figures: [], line: 1, indent: 0, page: 2 },
      { label: "d", figures: [], line: 2, indent: 1, page: 2 },
    ];
    expect(singleIndentPages(rows)).toEqual([2]);
    expect(levelsOf(rows, new Map([[2, 1]]))).toEqual([0, 1, 1, 1]);
  });

  it("allows half a printed unit per figure for FTE, none for money", () => {
    const rows = [
      { label: "A", amount: 10.1, figure: "10.1", level: 0, page: 1 },
      { label: "B", amount: 5.1, figure: "5.1", level: 1, page: 1 },
      { label: "C", amount: 5.1, figure: "5.1", level: 1, page: 1 },
    ];
    expect(() => checkTwoLevels(rows, 10.1, 0.1, "fte")).not.toThrow();
    expect(() => checkTwoLevels(rows, 10.1, 1, "money")).toThrow(/add up to/);
  });
});

const FRAME_T2 = `
Appropriation Schedule - FY 2023-24                                       Table 2
                                       Bureau Program                 Interfund Cash                 Total
                                          Expenses     Contingency       Transfers  Debt Service  Appropriation
 Bureau of Development Services
   Cannabis Licensing Fund                1,085,614        810,814          69,062            0      1,965,490
   Development Services Fund             95,636,091     13,330,802       3,828,673    1,688,360    114,483,926
 Bureau of Development Services Subtotal 96,721,705     14,141,616       3,897,735    1,688,360    116,449,416
 Bureau of Emergency Communications
   Emergency Communication Fund          31,486,128      3,094,055       1,369,311      336,414     36,285,908
 Bureau of Emergency Communications
 Subtotal                                31,486,128      3,094,055       1,369,311      336,414     36,285,908
 Bureau of Fire & Police Disability & Retirement
   Fire & Police Disability & Retirement Fund 205,226,416 13,980,376       901,673   38,978,478    259,086,943
 Bureau of Fire & Police Disability &   205,226,416     13,980,376         901,673   38,978,478    259,086,943
 Retirement Subtotal
Total                                   333,434,249     31,216,047       6,168,719   41,003,252    411,822,267
City of Portland, Oregon - FY 2023-24 Adopted Budget                                                  101
`;

describe("FrameMaker readers", () => {
  it("reads the Appropriation Schedule's subtotals, however their labels are printed", () => {
    const { bureaus, total } = appropriationSchedule([{ page: 101, text: FRAME_T2 }], {
      start: /Expenses\s+Contingency/,
      columns: 5,
    });
    expect(bureaus.map((b) => [b.label, b.figures.at(-1)?.text])).toEqual([
      ["Bureau of Development Services", "116,449,416"],
      ["Bureau of Emergency Communications", "36,285,908"],
      ["Bureau of Fire & Police Disability & Retirement", "259,086,943"],
    ]);
    expect(total.figures.at(-1)?.text).toBe("411,822,267");
  });

  it("refuses a subtotal its funds do not add up to", () => {
    const bad = FRAME_T2.replace("1,965,490", "1,965,491");
    expect(() =>
      appropriationSchedule([{ page: 101, text: bad }], {
        start: /Expenses\s+Contingency/,
        columns: 5,
      }),
    ).toThrow(/its funds add up to/);
  });

  it("reads one-line rows to the total and refuses a wrong count of figures", () => {
    const text = `
                                       Actuals     Actuals     Revised     Proposed
 External Revenues
 Taxes                              787,409,106  854,704,368  848,392,184  898,477,532
 Miscellaneous Fund Allocations               0            0    1,780,110            2
 Total External Revenues          1,630,111,212 1,709,408,736 1,698,564,478 1,796,955,066
`;
    const rows = flatRows(text, {
      start: /^\s*External Revenues\s*$/,
      end: /^Total External Revenues$/,
      columns: 4,
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Taxes",
      "Miscellaneous Fund Allocations",
      "Total External Revenues",
    ]);
    expect(() =>
      flatRows(text.replace("  1,780,110", ""), {
        start: /^\s*External Revenues\s*$/,
        end: /^Total External Revenues$/,
        columns: 4,
      }),
    ).toThrow(/has 3 figures, expected 4/);
  });
});

describe("Portland's stage alias", () => {
  it("reads the proposed book's Total Appropriation column as proposed, and nothing else", () => {
    expect(ALIASES).toHaveLength(1);
    expect(
      aliasStage("Proposed Budget Appropriation Schedule, FY 2025-26: Total Appropriation"),
    ).toBe("proposed");
    expect(
      aliasStage("Adopted Budget Appropriation Schedule, FY 2025-26: Total Appropriation"),
    ).toBeNull();
    expect(aliasStage("Total Appropriation")).toBeNull();
    expect(
      aliasStage("Proposed Budget Appropriation Schedule, FY 2025-26: Contingency"),
    ).toBeNull();
  });
});
