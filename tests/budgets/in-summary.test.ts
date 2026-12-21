// Indiana's reader for the State Budget Agency's Agency Summary (pipeline/budgets/in/summary.ts):
// the column headers stacked over two or three lines, agency blocks over several pages, the
// submitted edition's broken "Funding Total" rows (printed 0 or left out where an agency has one
// fund type above zero), the grand totals, the edition's stage, and refusal of what it cannot
// place.
import { describe, expect, it } from "vitest";
import {
  agencyAllFunds,
  amountAt,
  columnHeaders,
  editionStage,
  plainText,
  readAgencySummary,
} from "../../pipeline/budgets/in/summary.ts";
import {
  millions,
  readSurplusRevenues,
  withoutFootnote,
} from "../../pipeline/budgets/in/surplus.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { itemAt } from "../../shared/must.ts";

const row = (label: string, figures: string[]) =>
  `                General Fund`.replace("General Fund", label).padEnd(56) +
  figures.map((f) => f.padStart(19)).join("");

const PASSED_HEAD = [
  "                                                  Agency Summary",
  "",
  "                                                                Passed             Passed",
  "                                                                Budget             Budget",
  "                                                                FY26               FY27",
  "",
];

const PASSED_1 = [
  ...PASSED_HEAD,
  "00003-House of Representatives",
  row("General Fund", ["25,132,399", "25,132,399"]),
  "",
  "00022-Supreme Court",
  row("General Fund", ["203,398,780", "203,579,356"]),
  row("Dedicated Funds", ["5,544,144", "5,544,144"]),
  row("Federal Funds", ["3,611,216", "3,611,216"]),
  row("Total", ["212,554,140", "212,734,716"]),
].join("\n");

const PASSED_2 = [
  ...PASSED_HEAD,
  "00035-Governor's Council for Developmental Disabilities",
  row("Federal Funds", ["1,371,659", "1,371,659"]),
  "",
  "GRAND TOTALS",
  row("General Fund", ["228,531,179", "228,711,755"]),
  row("Dedicated Funds", ["5,544,144", "5,544,144"]),
  row("Federal Funds", ["4,982,875", "4,982,875"]),
  row("Total", ["239,058,198", "239,238,774"]),
].join("\n");

const SUBMITTED_HEAD = [
  "                                                                              Agency Summary",
  "                                                Recommended           Recommended          Recommended            Submitted       Submitted          Recommended       Recommended",
  "                                                    Actual               Actual            Current Estimate        Budget          Budget              Budget            Budget",
  "                                                    FY23                 FY24                   FY25                FY26            FY27                FY26              FY27",
  "",
];
const seven = (label: string, figures: string[]) => row(label, figures);

const SUBMITTED = [
  ...SUBMITTED_HEAD,
  "       00017-Legislative Council and the Legislative Services Agency",
  seven("General Fund", [
    "22,813,062",
    "26,495,899",
    "29,621,081",
    "30,054,106",
    "31,655,372",
    "28,354,106",
    "29,955,372",
  ]),
  seven("Dedicated Funds", ["2,271,732", "776,665", "0", "0", "0", "0", "0"]),
  seven("Funding Total", ["25,084,794", "27,272,564", "0", "0", "0", "0", "0"]),
  "",
  "       00067-Office of Technology",
  seven("General Fund", [
    "0",
    "0",
    "7,100,000",
    "7,100,000",
    "7,100,000",
    "7,100,000",
    "7,100,000",
  ]),
  seven("Federal Funds", ["7,289,118", "2,113,694", "0", "0", "0", "0", "0"]),
  "",
  "       00070-State Personnel Department",
  seven("General Fund", [
    "2,854,396",
    "3,169,353",
    "3,253,574",
    "4,516,953",
    "4,519,613",
    "4,516,953",
    "4,519,613",
  ]),
  seven("Dedicated Funds", [
    "-17,284",
    "415,563,532",
    "413,373,363",
    "413,373,362",
    "413,373,362",
    "413,373,362",
    "413,373,362",
  ]),
  seven("Funding Total", [
    "-14,430",
    "418,732,885",
    "416,626,937",
    "417,890,315",
    "417,892,975",
    "417,890,315",
    "417,892,975",
  ]),
  "",
  "01-15-2025 20:07                                                                             Page 1 of 1",
  "       GRAND TOTALS",
  seven("General Fund", ["1", "1", "1", "1", "1", "39,971,059", "41,574,985"]),
  seven("Dedicated Funds", ["1", "1", "1", "1", "1", "413,373,362", "413,373,362"]),
  seven("Funding Total", ["2", "2", "2", "2", "2", "453,344,421", "454,948,347"]),
].join("\n");

