// Dallas's budget book reader (pipeline/budgets/tx-dallas/books.ts): rows rebuilt from the words'
// positions on the page, for labels wrapped around their figures, and refusal of what it cannot
// place. The words below copy the geometry of the adopted books' pages (points from the top).
import { describe, expect, it } from "vitest";
import {
  linesOf,
  parseBboxWords,
  readBoxTable,
  type BoxTableSpec,
  type BoxWord,
} from "../../pipeline/budgets/tx-dallas/books.ts";

/** A line of words at height y: label words from x = 75, figures from x = 220, 60 points apart. */
function line(y: number, label: string, figures: string[] = [], h = 11.2): BoxWord[] {
  const words: BoxWord[] = [];
  let x = 75;
  for (const text of label.split(" ").filter((w) => w !== "")) {
    words.push({ text, xMin: x, yMin: y, xMax: x + 5 * text.length, yMax: y + h });
    x += 5 * text.length + 3;
  }
  figures.forEach((text, i) =>
    words.push({ text, xMin: 220 + 60 * i, yMin: y, xMax: 270 + 60 * i, yMax: y + h }),
  );
  return words;
}

const HEADER = line(93, "Department Budget Forecast Budget Planned");
const SPEC: BoxTableSpec = {
  start: /Budget\s+Forecast\s+Budget\s+Planned/,
  end: /^General Fund Total$/,
  columns: 4,
  headings: /^(General Fund|Management Services)$/,
};
const FIGS = (n: number) => [`${n},000`, `${n},100`, `${n},200`, `${n},300`];

describe("parseBboxWords", () => {
  it("reads words and their boxes, entities decoded", () => {
    const html =
      '<word xMin="78.4" yMin="121.2" xMax="140.0" yMax="132.4">City</word>\n' +
      '<word xMin="142.0" yMin="121.2" xMax="190.0" yMax="132.4">Attorney&apos;s</word>\n' +
      '<word xMin="200.0" yMin="121.2" xMax="220.0" yMax="132.4">&amp;</word>';
    const words = parseBboxWords(html);
    expect(words.map((w) => w.text)).toEqual(["City", "Attorney's", "&"]);
    expect(words[0]).toMatchObject({ xMin: 78.4, yMin: 121.2, yMax: 132.4 });
  });
});

describe("linesOf", () => {
  it("groups words by baseline, left to right", () => {
    const words = [...line(121.2, "Library", ["1"]), ...line(135.5, "Judiciary")].reverse();
    expect(linesOf(words).map((l) => l.text)).toEqual(["Library 1", "Judiciary"]);
  });
  it("joins words set a little lower on a slide when given a tolerance", () => {
    const words = [...line(102.7, "General Fund"), ...line(106.2, "", ["1,437,039,483"])];
    expect(linesOf(words)).toHaveLength(2);
    expect(linesOf(words, 4)).toHaveLength(1);
  });
});

