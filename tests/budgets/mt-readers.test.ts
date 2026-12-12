// Montana's readers (pipeline/budgets/mt/readers.ts) on page text as pdftotext -layout prints it,
// and its stage aliases (pipeline/budgets/mt/aliases.ts). No raw files needed.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/mt/aliases.ts";
import {
  agencyFigure,
  figureAmount,
  readAgencyTable,
  readBiennialComparison,
  readColumnByPosition,
  readHb2Summary,
  splitRow,
} from "../../pipeline/budgets/mt/readers.ts";

// The 2027 biennium Fiscal Report, Legislative Branch, page A-3 (shortened): the section heading
// repeats the table title above the table itself, which has a "Budget Item" header.
const FR27_LEG = [
  "11040 - Legislative Branch                                                                                       SUMMARY",
  "&nbsp;",
  "Agency Actuals and Budget Comparison",
  "",
  "The following table compares FY 2024 actual expenditures, FY 2024 and FY 2025 appropriations, and the expenditures",
  "adopted for FY 2026 and FY 2027 by type of expenditure and source of funding.",
  "",
  "  Agency Actuals and Budget Comparison",
  "                                           Actuals           Approp.           Approp.         Legislative       Legislative",
  "  Budget Item                            Fiscal 2024       Fiscal 2024       Fiscal 2025       Fiscal 2026       Fiscal 2027",
  "",
  "  Personal Services                           17,208,312        18,540,509        19,841,829        21,375,721       21,003,950",
  "    Total Expenditures                      $24,850,976       $27,661,967       $27,797,093       $31,580,188       $28,318,036",
  "",
  "  General Fund                                22,527,740        25,140,407        25,377,912        28,287,433       25,033,637",
  "  State/Other Special Rev. Funds               2,323,236         2,521,560         2,419,181         3,292,755        3,284,399",
  "",
  "    Total Funds                             $24,850,976       $27,661,967       $27,797,093       $31,580,188       $28,318,036",
  "",
  "    Total Ongoing                           $24,395,795       $26,375,717       $26,691,343       $31,219,761       $28,089,781",
  "    Total OTO                                  $455,181        $1,286,250        $1,105,750          $360,427          $228,255",
  "",
  "LFD Fiscal Report                                             A-3                                                2027 Biennium",
].join("\n");

// The same report's base table for the Board of Public Education: blank cells and "(2.1%)".
const FR27_BPE_BASE = [
  "51010 - Board of Public Education                                                                                 SUMMARY",
  "  Agency Base Budget Comparison",
  "                                              Base Budget             Adopted Budget             Biennium Change from Base",
  "  Budget Item                                   FY 2025         FY 2026           FY 2027        Amount             Percent",
  "  PB                                                     3.00           3.00              3.00           0.00               0.0%",
  "",
  "  General Fund                                       580,585           568,181         568,126        (24,863)            (2.1%)",
  "  State/Other Special Rev. Funds                      11,563                                          (23,126)          (100.0%)",
  "  Total Funds                                        592,148           568,181         568,126        (47,989)            (4.1%)",
  "  Total Ongoing                                      592,148           568,181         568,126        (47,989)            (4.1%)",
  "  Total One-Time-Only                                                                                                      0.0%",
].join("\n");

// The 2027 biennium Fiscal Report, Volume 1, page 20: rows that print only some columns.
const REVENUE_2027 = [
  "                                 General Revenue: HJ 2 Estimate Plus Legislation Impacts",
  "                                                        Actual     Estimated    Estimated    Estimated   Estimated    Estimated",
  "Source of Revenue                                      FY 2024     FY 2025      FY 2026      FY 2027     2025 Bien.   2027 Bien.",
  "Largest Seven Sources",
  "    Individual Income Tax                              2,243.946    2,165.948    2,263.262   2,148.845   $4,409.895   $4,412.107",
  "    Property Tax (See SEPTR Below for FY 2026/2027)       17.222       14.938",
  "    Treasury Cash Account Interest (SSR until 2026)     163.738      138.908      104.283       79.005     302.647      183.288",
  "General Fund OTO and Transfers                                                      68.541     22.665                     91.206",
  "Total General Fund                                    $3,322.371   $3,265.976   $3,498.237 $3,364.876    $6,858.834   $6,863.113",
].join("\n");

