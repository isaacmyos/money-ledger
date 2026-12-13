// Oregon's readers (pipeline/budgets/or/readers.ts) on page text as pdftotext -layout prints it:
// DAS's Statewide Biennial Budget Summary (BDV105), the Governor's Budget's program-area summary,
// single rows of LFO's tables and the Summary of Expenditures' column header; and the revenue alias
// in or/aliases.ts. No raw files needed.
import { describe, expect, it } from "vitest";
import { aliasStage, STAGE_ALIASES } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/or/aliases.ts";
import {
  headsAdoptedColumn,
  readProgramAreaTotals,
  readStatewideSummaryRow,
  rowFigures,
  splitRow,
} from "../../pipeline/budgets/or/readers.ts";

// The 2027-29 Governor's Budget, BDV105 page 3: the header and the total row.
const BDV105 = [
  "BDV105 - Statewide Biennial Budget Summary",
  "                                                       Positions    Full-Time ALL FUNDS General Fund                Lottery        Other Funds       Federal         Nonlimited       Nonlimited",
  "                 Description                                        Equivalent                                      Funds                            Funds          Other Funds        Federal",
  "                                                                      (FTE)                                                                                                             Funds",
  "Modified 2027-29 Current Service Level                     49,945     48,554.37 141,468,627,500 41,290,397,912     1,642,578,543 30,765,517,362 40,179,331,507 23,253,673,520         4,337,128,656",
  "",
  "Total 2027-29 Governor's Budget                            52,063     50,488.02 149,771,340,775 43,152,681,072     1,810,334,464 37,205,478,353 39,951,625,797 23,314,092,433         4,337,128,656",
].join("\n");

const AREA_HEADER = [
  "                                              Fund            2023-25 Actuals       2025-27 Leg          2027-29",
  "                                    2023-25 Actuals         2025-27 Leg         2027-29 Governor's",
  "                                                          Approved Budget             Budget",
].join("\n");

const AREA_PAGE_1 = [
  AREA_HEADER,
  "Education Total",
  "    General Fund                               12,931,725,189         14,570,092,942         16,304,516,139",
  "    Lottery Funds                                 842,492,487           864,673,258            821,246,525",
  "    Other Funds                                 4,680,947,796          5,514,806,538          5,683,517,237",
  "    Federal Funds                               2,539,785,655          2,068,363,336          1,969,187,876",
  "    All Funds                                 $20,994,951,127        $23,017,936,074        $24,778,467,777",
].join("\n");

const AREA_PAGE_2 = [
  AREA_HEADER,
  "PROGRAM AREA: MISCELLANEOUS PROGRAMS",
  "Miscellaneous Programs Total",
  "    General Fund                                                                -             344,569,829                679,500,000",
  "    All Funds                                                                   -            $344,569,829              $679,500,000",
  "",
  "PROGRAM AREA: ALL PROGRAM AREAS",
  "All Agencies",
  "    General Fund                                                33,014,975,758             37,513,112,979            43,152,681,072",
  "    Lottery Funds                                                1,561,055,051              1,790,410,105              1,810,334,464",
  "    Other Funds                                                 48,592,574,034            57,732,136,245             60,519,570,786",
  "    Federal Funds                                               37,542,407,406            43,998,442,843             44,288,754,453",
  "    All Funds                                                $120,711,012,249           $141,034,102,172           $149,771,340,775",
  "",
  "NON-ADD EXPENDITURES ** INCLUDED IN TOTAL EXPENDITURES",
  "    Employment Dept                                                $32,671,255                $44,415,213                $47,865,963",
  "    All Funds                                                   $1,338,127,080            $1,388,597,891             $1,570,180,190",
].join("\n");

// Three more areas, so the reader's minimum of five blocks is met.
const AREA_PAGE_3 = [
  AREA_HEADER,
  ...["Public Safety", "Natural Resources", "Transportation"].flatMap((area) => [
    `${area} Total`,
    "    General Fund                                  1                      2                      3",
    "    All Funds                                    $4                     $5                     $6",
    "",
  ]),
].join("\n");

describe("Oregon Statewide Biennial Budget Summary (BDV105)", () => {
  it("reads every fund column of the total row", () => {
    const row = readStatewideSummaryRow(BDV105, "Total 2027-29 Governor's Budget");
    expect(row.figures["ALL FUNDS"]).toBe(149_771_340_775);
    expect(row.figures["General Fund"]).toBe(43_152_681_072);
    expect(row.figures["Nonlimited Federal Funds"]).toBe(4_337_128_656);
    expect(row.figures["Full-Time Equivalent (FTE)"]).toBe(50_488.02);
    const f = row.figures;
    expect(
      f["General Fund"] +
        f["Lottery Funds"] +
        f["Other Funds"] +
        f["Federal Funds"] +
        f["Nonlimited Other Funds"] +
        f["Nonlimited Federal Funds"],
    ).toBe(f["ALL FUNDS"]);
  });

  it("stops without the report's column header, or on a short row", () => {
    expect(() =>
      readStatewideSummaryRow(
        BDV105.replace("ALL FUNDS", "TOTAL"),
        "Total 2027-29 Governor's Budget",
      ),
    ).toThrow(/no column header/);
    expect(() =>
      readStatewideSummaryRow(
        BDV105.replace(/ 4,337,128,656$/, ""),
        "Total 2027-29 Governor's Budget",
      ),
    ).toThrow(/8 figures, expected 9/);
  });
});

