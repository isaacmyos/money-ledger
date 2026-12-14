// Alaska's readers (pipeline/budgets/ak/readers.ts) on page text as pdftotext -layout prints it: the
// Legislative Finance Division's Detailed Fiscal Summary, a fiscal 2027 enacted page (FISCAL YEAR
// SUMMARY) and a fiscal 2018 Governor's request page (REVENUE, with a row that leaves cells blank).
// No raw files needed.
import { describe, expect, it } from "vitest";
import { YEARS } from "../../pipeline/budgets/ak/02.ts";
import { ALIASES } from "../../pipeline/budgets/ak/aliases.ts";
import { aliasStage, STAGE_ALIASES } from "../../pipeline/budgets/lib/stage-aliases.ts";
import {
  assertHeadings,
  assertYearHeader,
  pageTitle,
  readBlock,
} from "../../pipeline/budgets/ak/readers.ts";

const FY27_ENACTED_PAGE_3 = [
  "                                                                              State of Alaska Detailed Fiscal Summary - FY26 and FY27 (Part 1)",
  "                                                                                                                                       ($ millions)",
  "                                                                                       UGF              DGF            Other     Federal Receipts                                           DGF            Other       Federal Receipts",
  "                                                                                                                    FY26 Final                                                                         FY27 Enacted                                               Change in UGF",
  "                                                                                  Unrestricted     Designated                                                          Unrestricted Designated",
  "                                                                                    General         General         Other State       Federal                            General     General   Other State                Federal",
  "                                                                                    Funds            Funds            Funds           Receipts        All Funds          Funds        Funds      Funds                    Receipts         All Funds              $              %",
  "",
  "74   FISCAL YEAR SUMMARY                                                              6,967.1          1,177.7         1,203.0         7,390.0         16,737.8            6,604.4         1,173.8         1,073.2          6,387.7         15,239.1             (362.7)          -5.2%",
  "75    Agency Operations                                                                 4,977.2            850.6           890.7         4,776.8         11,495.2            4,988.9           866.3           857.9          4,450.1         11,163.2               11.7           0.2%",
  "76    Statewide Items                                                                     719.9            132.1            79.5           204.9          1,136.4              581.6            65.6            81.1             93.6            821.9             (138.4)       -19.2%",
  "77    Permanent Fund Appropriations                                                       685.3             79.5              -               -             764.8              674.1           108.6              -                -             782.7              (11.2)         -1.6%",
  "78    Total Operating                                                                   6,382.4          1,062.2           970.2         4,981.7         13,396.5            6,244.6         1,040.5           939.0          4,543.8         12,767.8             (137.8)         -2.2%",
  "79    Capital                                                                             229.2             65.5           232.6         2,408.4          2,935.6              354.6            86.9           134.0          1,843.9          2,419.4              125.3         54.7%",
  "80    Transfers                                                                           355.5             50.0             0.2              -             405.7                5.3            46.5             0.2               -              51.9             (350.2)       -98.5%",
  "Notes:                                                                                                                                                                                                                                                          September 9, 2026",
].join("\n");