const BIENNIAL_2027 = [
  "                                                 Biennial Comparison August 2025",
  "                                                              ($ Millions)",
  "                                                                                                        2023 to 2025   2025 to 2027",
  "                                                           Appropriated Appropriated Appropriated         Biennial       Biennial",
  "                                                          2023 Biennium2025 Biennium 2027 Biennium        Change         Change",
  "Comparables",
  "HB 2",
  " General Fund                                                 $4,541.2       $4,349.1       $5,039.8          (4.2%)         15.9%",
  " State Special Revenue                                         1,831.5        2,936.7        3,627.0           60.3%         23.5%",
  " Federal Special Revenue                                       6,195.1        7,182.8        7,318.3           15.9%          1.9%",
  " Appropriated Proprietary                                         27.3           29.2          472.2            7.0%       1515.5%",
  "Subtotal HB 2                                                 12,595.1       14,497.9       16,457.2           15.1%         13.5%",
].join("\n");

const HB2_SUMMARY = [
  "                                            HB2 All Funds Summary",
  "Row Labels                             26 Actuals          27 Std_Bud_BC 28 Total Proposed 29 Total Proposed",
  "  Board of Public Education                       495,558          586,477           674,667           675,939",
  "    PROGRAM 01",
  "      GENERAL FUND                               495,558         586,477            674,667           675,939",
  "Dept of Administration               72,649,588   73,945,736   82,775,924    81,471,545",
  "  PROGRAM 05",
  "    GENERAL FUND                      1,465,236    1,490,266       (4,401)         (129)",
  "    STATE/OTHER SPECIAL REV. FUNDS    71,184,352   72,455,470   82,780,325    81,471,674",
  "Grand Total                             73,145,146   74,532,213   83,450,591   82,147,484",
].join("\n");

describe("Montana agency tables", () => {
  it("reads the table under its header, not the section heading of the same name", () => {
    const t = readAgencyTable(FR27_LEG, "Agency Actuals and Budget Comparison");
    expect(t.code).toBe("11040");
    expect(t.agency).toBe("Legislative Branch");
    expect(t.groups).toEqual(["Actuals", "Approp.", "Approp.", "Legislative", "Legislative"]);
    expect(t.columns.at(3)).toBe("Fiscal 2026");
    expect(t.folio).toBe("A-3");
    expect(agencyFigure(t, "Total Funds", 3, 5)).toBe("31,580,188");
    expect(agencyFigure(t, "General Fund", 4, 5)).toBe("25,033,637");
    expect(agencyFigure(t, "Federal Spec. Rev. Funds", 3, 5)).toBeNull();
  });

  it("refuses a row whose figure count is not the table's (a blank cell)", () => {
    const t = readAgencyTable(FR27_BPE_BASE, "Agency Base Budget Comparison");
    expect(t.groups).toEqual(["Base Budget", "Adopted Budget", "Biennium Change from Base"]);
    expect(t.columns).toEqual(["FY 2025", "FY 2026", "FY 2027", "Amount", "Percent"]);
    expect(agencyFigure(t, "PB", 1, 5)).toBe("3.00");
    expect(agencyFigure(t, "General Fund", 1, 5)).toBe("568,181");
    expect(() => agencyFigure(t, "State/Other Special Rev. Funds", 1, 5)).toThrow(
      /prints 3 figures/,
    );
  });

  it("parses printed figures", () => {
    expect(figureAmount("$31,580,188")).toBe(31_580_188);
    expect(figureAmount("(24,863)")).toBe(-24_863);
    expect(figureAmount("(2.1%)")).toBe(-2.1);
    expect(figureAmount("-")).toBeNull();
    expect(splitRow("Treasury Cash Account Interest (SSR until 2026)  104.283").label).toBe(
      "Treasury Cash Account Interest (SSR until 2026)",
    );
    expect(splitRow("Subtotal HB 2   12,595.1  14,497.9", 2).label).toBe("Subtotal HB 2");
  });
});

