// Florida's General Appropriations Act reader (pipeline/budgets/fl/gaa.ts): the edition at the top
// of each page names the stage, the act's total block, and the department summary with its
// education recap, checked against its own section totals.
import { describe, expect, it } from "vitest";
import {
  editionOf,
  editionStage,
  readActTotals,
  readAllSections,
  readDepartments,
} from "../../pipeline/budgets/fl/gaa.ts";

const RULE = "_".repeat(110);
const ENROLLED = [
  "                ENROLLED",
  "                HB 5001E, ENGROSSED 1          2026 LEGISLATURE",
  RULE,
];

/** A department row: label with dot leaders, then seven right-aligned figures. */
const dept = (label: string, f: string[]) =>
  `${(" " + label).padEnd(33, ".")}${f.map((x, i) => x.padStart(i === 0 ? 11 : 11)).join("")}`;
const DASHES = " ".repeat(33) + Array(7).fill(" ----------").join("");

const deptPage = (rows: string[]) =>
  [
    ...ENROLLED,
    "",
    "                                         SUMMARY BY SECTION BY DEPARTMENT",
    "                                              (FOR INFORMATION ONLY)",
    "",
    "                                                               CR/HB 5001E 2026",
    "                                                                   ($ IN MILLIONS)",
    "",
    "                                  GENERAL                                      OTHER       ALL",
    "                                  REVENUE    LOTTERY      PECO     TOBACCO     TRUST      FUNDS    POSITIONS",
    DASHES,
    "",
    "OPERATING AND FIXED CAPITAL OUTLAY",
    "__________________________________",
    ...rows,
    "",
    "                                                       550",
  ].join("\n");

const z = (all: string, gr: string, pos: string, lottery = ".0") => [
  gr,
  lottery,
  ".0",
  ".0",
  ".0",
  all,
  pos,
];

const DEPT_ROWS = [
  "SECTION 1 - EDUCATION ENHANCEMENT",
  dept("EDUCATION, DEPT OF", [".0", "10.0", ".0", ".0", ".0", "10.0", ".00"]),
  dept("TOTAL SECTION 1", [".0", "10.0", ".0", ".0", ".0", "10.0", ".00"]),
  "SECTION 2 - EDUCATION (ALL OTHER FUNDS)",
  dept("EDUCATION, DEPT OF", z("20.0", "20.0", "5.00")),
  dept("TOTAL SECTION 2", z("20.0", "20.0", "5.00")),
  "  EDUCATION RECAP",
  dept("EDUCATION/PUBLIC SCHOOLS", z("25.0", "15.0", ".00", "10.0")),
  dept("EDUCATION/OTHER", z("5.0", "5.0", "5.00")),
  dept("TOTAL EDUCATION RECAP", z("30.0", "20.0", "5.00", "10.0")),
  "SECTION 3 - HUMAN SERVICES",
  dept("HEALTH, DEPT OF", z("7.1", "7.1", "1.25")),
  dept("CHILDREN & FAMILIES", z("3.0", "3.0", "2.00")),
  dept("TOTAL SECTION 3", z("10.1", "10.1", "3.25")),
  dept("TOTAL OPERATING AND FCO", z("40.1", "30.1", "8.25", "10.0")),
];