describe("readBoxTable", () => {
  it("reads single-line rows, skips headings and returns the total last", () => {
    const words = [
      ...HEADER,
      ...line(107, "General Fund"),
      ...line(121.2, "City Attorney's Office", FIGS(23)),
      ...line(135.5, "Library", FIGS(43)),
      ...line(149.7, "General Fund Total", FIGS(66)),
      ...line(170, "Enterprise Funds"),
    ];
    const rows = readBoxTable(words, SPEC);
    expect(rows.map((r) => r.label)).toEqual([
      "City Attorney's Office",
      "Library",
      "General Fund Total",
    ]);
    expect(rows[1]?.figures).toEqual(FIGS(43));
  });

  it("joins a label wrapped around its centred figures (lines above and below)", () => {
    // "Dallas Police" / "Department" 10 points apart, the figures centred between them; the next
    // row's label starts 14 points later.
    const words = [
      ...HEADER,
      ...line(249.3, "Dallas Police"),
      ...line(259.3, "Department"),
      ...line(254.3, "", FIGS(758)),
      ...line(273.3, "Data Analytics &"),
      ...line(283.3, "Business Intelligence"),
      ...line(278.3, "", FIGS(5)),
      ...line(297.3, "General Fund Total", FIGS(763)),
    ];
    expect(readBoxTable(words, SPEC).map((r) => r.label)).toEqual([
      "Dallas Police Department",
      "Data Analytics & Business Intelligence",
      "General Fund Total",
    ]);
  });

  it("gathers a label wrapped over four lines under a heading", () => {
    const words = [
      ...HEADER,
      ...line(350, "Library", FIGS(43)),
      ...line(364.2, "Management Services"),
      ...line(378.5, "Office of"),
      ...line(388.5, "Communications &"),
      ...line(398.5, "Customer"),
      ...line(408.5, "Experience/311"),
      ...line(393.5, "", FIGS(9)),
      ...line(422.6, "General Fund Total", FIGS(52)),
    ];
    expect(readBoxTable(words, SPEC).map((r) => r.label)).toEqual([
      "Library",
      "Office of Communications & Customer Experience/311",
      "General Fund Total",
    ]);
  });

  it("joins a label wrapped below its figures when the gap allows it, and leaves out subtotals", () => {
    const words = [
      ...HEADER,
      ...line(164.8, "Government Performance & Financial", FIGS(187)),
      ...line(179.2, "Management"),
      ...line(194.1, "Total Operating Budget", FIGS(240)),
      ...line(209, "General Fund Total", FIGS(240)),
    ];
    const spec = { ...SPEC, skip: /^Total Operating Budget$/ };
    // At the default gap "Management" belongs to no row, which stops the place.
    expect(() => readBoxTable(words, spec)).toThrow(/"Management" belongs to no row/);
    expect(readBoxTable(words, { ...spec, cellGap: 14.6 }).map((r) => r.label)).toEqual([
      "Government Performance & Financial Management",
      "General Fund Total",
    ]);
  });

  it("gives a line of figures with no label the heading just above it", () => {
    const words = [
      ...line(110, "BALANCE REVENUES EXPENDITURES BALANCE"),
      ...line(121.1, "GENERAL FUND"),
      ...line(134.9, "", FIGS(1437)),
      ...line(146.9, "ENTERPRISE FUNDS"),
      ...line(160.7, "Aviation", FIGS(112)),
      ...line(175, "TOTAL CITY FUNDS", FIGS(1549)),
    ];
    const rows = readBoxTable(words, {
      start: /BALANCE\s+REVENUES/,
      end: /^TOTAL CITY FUNDS$/,
      columns: 4,
      headings: /^(GENERAL FUND|ENTERPRISE FUNDS)$/,
    });
    expect(rows.map((r) => r.label)).toEqual(["GENERAL FUND", "Aviation", "TOTAL CITY FUNDS"]);
  });

  it("keeps a figure-like word at the start of a label ('- 911') as label", () => {
    const words = [
      ...HEADER,
      ...line(121.2, "Information & Technology Services"),
      ...line(131.2, "- 911", FIGS(18)),
      ...line(150, "General Fund Total", FIGS(18)),
    ];
    expect(readBoxTable(words, SPEC)[0]?.label).toBe("Information & Technology Services - 911");
  });

  it("refuses a row with too few figures above the total, but not below it", () => {
    const bad = [
      ...HEADER,
      ...line(121.2, "Library", ["43,000", "43,100"]),
      ...line(135.5, "General Fund Total", FIGS(43)),
    ];
    expect(() => readBoxTable(bad, SPEC)).toThrow(/has 2 figures, expected 4/);
    const below = [
      ...HEADER,
      ...line(121.2, "Library", FIGS(43)),
      ...line(135.5, "General Fund Total", FIGS(43)),
      ...line(160, "Core, $80,282,181 4.2%"),
    ];
    expect(readBoxTable(below, SPEC)).toHaveLength(2);
  });

  it("refuses a missing header or total row", () => {
    const words = [...HEADER, ...line(121.2, "Library", FIGS(43))];
    expect(() => readBoxTable(words, { ...SPEC, start: /Adopted/ })).toThrow(/header/);
    expect(() => readBoxTable(words, SPEC)).toThrow(/total row/);
    expect(readBoxTable(words, { ...SPEC, continues: true })).toHaveLength(1);
  });

  it("reads only the words in a band beside other text", () => {
    const words = [
      ...HEADER,
      ...line(121.2, "Library", FIGS(43)),
      { text: "District", xMin: 600, yMin: 121.2, xMax: 640, yMax: 132.4 },
      { text: "8", xMin: 645, yMin: 121.2, xMax: 650, yMax: 132.4 },
      ...line(135.5, "General Fund Total", FIGS(43)),
    ];
    expect(() => readBoxTable(words, SPEC)).toThrow();
    expect(readBoxTable(words, { ...SPEC, x: [0, 500] })[0]?.figures).toEqual(FIGS(43));
  });
});
