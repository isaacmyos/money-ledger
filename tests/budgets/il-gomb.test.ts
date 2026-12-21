// Illinois GOMB readers (pipeline/budgets/il/gomb.ts), on Table I-A as pdftotext -layout prints the
// Governor's Operating Budget book (agency rows, three fund-group rows each, a wrapped agency name,
// footnote letters, group subtotals, the revolving funds line and the GRAND TOTAL) and as the
// enacted workbook stores it (agency code and "X", abbreviated names, a trailing "*" footnote).
import { describe, expect, it } from "vitest";
import { aliasStage } from "../../pipeline/budgets/lib/stage-aliases.ts";
import { columnLetters } from "../../pipeline/budgets/il/gomb.ts";
import {
  allFundsByAgency,
  allFundsByFundGroup,
  dropFootnoteLetter,
  generalFundsByAgency,
  readTableIAPages,
  readTableIASheet,
  splitPdfLine,
  type TableIAMeta,
} from "../../pipeline/budgets/il/gomb.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

const HEADER = [
  "  Table I-A - Operating Appropriations by Agency",
  "",
  "                                     FY 2025     FY 2025     FY 2026     FY 2026      FY 2027",
  "                       Agency",
  "                                     Enacted      Actual     Enacted    Estimated  Recommended",
  "                   ($ thousands)",
  "                                 Appropriation Expenditure Appropriation Expenditure Appropriation",
  "",
];

const row = (label: string, ...figures: string[]) =>
  `  ${label.padEnd(48)}${figures.map((f) => f.padStart(12)).join("")}`;
const funds = (g: string[], o: string[], f: string[]) => [
  row("    General Funds", ...g),
  row("    Other State Funds", ...o),
  row("    Federal Funds", ...f),
];

const PAGE_1 = [
  ...HEADER,
  "  LEGISLATIVE AGENCIES",
  row("General Assembly", "100", "90", "110", "105", "120"),
  ...funds(
    ["90", "80", "100", "95", "110"],
    ["10", "10", "10", "10", "10"],
    ["0", "0", "0", "0", "0"],
  ),
  row("Illinois Emergency Management Agency and Office of", "50", "40", "60", "55", "70"),
  "  Homeland Security",
  ...funds(
    ["5", "4", "6", "5", "7"],
    ["15", "12", "18", "17", "21"],
    ["30", "24", "36", "33", "42"],
  ),
  row("Legislative Agencies Total", "150", "130", "170", "160", "190"),
  ...funds(
    ["95", "84", "106", "100", "117"],
    ["25", "22", "28", "27", "31"],
    ["30", "24", "36", "33", "42"],
  ),
  "",
  "Illinois State Budget Fiscal Year 2027                                         109",
].join("\n");

const PAGE_2 = [
  ...HEADER,
  "  JUDICIAL AGENCIES",
  "  A",
  row("Courts Commission B", "1", "1", "1", "1", "1"),
  ...funds(["1", "1", "1", "1", "1"], ["0", "0", "0", "0", "0"], ["0", "0", "0", "0", "0"]),
  row("Judicial Agencies Total", "1", "1", "1", "1", "1"),
  ...funds(["1", "1", "1", "1", "1"], ["0", "0", "0", "0", "0"], ["0", "0", "0", "0", "0"]),
  row("Total Before Governor's Initiatives and Revolving Funds", "151", "131", "171", "161", "191"),
  ...funds(
    ["96", "85", "107", "101", "118"],
    ["25", "22", "28", "27", "31"],
    ["30", "24", "36", "33", "42"],
  ),
  "  GOVERNOR'S OFFICE INITIATIVES AND REVOLVING FUNDS",
  row("Revolving FundsF", "-11", "-10", "-11", "-11", "-11"),
  ...funds(
    ["0", "0", "0", "0", "0"],
    ["-11", "-10", "-11", "-11", "-11"],
    ["0", "0", "0", "0", "0"],
  ),
  row("GRAND TOTAL", "140", "121", "160", "150", "180"),
  ...funds(
    ["96", "85", "107", "101", "118"],
    ["14", "12", "17", "16", "20"],
    ["30", "24", "36", "33", "42"],
  ),
  "",
  "  FOOTNOTES",
  "  A. Something about 2025 - 2027.",
].join("\n");

const PAGES = [
  { page: 109, pageLabel: "printed page 109", text: PAGE_1 },
  { page: 110, pageLabel: "printed page 110", text: PAGE_2 },
];

const META: TableIAMeta = {
  doc: "governor-fy2027",
  title: "Table I-A - Operating Appropriations by Agency",
  column: 4,
  columnLabel: "FY 2027 Recommended Appropriation",
  precision: 1000,
  basisKey: "gomb-operating-appropriations",
  aliases: { "Courts Commission": "Illinois Courts Commission" },
};

