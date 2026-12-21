// Louisiana's readers (pipeline/budgets/la/books.ts): OPB's Appropriations and Requirements tables
// (one page, or two with a subtotal and a folio between), the Comparative Statement's REVENUE
// block in millions, the Revenue Estimating Conference forecast on the statewide General Fund
// page, the House Fiscal Division's tracker, and HB 1's history on the Legislature's bill page.
import { describe, expect, it } from "vitest";
import {
  appropriationRows,
  appropriationTable,
  appropriationTitle,
  billSteps,
  clean,
  comparativeRevenue,
  dollars,
  generalFundRevenue,
  millions,
  scheduleKey,
  supplementalAct,
  trackerHeading,
  trackerRows,
  vetoCount,
} from "../../pipeline/budgets/la/books.ts";
import { recordEntry } from "../../shared/must.ts";

const row = (label: string, ...figures: string[]) =>
  label.padEnd(48) + figures.map((f) => f.padStart(18)).join("");

const ONE_PAGE = [
  "                     State General Fund - Appropriations and Requirements",
  "",
  "                                                         Existing",
  "                                                        Operating                       Appropriated      Percent",
  "                                                   Budget (EOB)       Appropriated      Over/(Under)           of",
  "                                                  as of 12/01/25      FY 2026-2027              EOB       Change",
  row("Executive Department", "308,820,273", "291,164,860", "(17,655,413)", "(5.72)%"),
  row("Public Service Commission", "0", "0", "0"),
  row("Lieutenant Governor", "3,696,182", "2,940,781", "(755,401)", "(20.44%)"),
  row(
    "Total General Operating Appropriations",
    "$312,516,455",
    "$294,105,641",
    "($18,410,814)",
    "(5.89)%",
  ),
  row("Capital Outlay", "0", "7,250,000", "7,250,000", "-"),
  row("Grand Total", "$312,516,455", "$301,355,641", "($11,160,814)", "(3.57)%"),
  "",
  "State Budget [FY 2026-2027]                                                                                    31",
].join("\n");

describe("OPB Appropriations and Requirements", () => {
  it("reads the budget-year column, passes over the subtotal and stops at the Grand Total", () => {
    const { rows, total } = appropriationRows(ONE_PAGE, false);
    expect(rows.map((r) => [r.label, r.year])).toEqual([
      ["Executive Department", 291_164_860],
      ["Public Service Commission", 0],
      ["Lieutenant Governor", 2_940_781],
      ["Capital Outlay", 7_250_000],
    ]);
    expect(total?.year).toBe(301_355_641);
    expect(appropriationTitle(ONE_PAGE)).toBe(
      "State General Fund - Appropriations and Requirements",
    );
  });

  it("builds a table over two pages, leaving out zero rows, with each line citing its page", () => {
    const first = [
      "                                 State General Fund - General Operating Appropriations",
      "Department Name                                          as of 12/01/20   FY 2021-2022 Over/Under EOB     Change",
      row("Executive Department", "$158,328,207", "$166,341,457", "$8,013,250", "5.06"),
      row("State Treasurer", "0", "0", "0", "—"),
      row(
        "Total General Operating Appropriation",
        "$158,328,207",
        "$166,341,457",
        "$8,013,250",
        "5.06",
      ),
      "",
      "                                                                                                               31",
    ].join("\n");
    const second = [
      "                                State General Fund - Other Appropriations",
      "Department Name                                   as of 12/01/20   FY 2021-2022 Over/Under EOB         Change",
      row("Judicial Expense", "154,508,439", "164,008,439", "9,500,000", "6.15"),
      row("Total State Appropriation", "$312,836,646", "$330,349,896", "$17,513,250", "5.60"),
      "32                                                                                  STATE BUDGET FY2021 - 2022",
    ].join("\n");
    const texts: Record<number, string> = { 43: first, 44: second };
    const table = appropriationTable((p) => recordEntry(texts, p), {
      id: "general-fund-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "appropriations-and-requirements",
      precision: 1,
      doc: "state-budget-fy2022",
      columnLabel: "Appropriated FY 2021-2022",
      pages: [
        { page: 43, pageLabel: "printed page 31" },
        { page: 44, pageLabel: "printed page 32" },
      ],
    });
    expect(table.lines.map((l) => [l.original, l.amount, l.receipt.page])).toEqual([
      ["Executive Department", 166_341_457, 43],
      ["Judicial Expense", 164_008_439, 44],
    ]);
    expect(table.total.amount).toBe(330_349_896);
    expect(table.total.receipt.row).toBe("Total State Appropriation");
    expect(table.title).toBe(
      "State General Fund - General Operating Appropriations; State General Fund - Other Appropriations",
    );
  });

  it("refuses a line that is not a row, and a table without its total", () => {
    expect(() => appropriationRows(ONE_PAGE.replace(/^.*Grand Total.*$/m, ""), false)).toThrow(
      /total row/,
    );
    expect(() =>
      appropriationRows(
        ONE_PAGE.replace("Capital Outlay", "a note that is not a row\nCapital Outlay"),
        false,
      ),
    ).toThrow(/not a row/);
  });
});

