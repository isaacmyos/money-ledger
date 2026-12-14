// Jackson, Mississippi's readers (pipeline/budgets/jacksonms/books.ts), documents and stage alias.
// Page text copied from the books and shortened: the FY 2024-25 Proposed Budget's Budget Overview
// (a label holding " - ", a fund with a dash, the unlabeled special revenue subtotal), the FY
// 2021-22 report's percent-change column, and the FY 2020-21 "BUDGET BOOK" template.
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/jacksonms/aliases.ts";
import {
  checkOverview,
  readOverview,
  reportTotals,
  reportValue,
  rowAliases,
} from "../../pipeline/budgets/jacksonms/books.ts";
import { BOOKS, DOCUMENTS, fyLabel } from "../../pipeline/budgets/jacksonms/documents.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

const OVERVIEW = [
  "BUDGET OVERVIEW                                               FY 2024-25",
  "                                        Adopted                    Proposed",
  "                                        Budget                     Budget",
  "FUND                                    2023-24                    2024-25",
  "       OPERATING BUDGET:",
  "General Fund                               $125,989,656        $         137,678,778",
  "   G/F - State Tort Fund                          7,019,466                   7,019,466",
  "   Total General Fund               $       133,009,122        $         144,698,244",
  "Special Revenue Funds:",
  "   Parks                                          7,100,566                   7,179,017",
  "   Zoo                                            1,821,719                   1,763,740",
  "                                                  8,922,285                   8,942,757",
  "",
  "Debit Service Fund                            15,487,872                     22,922,905",
  "Proprietary Funds:",
  "  Enterprise Funds",
  "   Water/Sewer                                55,944,951                     13,209,466",
  "   Madison Sewage Disposal                         125,000                          -",
  "   Total Proprietary Funds                    56,069,951                     13,209,466",
  "         Total Operating Budget              213,489,230       $         189,773,372",
  "             Percent Change                                                      -11.2%",
  "         CAPITAL BUDGET:",
  "Governmental Funds",
  "   Capital Project Funds                      51,109,735                     34,353,381",
  "           Total Capital Budget               51,109,735       $             34,353,381",
  "     TOTAL FINANCIAL BUDGET         $       264,598,965        $         224,126,753",
  "                                                                                          Page 4",
].join("\n");

describe("readOverview", () => {
  const read = readOverview(OVERVIEW);

  it("reads the two year columns and the words printed above them", () => {
    expect(read.years).toEqual(["2023-24", "2024-25"]);
    expect(read.headings).toEqual(["Adopted Budget", "Proposed Budget"]);
  });

  it("keeps a ' - ' inside a label as label text and assigns figures by position", () => {
    const tort = read.rows.find((r) => r.label === "G/F - State Tort Fund");
    expect(tort?.values).toEqual([7019466, 7019466]);
    const madison = read.rows.find((r) => r.label === "Madison Sewage Disposal");
    expect(madison?.values).toEqual([125000, null]);
  });

  it("classifies headings, funds, subtotals and the total", () => {
    const kinds = Object.fromEntries(read.rows.map((r) => [r.label, r.kind]));
    expect(kinds["Special Revenue Funds:"]).toBe("heading");
    expect(kinds["Parks"]).toBe("leaf");
    expect(kinds[""]).toBe("subtotal");
    expect(kinds["Total Operating Budget"]).toBe("subtotal");
    expect(kinds["TOTAL FINANCIAL BUDGET"]).toBe("total");
    expect(read.rows.some((r) => r.label.startsWith("Percent"))).toBe(false);
    const capital = read.rows.filter((r) => r.section === "capital" && r.kind === "leaf");
    expect(capital.map((r) => r.label)).toEqual(["Capital Project Funds"]);
  });

  it("checks every printed subtotal in either column", () => {
    expect(() => checkOverview(read, 0)).not.toThrow();
    expect(() => checkOverview(read, 1)).not.toThrow();
  });

  it("stops when a subtotal does not match its rows", () => {
    const bad = readOverview(OVERVIEW.replace("8,942,757", "8,942,758"));
    expect(() => checkOverview(bad, 1)).toThrow(/special revenue funds subtotal/);
  });
});

