// The reader for Metro Nashville's marked-up budget ordinance (pipeline/budgets/tn-nashville/
// ordinance.ts): the Council's figure is underlined and the Mayor's recommended figure is printed
// struck through below it. These cases build pages word by word, as marks.py reports them.
import { describe, expect, it } from "vitest";
import {
  adoptedOf,
  figureAmount,
  joinSplitFigures,
  linesOf,
  recommendedOf,
  rowsOf,
  type MarkedWord,
} from "../../pipeline/budgets/tn-nashville/ordinance.ts";

let top = 100;
/** One printed line: a label at the left and figures right-aligned at the given ends. */
function line(
  label: string,
  figures: { text: string; right: number; struck?: boolean; under?: boolean }[],
  marks: { struck?: boolean; under?: boolean } = {},
): MarkedWord[] {
  top += 10;
  const words: MarkedWord[] = [];
  let x = 20;
  for (const text of label.split(" ").filter((t) => t !== "")) {
    const width = text.length * 4;
    words.push({
      text,
      x0: x,
      x1: x + width,
      top,
      bottom: top + 8,
      struck: !!marks.struck,
      under: !!marks.under,
    });
    x += width + 2;
  }
  for (const f of figures)
    words.push({
      text: f.text,
      x0: f.right - f.text.length * 4,
      x1: f.right,
      top,
      bottom: top + 8,
      struck: !!f.struck,
      under: !!f.under,
    });
  return words;
}

const region = (words: MarkedWord[]) => linesOf(words).map((l) => ({ page: 7, line: l }));
const spec = { pages: [7], column: -1, labelsBefore: -1, end: /^TOTAL$/ };

describe("Nashville ordinance reader", () => {
  it("reads the Council's figure and the Mayor's struck figure under it", () => {
    const words = [
      ...line("1031 Police Department", [{ text: "$346,039,600", right: 560 }]),
      ...line("1032 Fire Department", [{ text: "238,751,500", right: 560, under: true }]),
      ...line("", [{ text: "238,350,000", right: 560, struck: true }]),
      ...line("TBD Community Housing Program", [{ text: "300,000", right: 560, under: true }], {
        under: true,
      }),
      ...line("1001101309 Contingency Account", [{ text: "0", right: 560, under: true }], {
        struck: true,
      }),
      ...line("", [{ text: "100,000", right: 560, struck: true }]),
      ...line("TOTAL", [{ text: "$585,091,100", right: 560, under: true }]),
      ...line("", [{ text: "$584,489,600", right: 560, struck: true }]),
    ];
    const table = rowsOf(region(words), spec, "test");
    expect(table.rows.map((r) => [r.label, adoptedOf(r), recommendedOf(r)])).toEqual([
      ["1031 Police Department", 346039600, 346039600],
      ["1032 Fire Department", 238751500, 238350000],
      ["TBD Community Housing Program", 300000, null],
      ["1001101309 Contingency Account", null, 100000],
    ]);
    expect([adoptedOf(table.total), recommendedOf(table.total)]).toEqual([585091100, 584489600]);
  });

  it("gives a subtotal printed between its two figures its label", () => {
    const words = [
      ...line("1001101566 Contingency Utility Increase", [{ text: "725,000", right: 560 }]),
      ...line("", [{ text: "1,460,000", right: 560, under: true }]),
      ...line("Subtotal Administration Contingency", []),
      ...line("", [{ text: "2,610,000", right: 560, struck: true }]),
      ...line("TOTAL", [{ text: "1,460,000", right: 560 }]),
    ];
    const table = rowsOf(region(words), spec, "test");
    expect(table.rows.map((r) => [r.label, r.value, r.struckValue])).toEqual([
      ["1001101566 Contingency Utility Increase", "725,000", null],
      ["Subtotal Administration Contingency", "1,460,000", "2,610,000"],
    ]);
  });

  it("gives a struck figure beside a footnote's last line to the row above", () => {
    const words = [
      ...line("07 Planning Commission", [{ text: "10,075,600", right: 560, under: true }]),
      ...line("appropriations.", [{ text: "9,933,300", right: 560, struck: true }]),
      ...line("TOTAL", [{ text: "10,075,600", right: 560 }]),
    ];
    const [row] = rowsOf(region(words), spec, "test").rows;
    expect([row?.label, row?.value, row?.struckValue]).toEqual([
      "07 Planning Commission",
      "10,075,600",
      "9,933,300",
    ]);
  });

  it("stops on a struck figure that belongs to no row", () => {
    const words = [
      ...line("", [{ text: "9,933,300", right: 560, struck: true }]),
      ...line("TOTAL", [{ text: "1", right: 560 }]),
      ...line("x", [{ text: "2", right: 560 }]),
      ...line("y", [{ text: "3", right: 560 }]),
    ];
    expect(() => rowsOf(region(words), spec, "test")).toThrow(/belongs to no row/);
  });

  it("rejoins a figure pdfplumber split where the PDF spaces its digits", () => {
    const at = (text: string, x0: number, x1: number): MarkedWord => ({
      text,
      x0,
      x1,
      top: 0,
      bottom: 8,
      struck: false,
      under: true,
    });
    expect(
      joinSplitFigures([at("7", 500, 504), at("7,471,100", 504.5, 540)]).map((w) => w.text),
    ).toEqual(["77,471,100"]);
    expect(
      joinSplitFigures([at("1", 500, 504), at(",460,000", 504.2, 540)]).map((w) => w.text),
    ).toEqual(["1,460,000"]);
    expect(
      joinSplitFigures([at("2027", 400, 420), at("1,000", 500, 520)]).map((w) => w.text),
    ).toEqual(["2027", "1,000"]);
  });

  it("reads printed figures", () => {
    expect(figureAmount("$1,893,972,800")).toBe(1893972800);
    expect(figureAmount("(17,289,900)")).toBe(-17289900);
    expect(figureAmount("--")).toBeNull();
  });
});
