// Alabama's readers (pipeline/budgets/al/): the Legislative Services Agency's comparison sheets of
// the enacted acts (figures placed by column from word positions, agencies told from the items
// inside them, wrapped and two-row labels, margin marks, the footer), the Executive Budget's budget
// summaries and net receipts tables (a blank cell, a wrapped label, headings, folios, footnote
// marks, dot leaders), and the edition that decides each document's stage.
import { describe, expect, it } from "vitest";
import { editionStage } from "../../pipeline/budgets/al/01.ts";
import { readEbdTable, tidyLabel } from "../../pipeline/budgets/al/ebd.ts";
import { isCapitals, readLsaSheet } from "../../pipeline/budgets/al/lsa.ts";
import { parseTsv, wordLines, type Word } from "../../pipeline/budgets/al/words.ts";
import type { PlaceContext } from "../../pipeline/budgets/lib/place.ts";
import { itemAt, recordEntry } from "../../shared/must.ts";

/** A word starting at x0. */
const at = (text: string, x0: number, top: number): Word => ({
  x0,
  x1: x0 + text.length * 5,
  top,
  bottom: top + 10,
  text,
});
/** A figure right-aligned to x1. */
const fig = (text: string, x1: number, top: number): Word => ({
  x0: x1 - text.length * 5,
  x1,
  top,
  bottom: top + 10,
  text,
});
/** A label's words, one after another from x0. */
const label = (text: string, x0: number, top: number): Word[] => {
  let x = x0;
  return text.split(" ").map((t) => {
    const w = at(t, x, top);
    x = w.x1 + 3;
    return w;
  });
};

describe("words", () => {
  it("reads pdftotext -tsv word rows and groups them into lines", () => {
    const tsv = [
      "level\tpage_num\tpar_num\tblock_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "1\t1\t0\t0\t0\t0\t0\t0\t1000\t600\t-1\t###PAGE###",
      "5\t1\t0\t0\t0\t0\t40.0\t100.0\t5.0\t14.0\t100\t3",
      "5\t1\t0\t0\t0\t0\t54.5\t96.0\t60.0\t19.0\t100\tLEGISLATURE",
      "5\t1\t0\t0\t0\t0\t450.0\t96.0\t44.0\t19.0\t100\t27,985,159",
      "5\t1\t0\t0\t0\t0\t54.5\t120.0\t60.0\t19.0\t100\tNEXT",
    ].join("\n");
    const words = parseTsv(tsv);
    expect(words.map((w) => w.text)).toEqual(["3", "LEGISLATURE", "27,985,159", "NEXT"]);
    expect(words[2]?.x1).toBe(494);
    const lines = wordLines(words, 5);
    expect(lines.map((l) => l.words.map((w) => w.text))).toEqual([
      ["3", "LEGISLATURE", "27,985,159"],
      ["NEXT"],
    ]);
  });
});

