// Virginia's readers (pipeline/budgets/va/act.ts), the stage its documents' editions decide
// (editionStage) and its stage alias (pipeline/budgets/va/aliases.ts): each reads what the budget
// bill or act prints, checks it against the printed totals, and refuses what it cannot place.
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { areaName } from "../../pipeline/budgets/va/51.ts";
import {
  cleanLines,
  editionStage,
  money,
  partOneAreas,
  resources,
  totalBlocks,
} from "../../pipeline/budgets/va/act.ts";

const page = (n: number, lines: string[]) => ({ page: n, text: lines.join("\n") });
const row = (label: string, a: string, b: string, indent = 16) =>
  `${" ".repeat(indent)}${label.padEnd(70)}${a.padStart(16)} ${b.padStart(16)}`;
const detail = (label: string, a: string, b: string) =>
  `${" ".repeat(16)}${label.padEnd(44)}${a.padStart(16)} ${b.padStart(16)}`;

const HEADER = [
  "                                                     615",
  "_",
  "",
  "                                                Item Details($)                Appropriations($)",
  "    ITEM 494.                                 First Year    Second Year         First Year  Second Year",
  "                                               FY2027          FY2028            FY2027        FY2028",
  "",
];

describe("money and cleanLines", () => {
  it("reads whole dollars and negatives in parentheses, and refuses broken grouping", () => {
    expect(money("$1,234,567")).toBe(1234567);
    expect(money("($500,000)")).toBe(-500000);
    expect(money("$0")).toBe(0);
    expect(() => money("$102,511,360,89")).toThrow(/not a whole-dollar figure/);
  });

  it("removes the introduced bill's margin line numbers, not item numbers", () => {
    expect(
      cleanLines("    27               TOTAL FOR PART 1: OPERATING EXPENSES   $1   $2", true),
    ).toEqual(["TOTAL FOR PART 1: OPERATING EXPENSES   $1   $2"]);
    expect(cleanLines("     4.        Administrative and Support Services", true)).toEqual([
      "4.        Administrative and Support Services",
    ]);
    expect(cleanLines("     4.        Administrative", false)).toEqual([
      "4.        Administrative",
    ]);
  });
});