describe("Montana revenue, biennial comparison and the Governor's summary", () => {
  it("reads a revenue column by position, leaving rows without a figure there empty", () => {
    const { group, rows } = readColumnByPosition(REVENUE_2027, {
      title: "General Revenue: HJ 2 Estimate Plus Legislation Impacts",
      headerStart: "Source of Revenue",
      column: "FY 2026",
      end: /^Total General Fund$/,
    });
    expect(group).toBe("Estimated");
    const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.figure]));
    expect(byLabel["Individual Income Tax"]).toBe("2,263.262");
    expect(byLabel["Property Tax (See SEPTR Below for FY 2026/2027)"]).toBeNull();
    expect(byLabel["Treasury Cash Account Interest (SSR until 2026)"]).toBe("104.283");
    expect(byLabel["General Fund OTO and Transfers"]).toBe("68.541");
    expect(byLabel["Total General Fund"]).toBe("3,498.237");
  });

  it("reads one biennium's HB 2 rows by fund", () => {
    const { header, rows } = readBiennialComparison(BIENNIAL_2027, "2027 Biennium");
    expect(header).toBe("Appropriated 2027 Biennium");
    expect(rows.map((r) => [r.label, r.figure])).toEqual([
      ["General Fund", "5,039.8"],
      ["State Special Revenue", "3,627.0"],
      ["Federal Special Revenue", "7,318.3"],
      ["Appropriated Proprietary", "472.2"],
      ["Subtotal HB 2", "16,457.2"],
    ]);
  });

  it("tells agency rows from program and fund rows", () => {
    const s = readHb2Summary([HB2_SUMMARY]);
    expect(s.header).toEqual([
      "26 Actuals",
      "27 Std_Bud_BC",
      "28 Total Proposed",
      "29 Total Proposed",
    ]);
    expect(s.agencies.map((a) => [a.label, a.figures[2], a.funds.length])).toEqual([
      ["Board of Public Education", "674,667", 1],
      ["Dept of Administration", "82,775,924", 2],
    ]);
    expect(s.grandTotal.figures[2]).toBe("83,450,591");
  });
});

describe("Montana stage aliases", () => {
  it("are anchored to the Legislative Fiscal Report edition and name the adopted stage", () => {
    expect(
      ALIASES.every((a) => a.pattern.source.startsWith("^") && a.pattern.source.endsWith("$")),
    ).toBe(true);
    expect(aliasStage("Legislative Fiscal Report, 2025 Biennium: Legislative Fiscal 2024")).toBe(
      "adopted",
    );
    expect(
      aliasStage(
        "Legislative Fiscal Report, 2027 Biennium: General Revenue: HJ 2 Estimate Plus Legislation Impacts: Estimated FY 2026",
      ),
    ).toBe("adopted");
    expect(
      aliasStage(
        "Legislative Fiscal Report, 2025 Biennium: General Fund/School Equalization Revenue: HJ 2 Estimate Plus Legislation Impacts: Estimated FY 2024",
      ),
    ).toBe("adopted");
  });

  it("match no Budget Analysis column, no other column of the report and no bare header", () => {
    for (const header of [
      "LFD Budget Analysis, 2027 Biennium: Request Fiscal 2026",
      "Legislative Fiscal 2026",
      "Legislative Fiscal Report, 2027 Biennium: Approp. Fiscal 2025",
      "Legislative Fiscal Report, 2027 Biennium: Actuals Fiscal 2024",
      "Legislative Fiscal Report, 2027 Biennium: General Revenue: HJ 2 Estimate Plus Legislation Impacts: Actual FY 2024",
      "Estimated FY 2026",
      "28 Total Proposed",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