describe("Indiana Agency Summary reader", () => {
  it("stacks the header lines into one header per column", () => {
    expect(columnHeaders(PASSED_1, 2)).toEqual(["Passed Budget FY26", "Passed Budget FY27"]);
    expect(columnHeaders(SUBMITTED, 7)).toEqual([
      "Recommended Actual FY23",
      "Recommended Actual FY24",
      "Recommended Current Estimate FY25",
      "Submitted Budget FY26",
      "Submitted Budget FY27",
      "Recommended Budget FY26",
      "Recommended Budget FY27",
    ]);
  });

  it("reads agency blocks over pages and the grand totals", () => {
    const pages = [PASSED_1, PASSED_2];
    const s = readAgencySummary((p) => pages[p - 1] ?? "", [1, 2], 2);
    expect(s.agencies.map((a) => [a.code, a.name, a.page])).toEqual([
      ["00003", "House of Representatives", 1],
      ["00022", "Supreme Court", 1],
      ["00035", "Governor's Council for Developmental Disabilities", 2],
    ]);
    const court = s.agencies[1];
    expect(court && agencyAllFunds(court, 0)).toMatchObject({ amount: 212_554_140 });
    expect(court && agencyAllFunds(court, 0).row.label).toBe("Total");
    // An agency with one fund type prints no total row: its one row is its all-funds figure.
    const council = s.agencies[2];
    expect(council && agencyAllFunds(council, 1)).toMatchObject({ amount: 1_371_659 });
    expect(amountAt(s.grand.total, 1)).toBe(239_238_774);
    expect(s.grand.page).toBe(2);
    const all = s.agencies.reduce((acc, a) => acc + agencyAllFunds(a, 1).amount, 0);
    expect(all).toBe(amountAt(s.grand.total, 1));
  });

  it("reads the submitted edition's broken totals as the one nonzero fund row", () => {
    const s = readAgencySummary(() => SUBMITTED, [1, 1], 7);
    const [council, tech, personnel] = s.agencies;
    // "Funding Total" printed 0 beside one nonzero fund row.
    expect(council && agencyAllFunds(council, 5)).toMatchObject({ amount: 28_354_106 });
    expect(council && agencyAllFunds(council, 5).row.label).toBe("General Fund");
    // No "Funding Total" row at all, beside one nonzero fund row.
    expect(tech && agencyAllFunds(tech, 6)).toMatchObject({ amount: 7_100_000 });
    // A printed total that is its rows' sum is used as printed; negative actuals are read.
    expect(personnel && agencyAllFunds(personnel, 5).row.label).toBe("Funding Total");
    expect(personnel && amountAt(itemAt(personnel.funds, 1), 0)).toBe(-17_284);
    const all = s.agencies.reduce((acc, a) => acc + agencyAllFunds(a, 5).amount, 0);
    expect(all).toBe(amountAt(s.grand.total, 5));
  });

  it("refuses an all-funds figure it would have to add up", () => {
    const broken = SUBMITTED.replace(
      seven("Federal Funds", ["7,289,118", "2,113,694", "0", "0", "0", "0", "0"]),
      seven("Federal Funds", ["7,289,118", "2,113,694", "0", "0", "0", "5", "0"]),
    );
    const s = readAgencySummary(() => broken, [1, 1], 7);
    const tech = s.agencies[1];
    expect(() => tech && agencyAllFunds(tech, 5)).toThrow(/no printed all-funds figure/);
    const wrong = SUBMITTED.replace("417,890,315", "417,890,316");
    const w = readAgencySummary(() => wrong, [1, 1], 7);
    expect(() => w.agencies[2] && agencyAllFunds(w.agencies[2], 3)).toThrow(
      /not its fund rows' sum/,
    );
  });

  it("refuses lines it cannot place and rows with the wrong number of figures", () => {
    const stray = PASSED_2.replace("GRAND TOTALS", "GRAND TOTALS\nTransfers   12   13");
    expect(() => readAgencySummary(() => stray, [1, 1], 2)).toThrow(/unexpected line/);
    const short = PASSED_1.replace(
      row("Total", ["212,554,140", "212,734,716"]),
      row("Total", ["212,554,140"]),
    );
    expect(() => readAgencySummary(() => `${short}\n${PASSED_2}`, [1, 1], 2)).toThrow(/expected 2/);
    expect(() => readAgencySummary(() => PASSED_1, [1, 1], 2)).toThrow(/no grand totals/);
  });

  it("reads Unicode hyphens in folios as hyphens", () => {
    expect(plainText("B‐4")).toBe("B-4");
  });

  it("takes the stage from the edition", () => {
    expect(editionStage("As Submitted")).toBe("proposed");
    expect(editionStage("As Passed")).toBe("adopted");
  });
});