describe("LSA comparison sheet", () => {
  it("tells agencies from the items inside them", () => {
    expect(isCapitals("LEGISLATURE")).toBe(true);
    expect(isCapitals("REGISTRATION OF VOTERS - Photo Voter Identification")).toBe(true);
    expect(isCapitals("CRIME VICTIMS COMPENSATION COMMISSION, ALABAMA for VOCAL (Victims)")).toBe(
      true,
    );
    expect(isCapitals("WORKFORCE, ALABAMA DEPARTMENT OF (formerly, LABOR, DEPARTMENT OF)")).toBe(
      true,
    );
    expect(isCapitals("Drug Court Program")).toBe(false);
    expect(isCapitals("O&M (includes earmarking below)")).toBe(false);
    expect(isCapitals("O&M")).toBe(false);
  });

  // Columns end at x 300 (prior year), 400 (Governor), 500 (enacted), 600 (difference).
  const EDGES = [300, 400, 500, 600];
  const row = (n: number, top: number, text: string, figures: (string | null)[], x = 60) => [
    at(String(n), 40, top),
    ...(text ? label(text, x, top) : []),
    ...figures.flatMap((f, i) => (f === null ? [] : [fig(f, itemAt(EDGES, i), top)])),
  ];
  const header = [
    ...label(
      "STATE GENERAL FUND APPROPRIATIONS COMPARISON SHEET FOR FY 2027 - SB146 (ACT 2026-383)",
      100,
      10,
    ),
    at("B", 120, 30),
    at("J", 280, 30),
    at("K", 380, 30),
    at("M", 480, 30),
    at("N", 580, 30),
    at("FY", 265, 50),
    at("2026", 280, 50),
    at("FY", 365, 50),
    at("2027", 380, 50),
    at("FY", 445, 50),
    at("2027", 460, 50),
    at("HOUSE", 485, 50),
    at("DIFFERENCE", 560, 50),
    at("1", 40, 70),
    at("BUDGETED", 255, 70),
    at("GOVERNOR", 340, 70),
    at("REC", 385, 70),
    at("PASSED/ENACTED", 440, 70),
    at("BUDGETED", 555, 70),
  ];
  const page1 = [
    ...header,
    ...row(2, 90, "LEGISLATIVE:", []),
    ...row(3, 100, "EXAMINERS OF PUBLIC ACCOUNTS", [
      "11,440,704",
      "11,440,704",
      "11,440,704",
      null,
    ]),
    ...row(4, 110, "LEGISLATURE", ["27,955,159", "27,950,159", "27,985,159", "30,000"]),
    ...row(
      5,
      120,
      "Permanent Joint Transportation Committee",
      ["75,000", "75,000", "75,000", null],
      66,
    ),
    // A wrapped agency label (no row number on its first line) and a margin mark.
    ...label("WORKFORCE, ALABAMA DEPARTMENT OF (formerly,", 60, 128),
    at("#", 50, 138),
    ...row(6, 138, "LABOR, DEPARTMENT OF)", ["1,606,298", "1,406,298", "1,606,298", null]),
    // An agency with a blank enacted cell.
    ...row(7, 150, "INDUSTRIAL DEVELOPMENT AUTHORITY, STATE", [
      "18,000,000",
      null,
      null,
      "-18,000,000",
    ]),
    ...row(8, 160, "TOTAL LEGISLATIVE", ["57,442,021", "57,402,021", "41,032,161", null]),
    ...row(9, 170, "SUB-TOTAL GENERAL FUND", ["57,442,021", "57,402,021", "41,032,161", null]),
    ...row(10, 180, "Employee Pay Raise - 2%", [null, "16,000,000", "16,000,000", "16,000,000"]),
    // A label and its figures on two numbered rows.
    ...row(12, 190, "COALITION AGAINST DOMESTIC VIOLENCE (SB162)", []),
    ...row(11, 200, "", ["169,633", "169,633", "169,633", null]),
    ...row(13, 210, "GRAND TOTAL SGF APPROPRIATIONS", [
      "57,611,654",
      "73,571,654",
      "57,201,794",
      null,
    ]),
    ...row(14, 220, "ALABAMA PORT AUTHORITY", ["3,500,000", "3,500,000", "3,500,000", null]),
    // The footer: below the last numbered row.
    at("ENACTED", 33, 260),
    fig("1", 500, 260),
  ];
  const sheet = readLsaSheet(() => page1, [1], {
    columnHeader: "FY 2027 HOUSE PASSED/ENACTED",
    end: /^GRAND TOTAL SGF APPROPRIATIONS$/,
    anyCaseAfter: /^SUB-TOTAL GENERAL FUND$/,
  });

  it("finds the enacted column by its printed header", () => {
    expect(sheet.columnLabel).toBe("FY 2027 HOUSE PASSED/ENACTED");
    expect(() =>
      readLsaSheet(() => page1, [1], {
        columnHeader: "FY 2027 SENATE PASSED/ENACTED",
        end: /^GRAND TOTAL SGF APPROPRIATIONS$/,
      }),
    ).toThrow(/0 columns are headed/);
  });

  it("reads agency lines, leaves items and totals out, and keeps two-row labels", () => {
    expect(sheet.lines.map((l) => [l.label, l.amount])).toEqual([
      ["EXAMINERS OF PUBLIC ACCOUNTS", 11440704],
      ["LEGISLATURE", 27985159],
      ["WORKFORCE, ALABAMA DEPARTMENT OF (formerly, LABOR, DEPARTMENT OF)", 1606298],
      ["INDUSTRIAL DEVELOPMENT AUTHORITY, STATE", null],
      ["Employee Pay Raise - 2%", 16000000],
      ["COALITION AGAINST DOMESTIC VIOLENCE (SB162)", 169633],
    ]);
    expect(sheet.rows.find((r) => r.label.startsWith("Permanent"))?.kind).toBe("item");
    expect(sheet.total).toMatchObject({
      label: "GRAND TOTAL SGF APPROPRIATIONS",
      amount: 57201794,
    });
    expect(sheet.lines.reduce((a, l) => a + (l.amount ?? 0), 0)).toBe(sheet.total.amount);
    expect(sheet.rows.some((r) => r.label.includes("PORT AUTHORITY"))).toBe(false);
  });
});

