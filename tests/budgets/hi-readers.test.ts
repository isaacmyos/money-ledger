// Hawaii's readers: section 3 of the General Appropriations Act as the Session Laws print it
// (pipeline/budgets/hi/act.ts), with both veto layouts, position ceilings above and after the
// amounts, a wrapped program name and page furniture; and the Budget in Brief's statewide tables
// (pipeline/budgets/hi/bib.ts), including the FB 2021-23 book's names printed one line low.
import { describe, expect, it } from "vitest";
import {
  actFolio,
  readActSection3,
  vetoesOf,
  withoutNoteMark,
} from "../../pipeline/budgets/hi/act.ts";
import { bibValue, readBibBlocks } from "../../pipeline/budgets/hi/bib.ts";

const HEADER = [
  "        ACT 250",
  "",
  "                                P RO G R A M A P P RO P R I AT I O N S",
  "                                                                     APPROPRIATIONS",
  "        \t\t\t\t                                                     FISCAL M      FISCAL M",
  "        ITEM PROG.\t\t       EXPENDING                              YEAR O        YEAR O",
  "        NO.  ID    PROGRAM AGENCY                               2025-2026 F   2026-2027 F",
  "",
];

// Act 250, SLH 2025: the opening of section 3, then items as printed on pages 650, 652 and 669.
const PAGE_1 = [
  "                SECTION 3. APPROPRIATIONS. The following sums, or so much",
  "        thereof as may be sufficient to accomplish the purposes and programs desig-",
  "",
  ...HEADER,
  "        A. ECONOMIC DEVELOPMENT",
  "",
  "              1.   BED100 - STRATEGIC MARKETING AND SUPPORT",
  "                    \t\t                                          10.00 *             10.00 *",
  "                    \t\t                                           1.00 #              1.00 #",
  "                    OPERATING                   BED         3,893,040 A         3,893,040 A",
  "                                                BED         1,823,499 W         1,823,499 W",
  "              2.   BED101 - OFFICE OF INTERNATIONAL AFFAIRS",
  "                    OPERATING                    BED                400,000 A \t\tA",
  "                    INVESTMENT CAPITAL           BED              5,000,000 C \t\tC",
  "             10.    BED117 - HAWAII TOURISM AUTHORITY - REGENERATIVE TOURISM DE-",
  "                   VELOPMENT",
  "                    \t\t                                            3.00 *      3.00 *",
  "                    OPERATING                   BED        1,000,000 B  1,000,000 B",
  "            20.    AGR192 - GENERAL ADMINISTRATION FOR AGRICULTURE",
  "                     \t\t                                        33.00 *      32.00 *",
  "                    OPERATING                   AGR        5,580,886 A  5,556,126 A",
  "                     \t\t\t*                                                    1.00 *",
  "                                                AGR\t\tP                    164,450 P",
  "",
  "        650",
  "",
  "2025SLH_Text.indd 650                            FINAL                                    9/22/2025 8:16:58 AM",
].join("\n");

const PAGE_2 = [
  ...HEADER,
  "                        5.   EDN400 - SCHOOL SUPPORT",
  "                              \t\t                                               849.50 *         849.50 *",
  "                              OPERATING              EDN                  425,299,069 A    423,937,360 A",
  "                              \t\t                                          380,299,069 A1   378,937,360 A1",
  "                                                     EDN                   44,200,920 B     44,200,920 B",
  "            17.    UOH100 - UNIVERSITY OF HAWAII, MANOA",
  "                    OPERATING                     UOH           290,419,091 A    290,618,531 A",
  "                     \t\t                                         289,634,091 A1",
  "                        21.   AGS111 - ARCHIVES - RECORDS MANAGEMENT",
  "                               OPERATING                    AGS              4,383,125 A     6,469,149 A",
  "                                                            AGS                521,304 B       521,304 B",
  "                               \t\t                                                 2.00 #          2.00 #",
  "",
  "                                PART III.   PROGRAM APPROPRIATION PROVISIONS",
  "                SECTION 4. Provided that of the general fund appropriations for debt",
  "        669",
].join("\n");

