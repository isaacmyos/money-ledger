// Vermont's readers (pipeline/budgets/vt/): the Department of Finance and Management's AFDETA
// report, the General Fund Summary and the Budget Adjustment worksheet's heading, on fixtures laid
// out as pdftotext -layout prints them; and Vermont's stage alias.
import { describe, expect, it } from "vitest";
import { readAfdeta, readAfdetaRows } from "../../pipeline/budgets/vt/afdeta.ts";
import { ALIASES } from "../../pipeline/budgets/vt/aliases.ts";
import {
  readGeneralFundSources,
  readPresentedDate,
  readWorksheetAct,
} from "../../pipeline/budgets/vt/summary.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

/** One AFDETA line: codes, section, department id, title, label, then right-aligned figures. */
function line(
  key: string,
  section: string,
  dept: string,
  title: string,
  label: string,
  ...figures: string[]
): string {
  const head = `${key.padEnd(6)}${"GG".padEnd(6)}${section.padEnd(14)}${dept.padEnd(13)}${title.padEnd(62)}${label.padEnd(34)}`;
  return head + figures.map((f) => f.padStart(16)).join("");
}

const TOTALS = "TOTALS - ALL APPROPRIATIONS (NOT PART OF BILL)";
const SECTIONS = "TOTALS APPROPRIATIONS SECTIONS (NOT PART OF BILL)";
const block = (key: string, title: string, label: string, ...figures: string[]) =>
  line(key, "", "", title, label, ...figures).replace(/^(.{6})GG/, "$1  ");

/** A recommended edition: one figure column. */
const GOV_REC = [
  "KEY CODE   Summary Keys   Sec. #   Dept. ID   2027 APPROPRIATIONS BILL            2027 Governor's Recommend",
  "                           * * * GENERAL GOVERNMENT * * *",
  line(
    "PS",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "Personal services",
    "2,506,216",
  ),
  line(
    "GR",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "Grants",
    "125,000",
  ),
  line(
    "T1",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "Total",
    "2,631,216",
  ),
  line(
    "",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "Source of funds",
  ),
  line(
    "GF",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "General fund",
    "1,861,224",
  ),
  line(
    "IDT",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "Interdepartmental transfers",
    "769,992",
  ),
  line(
    "T2",
    "B.100",
    "1100010000",
    "Secretary of Administration - Secretary's Office",
    "Total (Fund)",
    "2,631,216",
  ),
  line(
    "PS",
    "B.101",
    "1100090000",
    "Secretary of Administration - Finance",
    "Personal services",
    "1,000,000",
  ),
  line("T1", "B.101", "1100090000", "Secretary of Administration - Finance", "Total", "1,000,000"),
  line("", "B.101", "1100090000", "Secretary of Administration - Finance", "Source of funds"),
  line(
    "IDT",
    "B.101",
    "1100090000",
    "Secretary of Administration - Finance",
    "Interdepartmental transfers",
    "1,000,000",
  ),
  line(
    "T2",
    "B.101",
    "1100090000",
    "Secretary of Administration - Finance",
    "Total (Fund)",
    "1,000,000",
  ),
  line("TT1", "B.145", "", "Total General Government", "Total general government", "3,631,216"),
  line("", "B.145", "", "Total General Government", "Source of funds"),
  line("TGF", "B.145", "", "Total General Government", "General fund", "1,861,224"),
  line("TIDT", "B.145", "", "Total General Government", "Interdepartmental transfers", "1,769,992"),
  line("TT2", "B.145", "", "Total General Government", "Total (Fund)", "3,631,216"),
  block("TTT1", SECTIONS, "Total", "3,631,216"),
  block("", SECTIONS, "Source of funds"),
  block("TTGF", SECTIONS, "General fund", "1,861,224"),
  block("TTIDT", SECTIONS, "Interdepartmental transfers", "1,769,992"),
  block("TTT2", SECTIONS, "Total (Fund)", "3,631,216"),
  // A one-time section of another act, with a title too long for its column.
  line("GR", "B.1100(a)(1)", "1100872701", "AOA-ORE Continue IDEAL Vermont", "Grants", "110,000"),
  line("T1", "B.1100(a)(1)", "1100872701", "AOA-ORE Continue IDEAL Vermont", "Total", "110,000"),
  line("", "B.1100(a)(1)", "1100872701", "AOA-ORE Continue IDEAL Vermont", "Source of funds"),
  line(
    "GF",
    "B.1100(a)(1)",
    "1100872701",
    "AOA-ORE Continue IDEAL Vermont",
    "General fund",
    "110,000",
  ),
  line(
    "T2",
    "B.1100(a)(1)",
    "1100872701",
    "AOA-ORE Continue IDEAL Vermont",
    "Total (Fund)",
    "110,000",
  ),
  block("TTT1", TOTALS, "Total", "3,741,216"),
  block("", TOTALS, "Source of funds"),
  block("TTGF", TOTALS, "General fund", "1,971,224"),
  block("TTIDT", TOTALS, "Interdepartmental transfers", "1,769,992"),
  block("TTT2", TOTALS, "Total (Fund)", "3,741,216"),
  "                                       ***OTHER BILLS***                         -",
  line("T1", "N/A", "1100030000", "Executive Pay Act", "Total", "28,640,077"),
].join("\n");