describe("A1 column letters", () => {
  it("names columns the way Excel does", () => {
    expect([0, 6, 25, 26, 27, 701].map(columnLetters)).toEqual(["A", "G", "Z", "AA", "AB", "ZZ"]);
  });
});

describe("Illinois stage alias", () => {
  it("reads the Governor's recommended column as proposed, and nothing else in Table I-A", () => {
    expect(aliasStage("FY 2027 Recommended Appropriation")).toBe("proposed");
    expect(aliasStage("FY 2022 Recommended Appropriation")).toBe("proposed");
    expect(aliasStage("FY 2026 Enacted Appropriation")).toBeNull();
    expect(aliasStage("FY 2026 Estimated Expenditure")).toBeNull();
    expect(aliasStage("FY 2027 Recommended Appropriation, revised")).toBeNull();
  });
});

describe("Illinois Table I-A from the Governor's book", () => {
  it("splits a printed row into its label and figures", () => {
    expect(splitPdfLine("Revolving FundsF   -5,774,104   -5,009,823   0")).toEqual({
      label: "Revolving FundsF",
      figures: ["-5,774,104", "-5,009,823", "0"],
    });
  });

  it("drops footnote letters run into a label or set apart from it, and nothing else", () => {
    expect(dropFootnoteLetter("Revolving FundsF")).toBe("Revolving Funds");
    expect(dropFootnoteLetter("Courts Commission B")).toBe("Courts Commission");
    expect(dropFootnoteLetter("Office Of The State Fire Marshal")).toBe(
      "Office Of The State Fire Marshal",
    );
    expect(dropFootnoteLetter("GRAND TOTAL")).toBe("GRAND TOTAL");
  });

  it("reads agencies, wrapped names, subtotals, the revolving funds line and the grand total", () => {
    const entities = readTableIAPages(PAGES, 5);
    expect(entities.map((e) => [e.kind, e.label])).toEqual([
      ["agency", "General Assembly"],
      ["agency", "Illinois Emergency Management Agency and Office of Homeland Security"],
      ["subtotal", "Legislative Agencies Total"],
      ["agency", "Courts Commission"],
      ["subtotal", "Judicial Agencies Total"],
      ["subtotal", "Total Before Governor's Initiatives and Revolving Funds"],
      ["agency", "Revolving Funds"],
      ["grand", "GRAND TOTAL"],
    ]);
  });

  it("builds the all-funds, general-funds and fund-group tables in dollars, with receipts", () => {
    const entities = readTableIAPages(PAGES, 5);
    const all = allFundsByAgency(entities, META, "all");
    expect(all.total.amount).toBe(180_000);
    expect(all.lines.map((l) => [l.name, l.amount, l.receipt.page])).toEqual([
      ["General Assembly", 120_000, 109],
      ["Illinois Emergency Management Agency and Office of Homeland Security", 70_000, 109],
      ["Illinois Courts Commission", 1_000, 110],
      ["Revolving Funds", -11_000, 110],
    ]);
    expect(all.lines.reduce((s, l) => s + l.amount, 0)).toBe(all.total.amount);
    const gf = generalFundsByAgency(entities, META, "gf", "gf-basis");
    expect(gf.lines.map((l) => l.amount)).toEqual([110_000, 7_000, 1_000]);
    expect(gf.total.amount).toBe(118_000);
    expect(gf.lines[0]?.receipt.row).toBe("General Assembly / General Funds");
    const byFund = allFundsByFundGroup(entities, META, "fund");
    expect(byFund.lines.map((l) => [l.name, l.amount])).toEqual([
      ["General Funds", 118_000],
      ["Other State Funds", 20_000],
      ["Federal Funds", 42_000],
    ]);
  });

  it("refuses an agency whose fund rows do not add up to its total", () => {
    const broken = PAGE_1.replace(
      row("    General Funds", "90", "80", "100", "95", "110"),
      row("    General Funds", "90", "80", "100", "95", "999"),
    );
    expect(() =>
      readTableIAPages([{ ...firstOf(PAGES), text: broken }, itemAt(PAGES, 1)], 5),
    ).toThrow(/fund rows add to/);
  });

  it("refuses a group whose agencies do not add up to its subtotal", () => {
    const broken = PAGE_1.replace(
      row("Legislative Agencies Total", "150", "130", "170", "160", "190"),
      row("Legislative Agencies Total", "150", "130", "170", "160", "195"),
    ).replace(
      row("    Other State Funds", "25", "22", "28", "27", "31"),
      row("    Other State Funds", "25", "22", "28", "27", "36"),
    );
    expect(() =>
      readTableIAPages([{ ...firstOf(PAGES), text: broken }, itemAt(PAGES, 1)], 5),
    ).toThrow(/add to 190, not 195/);
  });

  it("refuses a row with the wrong number of figures", () => {
    const broken = PAGE_1.replace(
      row("General Assembly", "100", "90", "110", "105", "120"),
      row("General Assembly", "100", "90", "110", "105"),
    );
    expect(() =>
      readTableIAPages([{ ...firstOf(PAGES), text: broken }, itemAt(PAGES, 1)], 5),
    ).toThrow(/has 4 figures, expected 5/);
  });
});