describe("readActSection3 (Hawaii General Appropriations Act, section 3)", () => {
  const items = readActSection3(
    [
      { page: 3, text: PAGE_1 },
      { page: 22, text: PAGE_2 },
    ],
    "replacement-line",
  );

  it("reads every item, joining a wrapped name", () => {
    expect(items.map((i) => i.program)).toEqual([
      "BED100",
      "BED101",
      "BED117",
      "AGR192",
      "EDN400",
      "UOH100",
      "AGS111",
    ]);
    expect(items[2]?.label).toBe(
      "BED117 - HAWAII TOURISM AUTHORITY - REGENERATIVE TOURISM DEVELOPMENT",
    );
  });

  it("reads amounts with blank columns and the kind carried from the line above", () => {
    const bed100 = items[0];
    expect(bed100?.amounts.map((a) => [a.kind, a.agency, a.mof, a.amount])).toEqual([
      ["OPERATING", "BED", ["A", "A"], [3_893_040, 3_893_040]],
      ["OPERATING", "BED", ["W", "W"], [1_823_499, 1_823_499]],
    ]);
    expect(items[1]?.amounts[1]).toMatchObject({
      kind: "INVESTMENT CAPITAL",
      mof: ["C", "C"],
      amount: [5_000_000, null],
    });
    expect(items[3]?.amounts[1]).toMatchObject({ mof: ["P", "P"], amount: [null, 164_450] });
  });

  it("keeps position ceilings with the item, including a blank first year and a line after the last amount", () => {
    expect(items[3]?.positions.map((p) => [p.mark, p.value])).toEqual([
      ["*", [33, 32]],
      ["*", [null, 1]],
    ]);
    expect(items[6]?.positions.map((p) => [p.mark, p.value])).toEqual([["#", [2, 2]]]);
  });

  it("applies a veto replacement printed under either year's column", () => {
    expect(items[4]?.amounts[0]?.amount).toEqual([380_299_069, 378_937_360]);
    expect(items[5]?.amounts[0]?.amount).toEqual([289_634_091, 290_618_531]);
    expect(
      vetoesOf(items).map((v) => [v.item.program, v.veto.year, v.veto.passed, v.veto.enacted]),
    ).toEqual([
      ["EDN400", 0, 425_299_069, 380_299_069],
      ["EDN400", 1, 423_937_360, 378_937_360],
      ["UOH100", 0, 290_419_091, 289_634_091],
    ]);
  });

  it("reads the 2021 layout, the replacement run into the note mark on the same line", () => {
    const text = [
      "SECTION 3. APPROPRIATIONS. The following sums",
      "       6.       HTH595 - HEALTH RESOURCES ADMINISTRATION",
      "                OPERATING                        HTH           2,580,742 A    2,779,226 A",
      "                                                 HTH           345,000 V 01   345,000 V 01",
      "                                                 HTH          4,821 A    5,001 A",
      "PART III.   PROGRAM APPROPRIATION PROVISIONS",
    ].join("\n");
    const [item] = readActSection3([{ page: 14, text }], "same-line");
    expect(item?.amounts.map((a) => a.amount)).toEqual([
      [2_580_742, 2_779_226],
      [0, 0],
      [4_821, 5_001],
    ]);
    expect(item?.amounts[1]?.vetoes).toEqual([
      { year: 0, passed: 345_000, enacted: 0 },
      { year: 1, passed: 345_000, enacted: 0 },
    ]);
    expect(withoutNoteMark("1,000,0001")).toBe(1_000_000);
    expect(() => withoutNoteMark("5,001")).toThrow();
  });

  it("refuses a veto in the layout the act does not use, and any unknown line", () => {
    expect(() =>
      readActSection3([{ page: 22, text: `SECTION 3. APPROPRIATIONS.\n${PAGE_2}` }], "none"),
    ).toThrow(/replacement line/);
    const odd = PAGE_2.replace("PART III.", "a stray sentence of text.\n  PART III.");
    expect(() =>
      readActSection3(
        [{ page: 22, text: `SECTION 3. APPROPRIATIONS.\n${odd}` }],
        "replacement-line",
      ),
    ).toThrow(/unrecognised line/);
  });

  it("finds the printed page number", () => {
    expect(actFolio(PAGE_1)).toBe("650");
    expect(actFolio(PAGE_2)).toBe("669");
  });
});