describe("Comparative Statement", () => {
  const page = (column: string[]) =>
    [
      "                                         Comparative Statement",
      "                                        FISCAL YEARS 2024-2025 THROUGH 2026-2027",
      "                                            (Exclusive of Double Counts) (Dollars in Millions)",
      `                                                                                                ${column[0]}`,
      `                                                                         ACTUAL             AS OF 12/01/2025          ${column[1]}`,
      "                                                                     FY 2024-2025 (1)       FY 2025-2026 (2)         FY 2026-2027 (3)",
      "REVENUE",
      "AVAILABLE GENERAL FUND REVENUE (4)                                             $13,664.3              $12,290.3                 $12,512.6",
      "USE OF BUDGET STABILIZATION FUND                                                    $0.0                   $0.0                      $0.0",
      "FEDERAL FUNDS                                                                  $19,347.6              $24,922.1                 $23,703.1",
      "TOTALFUNDSAVAILABLE                                                           $33,011.9              $37,212.4                 $36,215.7",
      "",
      "EXPENDITURES",
    ].join("\n");

  it("reads the budget year's means of financing in whole dollars, footnote markers dropped", () => {
    const { rows, total } = comparativeRevenue(
      page(["EXISTING", "APPROPRIATED"]),
      "APPROPRIATED",
      "2026-2027",
    );
    expect(rows).toEqual([
      { label: "AVAILABLE GENERAL FUND REVENUE", amount: 12_512_600_000 },
      { label: "USE OF BUDGET STABILIZATION FUND", amount: 0 },
      { label: "FEDERAL FUNDS", amount: 23_703_100_000 },
    ]);
    expect(total).toEqual({ label: "TOTALFUNDSAVAILABLE", amount: 36_215_700_000 });
  });

  it("refuses the wrong column or year", () => {
    const executive = page(["EXISTING                 EXECUTIVE", "BUDGET"]);
    expect(comparativeRevenue(executive, "EXECUTIVE BUDGET", "2026-2027").total.amount).toBe(
      36_215_700_000,
    );
    expect(() => comparativeRevenue(executive, "APPROPRIATED", "2026-2027")).toThrow(/not headed/);
    expect(() => comparativeRevenue(executive, "EXECUTIVE BUDGET", "2025-2026")).toThrow(
      /not for FY/,
    );
  });
});