describe("Illinois enacted Table I-A workbook", () => {
  const blank = (n: number) => Array.from({ length: n }, () => "");
  const r = (code: string | number, x: string, label: string, a: number, b: number) => [
    code,
    x,
    label,
    a,
    0,
    a,
    b,
    0,
    b,
    ...blank(3),
  ];
  const SHEET = {
    sheet: "TableTrack",
    rows: [
      ["FY26 Final and FY27 Enacted Appropriations*", ...blank(11)],
      blank(12),
      [
        "Agency\n($ thousands)",
        "",
        "",
        "FY26 Final Operations Budget",
        "FY26 Final Capital Budget",
        "FY26 Total Budget",
        "FY27 Enacted Operations Budget",
        "FY27 Enacted Capital Budget",
        "FY27 Enacted Total Budget",
        ...blank(3),
      ],
      ["", "", "LEGISLATIVE AGENCIES", ...blank(9)],
      r(101, "X", "General Assembly", 100.467713, 105.539617),
      r(101, "", "General Funds", 96.967713, 102.039617),
      r(101, "", "Other State Funds", 3.5, 3.5),
      r(101, "", "Federal Funds", 0, 0),
      r(206, "x", "State Public Defender*", 0, 0.5),
      r(206, "", "General Funds", 0, 0.5),
      r(206, "", "Other State Funds*", 0, 0),
      r(206, "", "Federal Funds", 0, 0),
      r("", "", "Total Legislative Agencies", 100.467713, 106.039617),
      r("", "", "General Funds", 96.967713, 102.539617),
      r("", "", "Other State Funds", 3.5, 3.5),
      r("", "", "Federal Funds", 0, 0),
      ["", "", "GOVERNOR'S INITIATIVES AND REVOLVING FUNDS", ...blank(9)],
      r("REV", "", "Revolving Funds", -1.5, -2),
      r("", "", "General Funds", 0, 0),
      r("", "", "Other State Funds", -1.5, -2),
      r("", "", "Federal Funds", 0, 0),
      r("", "", "GRAND TOTAL", 98.967713, 104.039617),
      r("", "", "General Funds", 96.967713, 102.539617),
      r("", "", "Other State Funds", 2, 1.5),
      r("", "", "Federal Funds", 0, 0),
      blank(12),
      r(525, "X", "Drycleaner Council", 0, 0),
    ],
  };

  it("reads the named column, drops the footnote asterisk and stops after the grand total", () => {
    const { entities } = readTableIASheet(SHEET, ["FY27 Enacted Operations Budget"]);
    expect(entities.map((e) => [e.kind, e.label, e.total[0]?.value])).toEqual([
      ["agency", "General Assembly", 105.539617],
      ["agency", "State Public Defender", 0.5],
      ["subtotal", "Total Legislative Agencies", 106.039617],
      ["agency", "Revolving Funds", -2],
      ["grand", "GRAND TOTAL", 104.039617],
    ]);
    const all = allFundsByAgency(
      entities,
      {
        ...META,
        doc: "enacted-table-ia-fy2027",
        column: 0,
        precision: 1,
        columnLabel: "FY27 Enacted Operations Budget",
      },
      "all",
    );
    expect(all.lines.map((l) => [l.name, l.amount, l.receipt.pageLabel])).toEqual([
      ["General Assembly", 105_540, 'sheet "TableTrack", row 5'],
      ["State Public Defender", 500, 'sheet "TableTrack", row 9'],
      ["Revolving Funds", -2_000, 'sheet "TableTrack", row 18'],
    ]);
    expect(all.total.amount).toBe(104_040);
    expect(all.total.receipt.page).toBeNull();
    expect(all.lines[0]?.receipt).toMatchObject({ sheet: "TableTrack", range: "G5" });
    expect(all.total.receipt).toMatchObject({ sheet: "TableTrack", range: "G22" });
  });

  it("refuses a column the workbook does not have", () => {
    expect(() => readTableIASheet(SHEET, ["FY27 Proposed Operations Budget"])).toThrow(/no column/);
  });
});
