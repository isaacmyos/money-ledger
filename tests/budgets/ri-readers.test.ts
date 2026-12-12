import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { AGENCY_ALIASES, govColumn, SFO_GOV_READY } from "../../pipeline/budgets/ri/44.ts";
import {
  dropBlankRows,
  editionStage,
  plainDashes,
  printedFolio,
  readSummaryRows,
  SFO_SUBTOTALS,
  summaryTable,
  type SummaryTableSpec,
} from "../../pipeline/budgets/ri/readers.ts";

const ctxOf = (pages: Record<number, string>): PlaceContext => ({
  doc: () => {
    throw new Error("not used");
  },
  pageText: (_doc, page) => {
    const text = pages[page];
    if (text === undefined) throw new Error(`no page ${page}`);
    return text;
  },
  json: () => null,
  htmlText: () => "",
});

// An SFO summary page in the layout of the FY2026 Budget as Enacted's general revenue table:
// function headings, "Total" subtotals, a blank agency row, a heading whose only row is zeros.
const SFO_PAGE = `                                                                       APPENDIX | 537
GENERAL REVENUE EXPENDITURES
                                                                      Change from                     Change from
General Government                FY2024 Actual FY2025 Enacted  FY2025 Final      Enacted  FY2026 Enacted      Enacted
Department of Administration        $219,518,820  $249,311,650  $249,430,541     $118,891  $260,354,879  $11,043,229
Office of Energy Resources               224,687             ‐       275,313      275,313             ‐            ‐
Public Utilities Commission
Total                               $219,743,507  $249,311,650  $249,705,854     $394,204  $260,354,879  $11,043,229

Health and Human Services
Behavioral Healthcare, Developmental
Disabilities and Hospitals           322,751,665   318,778,838   337,311,293   18,532,455   342,304,712   23,525,874
Total                                322,751,665   318,778,838   337,311,293   18,532,455   342,304,712   23,525,874

Transportation
                                             $0            $0            $0           $0            $0           $0

Grand Total                         $542,495,172  $568,090,488  $587,017,147  $18,926,659  $602,659,591  $34,569,103
                                                                                                                 TOC
`;

const spec: SummaryTableSpec = {
  id: "general-revenue-by-agency",
  doc: "sfo",
  pages: [539],
  title: /GENERAL REVENUE EXPENDITURES/,
  start: /^\s*(General Government|Public Safety)\s{2,}\S/,
  end: /^Grand Total$/,
  columns: 6,
  column: 4,
  columnLabel: "FY2026 Enacted",
  changeCheck: { priorEnacted: 1, change: 5 },
  subtotals: SFO_SUBTOTALS,
  measure: "spending",
  scope: "general_fund",
  basisKey: "ri-budget",
  precision: 1,
  aliases: AGENCY_ALIASES,
};

describe("Rhode Island readers", () => {
  it("reads agency rows and the grand total, passing over headings, subtotals and empty rows", () => {
    const table = summaryTable(ctxOf({ 539: SFO_PAGE }), spec);
    expect(table.title).toBe("GENERAL REVENUE EXPENDITURES");
    expect(table.lines.map((l) => [l.name, l.amount])).toEqual([
      ["Department of Administration", 260354879],
      ["Behavioral Healthcare, Developmental Disabilities and Hospitals", 342304712],
    ]);
    expect(table.total.amount).toBe(602659591);
    expect(table.total.receipt).toMatchObject({
      page: 539,
      pageLabel: "printed page 537",
      row: "Grand Total",
    });
  });

  it("refuses a column whose figures are not the budget year less the prior enacted", () => {
    const wrong = SFO_PAGE.replace("$260,354,879  $11,043,229", "$260,354,870  $11,043,229");
    expect(() => readSummaryRows(ctxOf({ 539: wrong }), spec)).toThrow(/not the printed change/);
  });

  it("drops a label printed with no figures before a subtotal, and keeps a wrapped label", () => {
    const text = dropBlankRows(SFO_PAGE, spec.start, [SFO_SUBTOTALS]);
    expect(text).not.toContain("Public Utilities Commission");
    expect(text).toContain("Behavioral Healthcare, Developmental");
  });

  it("reads hyphen-like dashes as dashes", () => {
    expect(plainDashes("Revenue 1.0 ‐ 2.0 ‑")).toBe("Revenue 1.0 - 2.0 -");
  });

  it("takes the stage from the book's edition on its cover", () => {
    expect(
      editionStage(
        "SENATE FISCAL OFFICE REPORT FY2027 BUDGET AS ENACTED 2026-H-7127 B U D G E T AN AL Y S I S",
      ),
    ).toBe("adopted");
    expect(
      editionStage(
        "SENATE FISCAL OFFICE REPORT GOVERNOR’S FY2027 AND FY2026 SUPPLEMENTAL BUDGET B U D G E T AN AL Y S I S",
      ),
    ).toBe("proposed");
    expect(editionStage("House Fiscal Advisory Staff Budget as Enacted Fiscal Year 2025")).toBe(
      "adopted",
    );
    expect(() => editionStage("Capital Budget")).toThrow(/no edition/);
  });

  it("finds the printed page number", () => {
    expect(printedFolio("text\n  930\n")).toBe("printed page 930");
    expect(printedFolio("  APPENDIX | 511\nGENERAL\n")).toBe("printed page 511");
    expect(printedFolio("574 | FY2027 BUDGET AS ENACTED\nPERSONNEL\n")).toBe("printed page 574");
  });

  it("reads the Governor's columns of the Governor's Budget Analysis as proposed (approved alias)", () => {
    for (const table of [
      "ALL FUND EXPENDITURES",
      "ALL FUNDS EXPENDITURES",
      "GENERAL REVENUE EXPENDITURES",
      "PERSONNEL",
      "FTE POSITIONS",
      "GENERAL REVENUE SURPLUS",
      "GENERAL REVENUE BUDGET SURPLUS",
      "GENERAL REVENUE SURPLUS STATEMENT",
    ])
      expect(aliasStage(govColumn(2027, table))).toBe("proposed");
    expect(govColumn(2027, "PERSONNEL")).toBe(
      "Governor's FY2027 and FY2026 Supplemental Budget, PERSONNEL: FY2027 Governor",
    );
    expect(SFO_GOV_READY(2027)).toBe(true);
  });

  it("matches no column of the Budget as Enacted", () => {
    // Every header the Budget as Enacted's summary tables and surplus statements print, as
    // recorded or bare, and the year-mismatched and HFAS forms.
    const enacted = [
      "FY2027 Enacted",
      "FY2026 Enacted",
      "FY2026 Final",
      "FY2026 Revised",
      "FY2025 Actual",
      "FY2027 Budget",
      "FY2023",
      "ALL FUND EXPENDITURES: FY2027 Enacted",
      "PERSONNEL: FY2027 Enacted",
      "GENERAL REVENUE SURPLUS: FY2027 Budget",
      "FY 2027 Governor",
      "FY 2027 Enacted",
      "FY 2027 Recommended",
      "FY2027 Governor",
      "ALL FUND EXPENDITURES: FY2027 Governor",
      "Senate Fiscal Office Report, FY2027 Budget as Enacted, ALL FUND EXPENDITURES: FY2027 Governor",
      "Governor's FY2027 and FY2026 Supplemental Budget, ALL FUND EXPENDITURES: FY2026 Governor",
      "Governor's FY2027 and FY2026 Supplemental Budget, ALL FUND EXPENDITURES: FY2027 Enacted",
    ];
    for (const column of enacted) expect(aliasStage(column)).not.toBe("proposed");
  });
});
