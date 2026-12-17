// The Seattle book reader (pipeline/budgets/wa-seattle/books.ts) and the place file's edition logic
// (pipeline/budgets/wa-seattle/5363000.ts): labels wrapped before, after and around their figures,
// service-area headings, subtotal rows, blank cells placed by column, the header checks, and the
// stage read from the edition's name.
import { describe, expect, it } from "vitest";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import {
  columnHeadings,
  folioOf,
  pairHeadings,
  readSections,
  splitLine,
  type SummarySpec,
} from "../../pipeline/budgets/wa-seattle/books.ts";
import { editionStage, footerEdition } from "../../pipeline/budgets/wa-seattle/5363000.ts";

function context(pages: Record<number, string>): PlaceContext {
  return {
    doc: () => {
      throw new Error("not used");
    },
    pageText: (_doc, page) => {
      const text = pages[page];
      if (text === undefined) throw new Error(`no page ${page}`);
      return text;
    },
    json: () => null,
    htmlText: () => "",
  };
}

const HEADINGS = ["Arts, Culture & Recreation", "Education & Human Services"];
const base = {
  doc: "book",
  start: /\bFund\s+All Funds\b/,
  end: /^Total$/,
  subtotal: /^Subtotal$/,
  columns: 4,
  headings: HEADINGS,
  skip: /City of Seattle\s*[-–]/,
} as const;

// The 2026 books: labels centered on their figures, headings over two lines.
const CENTERED = [
  "                          2025 Adopted Budget        2026 Adopted Budget",
  "                       General                     General",
  "                        Fund         All Funds      Fund          All Funds",
  "Arts, Culture &",
  "Recreation",
  "Office of Arts and",
  "                             51        19,507       1,455            25,018",
  "Culture",
  "Seattle Center           17,799        62,682      17,893            97,395",
  "            Subtotal     17,850        82,189      19,348           122,413",
  "",
  "Education &",
  "Human Services",
  "Office of Planning",
  "and Community            15,788        29,748      12,415            43,162",
  "Development",
  "               Total     33,638       111,937      31,763           165,575",
  "                                  City of Seattle- 2026 Adopted Budget        33",
].join("\n");

// The 2025 books: figures on the label's first line.
const AFTER = [
  "                         Fund     All Funds        Fund         All Funds",
  "Arts, Culture &",
  "Recreation",
  "Office of Arts and          632     20,745               0     23,568",
  "Culture",
  "Seattle Center           15,721     53,465          16,605     72,183",
  "             Subtotal    16,353     74,210          16,605     95,751",
  "",
  "Education &",
  "Human Services",
  "Human Services           11,000     12,000          13,000     14,000",
  "Dept",
  " Total                   27,353     86,210          29,605    109,751",
].join("\n");

// The 2022 to 2024 books: figures on the label's last line.
const PREFIX = [
  "                                        Fund    All Funds   Fund     All Funds",
  "Arts, Culture & Recreation",
  "Office of Arts and Culture                2,315     17,027        -        18,885",
  "Department of Education and Early",
  "Learning                                 12,496    112,181     15,683     130,168",
  "                           Subtotal      14,811    129,208     15,683     149,053",
  "                           Total         14,811    129,208     15,683     149,053",
].join("\n");

describe("readSections", () => {
  it("joins a label centered on its figures and drops the service-area headings", () => {
    const [s] = readSections(context({ 1: CENTERED }), { ...base, pages: [1], wrap: "centered" });
    expect(s?.rows.map((r) => r.label)).toEqual([
      "Office of Arts and Culture",
      "Seattle Center",
      "Office of Planning and Community Development",
    ]);
    expect(s?.rows[0]?.cells).toEqual(["51", "19,507", "1,455", "25,018"]);
    expect(s?.subtotals).toHaveLength(1);
    expect(s?.total.cells[3]).toBe("165,575");
  });

  it("joins a label that wraps after its figures", () => {
    const [s] = readSections(context({ 1: AFTER }), { ...base, pages: [1], wrap: "after" });
    expect(s?.rows.map((r) => r.label)).toEqual([
      "Office of Arts and Culture",
      "Seattle Center",
      "Human Services Dept",
    ]);
  });

  it("joins a label that wraps before its figures and keeps a dash", () => {
    const [s] = readSections(context({ 1: PREFIX }), { ...base, pages: [1], wrap: "prefix" });
    expect(s?.rows.map((r) => r.label)).toEqual([
      "Office of Arts and Culture",
      "Department of Education and Early Learning",
    ]);
    expect(s?.rows[0]?.cells[2]).toBe("-");
  });

  it("refuses a centered label with more lines above its figures than below", () => {
    const broken = CENTERED.replace("Culture\n", "");
    expect(() =>
      readSections(context({ 1: broken }), { ...base, pages: [1], wrap: "centered" }),
    ).toThrow(/above its figures/);
  });

  it("refuses a table with no total row", () => {
    const cut = PREFIX.split("\n").slice(0, -1).join("\n");
    expect(() =>
      readSections(context({ 1: cut }), { ...base, pages: [1], wrap: "prefix" }),
    ).toThrow(/total row/);
  });

  it("continues a table on a page without a header", () => {
    const page1 = PREFIX.split("\n").slice(0, 3).join("\n");
    const page2 = ["Summary Charts and Tables", ...PREFIX.split("\n").slice(3)].join("\n");
    const [s] = readSections(context({ 1: page1, 2: page2 }), {
      ...base,
      pages: [1, 2],
      wrap: "prefix",
      continuation: /^\s*Summary Charts and Tables?\s*$/,
    });
    expect(s?.rows.map((r) => [r.label, r.page])).toEqual([
      ["Office of Arts and Culture", 1],
      ["Department of Education and Early Learning", 2],
    ]);
  });
});

