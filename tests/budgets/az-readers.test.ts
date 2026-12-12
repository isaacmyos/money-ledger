// Arizona's readers (pipeline/budgets/az/readers.ts) and its stage alias (az/aliases.ts): figures
// placed by where they end on the line (blank cells, a row with no full set of figures), the
// Appropriations Report's headings and indented divisions, SUBTOTAL rows, footnote markers, the
// Executive Budget's wrapped names, unlabeled total and footer.
import { describe, expect, it } from "vitest";
import {
  cleanLabel,
  headerEdges,
  jlbcFolio,
  placeCells,
  readColumnTable,
  splitLine,
} from "../../pipeline/budgets/az/readers.ts";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";

/** A row: label padded to 50, then each figure right-aligned in a 16-character column. */
const row = (label: string, figures: (string | null)[]) =>
  label.padEnd(50) + figures.map((f) => (f ?? "").padStart(16)).join("");

describe("splitLine", () => {
  it("takes the figures from the right and keeps the label", () => {
    const s = splitLine(row("Child Safety, Department of 4/", ["3,283.1", null, "3,283.1"]));
    expect(s.label).toBe("Child Safety, Department of 4/");
    expect(s.cells.map((c) => c.text)).toEqual(["3,283.1", "3,283.1"]);
    expect(s.cells[1]?.end).toBe(98);
  });

  it("does not read a parenthesis in a label as a figure", () => {
    const s = splitLine(row("SB 1783 Impact (Ongoing in FY 25)", [null, "173,400,000"]));
    expect(s.label).toBe("SB 1783 Impact (Ongoing in FY 25)");
    expect(s.cells.map((c) => c.text)).toEqual(["173,400,000"]);
  });

  it("reads negatives, dollar signs and a dollar sign set apart", () => {
    const s = splitLine("GRAND TOTAL      $17,743,888,300    (211,001,300)    $ 5,664,312,200");
    expect(s.cells.map((c) => c.text)).toEqual([
      "$17,743,888,300",
      "(211,001,300)",
      "5,664,312,200",
    ]);
  });

  it("cleans footnote markers and a leading dash from labels", () => {
    expect(cleanLabel("Economic Security, Department of 5/ 6/")).toBe(
      "Economic Security, Department of",
    );
    expect(cleanLabel("- Automation Projects Fund")).toBe("Automation Projects Fund");
  });
});

describe("placing figures in columns", () => {
  it("keeps order and puts each figure under the nearest column edge", () => {
    expect(
      placeCells(
        [
          { text: "0", end: 30 },
          { text: "(17,382,100)", end: 61 },
        ],
        [30, 45, 60, 75],
      ),
    ).toEqual(["0", null, "(17,382,100)", null]);
  });

  it("refuses a figure that lies in no column", () => {
    expect(() => placeCells([{ text: "5", end: 52 }], [30, 45, 60, 75])).toThrow(/in no column/);
  });

  it("takes the edges from right-aligned headings when no row is full", () => {
    expect(headerEdges("                FY 2026     Reduction     Changes     FY 2027", 4)).toEqual(
      [23, 37, 49, 61],
    );
  });
});