describe("the AFDETA report", () => {
  it("reads sections, function totals and both TOTALS blocks, and stops before other bills", () => {
    const a = readAfdeta([GOV_REC], 0, "fixture");
    expect(
      a.sections.map((s) => [s.total.section, s.total.title, s.total.cells[0]?.value]),
    ).toEqual([
      ["B.100", "Secretary of Administration - Secretary's Office", 2631216],
      ["B.101", "Secretary of Administration - Finance", 1000000],
      ["B.1100(a)(1)", "AOA-ORE Continue IDEAL Vermont", 110000],
    ]);
    expect(a.baseCount).toBe(2);
    expect(a.functions.map((f) => f.total.title)).toEqual(["Total General Government"]);
    expect(a.baseTotals.total.cells[0]?.value).toBe(3631216);
    expect(a.totals.total.cells[0]?.value).toBe(3741216);
    expect(a.totals.generalFund?.cells[0]?.value).toBe(1971224);
    expect(a.sections[0]?.generalFund?.cells[0]?.printed).toBe("1,861,224");
    expect(a.sections[1]?.generalFund).toBeNull();
    expect(a.totals.sources.map((r) => r.label)).toEqual([
      "General fund",
      "Interdepartmental transfers",
    ]);
  });

  it("refuses a report whose sections do not add up to its TOTALS row", () => {
    const broken = GOV_REC.replace(/(TTT1.*?)3,741,216/, "$13,741,217");
    expect(() => readAfdeta([broken], 0, "fixture")).toThrow(/add up to 3741216/);
  });

  it("refuses a section whose sources do not add up to its Total", () => {
    const broken = GOV_REC.replace("769,992", "769,993");
    expect(() => readAfdeta([broken], 0, "fixture")).toThrow(/source lines add up/);
  });

  it("places each figure in its column by where it ends, so a blank cell stays blank", () => {
    // A Budget Adjustment edition: As Passed, the Governor's change, the adjusted total.
    const text = [
      line(
        "PS",
        "B.100",
        "1100010000",
        "Secretary's Office",
        "Personal services",
        "2,000",
        "",
        "2,000",
      ),
      line("GR", "B.100", "1100010000", "Secretary's Office", "Grants", "", "500", "500"),
      line("T1", "B.100", "1100010000", "Secretary's Office", "Total", "2,000", "500", "2,500"),
      line("", "B.100", "1100010000", "Secretary's Office", "Source of funds"),
      line(
        "GF",
        "B.100",
        "1100010000",
        "Secretary's Office",
        "General fund",
        "2,000",
        "500",
        "2,500",
      ),
      line(
        "T2",
        "B.100",
        "1100010000",
        "Secretary's Office",
        "Total (Fund)",
        "2,000",
        "500",
        "2,500",
      ),
    ].join("\n");
    const rows = readAfdetaRows([text], "fixture");
    expect(rows[1]?.cells.map((c) => c?.printed ?? null)).toEqual([null, "500", "500"]);
    expect(rows[0]?.cells.map((c) => c?.printed ?? null)).toEqual(["2,000", null, "2,000"]);
  });

  it("splits a title printed one space before its label at a label printed elsewhere", () => {
    const text = [
      line("T1", "B.225", "2200040000", "Agriculture - Laboratories", "Total", "10"),
      line("GF", "B.225", "2200040000", "Agriculture - Laboratories", "General fund", "4"),
      `${"GF    GG    B.225         2200040000   Agriculture - Laboratories, Agricultural Resource Management and Environm General fund".padEnd(135)}${"6".padStart(16)}`,
    ].join("\n");
    const rows = readAfdetaRows([text], "fixture");
    expect(rows[2]?.label).toBe("General fund");
    expect(rows[2]?.title).toBe(
      "Agriculture - Laboratories, Agricultural Resource Management and Environm",
    );
  });
});