describe("reportTotals", () => {
  it('reads a "nycy" TOTAL row, dropping the comment column', () => {
    const page = [
      "      TOTAL GENERAL PROPERTY TAX         -66,807,153.30 -66,570,938.00 -66,570,938.00 -61,808,054.48           .00 -68,521,457.00 ________",
      "001         4111         CURRENT R       -36,537,022.23 -36,482,211.00 -36,482,211.00 -31,833,867.21           .00 -37,544,158.00 ________",
      "                            GRAND TOTAL -252,006,422.65-340,180,711.00-365,119,804.00-208,909,557.53           .00-337,921,621.00 ________",
    ].join("\n");
    const rows = reportTotals(page, 4, "nycy", 6);
    expect(rows.map((r) => r.label)).toEqual(["TOTAL GENERAL PROPERTY TAX", "GRAND TOTAL"]);
    expect(reportValue(rows[0]!, 5)).toBe(-68521457);
    expect(reportValue(rows[1]!, 5)).toBe(-337921621);
  });

  it("drops the FY 2021-22 percent-change column and keeps digits in a label", () => {
    const page =
      "     TOTAL OTHER REVENUES(5400-        -9,616,284.35 -12,386,133.00 -12,469,906.00 -10,127,069.11 -12,386,133.00 -12,288,054.00         -.8%";
    const rows = reportTotals(page, 13, "nycy", 6);
    expect(rows[0]?.label).toBe("TOTAL OTHER REVENUES(5400-");
    expect(reportValue(rows[0]!, 5)).toBe(-12288054);
  });

  it("stops on a TOTAL row with the wrong number of figures", () => {
    expect(() =>
      reportTotals("    TOTAL GENERAL FUND   -1.00 -2.00 ________", 1, "nycy", 6),
    ).toThrow(/has 2 figures, expected 6/);
  });

  it('reads the "bb" template: the label on one line, its figures on the next', () => {
    const page = [
      "    TOTAL OTHER REVENUES(5400-",
      "                                            19,421,930       13,462,685     13,480,079     12,018,059     12,386,133",
      "",
      "                                         GRAND TOTAL",
      "                                               376,808,979     473,991,875    693,685,013    419,532,424   533,914,828",
    ].join("\n");
    const rows = reportTotals(page, 11, "bb", 5);
    expect(rows.map((r) => [r.label, reportValue(r, 4)])).toEqual([
      ["TOTAL OTHER REVENUES(5400-", 12386133],
      ["GRAND TOTAL", 533914828],
    ]);
  });

  it("refuses a figure with cents", () => {
    const rows = reportTotals("    TOTAL X   1.10 2.00 3.00 4.00 5.00 6.25 ________", 1, "nycy", 6);
    expect(() => reportValue(rows[0]!, 5)).toThrow(/prints cents/);
  });
});

describe("rowAliases", () => {
  it('drops the report\'s "TOTAL " prefix unless the place renames the row', () => {
    expect(rowAliases("TOTAL FIRE DEPARTMENT")).toEqual({
      "Total Fire Department": "Fire Department",
    });
    expect(
      rowAliases("TOTAL GENERAL GOVT", { "Total General Govt": "General Government" }),
    ).toEqual({ "Total General Govt": "General Government" });
  });
});

describe("stage alias", () => {
  it("reads the FY 2024-25 proposed report's column, with its projection name, as proposed", () => {
    expect(ALIASES).toHaveLength(1);
    expect(aliasStage("Fiscal Year 2024-2025 Proposed Budget: 2025 ADOPTED")).toBe("proposed");
  });

  it("does not match the bare header or another year's", () => {
    expect(aliasStage("2025 ADOPTED")).toBeNull();
    expect(aliasStage("Fiscal Year 2025-2026 Proposed Budget: 2026 ADOPTED")).toBeNull();
  });
});

describe("documents", () => {
  it("names each book's stage in its title and file", () => {
    expect(DOCUMENTS).toBe(BOOKS);
    for (const b of BOOKS) {
      expect(b.title).toContain(b.stage === "proposed" ? "Proposed" : "Adopted");
      expect(b.file).toBe(`fy${b.fiscalYear}-${b.stage}.pdf`);
      expect(b.url.startsWith("https://jacksonms.gov/wp-content/uploads/")).toBe(true);
    }
    expect(fyLabel(2026)).toBe("FY 2025-26");
  });
});