const FY18_GOVERNOR_PAGE_1 = [
  "                                                                          State of Alaska Fiscal Summary--FY17 and FY18 (Part 1)",
  "                                                                                                                      ($ millions)",
  "",
  "                                                                                       FY17 Management Plan                                                                   FY18 Governor                                        Change in UGF",
  "                                                           Unrestricted Designated       Total                                                  Unrestricted Designated      Total",
  "                                                             General     General        General     Other State     Federal                       General     General       General      Other State    Federal",
  "                                                             Funds        Funds         Funds         Funds         Receipts      All Funds       Funds        Funds        Funds          Funds        Receipts      All Funds      $           %",
  "",
  " 1   REVENUE                                                 4,570.1       989.9        5,560.0        770.9        3,545.0        9,875.9        4,195.1       990.1       5,185.3         680.6       3,442.3        9,308.1     (375.0) -8.2%",
  " 2    Unrestricted General Fund Revenue (Fall 2016) (1)        1,446.7         -          1,446.7               -          -          1,446.7       1,624.1             -     1,624.1               -             -      1,624.1",
  " 3    Permanent Fund Protection Act POMV Draw (2)              2,385.8         -          2,385.8               -          -          2,385.8       2,525.7             -     2,525.7               -             -      2,525.7",
  " 4    FY17 ERA Draw for Permanent Fund Dividend (2)              695.7         -            695.7               -          -            695.7            -              -          -                -             -           -",
  " 5    Additional Royalties from Permanent Fund (2)                  -          -               -                -          -               -           54.9             -          -                -             -           -",
  " 6    Transfer from ERA for Amerada Hess Settlement (2)           23.0         -               -                -          -               -           26.0",
  " 7    Motor Fuel Tax Legislation Adjustment (3)                     -          -               -                -          -               -          (35.6)      71.1          35.6            4.6               -         40.2",
  " 8    Carryforward, Repeals, and Adjustments (4)                  19.0         -             19.0               -         3.6            22.7            -          -             -              -                -           -",
  " 9    Designated General Fund Revenue (5)                           -       989.9           989.9               -          -            989.9            -       919.0         919.0             -                -        919.0",
  "",
  "     APPROPRIATIONS",
  "10   TOTAL OPERATING APPROPRIATIONS                          4,276.8       938.9        5,215.7        685.9        2,219.8        8,121.4        4,217.0       945.0       5,162.0         624.8       2,234.4        8,021.2      (59.8) -1.4%",
].join("\n");

const SUMMARY = { first: /^FISCAL YEAR SUMMARY$/, last: /^Transfers$/, columns: 10 };
const REVENUE = { first: /^REVENUE$/, stop: /^\s*APPROPRIATIONS\s*$/, columns: 12 };

