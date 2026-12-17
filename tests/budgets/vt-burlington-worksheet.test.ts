// Burlington's General Fund worksheet reader (pipeline/budgets/vt-burlington/worksheet.ts), its stage
// alias (pipeline/budgets/vt-burlington/aliases.ts) and its documents. Page text shortened from the
// fiscal year 2027 Budget Worksheet Report (Munis layout) and the fiscal year 2021 worksheet as
// approved by the Council (the spreadsheet export with row numbers); totals recomputed for the rows
// kept.
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/vt-burlington/aliases.ts";
import { DOCUMENTS, WORKSHEETS } from "../../pipeline/budgets/vt-burlington/documents.ts";
import {
  DEPARTMENT_NAMES,
  readWorksheet,
  wholeDollars,
} from "../../pipeline/budgets/vt-burlington/worksheet.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

const MUNIS_HEADER = [
  "                                                    Budget Worksheet Report",
  "                                                    Budget Year 2027",
  "",
  "                                             2027 Mayors     2026 Amended",
  "Account      Account Description            Recommended             Budget    2025 Actual Amount",
  "",
  "Fund   101 - General Fund",
].join("\n");

const MUNIS_P1 = [
  MUNIS_HEADER,
  "  REVENUE",
  "    Department    00 - Non-Departmental",
  "4000_100     Property Taxes General City     11,348,332.00    11,588,967.00     9,814,354.12",
  "                          Department    00 - Non-Departmental Totals        $82,784,676.00   $79,424,064.00   $75,548,727.75",
  "                          Department    02 - Mayor's Office Totals            $0.00      $69,413.00           $0.00",
  "                          Department    09 - REIB Totals    $40,000.00   $75,639.00    $59,250.00",
  "                                                     REVENUE TOTALS      $82,824,676.00   $79,569,116.00   $75,607,977.75",
].join("\n");

const MUNIS_P2 = [
  " EXPENSE",
  "                          Department    00 - Non-Departmental Totals  $25,702,455.00  $26,564,796.00  $22,897,831.30",
  "        Department       04 - Dept of Finance & Adminstration Totals            $9,057,237.00   $3,440,689.00   $3,399,327.22",
  "                                                     EXPENSE TOTALS      $34,759,692.00   $30,005,485.00   $26,297,158.52",
  "                                 Fund     101 - General Fund Totals",
  "                                                     REVENUE TOTALS      $82,824,676.00   $79,569,116.00   $75,607,977.75",
  "                                                     EXPENSE TOTALS      $34,759,692.00   $30,005,485.00   $26,297,158.52",
].join("\n");

const EXCEL_HEADER = [
  "      2",
  "           City of Burlington, VT                                    Budget Worksheet Report",
  "                                                                                  2021 Mayors",
  "      3   Account Number   Account Description   2018 Actual Amount 2019 Amended Budget   2019 Actual Amount   2020 Adopted Budget    Recommended      FY 21 minus FY 20         %",
].join("\n");

const EXCEL_P1 = [
  EXCEL_HEADER,
  "      6  REVENUES",
  "      87  Department Total: 00 - Non-Departmental  $52,456,105.75  $53,624,749.00  $54,711,339.78  $56,761,912.00  $59,723,992.00  $2,962,080.00  105%",
  "      184  Department Total: 08 - Human Resources  $0.00  $0.00  $0.00  $0.00  $139,000.00  $139,000.00",
  "      848  REVENUES Total  $73,349,527.44  $76,130,519.00  $76,617,959.71  $79,107,476.00  $59,862,992.00  ($1,120,616.00)  99%",
  "      849  EXPENSES",
  "      1566  Department Total: 17 - Police  $16,194,133.08  $17,010,614.00  $16,474,108.22  $17,926,954.00  $17,057,451.00  ($869,503.00)  95%",
  "      2932  EXPENSES Total  $69,871,838.54  $75,981,037.00  $74,077,899.87  $79,008,236.00  $17,057,451.00  ($1,030,376.00)  99%",
  "                                                     Total GF as",
  "7/7/2020 7:48 AM                                Approved by Council              1",
].join("\n");