describe("readBibBlocks (Hawaii Budget in Brief statewide tables)", () => {
  const head = [
    "                                                        FB 25-27 Operating Budget",
    "                                                Statewide Totals By Department - All Funds",
    "                                           Budget Base*     % of    Budget Base*      % of                    % of                    % of",
    "                                              FY 2026       Total      FY 2027        Total     FY 2026       Total     FY 2027       Total",
  ];
  const START = /FY ?20\d\d\s+Total\s+FY ?20\d\d\s+Total/;

  it("reads perm, temp and dollar lines into blocks, through the total", () => {
    const page = [
      ...head,
      "                                    perm           829.50                    829.50                  834.50                  835.50",
      "                                    temp            12.00                     12.00                   13.00                   13.00",
      "Accounting & General Svcs             $       233,468,847    1.3%       233,468,847    1.3%     464,117,020    2.3%     458,278,613    2.2%",
      "                                    perm              -                         -                       -                       -",
      "                                    temp              -                         -                       -                       -",
      "Commerce & Consumer Affairs        $               -       0.0%              -       0.0%             -       0.0%             -       0.0%",
      "                                  perm            47,863.83                    47,863.83                   48,195.39                  48,271.39",
      "                                  temp             3,518.00                     3,518.00                    3,365.75                   3,355.75",
      "TOTAL REQUIREMENTS                  $        17,883,247,665   100.0%      17,909,186,256    100.0%    20,546,640,464   100.0%    20,459,458,677    100.0%",
      "",
      "*The FYs 26 and 27 Budget Bases reflect FY 25 appropriations",
    ].join("\n");
    const blocks = readBibBlocks(page, { start: START });
    expect(blocks.map((b) => b.label)).toEqual([
      "Accounting & General Svcs",
      "Commerce & Consumer Affairs",
      "TOTAL REQUIREMENTS",
    ]);
    expect(bibValue(blocks[0]?.dollars[4] ?? "")).toBe(464_117_020);
    expect(bibValue(blocks[0]?.perm[3] ?? "")).toBe(835.5);
    expect(bibValue(blocks[1]?.dollars[4] ?? "")).toBeNull();
    expect(bibValue(blocks[2]?.temp[2] ?? "")).toBe(3_365.75);
  });

  it("takes a name printed one line low from the next perm line, and reads to the page's end when the table continues", () => {
    const page = [
      ...head,
      "                                 perm            24.00                     24.00                   28.00                   28.00",
      "                                 temp              -                         -                       -                        -",
      "                                   $       111,426,636    0.7%       111,426,636    0.7%      99,677,897    0.6%      99,677,897    0.6%",
      "Charter Schools                  perm           561.50                    561.50                  561.50                  561.50",
      "                                 temp             1.00                      1.00                    1.00                    1.00",
      "                                   $        42,489,320    0.3%        42,489,320    0.3%      38,943,511    0.3%      38,923,511    0.3%",
      "Public Libraries                 perm            23.00                     23.00                   23.00                   23.00",
      "                                 temp            23.00                     23.00                   23.00                   23.00",
      "Governor                           $         5,021,872    0.0%         5,021,872    0.0%       5,276,872    0.0%       5,276,872    0.0%",
      "",
      "                                                                    - 6 -",
    ].join("\n");
    const blocks = readBibBlocks(page, { start: START, continues: true });
    expect(blocks.map((b) => [b.label, b.dollars[4]])).toEqual([
      ["Charter Schools", "99,677,897"],
      ["Public Libraries", "38,943,511"],
      ["Governor", "5,276,872"],
    ]);
    expect(() => readBibBlocks(page, { start: START })).toThrow(/TOTAL REQUIREMENTS not found/);
  });

  it("refuses a block with a missing perm line or the wrong number of figures", () => {
    const missing = [...head, "Agriculture   $  1  1%  1  1%  1  1%  1  1%"].join("\n");
    expect(() => readBibBlocks(missing, { start: START })).toThrow(/without perm and temp/);
    const short = [
      ...head,
      "                                    perm           829.50                    829.50                  834.50",
    ].join("\n");
    expect(() => readBibBlocks(short, { start: START })).toThrow(/expected 4 figures/);
  });
});