describe("Statewide State General Fund Revenues and Expenditures", () => {
  it("reads the total and a numeric conference date, even with the figure printed between", () => {
    const text = [
      "REVENUES:",
      "            State General Fund Revenue Forecast Projection ‐ (REC as of",
      "                                                                                                   $12,079,900,000",
      "            5/9/2024) For Fiscal Year 2024‐2025",
      "TOTAL STATE GENERAL FUND REVENUES                                                                 $12,079,900,000",
    ].join("\n");
    expect(generalFundRevenue(text)).toEqual({
      label: "TOTAL STATE GENERAL FUND REVENUES",
      amount: 12_079_900_000,
      conference: "2024-05-09",
      vetoedTransfer: null,
    });
  });

  it("reads a named conference date printed without spaces, ESTIMATED totals and vetoed items", () => {
    const text = [
      "REVENUES:",
      "StateGeneralFundRevenueForecastForFiscalYear2026-2027                       $12,512,600,000",
      "RevenueEstimatingConferenceasofMay8,2026",
      "TOTAL\x03STATE\x03GENERAL\x03FUND\x03REVENUES                                 $12,512,600,000",
      "         TransferofvetoeditemstotheOvercollectionsFund-Act636of2026                       $1,482,000",
    ].join("\n");
    const read = generalFundRevenue(text);
    expect(read.conference).toBe("2026-05-08");
    expect(read.amount).toBe(12_512_600_000);
    expect(read.vetoedTransfer).toEqual({
      label: "TransferofvetoeditemstotheOvercollectionsFund-Act636of2026",
      amount: 1_482_000,
    });
    const estimated = generalFundRevenue(
      "State General Fund Revenue Projection - (REC as of 05/18/2021)   $9,887,500,000\nTOTAL STATE GENERAL FUND REVENUES ESTIMATED     $9,887,500,000",
    );
    expect(estimated.label).toBe("TOTAL STATE GENERAL FUND REVENUES ESTIMATED");
    expect(estimated.conference).toBe("2021-05-18");
  });
});

describe("House Fiscal Division tracker", () => {
  const page = [
    "State Budget -",
    "                                                                                                                     Enacted",
    "Enacted",
    "DEPARTMENT",
    "Preamble                            $          (101,258,777)   $                 -     $        -",
    "Health                              $     3,151,469,546   $   591,156,260",
    "Dept. of Education                  $     4,220,420,040   $   151,626,614",
    "General Appropriations Bill Total   $   7,270,630,809    $   742,782,874",
    "Capital Outlay                      $                -    $            -",
    "STATE BUDGET GRAND TOTAL            $   7,270,630,809    $   742,782,874",
  ].join("\n");

  it("reads the State General Fund column and the grand total", () => {
    expect(trackerHeading(page)).toMatch(/^State Budget - Enacted/);
    const { rows, grandTotal } = trackerRows(page);
    expect(grandTotal).toBe(7_270_630_809);
    expect(rows.map((r) => [r.label, r.generalFund, scheduleKey(r.label)])).toEqual([
      ["Preamble", -101_258_777, "preamble"],
      ["Health", 3_151_469_546, "health"],
      ["Dept. of Education", 4_220_420_040, "education"],
      ["General Appropriations Bill Total", 7_270_630_809, null],
      ["Capital Outlay", 0, "capital-outlay"],
    ]);
  });

  it("puts OPB's and the tracker's names on the same schedule", () => {
    const pairs: [string, string][] = [
      ["Louisiana Department of Health", "Health"],
      ["LSU Health Care Services Division", "LSU-Health Care Services Div"],
      ["Special Schools and Commissions", "Special Schools"],
      ["Higher Education", "Higher Education"],
      ["Department of Culture, Recreation, and Tourism", "Culture Recreation &Tourism"],
      ["Louisiana Works", "LA Workforce Commission"],
      ["Department of Conservation and Energy", "Natural Resources"],
      ["Office of the Attorney General", "Office of the Attorney General"],
      ["Non-Appropriated Requirements", "Non-Appropriated"],
      ["Department of Civil Service", "Civil Service"],
      ["Public Service Commission", "Public Service Commission"],
      ["Department of Children and Family Services", "Children & Family Services"],
    ];
    for (const [opb, hfd] of pairs) expect(scheduleKey(opb)).toBe(scheduleKey(hfd));
    expect(scheduleKey("Grand Total")).toBeNull();
    expect(() => scheduleKey("Department of Something New")).toThrow(/no schedule/);
  });
});