describe("Burlington worksheet reader", () => {
  it("reads whole dollars and refuses cents", () => {
    expect(wholeDollars("$82,784,676.00", "t")).toBe(82784676);
    expect(wholeDollars("($5,000,000.00)", "t")).toBe(-5000000);
    expect(wholeDollars("$9,488,476.0000", "t")).toBe(9488476);
    expect(() => wholeDollars("$6,226,679.94", "t")).toThrow(/cents/);
  });

  it("reads the Munis layout's department and section totals, page by page", () => {
    const pages = [MUNIS_P1, MUNIS_P2];
    const read = readWorksheet(2, (p) => pages[p - 1] ?? "", {
      doc: "fy2027",
      layout: "munis",
      header:
        /2027 Mayors\s+2026 Amended\s*\n\s*Account\s+Account Description\s+Recommended\s+Budget/,
    });
    expect(read.revenue.departments.map((r) => [r.department, r.figures[0], r.page])).toEqual([
      ["00 - Non-Departmental", "$82,784,676.00", 1],
      ["02 - Mayor's Office", "$0.00", 1],
      ["09 - REIB", "$40,000.00", 1],
    ]);
    expect(read.revenue.total.figures[0]).toBe("$82,824,676.00");
    expect(read.expense.departments.map((r) => r.label)).toEqual([
      "Department 00 - Non-Departmental Totals",
      "Department 04 - Dept of Finance & Adminstration Totals",
    ]);
    expect(read.expense.total).toMatchObject({ page: 2, label: "EXPENSE TOTALS" });
  });

  it("reads the spreadsheet layout and requires the edition mark on every page", () => {
    const spec = {
      doc: "fy2021-approved",
      layout: "excel" as const,
      header: /2021 Mayors\s*\n.*2020 Adopted Budget\s+Recommended\s+FY 21 minus FY 20/,
      editionMark: /Approved by Council/,
    };
    const read = readWorksheet(1, () => EXCEL_P1, spec);
    expect(read.revenue.departments.map((r) => [r.department, r.figures[4]])).toEqual([
      ["00 - Non-Departmental", "$59,723,992.00"],
      ["08 - Human Resources", "$139,000.00"],
    ]);
    expect(read.expense.departments[0]?.figures[4]).toBe("$17,057,451.00");
    expect(read.expense.total.label).toBe("EXPENSES Total");
    const proposal = EXCEL_P1.replace("Approved by Council", "Complete General Fund Budget");
    expect(() => readWorksheet(1, () => proposal, spec)).toThrow(/edition mark/);
  });

  it("refuses a page 1 without the expected budget-year header", () => {
    expect(() =>
      readWorksheet(1, () => EXCEL_P1, {
        doc: "x",
        layout: "excel",
        header: /2022 Mayors/,
      }),
    ).toThrow(/header/);
  });

  it("refuses a department total row printed without figures", () => {
    const broken = MUNIS_P1.replace("$40,000.00   $75,639.00    $59,250.00", "");
    expect(() =>
      readWorksheet(1, () => broken, { doc: "x", layout: "munis", header: /Budget Year/ }),
    ).toThrow(/without figures/);
  });

  it("names departments that need judgment", () => {
    expect(DEPARTMENT_NAMES["Dept of Finance & Adminstration"]).toBe(
      "Department of Finance and Administration",
    );
    expect(DEPARTMENT_NAMES.REIB).toBe("Racial Equity, Inclusion and Belonging");
  });
});

describe("Burlington stage alias and documents", () => {
  it("reads only the Council edition's recorded column as adopted", () => {
    expect(ALIASES).toHaveLength(1);
    expect(aliasStage("Total GF as Approved by Council: 2021 Mayors Recommended")).toBe("adopted");
    expect(aliasStage("2021 Mayors Recommended")).toBeNull();
    expect(aliasStage("Total GF as Approved by Council: 2022 Mayors Recommended")).toBeNull();
    expect(aliasStage("2027 Mayors Recommended")).toBeNull();
  });

  it("titles every worksheet with its edition and lists each document once", () => {
    for (const w of WORKSHEETS) {
      if (w.stage === "proposed") expect(w.title).toMatch(/Mayor's Proposed Budget/);
      else expect(w.title).toMatch(/Approved by Council/);
    }
    const ids = DOCUMENTS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of DOCUMENTS)
      expect(d.url).toMatch(/^https:\/\/www\.burlingtonvt\.gov\/DocumentCenter\/View\/\d+\//);
  });
});