describe("Florida GAA reader", () => {
  it("names the stage from the edition printed at the top of the page", () => {
    expect(editionOf(ENROLLED.join("\n"))).toBe("ENROLLED HB 5001E, ENGROSSED 1 2026 LEGISLATURE");
    expect(editionStage("ENROLLED HB 5001E, ENGROSSED 1 2026 LEGISLATURE")).toBe("adopted");
    expect(
      editionStage("FISCAL YEAR 2026-2027 GOVERNOR’S RECOMMENDED GENERAL APPROPRIATIONS ACT"),
    ).toBe("proposed");
    expect(() => editionStage("HB 5001E, ENGROSSED 1 2026 LEGISLATURE")).toThrow(/neither/);
  });

  it("reads the act's total block and checks General Revenue plus trust funds", () => {
    const page = (all: string) =>
      [
        ...ENROLLED,
        "TOTAL THIS GENERAL APPROPRIATION ACT",
        "      FROM GENERAL REVENUE FUND . . . . . .     52,295,826,336",
        "      FROM TRUST FUNDS   . . . . . . . . . .                      62,165,689,074",
        "        TOTAL POSITIONS . . . . . . . . . .    111,558.61",
        `        TOTAL ALL FUNDS . . . . . . . . . .                     ${all}`,
        "                                     535",
      ].join("\n");
    const t = readActTotals(() => page("114,461,515,410"), 536, "gaa");
    expect(t.figures["TOTAL ALL FUNDS"].amount).toBe(114_461_515_410);
    expect(t.figures["TOTAL POSITIONS"].amount).toBe(111_558.61);
    expect(t.pageLabel).toBe("printed page 535");
    expect(t.figures["FROM TRUST FUNDS"].receipt.column).toBe(
      "ENROLLED HB 5001E, ENGROSSED 1 2026 LEGISLATURE: TOTAL THIS GENERAL APPROPRIATION ACT",
    );
    expect(() => readActTotals(() => page("114,461,515,411"), 536, "gaa")).toThrow(
      /not the act's total/,
    );
  });

  it("takes the education recap in place of the Department of Education's two rows", () => {
    const d = readDepartments(() => deptPage(DEPT_ROWS), [550], "gaa");
    expect(d.lines.map((l) => l.label)).toEqual([
      "EDUCATION/PUBLIC SCHOOLS",
      "EDUCATION/OTHER",
      "HEALTH, DEPT OF",
      "CHILDREN & FAMILIES",
    ]);
    expect(d.total.values["ALL FUNDS"]).toBe(40.1);
    expect(d.lines[0]?.values.LOTTERY).toBe(10);
    expect(d.column("POSITIONS")).toBe(
      "ENROLLED HB 5001E, ENGROSSED 1 2026 LEGISLATURE: CR/HB 5001E 2026 / POSITIONS",
    );
  });

  it("refuses a section whose departments do not add to its total", () => {
    const rows = DEPT_ROWS.map((r) =>
      r.includes("HEALTH, DEPT OF") ? dept("HEALTH, DEPT OF", z("9.1", "7.1", "1.25")) : r,
    );
    expect(() => readDepartments(() => deptPage(rows), [550], "gaa")).toThrow(/section 3/);
  });

  it("reads the category totals of SUMMARY FOR ALL SECTIONS by column position", () => {
    const row = (label: string, gr: string, tf: string, all: string) =>
      `  ${label.padEnd(54)}${gr.padStart(16)}${tf.padStart(21)}${all.padStart(19)}`;
    const page = [
      ...ENROLLED,
      "                                           SUMMARY FOR ALL SECTIONS",
      "                                            (FOR INFORMATION ONLY)",
      "",
      "                                                                         CR/HB 5001E 2026",
      "",
      "                                                          GEN REVENUE          TRUST FUNDS         ALL FUNDS",
      `${" ".repeat(56)}----------------     ----------------   ----------------`,
      row("TOTAL STATE OPERATIONS", "9,000", "1,000", "10,000"),
      row("TOTAL DEBT SERVICE", "", "500", "500"),
      row("TOTAL ALL SECTIONS . . . . .", "9,000", "1,500", "10,500"),
    ].join("\n");
    const a = readAllSections(() => page, [546], "gaa");
    expect(a.categories.map((c) => c.values)).toEqual([
      { "GEN REVENUE": 9000, "TRUST FUNDS": 1000, "ALL FUNDS": 10000 },
      { "TRUST FUNDS": 500, "ALL FUNDS": 500 },
    ]);
    expect(a.total.label).toBe("TOTAL ALL SECTIONS");
  });
});
