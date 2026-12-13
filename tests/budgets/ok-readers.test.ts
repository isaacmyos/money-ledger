// Oklahoma's reader (pipeline/budgets/ok/rows.ts), on fixtures laid out as pdftotext -layout prints
// the Governor's Executive Budget and the Board of Equalization packets; and Oklahoma's stage
// aliases.
import { describe, expect, it } from "vitest";
import { ALIASES } from "../../pipeline/budgets/ok/aliases.ts";
import { moneyValue, placeColumns, readRows, splitLine } from "../../pipeline/budgets/ok/rows.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

describe("Oklahoma money figures", () => {
  it("reads dollars, parentheses, minus signs and dashes", () => {
    expect(moneyValue("$46,073,033")).toBe(46073033);
    expect(moneyValue("($70,000,000)")).toBe(-70000000);
    expect(moneyValue("$     (110,319,070)")).toBe(-110319070);
    expect(moneyValue("-$475,000")).toBe(-475000);
    expect(moneyValue("$ -")).toBeNull();
    expect(moneyValue("N/A")).toBeNull();
    expect(() => moneyValue("$12.5")).toThrow();
  });

  it("splits a label from its figures and keeps where each figure ends", () => {
    const line = "   OHLAP Fund                    N/A        $70,000,000          N/A      N/A";
    const { label, tokens } = splitLine(line);
    expect(label).toBe("OHLAP Fund");
    expect(tokens.map((t) => t.amount)).toEqual([null, 70000000, null, null]);
    expect(tokens[1]?.end).toBe(line.indexOf("$70,000,000") + "$70,000,000".length);
  });

  it("keeps digits and dashes inside a label", () => {
    const { label, tokens } = splitLine(
      "   Common Ed. Technology Fund (GP – Oil)      $47,000,000      $47,000,000",
    );
    expect(label).toBe("Common Ed. Technology Fund (GP – Oil)");
    expect(tokens).toHaveLength(2);
  });
});

const exec = (label: string, ...cells: string[]) =>
  `   ${label.padEnd(56)}${cells.map((c) => (c === "" ? "".padEnd(22) : `$ ${c.padStart(18)}  `)).join("")}`;

const BOOK_PAGE = [
  "                                                         FY 2027 Proposed",
  "   EDUCATION SUMMARY            FY 2026 Appropriations   Proposed Adjustments",
  "                                                           Appropriation",
  exec("State Department of Education", "3,983,479,266", "23,724,017", "4,007,203,283"),
  exec("State Regents for Higher Education", "1,098,405,926", "", "1,098,405,926"),
  exec("Oklahoma School of Science and Math", "8,078,373", "(902,000)", "7,176,373"),
  exec("Broadband Office", "-", "", "-"),
  exec("TOTAL EDUCATION", "5,089,963,565", "22,822,017", "5,112,785,582"),
  "",
  "   State Department of Education",
  exec("Flexible Benefit Allowance Certified", "", "9,746,561"),
  "",
  "Page 13                    TOC",
].join("\n");

const SKIP = /^(Page \d+\s+TOC|(FY \d{4}|Proposed|Appropriations?|\s)+)$/;

describe("Oklahoma Executive Budget tables", () => {
  const rows = placeColumns(
    readRows([{ page: 20, text: BOOK_PAGE }], {
      start: /^\s*EDUCATION SUMMARY\b/,
      end: /^TOTAL\b/,
      skip: SKIP,
    }),
    3,
    /^TOTAL\b/,
  );

  it("places a row's figures by column, leaving blank cells empty", () => {
    expect(rows.map((r) => r.label)).toEqual([
      "State Department of Education",
      "State Regents for Higher Education",
      "Oklahoma School of Science and Math",
      "Broadband Office",
      "TOTAL EDUCATION",
    ]);
    expect(rows[1]?.cells).toEqual([1098405926, undefined, 1098405926]);
    expect(rows[2]?.cells).toEqual([8078373, -902000, 7176373]);
    expect(rows[3]?.cells).toEqual([null, undefined, null]);
  });

  it("stops at the total row, before the adjustment details below it", () => {
    expect(rows.at(-1)?.cells[2]).toBe(5112785582);
    const sum = rows.slice(0, -1).reduce((acc, r) => acc + (r.cells[2] ?? 0), 0);
    expect(sum).toBe(rows.at(-1)?.cells[2]);
  });

  it("continues a table onto the next page, with that page's own columns", () => {
    const first = [
      "   HEALTH & HUMAN SERVICES SUMMARY",
      exec("Oklahoma Health Care Authority", "1,262,741,642", "", "1,262,741,642"),
      exec("Office of Juvenile Affairs", "101,626,837", "(750,000)", "100,876,837"),
      "Page 10 TOC",
    ].join("\n");
    const second = [
      `   ${"OSU Medical Authority".padEnd(40)}$ ${"77,348,189".padStart(14)}  $ ${"(10,000,000)".padStart(14)}  $ ${"67,348,189".padStart(14)}`,
      `   ${"TOTAL HEALTH & HUMAN SERVICES".padEnd(40)}$ ${"1,441,716,668".padStart(14)}  $ ${"(10,750,000)".padStart(14)}  $ ${"1,430,966,668".padStart(14)}`,
    ].join("\n");
    const read = placeColumns(
      readRows(
        [
          { page: 17, text: first },
          { page: 18, text: second },
        ],
        { start: /^\s*HEALTH & HUMAN SERVICES SUMMARY\b/, end: /^TOTAL\b/, skip: SKIP },
      ),
      3,
      /^TOTAL\b/,
    );
    expect(read.map((r) => [r.page, r.cells[2]])).toEqual([
      [17, 1262741642],
      [17, 100876837],
      [18, 67348189],
      [18, 1430966668],
    ]);
  });

  it("refuses a figure that is in no column", () => {
    const bad = [
      "   EDUCATION SUMMARY",
      exec("State Department of Education", "3,983,479,266", "23,724,017", "4,007,203,283"),
      `   ${"Stray".padEnd(30)}$ 5`,
      exec("TOTAL EDUCATION", "3,983,479,266", "23,724,017", "4,007,203,283"),
    ].join("\n");
    expect(() =>
      placeColumns(
        readRows([{ page: 1, text: bad }], { start: /EDUCATION SUMMARY/, end: /^TOTAL\b/ }),
        3,
        /^TOTAL\b/,
      ),
    ).toThrow(/in no column/);
  });
});