describe("totalBlocks and partOneAreas (Part 1 of the act)", () => {
  const legislative = [
    row("TOTAL FOR LEGISLATIVE DEPARTMENT", "$100", "$110"),
    "",
    detail("General Fund Positions", "10.00", "10.00"),
    detail("Position Level", "10.00", "10.00"),
    "",
    detail("Fund Sources: General", "$100", "$110"),
  ];
  const judicial = [
    row("TOTAL FOR JUDICIAL DEPARTMENT", "$50", "$50"),
    detail("Fund Sources: General", "$40", "$40"),
    detail("              Special", "$10", "$10"),
  ];
  // An area whose label wraps, and whose fund sources continue on the next page.
  const education = [
    "                TOTAL FOR OFFICE OF HEALTH AND",
    row("HUMAN RESOURCES", "$1,000", "$1,200"),
    detail("General Fund Positions", "1.50", "1.50"),
    detail("Nongeneral Fund Positions", "2.25", "2.25"),
    detail("Position Level", "3.75", "3.75"),
    detail("Fund Sources: General", "$600", "$700"),
  ];
  const educationContinued = [detail("              Federal Trust", "$400", "$500")];
  const central = [
    row("TOTAL FOR CENTRAL APPROPRIATIONS", "$5", "$0"),
    detail("Fund Sources: General", "$5", "$0"),
    "",
    row("TOTAL FOR EXECUTIVE DEPARTMENT", "$1,005", "$1,200"),
    detail("Fund Sources: General", "$605", "$700"),
    detail("              Federal Trust", "$400", "$500"),
  ];
  // The Part 1 total too long for its column: the last digit wraps to the next line.
  const part = [
    row("TOTAL FOR PART 1: OPERATING EXPENSES", "$1,15", "$1,36"),
    `${" ".repeat(103)}5               0`,
    detail("General Fund Positions", "11.50", "11.50"),
    detail("Nongeneral Fund Positions", "2.25", "2.25"),
    detail("Position Level", "13.75", "13.75"),
    detail("Fund Sources: General", "$745", "$850"),
    detail("              Special", "$10", "$10"),
    detail("              Federal Trust", "$400", "$500"),
  ];
  const pages = [
    page(10, [...HEADER, ...legislative, "", ...judicial, "", ...education]),
    page(11, [...HEADER, ...educationContinued, "", "OFFICE OF FINANCE", ...central, "", ...part]),
  ];

  it("reads each block's figures, positions and fund sources, across a page break", () => {
    const blocks = totalBlocks(pages, false);
    expect(blocks.map((b) => b.label)).toEqual([
      "TOTAL FOR LEGISLATIVE DEPARTMENT",
      "TOTAL FOR JUDICIAL DEPARTMENT",
      "TOTAL FOR OFFICE OF HEALTH AND HUMAN RESOURCES",
      "TOTAL FOR CENTRAL APPROPRIATIONS",
      "TOTAL FOR EXECUTIVE DEPARTMENT",
      "TOTAL FOR PART 1: OPERATING EXPENSES",
    ]);
    const hhr = blocks[2];
    expect(hhr?.values).toEqual([1000, 1200]);
    expect(hhr?.funds.map((f) => [f.label, f.page, f.values])).toEqual([
      ["Fund Sources: General", 10, [600, 700]],
      ["Federal Trust", 11, [400, 500]],
    ]);
    expect(hhr?.positions.map((p) => p.label)).toEqual([
      "General Fund Positions",
      "Nongeneral Fund Positions",
      "Position Level",
    ]);
    const total = blocks.at(-1);
    expect(total?.values).toEqual([1155, 1360]);
    expect(total?.wrapped).toEqual(["$1,15", "$1,36"]);
    const { areas } = partOneAreas(blocks);
    expect(areas.map((a) => a.label)).not.toContain("TOTAL FOR EXECUTIVE DEPARTMENT");
    expect(areas.reduce((acc, a) => acc + a.values[0], 0)).toBe(1155);
  });

  it("refuses fund sources that do not add up to the block's total", () => {
    const bad = [
      page(10, [
        ...HEADER,
        ...legislative.slice(0, -1),
        detail("Fund Sources: General", "$99", "$110"),
      ]),
    ];
    expect(() => totalBlocks(bad, false)).toThrow(/add up to 99, the total is 100/);
  });

  it("refuses positions that do not add up to the position level", () => {
    const bad = [
      page(10, [
        row("TOTAL FOR LEGISLATIVE DEPARTMENT", "$100", "$110"),
        detail("General Fund Positions", "10.00", "10.00"),
        detail("Position Level", "11.00", "10.00"),
        detail("Fund Sources: General", "$100", "$110"),
      ]),
    ];
    expect(() => totalBlocks(bad, false)).toThrow(/position level is 11/);
  });

  it("does not read a block's fund sources from a page that is not the next one", () => {
    const gap = [page(10, [...HEADER, ...education]), page(12, [...HEADER, ...educationContinued])];
    expect(() => totalBlocks(gap, false)).toThrow(/add up to 600, the total is 1000/);
  });

  it("refuses areas that do not add up to the Part 1 total", () => {
    const blocks = totalBlocks(pages, false);
    const changed = blocks.map((b, k) =>
      k === 0 ? { ...b, values: [101, 110] as [number, number] } : b,
    );
    expect(() => partOneAreas(changed)).toThrow(/Part 1 total is 1155/);
  });
});

