// Ohio's reader for the Legislative Service Commission's appropriation spreadsheets
// (pipeline/budgets/oh/spreadsheet.ts): summaries by agency over several pages, the rows it passes
// over (Medicaid's state and federal parts, the report line, the page footer), the General Revenue
// Fund's state share, the cover's edition and the stage it decides, and refusal of what it cannot
// place.
import { describe, expect, it } from "vitest";
import {
  coverEdition,
  editionStage,
  plainText,
  readStateShare,
  readSummary,
  splitAgency,
} from "../../pipeline/budgets/oh/spreadsheet.ts";

/** A printed row: a label and eight figures, as the FY 2026-27 spreadsheets print them. */
const row = (label: string, figures: string[]) =>
  `${label.padEnd(64)}${figures.map((f) => f.padStart(17)).join("")}`;

const HEAD = [
  "FY 2026 - FY 2027 Final Appropriations      General Revenue Fund - Summary      -SGRF-",
  "                                  Estimate      Appropriation     Appropriation     FY 2025 to FY 2026",
  "Agency                    FY 2024      FY 2025      FY 2026      FY 2027     $ Change    % Change    $ Change    % Change",
];
const FOOTER = (n: number) =>
  `Legislative Budget Office of the Legislative Service Commission                    ${n}`;

const PAGE_1 = [
  ...HEAD,
  row("ADJ   Adjutant General's Department", [
    "$13,480,577",
    "$14,984,924",
    "$15,495,803",
    "$16,557,534",
    "$510,879",
    "3.41%",
    "$1,061,731",
    "6.85%",
  ]),
  "",
  row("MCD   Ohio Department of Medicaid", [
    "$100",
    "$200",
    "$300",
    "$400",
    "$100",
    "50.00%",
    "$100",
    "33.33%",
  ]),
  row("           MCD - State", ["$40", "$80", "$120", "$160", "$40", "50.00%", "$40", "33.33%"]),
  row("           MCD - Federal", [
    "$60",
    "$120",
    "$180",
    "$240",
    "$60",
    "50.00%",
    "$60",
    "33.33%",
  ]),
  "",
  FOOTER(1),
].join("\n");

const PAGE_2 = [
  ...HEAD,
  row("SBE   State Board of Education", [
    "$0",
    "$0",
    "$2,000,000",
    "$2,000,000",
    "$2,000,000",
    "N/A",
    "$0",
    "0.00%",
  ]),
  row("TAX   Department of Taxation", [
    "$5",
    "$6",
    "$7",
    "$8",
    "$1",
    "\u20102.38%",
    "$1",
    "14.29%",
  ]),
  "",
  row("General Revenue Fund Total", [
    "$13,480,682",
    "$14,985,130",
    "$17,496,110",
    "$18,558,942",
    "$2,510,980",
    "16.76%",
    "$1,062,832",
    "6.07%",
  ]),
  "",
  row("       GRF - State", [
    "$13,480,622",
    "$14,985,010",
    "$17,495,930",
    "$18,558,702",
    "$2,510,920",
    "16.76%",
    "$1,062,772",
    "6.07%",
  ]),
  row("       GRF - Federal", ["$60", "$120", "$180", "$240", "$60", "50.00%", "$60", "33.33%"]),
  "",
  FOOTER(2),
].join("\n");

const pages = (texts: string[]) => (p: number) => texts[p - 1] ?? "";

describe("Ohio appropriation spreadsheet summaries", () => {
  it("reads agencies over several pages, passes over Medicaid's parts, the footer and the fund shares, and keeps the total", () => {
    const s = readSummary(pages(["cover", PAGE_1, PAGE_2]), "grf", [2, 3]);
    expect(s.agencies.map((a) => [a.code, a.agency, a.row.page])).toEqual([
      ["ADJ", "Adjutant General's Department", 2],
      ["MCD", "Ohio Department of Medicaid", 2],
      ["SBE", "State Board of Education", 3],
      ["TAX", "Department of Taxation", 3],
    ]);
    expect(s.agencies[0]?.row.figures[2]).toBe("15,495,803");
    expect(s.total.label).toBe("General Revenue Fund Total");
    expect(s.total.page).toBe(3);
    expect(s.total.figures[3]).toBe("18,558,942");
  });

  it("reads the General Revenue Fund's state share, and finds none where the page prints none", () => {
    const share = readStateShare(pages(["cover", PAGE_1, PAGE_2]), 3);
    expect(share?.label).toBe("GRF - State");
    expect(share?.figures[2]).toBe("17,495,930");
    expect(readStateShare(pages(["cover", PAGE_1]), 2)).toBeNull();
  });

  it("reads Unicode hyphens as minus signs and N/A as a dash", () => {
    expect(plainText("a \u20102.38% b N/A\nc N/A")).toBe("a -2.38% b -\nc -");
    expect(plainText("Ohio N/Ab")).toBe("Ohio N/Ab");
  });

  it("refuses a row without an agency code and a total on the wrong page", () => {
    expect(() => splitAgency("Dedicated Purpose Fund Group Subtotal")).toThrow(/not an agency row/);
    const early = PAGE_1.replace(
      FOOTER(1),
      row("General Revenue Fund Total", Array<string>(8).fill("$1")),
    );
    expect(() => readSummary(pages(["cover", early, PAGE_2]), "grf", [2, 3])).toThrow(
      /total row on page 2/,
    );
  });

  it("refuses an agency printed twice", () => {
    const twice = PAGE_2.replace("TAX   Department of Taxation", "ADJ   Adjutant General       ");
    expect(() => readSummary(pages(["cover", PAGE_1, twice]), "grf", [2, 3])).toThrow(
      /printed twice/,
    );
  });
});

describe("Ohio spreadsheet editions", () => {
  it("takes the stage from the cover's edition", () => {
    expect(coverEdition("Main Operating Budget Bill\n   As Introduced\n February 11, 2025")).toBe(
      "As Introduced",
    );
    expect(coverEdition("  As Enacted after Governor’s vetoes\n July 22, 2019")).toBe("As Enacted");
    expect(editionStage("As Introduced")).toBe("proposed");
    expect(editionStage("As Enacted")).toBe("adopted");
  });

  it("refuses a cover naming no edition or two", () => {
    expect(() => coverEdition("Appropriation Spreadsheet")).toThrow(/0 editions/);
    expect(() => coverEdition(" As Introduced\n As Enacted")).toThrow(/2 editions/);
  });
});