const GF_SUMMARY = `General Fund Summary FY 2024 - FY 2027 ($ millions)
                                                                                                                       Governor's         Governor's
                                                                                                                      Recommended        Recommended
                                                                                Actual              Actual                BAA               Budget
                                                                               FY 2024             FY 2025              FY 2026*           FY 2027*
      Sources
          General Revenue                                                           2,270.51            2,565.25             2,472.80          2,533.50
          Direct Applications                                                         100.15               95.85               108.01            108.17
          Reversions                                                                   64.41              262.41                35.92              9.50
          Revenue Changes                                                                -
          Additional Property Transfer Tax                                             11.96                  10.26              3.07              3.08
          Carried Forward                                                             337.44                 158.34           256.97               0.00
      Total Sources                                                                 2,784.47            3,092.11             2,876.77          2,654.25
`;

describe("the General Fund Summary", () => {
  it("reads the budget year's Sources column and its heading", () => {
    const s = readGeneralFundSources(GF_SUMMARY, 2027);
    expect(s.column).toBe("Governor's Recommended Budget FY 2027*");
    expect(s.revenue).toEqual({ label: "General Revenue", value: 2533.5, printed: "2,533.50" });
    expect(s.sources.map((f) => f.label)).toEqual([
      "General Revenue",
      "Direct Applications",
      "Reversions",
      "Additional Property Transfer Tax",
    ]);
    expect(s.total.printed).toBe("2,654.25");
  });

  it("refuses a page whose last column is another year", () => {
    expect(() => readGeneralFundSources(GF_SUMMARY, 2026)).toThrow(/not FY 2026/);
  });

  it("reads the date the recommendation was presented", () => {
    const notes =
      " (b) Governor's budget recommendations presented to the General Assembly on January 20, 2026.";
    expect(readPresentedDate(notes)).toEqual({
      quote:
        "Governor's budget recommendations presented to the General Assembly on January 20, 2026",
      iso: "2026-01-20",
    });
  });
});

describe("the Budget Adjustment worksheet", () => {
  it("names the act its As Passed row restates", () => {
    const page = `                                     FISCAL YEAR 2026 GOVERNOR'S RECOMMENDED BUDGET ADJUSTMENT - December 16, 2026
                                                                     Special Funds
2025 Act. 27 Sec. # Appropriation Title             General Fund     Transportation Fund
                                     As Passed     2,501,323,661     340,148,358`;
    expect(readWorksheetAct(page)).toMatchObject({ act: "2025 Act. 27", year: 2025, number: 27 });
  });
});

describe("Vermont's stage alias", () => {
  it("is anchored and declared once", () => {
    for (const a of ALIASES) {
      expect(a.pattern.source.startsWith("^")).toBe(true);
      expect(a.pattern.source.endsWith("$")).toBe(true);
    }
  });

  it("reads the Budget Adjustment's As Passed column as adopted", () => {
    expect(
      aliasStage("Fiscal Year 2026 Budget Adjustment AFDETA: Conference Committee As Passed"),
    ).toBe("adopted");
  });

  it("does not match the adjustment's other columns or other books", () => {
    for (const header of [
      "Fiscal Year 2026 Budget Adjustment AFDETA: Governor's BAA Changes",
      "Fiscal Year 2026 Budget Adjustment AFDETA: Total Governor's Recommend BAA 2026",
      "Conference Committee As Passed",
      "2027 Governor's Recommend",
      "Fiscal Year 2026 Budget Adjustment AFDETA: FY2026 Final",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