describe("HB 1's history", () => {
  const history =
    "HB1 Action sort history by ascending dates 06/18 H Effective date: 07/01/2026. 06/18 H Signed by the Governor with one or more line-item vetoes. Becomes Act No. 3. 06/01 H Sent to the Governor for executive approval. " +
    "06/08 H 56 Conference Committee Report read, roll called, yeas 95, nays 9. The Conference Committee Report was adopted. House 6/8 Video " +
    "06/08 S 82 Conference Committee Report read; adopted by a vote of 35 yeas and 3 nays. Senate 6/8 Video " +
    "05/26 S 67 Rules suspended. Senate floor amendments read and adopted. Read by title, passed by a vote of 38 yeas and 0 nays, and ordered returned to the House. " +
    "05/21 S 104 Reported without Legislative Bureau amendments. Read by title and passed to third reading and final passage. " +
    "05/21 S 49 Rules suspended. Reported with amendments. Rules suspended. Committee amendments read and adopted. " +
    "04/16 H Read third time by title, roll called on final passage, yeas 104, nays 0. Finally passed. " +
    "04/13 H 53 Reported with amendments (18-0). House 4/13 Video 02/20 H Prefiled. If you experience any technical difficulties navigating this website";

  it("dates each step in the session's year and quotes it as printed", () => {
    const steps = billSteps(history, 2026);
    const got = Object.fromEntries([...steps].map(([k, s]) => [k, [s.date, s.quote]]));
    expect(got).toEqual({
      prefiled: ["2026-02-20", "02/20 H Prefiled."],
      "house-committee": ["2026-04-13", "04/13 H 53 Reported with amendments (18-0)."],
      "house-passage": [
        "2026-04-16",
        "04/16 H Read third time by title, roll called on final passage, yeas 104, nays 0.",
      ],
      "senate-committee": ["2026-05-21", "05/21 S 49 Rules suspended. Reported with amendments."],
      "senate-passage": [
        "2026-05-26",
        "05/26 S 67 Rules suspended. Senate floor amendments read and adopted. Read by title, passed by a vote of 38 yeas and 0 nays",
      ],
      "senate-conference": [
        "2026-06-08",
        "06/08 S 82 Conference Committee Report read; adopted by a vote of 35 yeas and 3 nays.",
      ],
      "house-final": [
        "2026-06-08",
        "06/08 H 56 Conference Committee Report read, roll called, yeas 95, nays 9. The Conference Committee Report was adopted.",
      ],
      signed: [
        "2026-06-18",
        "06/18 H Signed by the Governor with one or more line-item vetoes. Becomes Act No. 3.",
      ],
      effective: ["2026-06-18", "06/18 H Effective date: 07/01/2026."],
    });
    for (const s of steps.values()) expect(history).toContain(s.quote);
  });
});

describe("small readers", () => {
  it("parses figures", () => {
    expect(dollars("($1,234)")).toBe(-1234);
    expect(dollars("$11,843,562,565")).toBe(11_843_562_565);
    expect(millions("$12,512.6")).toBe(12_512_600_000);
    expect(millions("($56.2)")).toBe(-56_200_000);
    expect(() => millions("$12,512")).toThrow();
    expect(clean("FY2025Ǧ2026\x03x")).toBe("FY2025-2026 x");
  });

  it("counts vetoes and names the supplemental act", () => {
    expect(
      vetoCount("Veto No. 1: Delete Lines 1 through 3\nVeto No. 31:     Delete Lines 5 and 6"),
    ).toBe(31);
    expect(() => vetoCount("no vetoes")).toThrow();
    expect(
      supplementalAct(
        " FY 2025 Supplemental Appropriations\nAct 461: Appropriations by Department/Agency",
      ),
    ).toBe("Act 461");
    expect(
      supplementalAct(
        " FY 2024 Supplemental Appropriations\n HB 782: Appropriations by Department/Agency",
      ),
    ).toBe("HB 782");
  });
});