// The General Fund Surplus Statement's revenue block (pipeline/budgets/in/surplus.ts) and the
// aliases that read its "Estimated" columns by edition (pipeline/budgets/in/aliases.ts).
const SURPLUS = [
  "                                         Governor's Recommended Budget",
  "                                       GENERAL FUND SURPLUS STATEMENT",
  "                                             (Millions of Dollars)",
  "",
  "                                                           Actual      Estimated     Estimated Estimated",
  "                                                          FY 2024       FY 2025       FY 2026   FY 2027",
  "Beginning Balance                                         2,926.2       2,551.3      2,531.2     2,971.5",
  "",
  "Current Year Revenues",
  "     Forecasted Revenue                                  21,484.6      22,460.5     23,192.4 23,263.8",
  "     Governor's Recommended Tax Cuts and Credits1             -             -         (265.9)  (436.2)",
  "                                        2",
  "     Ongoing Revenue Impacts from Recommended Budget 2        -             -            1.7      1.7",
  "     Ongoing Revenue Impacts from HEA 1001-20252              -             -          390.3    400.9",
  "",
  "Total Current Year Revenues                              21,484.6      22,460.5     23,318.5    23,229.0",
  "      Growth Rate                                            1.5%          4.3%         2.1%       -0.4%",
].join("\n");

describe("Indiana General Fund Surplus Statement", () => {
  it("reads the revenue block's rows and total, column headers stacked", () => {
    const r = readSurplusRevenues(SURPLUS);
    expect(r.columns).toEqual([
      "Actual FY 2024",
      "Estimated FY 2025",
      "Estimated FY 2026",
      "Estimated FY 2027",
    ]);
    expect(r.rows.map((x) => x.label)).toEqual([
      "Forecasted Revenue",
      "Governor's Recommended Tax Cuts and Credits",
      "Ongoing Revenue Impacts from Recommended Budget",
      "Ongoing Revenue Impacts from HEA 1001-2025",
    ]);
    expect(r.rows[1]?.printed).toBe("Governor's Recommended Tax Cuts and Credits1");
    expect(r.rows.map((x) => millions(x.figures[2] as string))).toEqual([
      23_192_400_000, -265_900_000, 1_700_000, 390_300_000,
    ]);
    expect(millions(r.total.figures[3] as string)).toBe(23_229_000_000);
  });

  it("drops footnote marks, and only footnote marks", () => {
    expect(withoutFootnote("Miscellaneous Unforecasted Revenue1")).toBe(
      "Miscellaneous Unforecasted Revenue",
    );
    expect(withoutFootnote("2025 Regular Session Outside Acts3")).toBe(
      "2025 Regular Session Outside Acts",
    );
    expect(withoutFootnote("Ongoing Revenue Impacts from HEA 1001-2023")).toBe(
      "Ongoing Revenue Impacts from HEA 1001-2023",
    );
    expect(withoutFootnote("Surplus Lottery Revenue per IC 4-30-17-3")).toBe(
      "Surplus Lottery Revenue per IC 4-30-17-3",
    );
  });

  it("refuses a row with a missing figure and a block with no total", () => {
    expect(() => readSurplusRevenues(SURPLUS.replace("23,192.4 23,263.8", "23,192.4"))).toThrow(
      /does not end in 4 figures/,
    );
    expect(() => readSurplusRevenues(SURPLUS.replace("Total Current Year", "Total"))).toThrow(
      /does not end in 4 figures|no "Total Current Year Revenues"/,
    );
  });

  it("reads the statement's Estimated columns by the edition named with them", () => {
    expect(
      aliasStage(
        "Governor's budget report, As Submitted: General Fund Surplus Statement, Estimated FY 2026",
      ),
    ).toBe("proposed");
    expect(
      aliasStage(
        "List of Appropriations, As Passed: General Fund Surplus Statement, Estimated FY 2026",
      ),
    ).toBe("adopted");
    // Without the edition, or with another column, the header stays refused.
    expect(aliasStage("General Fund Surplus Statement, Estimated FY 2026")).toBeNull();
    expect(
      aliasStage(
        "List of Appropriations, As Passed: General Fund Surplus Statement, Actual FY 2024",
      ),
    ).toBeNull();
    expect(
      aliasStage("Governor's budget report, As Submitted: Revenue Forecast, Estimated FY 2026"),
    ).toBeNull();
  });
});