describe("resources (§ 3 of the act)", () => {
  const s3 = (ngfSecondYearTotal: string) =>
    page(1, [
      "     § 3. The appropriations made in this act from the general fund are based upon the following:",
      "",
      "                                                 First Year          Second Year           Total",
      "          Unreserved Balance, June 30,",
      "          2026                                        $100                  $0             $100",
      "          Additions to Balance                        ($5)                ($5)            ($10)",
      "          Official Revenue Estimates                $1,000              $1,100           $2,100",
      "          Total General Fund Resources",
      "          Available for",
      "          Appropriation                             $1,095              $1,095           $2,190",
      "",
      "     The appropriations made in this act from nongeneral fund revenues are based upon the following:",
      "",
      "                                                 First Year          Second Year           Total",
      "          Official Revenue Estimates                $2,000              $2,100           $4,100",
      "          Bond Proceeds                               $300                $200             $500",
      "          Total Nongeneral Fund",
      "          Revenues Available for",
      `          Appropriation                             $2,300  ${ngfSecondYearTotal.padStart(18)}           $4,600`,
      "",
      "          TOTAL PROJECTED",
      "          REVENUES                                  $3,395              $3,395           $6,790",
      "",
      "     § 4. Nongeneral fund revenues which are not otherwise segregated",
    ]);

  it("reads both tables with wrapped labels, and the total projected revenues", () => {
    const r = resources([s3("$2,300")], false);
    expect(r.general.rows.map((x) => [x.label, x.values])).toEqual([
      ["Unreserved Balance, June 30, 2026", [100, 0]],
      ["Additions to Balance", [-5, -5]],
      ["Official Revenue Estimates", [1000, 1100]],
    ]);
    expect(r.general.total.label).toBe("Total General Fund Resources Available for Appropriation");
    expect(r.general.adds).toEqual([true, true]);
    expect(r.nongeneral.total.values).toEqual([2300, 2300]);
    expect(r.total.values).toEqual([3395, 3395]);
    expect(r.biennialMismatches).toEqual([]);
  });

  it("marks a year whose rows do not add up to the printed total, and a biennium misprint", () => {
    const r = resources([s3("$2,000")], false);
    expect(r.nongeneral.adds).toEqual([true, false]);
    expect(r.biennialMismatches).toHaveLength(1);
    expect(r.biennialMismatches[0]).toMatch(/\$2,300 plus \$2,000 is not the printed \$4,600/);
  });
});

describe("editionStage", () => {
  it("reads the Governor's budget bill as the proposal and the chapter as adopted", () => {
    expect(
      editionStage(
        "THE BUDGET BILL\n COMMUNICATION FROM THE GOVERNOR\nA tentative bill for all appropriations of the Budget submitted by the Governor",
      ),
    ).toBe("proposed");
    expect(
      editionStage(
        "2026 SPECIAL SESSION I\n CHAPTER 1\n Approved June 29, 2026\n An Act for all appropriations of the Budget submitted by the Governor",
      ),
    ).toBe("adopted");
    expect(() => editionStage("HB 30 as passed by the House")).toThrow(/cannot tell/);
  });
});

describe("Virginia's stage alias and names", () => {
  it("reads the introduced bill's appropriations column as proposed, and nothing else", () => {
    expect(
      aliasStage("House Bill 30 as Introduced, 2026 Session: Appropriations($) First Year FY2027"),
    ).toBe("proposed");
    expect(
      aliasStage("House Bill 30 as Introduced, 2018 Session: Appropriations($) Second Year FY2020"),
    ).toBe("proposed");
    expect(
      aliasStage("2026 Special Session I, Chapter 1: Appropriations($) First Year FY2027"),
    ).toBeNull();
    expect(
      aliasStage("House Bill 30 as Introduced, 2026 Session: Item Details($) First Year FY2027"),
    ).toBeNull();
    expect(
      aliasStage("House Bill 30 as Enrolled, 2026 Session: Appropriations($) First Year FY2027"),
    ).toBeNull();
  });

  it("names areas without 'Total for' and joins the introduced bills' variant", () => {
    expect(areaName("TOTAL FOR OFFICE OF EDUCATION")).toEqual({
      name: "Office of Education",
      key: "office-of-education",
    });
    expect(areaName("TOTAL FOR NATURAL AND HISTORIC RESOURCES").key).toBe(
      "office-of-natural-and-historic-resources",
    );
    expect(areaName("Fund Sources: General").name).toBe("General");
    expect(areaName("Higher Education Operating").name).toBe("Higher Education Operating");
  });
});