describe("the Appropriations Report's tables", () => {
  const page = [
    "                        SUMMARY OF APPROPRIATED FUNDS BY AGENCY",
    row("", ["General Fund", "Other Funds", "Total"]),
    "BUDGET UNITS",
    row("Administration, Arizona Department of", ["32,059,300", "282,941,200", "315,000,500"]),
    row("   - Automation Projects Fund", ["3,762,000", "16,898,700", "20,660,700"]),
    row("Corporation Commission", [null, "40,002,500", "40,002,500"]),
    "Judiciary",
    row("  Supreme Court", ["31,353,400", "37,672,300", "69,025,700"]),
    row("  SUBTOTAL - Judiciary", ["31,353,400", "37,672,300", "69,025,700"]),
    row("Nursing Care Institution Administrators Board 2/", ["0", "613,100", "613,100"]),
    row("OPERATING BUDGET SUBTOTAL", ["$67,174,700", "$377,514,600", "$444,689,300"]),
    "",
    row("Prior Year Appropriation Adjustments", ["(17,382,100)", null, "(17,382,100)"]),
    row("GRAND TOTAL", ["$49,792,600", "$377,514,600", "$427,307,200"]),
    "1/ This table summarizes appropriations.",
    "                                    BD-4",
  ].join("\n");
  const spec = {
    start: /General Fund\s+Other Funds\s+Total\s*$/,
    end: /^GRAND TOTAL$/,
    columns: 3,
    bare: "heading" as const,
    skip: /^\s*BUDGET UNITS\s*$/,
  };

  it("places blank cells, names divisions with their agency or heading, and drops subtotals", () => {
    const { rows, ended } = readColumnTable(page, spec);
    expect(ended).toBe(true);
    expect(rows.map((r) => r.name)).toEqual([
      "Administration, Arizona Department of",
      "Administration, Arizona Department of: Automation Projects Fund",
      "Corporation Commission",
      "Judiciary: Supreme Court",
      "Nursing Care Institution Administrators Board",
      "OPERATING BUDGET SUBTOTAL",
      "Prior Year Appropriation Adjustments",
      "GRAND TOTAL",
    ]);
    expect(rows[1]?.printed).toBe("- Automation Projects Fund");
    expect(rows[2]?.cells).toEqual([null, "40,002,500", "40,002,500"]);
    expect(rows[6]?.cells).toEqual(["(17,382,100)", null, "(17,382,100)"]);
  });

  it("carries a heading onto the next page", () => {
    const next = [
      row("", ["General Fund", "Other Funds", "Total"]),
      row("  Senate", ["18,086,200", "0", "18,086,200"]),
      row("Liquor Licenses and Control, Department of", ["0", "7,062,600", "7,062,600"]),
    ].join("\n");
    const noEnd = Object.fromEntries(Object.entries(spec).filter(([k]) => k !== "end")) as Omit<
      typeof spec,
      "end"
    >;
    const { rows } = readColumnTable(next, noEnd, "Legislature");
    expect(rows.map((r) => r.name)).toEqual([
      "Legislature: Senate",
      "Liquor Licenses and Control, Department of",
    ]);
  });

  it("refuses a page whose header is missing", () => {
    expect(() => readColumnTable("no table here", spec)).toThrow(/not found/);
  });

  it("reads the page folio", () => {
    expect(jlbcFolio(page)).toBe("BD-4");
  });
});

describe("the Executive Budget's table", () => {
  const page = [
    "FY 2022 Executive Budget",
    "                    (Dollars in Thousands)",
    row("", ["General", "Other", "Non-", "All Funds"]),
    row("", ["Fund", "Appropriated", "Appropriated", "Total"]),
    row("Board of Accountancy", ["0.0", "2,098.5", "0.0", "2,098.5"]),
    row("Arizona Health Care Cost Containment", [
      "2,082,883.1",
      "340,993.7",
      "16,408,600.3",
      "18,832,477.1",
    ]),
    "System",
    row("", ["2,082,883.1", "343,092.2", "16,408,600.3", "18,834,575.6"]),
    "",
    "The total amount listed reflects agency operating expenditures and appropriations.",
    "    FY 2022 Executive Budget                                     52",
  ].join("\n");

  it("joins a name that wraps under its row and labels the unlabeled total", () => {
    const { rows, ended } = readColumnTable(page, {
      start: /Appropriated\s+Appropriated\s+(All Funds )?Total\s*$/,
      end: /^Total$/,
      columns: 4,
      bare: "continuation",
      stop: /^\s*(FY 20\d\d Executive Budget\s+\d+|The total amount listed)/,
      unlabeledTotal: "Total",
    });
    expect(ended).toBe(true);
    expect(rows.map((r) => r.name)).toEqual([
      "Board of Accountancy",
      "Arizona Health Care Cost Containment System",
      "Total",
    ]);
    expect(rows[2]?.cells[3]).toBe("18,834,575.6");
  });
});

describe("Arizona's stage alias", () => {
  it("reads OSPB's Executive Budget columns as proposed", () => {
    expect(aliasStage("FY 2027 Executive Budget")).toBe("proposed");
    expect(aliasStage("FY 2027 Executive Budget: Other Appropriated")).toBe("proposed");
    expect(aliasStage("FY 2022 Executive Budget: All Funds Total")).toBe("proposed");
  });

  it("matches nothing else", () => {
    expect(aliasStage("FY 2026-27 Executive Budget Recommendation")).toBeNull();
    expect(aliasStage("FY 2027 Executive Budget: Estimated")).toBeNull();
    expect(aliasStage("FY 2027 Enacted")).toBeNull();
    expect(aliasStage("FY 2027 Appropriations Report: Fiscal Year 2027")).toBeNull();
  });
});