describe("Alaska Fiscal Summary readers", () => {
  it("reads the FISCAL YEAR SUMMARY block, both years by fund group", () => {
    const rows = readBlock(FY27_ENACTED_PAGE_3, SUMMARY);
    expect(rows.map((r) => r.label)).toEqual([
      "FISCAL YEAR SUMMARY",
      "Agency Operations",
      "Statewide Items",
      "Permanent Fund Appropriations",
      "Total Operating",
      "Capital",
      "Transfers",
    ]);
    const [total, , , pf, , , transfers] = rows;
    expect(total?.printedLabel).toBe("74 FISCAL YEAR SUMMARY");
    // FY27 Enacted: UGF, DGF, Other, Federal, All Funds.
    expect(total?.values.slice(5)).toEqual([6604.4, 1173.8, 1073.2, 6387.7, 15239.1]);
    expect(total?.values.slice(0, 5)).toEqual([6967.1, 1177.7, 1203.0, 7390.0, 16737.8]);
    expect(pf?.values.slice(5)).toEqual([674.1, 108.6, null, null, 782.7]);
    expect(transfers?.values.slice(5)).toEqual([5.3, 46.5, 0.2, null, 51.9]);
    // The categories (without the Total Operating subtotal) add up to the total, within rounding.
    const all = rows
      .slice(1)
      .filter((r) => r.label !== "Total Operating")
      .reduce((s, r) => s + (r.values[9] ?? 0), 0);
    expect(all).toBeCloseTo(15239.1, 1);
  });

  it("places the figures of a row that leaves cells blank by their columns", () => {
    const rows = readBlock(FY18_GOVERNOR_PAGE_1, REVENUE);
    const hess = rows.find((r) => r.label.startsWith("Transfer from ERA for Amerada Hess"));
    expect(hess?.label).toBe("Transfer from ERA for Amerada Hess Settlement (2)");
    // Prior year UGF 23.0 then dashes; FY18 Governor UGF 26.0; the rest blank.
    expect(hess?.values[0]).toBe(23);
    expect(hess?.values[6]).toBe(26);
    expect(hess?.values.slice(7)).toEqual([null, null, null, null, null]);
    const ugf = rows.slice(1).reduce((s, r) => s + (r.values[6] ?? 0), 0);
    expect(ugf).toBeCloseTo(4195.1, 1);
    expect(rows[0]?.values[11]).toBe(9308.1);
    expect(rows.map((r) => r.label)).not.toContain("APPROPRIATIONS");
  });

  it("refuses a figure printed under another column", () => {
    const shifted = FY27_ENACTED_PAGE_3.replace(
      "75    Agency Operations                                                                 4,977.2",
      // Every figure pushed one column to the right.
      "75    Agency Operations                                                                                 4,977.2",
    );
    expect(() => readBlock(shifted, SUMMARY)).toThrow(/printed under column/);
  });

  it("refuses a block that never reaches its last row", () => {
    const cut = FY27_ENACTED_PAGE_3.split("\n").slice(0, 12).join("\n");
    expect(() => readBlock(cut, SUMMARY)).toThrow(/no row/);
  });

  it("checks the year heading, the fund headings and the page title", () => {
    expect(() => assertYearHeader(FY27_ENACTED_PAGE_3, "FY27 Enacted")).not.toThrow();
    expect(() => assertYearHeader(FY27_ENACTED_PAGE_3, "FY26 Final")).toThrow(/second year/);
    expect(() => assertYearHeader(FY27_ENACTED_PAGE_3, "FY27 Governor")).toThrow(/no column/);
    expect(() => assertYearHeader(FY18_GOVERNOR_PAGE_1, "FY18 Governor")).not.toThrow();
    expect(() =>
      assertHeadings(FY27_ENACTED_PAGE_3, ["Unrestricted", "Designated", "Federal", "All Funds"]),
    ).not.toThrow();
    expect(pageTitle(FY27_ENACTED_PAGE_3)).toBe(
      "State of Alaska Detailed Fiscal Summary - FY26 and FY27 (Part 1)",
    );
  });

  it("records each edition's column as LFD heads it", () => {
    for (const y of YEARS)
      for (const e of y.editions) {
        const yy = String(y.fy).slice(2);
        if (e.stage === "adopted")
          expect(e.heading).toBe(y.fy <= 2020 ? `FY${yy} Budget` : `FY${yy} Enacted`);
        else expect(e.heading).toBe(`FY${yy} Governor`);
      }
    const stages = (fy: number) =>
      YEARS.find((y) => y.fy === fy)?.editions.map((e) => e.stage) ?? [];
    // Fiscal 2018's enacted summary and fiscal 2020's amended Governor's budget are not recorded.
    expect(stages(2018)).toEqual(["proposed"]);
    expect(stages(2019)).toEqual(["proposed", "adopted"]);
    expect(stages(2020)).toEqual(["adopted"]);
  });
});

describe("Alaska's approved alias (ak/aliases.ts)", () => {
  it("is loaded and reads LFD's FY19 and FY20 enacted columns as adopted", () => {
    for (const a of ALIASES) expect(STAGE_ALIASES).toContain(a);
    for (const header of [
      "LFD Fiscal Summary, Legislature Budget: FY19 Budget",
      "LFD Fiscal Summary, Legislature Budget: FY20 Budget, All Funds",
      "LFD Fiscal Summary, Legislature Budget: FY19 Budget, Unrestricted General Funds",
    ])
      expect(aliasStage(header), header).toBe("adopted");
  });

  it("does not match fiscal 2018, later years, the Governor's edition or other columns", () => {
    for (const header of [
      "LFD Fiscal Summary, Legislature Budget: FY18 Budget",
      "LFD Fiscal Summary, Legislature Budget: FY21 Budget",
      "LFD Fiscal Summary, Governor's Request: FY20 Budget",
      "LFD Fiscal Summary, Governor's Request: FY20 Gov Amend (February 13)",
      "LFD Fiscal Summary, Legislature Budget: FY20 Budget, Change in UGF",
      "FY20 Budget",
    ])
      expect(aliasStage(header), header).toBeNull();
  });
});
