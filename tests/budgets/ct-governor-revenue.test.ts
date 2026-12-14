// Connecticut's Governor's General Fund revenue schedule (pipeline/budgets/ct/governor-revenue.ts)
// and the alias that names its net projected revenue column as the proposal's
// (pipeline/budgets/ct/aliases.ts).
import { describe, expect, it } from "vitest";
import { readGovernorRevenue } from "../../pipeline/budgets/ct/governor-revenue.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

// Shaped like the FY 2024 - FY 2025 book, pages A-8 and A-9.
const FIRST = `
                                               GENERAL FUND REVENUES
                                                                 (In Millions)
                                                                                         Projected
                                                                                         Revenue         Proposed            Net
                                                    Actual           Estimated            Current        Revenue          Projected
                                                   Revenue            Revenue              Rates         Changes          Revenue
          Taxes                                    FY 2022            FY 2023             FY 2024         FY 2024          FY 2024
          PIT - Withholding                      $    7,886.2      $     8,309.4       $     8,547.5   $      (179.6)   $     8,367.9
          Sales & Use Tax                             4,818.1            5,057.6             5,265.3             -            5,265.3
          Total Taxes                            $   12,704.3      $     13,367.0      $   13,812.8    $     (179.6)    $   13,633.2
           Less Refunds of Tax                       (1,663.8)           (1,827.4)         (1,889.5)           12.5         (1,877.0)

          Other Sources
          Transfers From/(To) Other Funds                 21.3              266.1 *          (168.6)           26.6           (142.0)

          Total - General Fund Revenues          $   11,061.8      $     11,805.7      $   11,754.7    $     (140.5)    $   11,614.2
          Revenue Cap Deduction                           -                   -              (339.0)            3.3           (335.7)
          Available Net General Fund Revenue     $   11,061.8      $     11,805.7      $   11,415.7    $     (137.2)    $   11,278.5

          * Denotes revenue change impacting fiscal year 2023
                                                                       A-8
`;
const SECOND = `
                                                Explanation of Changes
  Projected
  Revenue        Proposed           Net         Personal Income Tax
   Current        Revenue        Projected      Reduce 5% marginal rate to 4.5% and 3% marginal rate to 2%.
    Rates         Changes        Revenue
   FY 2025        FY 2025         FY 2025       Corporation Tax
$     8,897.0    $ (404.2)     $     8,492.8
      5,395.2           -            5,395.2    child care component to 25% of tax liability.
$   14,292.2     $ (404.2)     $   13,888.0
    (1,981.3)        15.0          (1,966.3)    Refunds of Tax

       (168.6)        37.5            (131.1)   Transfers-Other Funds

$   12,142.3     $ (351.7)     $   11,790.6
      (406.3)         7.4            (398.9)
$   11,736.0     $ (344.3)     $   11,391.7
                                                           A-9
`;

describe("readGovernorRevenue", () => {
  it("pairs the second page's rows with the first page's labels and reads each year's net column", () => {
    const r = readGovernorRevenue(FIRST, SECOND, [2024, 2025]);
    expect(r.rows.map((x) => [x.label, x.net])).toEqual([
      ["PIT - Withholding", [8367.9, 8492.8]],
      ["Sales & Use Tax", [5265.3, 5395.2]],
      ["Total Taxes", [13633.2, 13888.0]],
      ["Less Refunds of Tax", [-1877.0, -1966.3]],
      ["Transfers From/(To) Other Funds", [-142.0, -131.1]],
      ["Total - General Fund Revenues", [11614.2, 11790.6]],
      ["Revenue Cap Deduction", [-335.7, -398.9]],
      ["Available Net General Fund Revenue", [11278.5, 11391.7]],
    ]);
  });

  it("refuses pages whose rows do not pair", () => {
    const short = SECOND.replace("      5,395.2           -            5,395.2", "");
    expect(() => readGovernorRevenue(FIRST, short, [2024, 2025])).toThrow(/8 rows, the second 7/);
  });

  it("refuses a net figure that is not current-rate revenue plus the change", () => {
    const off = FIRST.replace("$     8,367.9", "$     8,377.9");
    expect(() => readGovernorRevenue(off, SECOND, [2024, 2025])).toThrow(/not current plus change/);
  });

  it("refuses a schedule for other years", () => {
    expect(() => readGovernorRevenue(FIRST, SECOND, [2026, 2027])).toThrow(/columns are FY/);
  });
});

describe("Connecticut's net projected revenue alias", () => {
  it("names the Governor's net projected revenue column as proposed", () => {
    expect(
      aliasStage("Governor's Budget, General Fund Revenues: Net Projected Revenue FY 2026"),
    ).toBe("proposed");
  });

  it("does not match the schedule's other columns or another publisher's", () => {
    expect(
      aliasStage(
        "Governor's Budget, General Fund Revenues: Projected Revenue Current Rates FY 2026",
      ),
    ).toBeNull();
    expect(aliasStage("Net Projected Revenue FY 2026")).toBeNull();
    expect(
      aliasStage("Governor's Budget, General Fund Revenues: Estimated Revenue FY 2025"),
    ).toBeNull();
  });
});
