// Indianapolis-Marion County (pipeline/budgets/in-indianapolis/): the layouts of the Office of Finance
// and Management's tables (group headings and subtotals skipped, notes after FTE figures dropped,
// a table continued from the City page to the County page) and the introduced-budget stage alias.
import { describe, expect, it } from "vitest";
import {
  DEPARTMENT_SPEC,
  FUND_SPEC,
  REVENUE_SPEC,
  positionsSpec,
} from "../../pipeline/budgets/in-indianapolis/1836000.ts";
import { ALIASES } from "../../pipeline/budgets/in-indianapolis/aliases.ts";
import { parseLayoutTable } from "../../pipeline/budgets/lib/layout.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

const rows = (text: string, spec: Parameters<typeof parseLayoutTable>[1]) =>
  parseLayoutTable(text, spec).map((r) => [r.label, r.figures.at(-1)]);

describe("Budget by Department by Service", () => {
  const page = [
    "                                                       2022            2023           2024             2024           2025",
    "                                                      Actual          Actual         Adopted          Revised        Adopted",
    "Public Safety",
    "Indianapolis Metropolitan Police Department           287,522,974     245,552,561     323,854,693     323,854,693     337,836,405",
    "MC MESA                                                22,280,607      24,992,610      27,738,067      27,738,067      29,630,370",
    "                               Public Safety Total    538,912,015     519,523,529     637,022,626     640,587,627     654,813,050",
    "",
    "Executive, Legislative & Administrative",
    "Animal Care Services                                            -               -               -               -       8,138,806",
    "     Executive, Legislative & Administrative Total    334,898,413     317,059,903     111,838,010     147,915,510     119,474,724",
    "Total - All Departments & Agencies                   1,601,097,996   1,656,503,288   1,561,420,993   1,652,378,008   1,650,933,578",
  ].join("\n");

  it("skips group headings and subtotals and stops at the grand total", () => {
    expect(rows(page, DEPARTMENT_SPEC)).toEqual([
      ["Indianapolis Metropolitan Police Department", "337,836,405"],
      ["MC MESA", "29,630,370"],
      ["Animal Care Services", "8,138,806"],
      ["Total - All Departments & Agencies", "1,650,933,578"],
    ]);
  });

  it("reads the older books' slash in the grand total and skips a page number", () => {
    const older = [
      "                                                                         Final          Final         Adopted        Revised        Introduced",
      "MC Election Board                                                          3,713,951      9,406,813      6,610,069      8,699,524       3,736,204",
      "                                                                                                                                                    45",
      "Total - All Departments/Agencies                                         1,147,908,684  1,233,460,376  1,247,388,453  1,331,394,770   1,291,079,849",
    ].join("\n");
    expect(rows(older, DEPARTMENT_SPEC)).toEqual([
      ["MC Election Board", "3,736,204"],
      ["Total - All Departments/Agencies", "1,291,079,849"],
    ]);
  });
});

describe("Statement of Fund Balance", () => {
  it("reads every fund to TOTAL CITY/COUNTY FUNDS, skipping subtotals and the City's total", () => {
    const page = [
      "                                              Balance   Fund Balance Appropriations Net Levy Tax Revenue Revenue                   Transfers        Fund Balance",
      "Consolidated County                          204,866,840    171,313,500     97,708,892     35,541,785   230,720,177 53,656,569 (213,953,693)          179,569,446",
      "             Subtotal General Operating      335,224,673    249,114,035    780,409,805    244,273,061   251,261,423 281,570,433   11,156,529          256,965,676",
      " TOTAL CITY OF INDIANAPOLIS FUNDS            723,269,021    297,915,143   1,151,902,765   280,311,353   330,579,029 558,136,609     (6,736,147)       406,762,982",
      "TOTAL CITY/COUNTY FUNDS                827,695,309    470,920,834    1,650,933,578   474,208,634   463,366,553 713,414,674             -      469,745,621",
    ].join("\n");
    expect(parseLayoutTable(page, FUND_SPEC).map((r) => [r.label, r.figures[2]])).toEqual([
      ["Consolidated County", "97,708,892"],
      ["TOTAL CITY/COUNTY FUNDS", "1,650,933,578"],
    ]);
  });
});

describe("Revenues and Expenses by Function: Sources", () => {
  it("skips the Sources heading printed on its own line in the older books", () => {
    const page = [
      "                                    2017 Actual               2018 Actual     2019 Actual (c)     2020 Adopted 2021 Introduced",
      "Sources (a)",
      "",
      "Taxes                                 $    713,420,843   $    726,791,677 $   767,678,657   $    778,729,748   $    795,966,045",
      "Interfund Transfers                   $         43,557   $     (10,568,901) $  52,319,549   $        344,747   $            -",
      "                                Total $ 1,267,919,745    $ 1,131,163,161 $ 1,246,606,563    $ 1,247,559,895    $ 1,291,193,732",
    ].join("\n");
    expect(rows(page, REVENUE_SPEC)).toEqual([
      ["Taxes", "795,966,045"],
      ["Interfund Transfers", "-"],
      ["Total", "1,291,193,732"],
    ]);
  });
});

describe("Full Time Equivalents (FTE)", () => {
  it("drops the notes after the figures and skips notes, headings and subtotals on their own lines", () => {
    const page = [
      "                                              Adopted    Adopted    Adopted",
      "                                                                City",
      "Office of Finance and Management               80.00      82.00      84.00     2.00         +1 Benefits Specialist; +1 Archive Personnel",
      "                                                                                            +1 Vision Zero Administrator; +2 Semi-Skilled",
      "Public Works                                  801.00     809.00      812.00      3.00",
      "Election Board                                 34.00      34.00      14.00     -20.00       -20 temporary staffing for non-election year",
      "EXECUTIVE TOTAL                               199.00     211.00      212.00     1.00",
      "                Subtotal - City               5,118.3    5,156.8     5,167.8     11.0",
      "                    TOTAL                     8,381.49   8,411.30   8,401.80     -9.50",
    ].join("\n");
    expect(parseLayoutTable(page, positionsSpec(4)).map((r) => [r.label, r.figures[2]])).toEqual([
      ["Office of Finance and Management", "84.00"],
      ["Public Works", "812.00"],
      ["Election Board", "14.00"],
      ["TOTAL", "8,401.80"],
    ]);
  });
});

describe("introduced-budget stage alias", () => {
  it("is declared once and anchored to the Statement of Fund Balance", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.stage).toBe("proposed");
  });

  it("reads the introduced book's appropriation column as the proposal", () => {
    expect(aliasStage("Statement of Fund Balance: 2023 Introduced Appropriations")).toBe(
      "proposed",
    );
  });

  it("does not match the adopted column, a bare header or another table", () => {
    expect(aliasStage("Statement of Fund Balance: 2025 Adopted Appropriations")).toBeNull();
    expect(aliasStage("2023 Introduced Appropriations")).toBeNull();
    expect(aliasStage("Statement of Fund Balance: 2023 Introduced")).toBeNull();
    expect(
      aliasStage("Budget by Department by Service: 2023 Introduced Appropriations"),
    ).toBeNull();
  });
});