describe("Oklahoma Board of Equalization schedules", () => {
  const money = (s: string) => s.padStart(18);
  const line = (label: string, ...cells: string[]) =>
    `    ${label.padEnd(50)}${cells.map(money).join("")}`;
  const PACKET = [
    "                    FY 2025      FY 2026     FY 2026      FY 2027      FY 2027",
    "   GENERAL REVENUE",
    line("Sales Tax", "$2,296,300,534", "$2,151,559,878", "$2,341,994,131", "$2,386,255,790"),
    `${"".padStart(126)}2`,
    `${"".padStart(126)}$2,386,255,790`,
    line("Use Tax", "$541,472,159", "$567,720,779", "$572,874,928", "$608,971,475", "$608,971,475"),
    line(
      "General Revenue Totals",
      "$2,837,772,693",
      "$2,719,280,657",
      "$2,914,869,059",
      "$2,995,227,265",
      "$2,995,227,265",
    ),
    `    ${"OHLAP Transfer".padEnd(50)}${"".padStart(18)}${["($70,000,000)", "($70,000,000)", "($80,000,000)", "($80,000,000)"].map(money).join("")}`,
    line(
      "Total General Revenue",
      "$2,837,772,693",
      "$2,649,280,657",
      "$2,844,869,059",
      "$2,915,227,265",
      "$2,915,227,265",
    ),
  ].join("\n");

  it("joins a figure pushed onto its own line by a footnote marker to the row above", () => {
    const rows = placeColumns(
      readRows([{ page: 5, text: PACKET }], {
        start: /^\s*GENERAL REVENUE\s*$/,
        end: /^Total General Revenue$/,
      }),
      5,
      /^Total General Revenue$/,
    );
    expect(rows[0]?.label).toBe("Sales Tax");
    expect(rows[0]?.cells).toEqual([2296300534, 2151559878, 2341994131, 2386255790, 2386255790]);
    expect(rows.find((r) => r.label === "OHLAP Transfer")?.cells).toEqual([
      undefined,
      -70000000,
      -70000000,
      -80000000,
      -80000000,
    ]);
  });
});

describe("Oklahoma stage aliases", () => {
  it("are anchored and each names one stage", () => {
    for (const a of ALIASES) {
      expect(a.pattern.source.startsWith("^")).toBe(true);
      expect(a.pattern.source.endsWith("$")).toBe(true);
    }
  });

  it("read the Governor's recommendation columns as proposed", () => {
    for (const header of [
      "FY 2027 Executive Budget: FY 2027 Proposed Appropriation",
      "FY 2024 Executive Budget: FY 2024 Recommended Appropriation",
      "FY 2023 Executive Budget: Proposed FY 2023 Appropriations",
    ])
      expect(aliasStage(header)).toBe("proposed");
  });

  it("do not read the Executive Budget's other columns, or another year's, as proposed", () => {
    for (const header of [
      "FY 2027 Executive Budget: FY 2026 Appropriations",
      "FY 2027 Executive Budget: Proposed Adjustments",
      "FY 2027 Executive Budget: FY 2026 Proposed Appropriation",
      "FY 2027 Proposed Appropriation",
    ])
      expect(aliasStage(header)).toBeNull();
  });

  it("read the December estimate as proposed and the certified June estimate as adopted", () => {
    expect(
      aliasStage(
        "Board of Equalization, December 2025 packet, Schedule 3: PROPOSED COLLECTION FY 2027 ESTIMATE Dec 2025",
      ),
    ).toBe("proposed");
    expect(
      aliasStage(
        "Board of Equalization, December 2021 packet, Schedule 3: PROPOSED FY-2023 ESTIMATE 21-Dec",
      ),
    ).toBe("proposed");
    expect(
      aliasStage("Board of Equalization, June 2026 packet, Schedule 2: FY 2026 ESTIMATE Jun 2025"),
    ).toBe("adopted");
    expect(
      aliasStage("Board of Equalization, June 2023 packet, Schedule 2: FY 2023 ESTIMATE June 2022"),
    ).toBe("adopted");
  });

  it("do not match the packets' other columns", () => {
    for (const header of [
      "Board of Equalization, December 2025 packet, Schedule 3: PROPOSED AUTHORITY FY 2027 95% ESTIMATE Dec 2025",
      "Board of Equalization, June 2026 packet, Schedule 2: PROPOSED FY 2027 ESTIMATE Jun 2026",
      "Board of Equalization, June 2026 packet, Schedule 2: FY 2026 PROJECTED Feb 2026",
      "Board of Equalization, June 2026 packet, Schedule 2: FY 2025 ACTUAL Dec 2025",
      "FY 2027 ESTIMATE Feb 2026",
    ])
      expect(aliasStage(header)).toBeNull();
  });
});