describe("Executive Budget tables", () => {
  it("drops dot leaders from labels", () => {
    expect(tidyLabel("Abandoned Property ........................")).toBe("Abandoned Property");
    expect(tidyLabel("Interest - State Deposits...................")).toBe(
      "Interest - State Deposits",
    );
    expect(tidyLabel("Transfers and Reversions. ...............")).toBe("Transfers and Reversions");
  });

  // Eight columns ending at x 300, 360, ... 720; the Governor's General Fund is the seventh.
  const EDGES = [300, 360, 420, 480, 540, 600, 660, 720];
  const row = (top: number, text: string, figures: (string | null)[]) => [
    ...(text ? label(text, 20, top) : []),
    ...figures.flatMap((f, i) => (f === null ? [] : [fig(f, itemAt(EDGES, i), top)])),
  ];
  const eight = (gf: string | null) => ["1", "0", "1", "0", "1", "0", gf, "0"];
  const page = [
    ...label("STATE GENERAL FUND AND EARMARKED FUNDS BUDGET SUMMARY", 200, 10),
    ...label("GENERAL EARMARKED GENERAL EARMARKED GENERAL EARMARKED GENERAL EARMARKED", 260, 30),
    ...label("FUND FUNDS FUND FUNDS FUND FUNDS FUND FUNDS", 270, 40),
    ...label("I. Legislative", 20, 60),
    ...row(70, "Examiners of Public Accounts", eight("11,440,704")),
    ...row(80, "Legislature", eight("27,950,159")),
    ...row(90, "Total Legislative", eight("39,390,863")),
    ...label("III. Executive", 20, 100),
    ...row(110, "Court Costs-Act 558, 1957", eight("81")),
    ...label("Workforce, Alabama Department of", 20, 120),
    ...row(130, "(formerly Labor, Department of)", eight("1,406,298")),
    // A blank cell in the Governor's column.
    ...row(140, "Historic Blakeley Authority", eight(null)),
    ...row(150, "", ["0", null, null, null, null, null, null, null]),
    at("C-12", 400, 170),
  ];
  const page2 = [
    ...label("FUND FUNDS FUND FUNDS FUND FUNDS FUND FUNDS", 270, 40),
    ...label("TOTAL GEN FUND/OTHER/", 20, 60),
    ...row(70, "TRANSFERS", eight("40,797,242")),
    ...row(80, "Coalition/Domestic Violence", eight("169,633")),
    ...row(90, "Total Appropriations", eight("40,966,875")),
    ...row(100, "Port Authority", eight("3,500,000")),
  ];
  const pages: Record<number, Word[]> = { 1: page, 2: page2 };
  const table = readEbdTable((p) => recordEntry(pages, p), [1, 2], {
    header: /^FUND FUNDS FUND FUNDS/,
    columns: 8,
    end: /^Total Appropriations$/,
  });

  it("reads rows by column, joins wrapped labels and stops at the end row", () => {
    expect(table.lines.map((r) => [r.label, r.cells[6]])).toEqual([
      ["Examiners of Public Accounts", "11,440,704"],
      ["Legislature", "27,950,159"],
      ["Court Costs-Act 558, 1957", "81"],
      ["Workforce, Alabama Department of (formerly Labor, Department of)", "1,406,298"],
      ["Historic Blakeley Authority", null],
      ["Coalition/Domestic Violence", "169,633"],
    ]);
    expect(table.rows.map((r) => r.label)).toContain("TOTAL GEN FUND/OTHER/ TRANSFERS");
    expect(table.total.label).toBe("Total Appropriations");
  });

  it("drops footnote marks after figures in the receipts tables", () => {
    const edges = [300, 360, 420, 480, 540, 600];
    const receipts = [
      ...label("REVENUES FY 2017 FY 2018 FY 2019 FY 2020 FY 2021 FY 2022", 20, 30),
      ...label("Insurance Premium Tax", 20, 50),
      ...edges.flatMap((e, i) => [fig(i < 4 ? "30,993,296" : "0", e, 50), at("(1)", e + 8, 50)]),
      ...label("Utility Tax", 20, 55),
      ...edges.flatMap((e) => [fig("1,000", e, 55), at("(2)", e + 8, 55)]),
      ...label("Beer Tax ..........", 20, 60),
      ...edges.map((e) => fig("22,046,739", e, 60)),
      ...label("TOTALS", 20, 70),
      ...edges.map((e, i) => fig(i < 4 ? "53,040,035" : "22,046,739", e, 70)),
    ];
    const t = readEbdTable(() => receipts, [1], {
      header: /^REVENUES FY 2017 FY/,
      columns: 6,
      end: /^TOTALS$/,
      footnotes: true,
    });
    expect(t.lines.map((r) => [r.label, r.cells[5]])).toEqual([
      ["Insurance Premium Tax", "0"],
      ["Utility Tax", "1,000"],
      ["Beer Tax", "22,046,739"],
    ]);
    expect(() =>
      readEbdTable(() => receipts, [1], {
        header: /^REVENUES FY 2017 FY/,
        columns: 6,
        end: /^TOTALS$/,
      }),
    ).toThrow(/figure columns found/);
  });
});

