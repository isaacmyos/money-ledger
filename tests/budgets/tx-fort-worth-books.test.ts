// Fort Worth's table reader (pipeline/budgets/tx-fort-worth/books.ts), its documents
// (pipeline/budgets/tx-fort-worth/documents.ts) and its stage alias (pipeline/budgets/tx-fort-worth/aliases.ts).
// Page text copied from the budget books and shortened (totals recomputed for the rows kept):
// Expenditures by Fund in its FY2025 layout ("$" apart from the figures, labels wrapped before
// their figures), Total Revenue by Source in its FY2022 layout (a label wrapped around its figures)
// and the FY2027 Personnel Summary (labels wrapped after their figures, a dash-percent cell).
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { ALIASES } from "../../pipeline/budgets/tx-fort-worth/aliases.ts";
import { fromRight, readTable, splitLine } from "../../pipeline/budgets/tx-fort-worth/books.ts";
import { BOOKS, DOCUMENTS, bookFor } from "../../pipeline/budgets/tx-fort-worth/documents.ts";

// FY2025 adopted, Expenditures by Fund (PDF page 47), shortened.
const BY_FUND = [
  "Budget Highlights                                                                             Expenditures by Fund",
  "                                FY2023           FY2024               FY2024           FY2025           Chg from PY Adopted",
  "                                 Final           Adopted             Adjusted          Adopted              Amount          %",
  "Operating Funds",
  "  General Fund             $ 927,565,138 $ 1,013,812,390 $ 1,041,877,558 $ 1,057,175,646 $                  43,363,256        4.3%",
  "  Special Revenue",
  "    Projects                              —         4,674,491          4,551,410        11,284,933           6,610,442      141.4%",
  "  Gas Lease/",
  "    Endowment                    9,709,425                  —          3,830,087          3,931,615          3,931,615         0.0%",
  "Total Operating Funds      $   937,274,563 $ 1,018,486,881 $ 1,050,259,055 $ 1,072,392,194 $  53,905,313                         5.3%",
  "Note: Debt Service Funds include the appropriation of Special Revenue Fund and Enterprise Fund related debt service payments.",
].join("\n");

// FY2022 adopted, Total Revenue by Source (PDF page 51), shortened: "Use of Money & / Property"
// wraps around its figure line.
const BY_SOURCE = [
  "                                  FY2020           FY2021               FY2021              FY2022         Change from Adopted",
  "                                   Final           Adopted             Adjusted            Adopted           Amount       %",
  "Property Tax                      543,395,647       563,848,802         563,848,802         602,793,914      38,945,112   6.91%",
  "Use of Money &",
  "                                   49,655,231        33,532,213          36,361,338          38,764,344       5,232,131     15.60%",
  "Property",
  "Other                           141,603,280     142,383,492     139,987,336     145,965,295   3,581,803   2.52%",
  "Use of Fund Balance                      -        6,271,781      61,788,875       7,969,359   1,697,578 27.07%",
  "Total Revenues             $   734,654,158 $   746,035,856 $   801,986,351 $   795,492,912 $49,457,056    6.63%",
].join("\n");

const SOURCES = [
  "Property Tax",
  "Use of Money",
  "Use of Money & Property",
  "Other",
  "Use of Fund Balance",
];

// FY2027 adopted, Personnel Summary (PDF page 82), shortened.
const PERSONNEL = [
  "                          FY2025 FY2026 FY2027      A.P.    A.P.     AP   FY2025 FY2026 FY2027     FTE",
  "                          Adopted Adopted Adopted Transfer Add/Del Change Adopted Adopted Adopted Change",
  " General Fund Departments",
  " City Attorney's Office       63      65       66        (1)       2      1       63.00    65.00     66.00        1.00",
  " *City Manager's              56      63       60        (1)       (2)    (3)     54.00    63.00     60.87        (2.13)",
  " Office",
  " *Emergency",
  " Management &                  —     183      181        —         (2)    (2)        —    179.40   177.40         (2.00)",
  " Communications",
  " Fire                       1,110   1,111   1,112        —         1      1 1,109.25 1,109.75 1,110.23            0.48",
  " General Fund Total         1,229   1,422   1,419                               1,226.25 1,417.15 1,414.50    (2.65)",
  "                                                        (2)      (1)    (3)",
].join("\n");

const DEPARTMENTS = [
  "City Attorney's Office",
  "*City Manager's Office",
  "*Emergency Management & Communications",
  "Fire",
];

describe("Fort Worth figures", () => {
  it("drops '$' and a lone '%', and reads a dash in a percent column as a figure", () => {
    expect(
      splitLine("  General Fund   $ 927,565,138 $ 1,057,175,646 $   43,363,256   4.3%"),
    ).toEqual({
      label: "General Fund",
      figures: ["927,565,138", "1,057,175,646", "43,363,256", "4.3%"],
    });
    expect(splitLine("Property Tax  769,768,552  844,276,999  21,841,362  2.66 %").figures).toEqual(
      ["769,768,552", "844,276,999", "21,841,362", "2.66"],
    );
    expect(splitLine("Emergency Mgmt and Comms   —   —   —   20,724,612   —%").figures).toEqual([
      "—",
      "—",
      "—",
      "20,724,612",
      "—%",
    ]);
  });
});