describe("Oregon Governor's Budget program-area summary", () => {
  const pages = [
    { page: 4, text: AREA_PAGE_1 },
    { page: 13, text: AREA_PAGE_3 },
    { page: 21, text: AREA_PAGE_2 },
  ];

  it("reads each area's Governor's Budget column and the All Agencies block, skipping non-add lines", () => {
    const { areas, total } = readProgramAreaTotals(pages, /2027-29 Governor's/, 2);
    expect(areas.map((a) => a.label)).toEqual([
      "Education Total",
      "Public Safety Total",
      "Natural Resources Total",
      "Transportation Total",
      "Miscellaneous Programs Total",
    ]);
    expect(areas[0]).toMatchObject({
      page: 4,
      generalFund: 16_304_516_139,
      allFunds: 24_778_467_777,
    });
    expect(areas[4]).toMatchObject({ page: 21, generalFund: 679_500_000, allFunds: 679_500_000 });
    expect(total).toMatchObject({ label: "All Agencies", allFunds: 149_771_340_775 });
    expect(total.funds).toEqual([
      { label: "General Fund", amount: 43_152_681_072 },
      { label: "Lottery Funds", amount: 1_810_334_464 },
      { label: "Other Funds", amount: 60_519_570_786 },
      { label: "Federal Funds", amount: 44_288_754_453 },
    ]);
    expect(total.funds.reduce((a, f) => a + (f.amount ?? 0), 0)).toBe(total.allFunds);
  });

  it("stops on a page without the Governor's Budget header, or a block that runs off the page", () => {
    expect(() =>
      readProgramAreaTotals(
        [{ page: 4, text: AREA_PAGE_1.replace(/2027-29 Governor's/g, "2027-29 Agency Request") }],
        /2027-29 Governor's/,
        2,
      ),
    ).toThrow(/no column header/);
    expect(() =>
      readProgramAreaTotals(
        [{ page: 4, text: AREA_PAGE_1.replace(/\n.*All Funds.*$/, "") }],
        /2027-29 Governor's/,
        2,
      ),
    ).toThrow(/runs off the page/);
  });
});

describe("Oregon single rows and headers", () => {
  // LFO's LAB table (2025-27 Budget Highlights, page 5) and the Governor's Budget's General Fund Summaries.
  const LAB = [
    "                                      2025-27 Legislatively Adopted Budget",
    "                                                                         General          Lottery     Lottery",
    "May 2025 Forecast Revenues (millions $)                                   Fund         Discretionary Dedicated       TOTAL",
    "  Beginning Balance                                                         1,960.8          122.0         110.4          2,193.2",
    "  Projected Revenues (net of personal kicker)                              35,570.6        1,507.7         384.7         37,463.0",
    "  Projected Reversions                                                        191.0              -             -            191.0",
  ].join("\n");

  it("reads a row's figures, whatever their position", () => {
    const r = rowFigures(LAB, /^Projected Revenues \(net of personal kicker\)$/, 4);
    expect(r.figures).toEqual(["35,570.6", "1,507.7", "384.7", "37,463.0"]);
    expect(() => rowFigures(LAB, /^Projected Re/, 4)).toThrow(/2 rows match/);
    const gf = rowFigures(
      "                                    LESS: EXPENDITURES                                                          (37,428,894,689)",
      /^LESS: EXPENDITURES$/,
      1,
    );
    expect(gf.figures).toEqual(["(37,428,894,689)"]);
    expect(splitRow("    All Funds   -   $344,569,829   $679,500,000").figures).toEqual([
      "-",
      "344,569,829",
      "679,500,000",
    ]);
  });

  it("checks that the Summary of Expenditures' last column is the adopted budget", () => {
    const header = [
      "                                                    2023-25          2025-27            2025-27",
      "                                  2021-23",
      "                                                  Legislatively      Current          Legislatively",
      "                                  Actuals",
      "                                                   Approved        Service Level        Adopted",
      "STATE OF OREGON TOTAL EXPENDITURES",
    ].join("\n");
    expect(headsAdoptedColumn(header, "2025-27")).toBe(true);
    expect(headsAdoptedColumn(header, "2023-25")).toBe(false);
    expect(headsAdoptedColumn(header.replace(/Adopted$/m, "Approved"), "2025-27")).toBe(false);
  });
});

describe("Oregon's LAB revenue alias (for the lead's review)", () => {
  it("reads LFO's May forecast revenue column of the adopted budget's table as adopted", () => {
    expect(ALIASES).toHaveLength(1);
    expect(ALIASES[0]?.stage).toBe("adopted");
    expect(STAGE_ALIASES).toContain(ALIASES[0]);
    for (const header of [
      "2025-27 Legislatively Adopted Budget, May 2025 Forecast Revenues (millions $): General Fund",
      "2023-25 Legislatively Adopted Budget, May 2023 Forecast Revenues (millions): General Fund",
      "2017-19 Legislatively Adopted Budget, May 2017 Forecast Revenues (millions): General Fund",
    ])
      expect(aliasStage(header), header).toBe("adopted");
  });

  it("matches no other column", () => {
    for (const header of [
      "May 2025 Forecast Revenues (millions $)",
      "2025-27 Legislatively Adopted Budget, May 2025 Forecast Revenues (millions $): Lottery Discretionary",
      "2025-27 Legislatively Adopted Budget, March 2025 Forecast Revenues (millions $): General Fund",
      "2025-27 Current Law Forecast",
      "2025-27 Governor's Budget",
      "2023-25 Current Estimates",
    ])
      expect(aliasStage(header), header).toBeNull();
  });
});