// A revenue table: a blank cell, a source printed as its own "Total", and real subtotals.
const REVENUE = [
  "                                       2021      2022      2022      2023      2024",
  "Revenue                             Actuals   Adopted   Revised  Proposed  Proposed",
  "Property Tax                         294,241   303,789   303,757   315,237   317,839",
  "Property Tax - Medic One Levy         69,448    69,978    67,874    66,564    70,909",
  "Total Property Tax                   363,689   373,767   371,631   381,801   388,748",
  "Total Business & Occupation Tax     315,425   317,427   326,904   339,805   354,113",
  "Payroll Expense Tax                  248,216             41,902",
  "Utilities Business Tax -",
  "Drainage/Waste Water                  58,583    62,530    62,530    65,092    67,194",
  "Total General Fund                   985,913   753,724   802,967   786,698   810,055",
].join("\n");

describe("revenue tables", () => {
  const spec: SummarySpec = {
    doc: "book",
    pages: [1],
    start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Proposed\s+Proposed\s*$/,
    end: /^Total General Fund$/,
    subtotal: /^Total\b(?! General Fund$)|\bTotal$/,
    subtotalRule: "trailing",
    columns: 5,
    wrap: "prefix",
  };

  it("places the figures of a row with blank cells under their columns", () => {
    const [s] = readSections(context({ 1: REVENUE }), spec);
    const payroll = s?.rows.find((r) => r.label === "Payroll Expense Tax");
    expect(payroll?.cells).toEqual(["248,216", null, "41,902", null, null]);
  });

  it("keeps a total that adds up nothing above it as a line, and drops real subtotals", () => {
    const [s] = readSections(context({ 1: REVENUE }), spec);
    expect(s?.rows.map((r) => r.label)).toEqual([
      "Property Tax",
      "Property Tax - Medic One Levy",
      "Total Business & Occupation Tax",
      "Payroll Expense Tax",
      "Utilities Business Tax - Drainage/Waste Water",
    ]);
    expect(s?.subtotals.map((r) => r.label)).toEqual(["Total Property Tax"]);
  });

  it("reads each column's heading from the lines above the rows", () => {
    expect(columnHeadings(context({ 1: REVENUE }), "book", 1, spec.start, 5)).toEqual([
      "2021 Actuals",
      "2022 Adopted",
      "2022 Revised",
      "2023 Proposed",
      "2024 Proposed",
    ]);
  });
});

describe("headings, footers and editions", () => {
  it("reads year-and-version headings over pairs of columns, in order across lines", () => {
    const text = [
      "                    2022 Adopted       2023 Proposed      2024 Endorsed",
      "   2021 Actuals         Budget             Budget             Budget",
      "  Fund   All Funds   Fund   All Funds   Fund   Funds   Fund   Funds",
    ].join("\n");
    expect(pairHeadings(context({ 1: text }), "book", 1, /Fund\s+All Funds/)).toEqual([
      "2021 Actuals",
      "2022 Adopted",
      "2023 Proposed",
      "2024 Endorsed",
    ]);
  });

  it("reads the edition and the page number from a page's footer", () => {
    const text = "rows\n\n        City of Seattle – 2022 Adopted Budget\n                   64\n";
    expect(footerEdition(text)).toBe("2022 Adopted Budget");
    expect(folioOf(context({ 1: text }), "book", 1)).toBe("printed page 64");
    expect(footerEdition("City of Seattle - 2027-2028 Proposed Budget      33")).toBe(
      "2027-2028 Proposed Budget",
    );
  });

  it("takes the stage from the edition's name and refuses a name with neither or both", () => {
    expect(editionStage("2027-2028 Proposed Budget")).toBe("proposed");
    expect(editionStage("2023-2024 Proposed Mid-Biennial Budget Adjustments")).toBe("proposed");
    expect(editionStage("2025 Adopted and 2026 Endorsed Budget")).toBe("adopted");
    expect(editionStage("2023-2024 Adopted Mid-Biennial Adjustments")).toBe("adopted");
    expect(() => editionStage("2026 Endorsed Budget")).toThrow();
    expect(() => editionStage("2026 Proposed and Adopted")).toThrow();
  });

  it("keeps a hyphen that ends a label out of the figures", () => {
    expect(splitLine("   Utilities Business Tax -").figures).toEqual([]);
    expect(
      splitLine("Office of Labor Standards      -    8,433").figures.map((f) => f.text),
    ).toEqual(["-", "8,433"]);
  });
});