describe("editions", () => {
  const ctx = (first: string): PlaceContext => ({
    doc: () => {
      throw new Error("unused");
    },
    pageText: () => first,
    json: () => null,
    htmlText: () => "",
  });

  it("reads the stage from the document's edition, not a column", () => {
    expect(
      editionStage(ctx("STATE OF ALABAMA\nEXECUTIVE\n BUDGET\nFISCAL YEAR\n 2027"), "d", 2027),
    ).toBe("proposed");
    expect(
      editionStage(
        ctx(
          "STATE GENERAL FUND APPROPRIATIONS COMPARISON SHEET FOR FY 2027 - SB146 (ACT 2026-383) 2026 REGULAR SESSION",
        ),
        "d",
        2027,
      ),
    ).toBe("adopted");
    expect(
      editionStage(
        ctx("EDUCATION TRUST FUND COMPARISON SHEET FOR FY 2023 - HB 135 (Act 2022-393)"),
        "d",
        2023,
      ),
    ).toBe("adopted");
    expect(() =>
      editionStage(ctx("STATE OF ALABAMA EXECUTIVE BUDGET FISCAL YEAR 2026"), "d", 2027),
    ).toThrow(/fiscal 2026/);
    // A comparison sheet of a bill that is not yet an act (the Governor's recommendation edition).
    expect(() =>
      editionStage(
        ctx("STATE GENERAL FUND APPROPRIATIONS COMPARISON SHEET FOR FY 2027 - SB146/HB218"),
        "d",
        2027,
      ),
    ).toThrow(/not an Executive Budget/);
  });
});