describe("Fort Worth tables", () => {
  it("joins labels wrapped before their figures and counts the budget year from the right", () => {
    const rows = readTable(BY_FUND, {
      start: /^\s*Final\s+Adopted\s+Adjusted\s+Adopted(?=\s|$)/,
      end: /^Total Operating Funds$/,
      minFigures: 4,
      maxFigures: 6,
      skip: /^\s*Operating Funds\s*$/,
      known: ["General Fund", "Special Revenue Projects", "Gas Lease/ Endowment"],
    });
    expect(rows.map((r) => r.label)).toEqual([
      "General Fund",
      "Special Revenue Projects",
      "Gas Lease/ Endowment",
      "Total Operating Funds",
    ]);
    const budgetYear = rows.map((r) => fromRight(r, 3));
    expect(budgetYear).toEqual([1_057_175_646, 11_284_933, 3_931_615, 1_072_392_194]);
    const lines = budgetYear.slice(0, -1) as number[];
    expect(lines.reduce((a, b) => a + b, 0)).toBe(budgetYear.at(-1));
  });

  it("joins a label wrapped around its figure line", () => {
    const rows = readTable(BY_SOURCE, {
      start: /^\s*Final\s+Adopted/,
      end: /^Total Revenues$/,
      minFigures: 5,
      maxFigures: 6,
      known: SOURCES,
    });
    expect(rows.map((r) => [r.label, fromRight(r, 3)])).toEqual([
      ["Property Tax", 602_793_914],
      ["Use of Money & Property", 38_764_344],
      ["Other", 145_965_295],
      ["Use of Fund Balance", 7_969_359],
      ["Total Revenues", 795_492_912],
    ]);
  });

  it("reads the Personnel Summary's labels wrapped after and around their figures", () => {
    const rows = readTable(PERSONNEL, {
      start: /General Fund Departments/,
      end: /^General Fund Total$/,
      minFigures: 4,
      maxFigures: 10,
      known: DEPARTMENTS,
    });
    expect(rows.map((r) => [r.label, fromRight(r, 2)])).toEqual([
      ["City Attorney's Office", 66],
      ["*City Manager's Office", 60.87],
      ["*Emergency Management & Communications", 177.4],
      ["Fire", 1110.23],
      ["General Fund Total", 1414.5],
    ]);
  });

  it("stops on a label it does not know", () => {
    expect(() =>
      readTable(PERSONNEL, {
        start: /General Fund Departments/,
        end: /^General Fund Total$/,
        minFigures: 4,
        maxFigures: 10,
        known: DEPARTMENTS.filter((d) => d !== "Fire"),
      }),
    ).toThrow(/already has its figures/);
  });

  it("stops on a row with too few or too many figures", () => {
    expect(() =>
      readTable(BY_SOURCE, {
        start: /^\s*Final\s+Adopted/,
        end: /^Total Revenues$/,
        minFigures: 5,
        maxFigures: 5,
        known: SOURCES,
      }),
    ).toThrow(/has 6 figures, expected 5 to 5/);
  });
});

describe("Fort Worth stage alias", () => {
  it("reads the recommended books' 'FY2027 Rec.' as proposed, and nothing else", () => {
    expect(ALIASES).toHaveLength(1);
    expect(aliasStage("FY2027 Rec.")).toBe("proposed");
    expect(aliasStage("FY2025 Rec.")).toBe("proposed");
    for (const other of [
      "FY2027 Adopted",
      "FY2027 Rec",
      "FY2027 Rec. Adopted",
      "BY 27-28 Rec.",
      "Rec.",
    ])
      expect(ALIASES[0]?.pattern.test(other)).toBe(false);
  });
});

describe("Fort Worth documents", () => {
  it("lists six adopted books and four recommended editions, each titled with its edition", () => {
    expect(BOOKS.filter((b) => b.stage === "adopted").map((b) => b.fiscalYear)).toEqual([
      2027, 2026, 2025, 2024, 2023, 2022,
    ]);
    expect(BOOKS.filter((b) => b.stage === "proposed").map((b) => b.fiscalYear)).toEqual([
      2027, 2026, 2025, 2023,
    ]);
    for (const b of BOOKS) {
      expect(b.title).toMatch(b.stage === "adopted" ? /Adopted Budget/ : /Recommended Budget/);
      expect(b.title).toContain(`${b.fiscalYear}`);
      expect(b.url).toMatch(/^https:\/\/www\.fortworthtexas\.gov\/files\/assets\/public\//);
    }
    expect(new Set(DOCUMENTS.map((d) => d.id)).size).toBe(DOCUMENTS.length);
    expect(bookFor(2027, "proposed").id).toBe("fy2027-proposed");
    expect(() => bookFor(2024, "proposed")).toThrow(/No proposed book/);
  });
});
