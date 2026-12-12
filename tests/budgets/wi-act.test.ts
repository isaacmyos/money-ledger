// Wisconsin's reader for the enacted budget act (pipeline/budgets/wi/act.ts): amounts with "−0−",
// the summary of appropriations by funding source, the schedule's department and state totals
// (a totals block running onto the next page), and partial vetoes (struck amounts, amounts written
// in, refusal of a written-in amount larger than the struck one). With the acts cached and
// pdfplumber installed, it also confirms from the PDF's colours (veto_scan.py) that the vetoes the
// place file declares are every struck or written-in amount in each act's schedule.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  amountOf,
  amountsOn,
  folio,
  readFundSummary,
  readSchedule,
  readVeto,
  summarySource,
  type ScheduleVeto,
} from "../../pipeline/budgets/wi/act.ts";
import { ENACTED_ACTS, VETOES } from "../../pipeline/budgets/wi/55.ts";
import { hasPdfplumber } from "../../pipeline/budgets/lib/pdf.ts";
import { ROOT, hasPdftotext, rawCached } from "./raw-cache.ts";

const pages = (texts: Record<number, string>) => (p: number) => {
  const text = texts[p];
  if (text === undefined) throw new Error(`no page ${p}`);
  return text;
};

describe("amounts", () => {
  it("reads figures and −0−", () => {
    expect(amountOf("12,349,500")).toBe(12349500);
    expect(amountOf("−0−")).toBe(0);
    expect(() => amountOf("12.5")).toThrow();
    expect(
      amountsOn("   (a) General program operations   GPR   A   4,276,200   −0−   Vetoed"),
    ).toEqual(["4,276,200", "−0−"]);
    expect(amountsOn("   GENERAL PURPOSE REVENUE   $ 22,656,252,700   $ 21,041,881,400")).toEqual([
      "22,656,252,700",
      "21,041,881,400",
    ]);
  });

  it("reads the running head's page number", () => {
    expect(folio("2023 Wisconsin Act 19        − 22 −        2023 Senate Bill 70\nx")).toBe("22");
    expect(folio("   Date of enactment: July 5, 2023")).toBeNull();
  });

  it("places schedule sources in the summary's rows", () => {
    expect(summarySource("GPR")).toBe("General Purpose Revenue");
    expect(summarySource("PR−S")).toBe("Program Revenue");
    expect(summarySource("PR−F")).toBe("Federal Revenue");
    expect(summarySource("SEG−F")).toBe("Federal Revenue");
    expect(summarySource("SEG−L")).toBe("Segregated Revenue");
  });
});

const SUMMARY = [
  "2023 Senate Bill 70        − 9 −        2023 Wisconsin Act 19",
  "                 SUMMARY OF APPROPRIATIONS — ALL FUNDS",
  "                                      2023−24             2024−25",
  "   General Purpose Revenue        $ 22,656,252,700    $ 21,041,881,400",
  "   Federal Revenue                $ 13,974,638,000    $ 13,919,472,400",
  "          Program                 (12,833,045,700)    (12,761,054,600)",
  "   Program Revenue                $ 7,469,573,100      $ 7,401,325,400",
  "         State                     (6,462,751,000)      (6,381,080,800)",
  "   Segregated Revenue             $ 5,076,060,500     $ 5,876,073,700",
  "   GRAND TOTAL                    $ 49,176,524,300    $ 48,238,752,900",
].join("\n");

describe("readFundSummary", () => {
  it("reads the four sources and the grand total, passing over their parts", () => {
    const s = readFundSummary(pages({ 9: SUMMARY }), [9]);
    expect(s.sources.map((r) => r.label)).toEqual([
      "General Purpose Revenue",
      "Federal Revenue",
      "Program Revenue",
      "Segregated Revenue",
    ]);
    expect(s.sources[2]?.figures).toEqual(["7,469,573,100", "7,401,325,400"]);
    expect(s.total.figures).toEqual(["49,176,524,300", "48,238,752,900"]);
  });

  it("refuses a summary missing a source", () => {
    const text = SUMMARY.split("\n")
      .filter((l) => !l.includes("Federal Revenue"))
      .join("\n");
    expect(() => readFundSummary(pages({ 9: text }), [9])).toThrow(/sources/);
  });
});

const SCHEDULE_1 = [
  "2023 Wisconsin Act 19        − 18 −        2023 Senate Bill 70",
  "   SECTION 51. 20.005 (3) of the statutes is repealed and recreated to read:",
  "   20.190 State Fair Park Board",
  "      Figure: 20.005 (3)",
  "    STATUTE, AGENCY AND PURPOSE        SOURCE   TYPE     2023−2024     2024−2025",
  "    20.115 Agriculture, Trade and Consumer Protection, Department of",
  "        (a) General program operations   GPR   A   1,000   1,000",
  "                          20.115 DEPARTMENT TOTALS",
  "   GENERAL PURPOSE REVENUE                       1,000         1,000",
].join("\n");
const SCHEDULE_2 = [
  "2023 Senate Bill 70        − 19 −        2023 Wisconsin Act 19",
  "    STATUTE, AGENCY AND PURPOSE        SOURCE   TYPE     2023−2024     2024−2025",
  "   PROGRAM REVENUE                               500           −0−",
  "   TOTAL−ALL SOURCES                             1,500         1,000",
  "    20.144 Financial Institutions, Department of",
  "        (g) General program operations   PR   A   200   300",
  "                          20.144 DEPARTMENT TOTALS",
  "   PROGRAM REVENUE                               200           300",
  "   TOTAL−ALL SOURCES                             200           300",
  "               STATE TOTALS                      1,700         1,300",
  "               GENERAL PURPOSE REVENUE           1,000         1,000",
].join("\n");

describe("readSchedule", () => {
  it("reads department totals across a page break, and the state totals", () => {
    const s = readSchedule(pages({ 18: SCHEDULE_1, 19: SCHEDULE_2 }), 18, 19);
    expect(
      s.departments.map((d) => [d.number, d.name, d.gpr?.figures ?? null, d.total.figures]),
    ).toEqual([
      [
        "20.115",
        "Agriculture, Trade and Consumer Protection, Department of",
        ["1,000", "1,000"],
        ["1,500", "1,000"],
      ],
      ["20.144", "Financial Institutions, Department of", null, ["200", "300"]],
    ]);
    // The heading before "Figure: 20.005 (3)" is statute text, not the schedule.
    expect(s.departments.some((d) => d.number === "20.190")).toBe(false);
    expect(s.stateTotal.figures).toEqual(["1,700", "1,300"]);
    expect(s.stateGpr.figures).toEqual(["1,000", "1,000"]);
    expect(s.pages).toEqual([18, 19]);
  });

  it("refuses a schedule with no state totals", () => {
    expect(() => readSchedule(pages({ 18: SCHEDULE_1 }), 18, 18)).toThrow(/STATE TOTALS/);
  });
});

const VETO_PAGE = [
  "2023 Senate Bill 70        − 124 −        2023 Wisconsin Act 19",
  "    (4)     JOINT COMMITTEE ON FINANCE SUPPLEMENTAL APPROPRIATIONS",
  "        (a) General purpose revenue funds                          216,790,500                        Vetoed",
  "             general program supplementation GPR        B          213,440,500         20,349,100     In Part",
  "        (jc) Echo Lake dam grant                  GPR       C       1,000,000             −0−     Vetoed",
].join("\n");

describe("readVeto", () => {
  const written: ScheduleVeto = {
    page: 124,
    agency: "20.865",
    appropriation: "(4) (a)",
    source: "GPR",
    struck: { line: /\(a\) General purpose revenue funds\s+[\d,]+\s+Vetoed/, years: [0] },
    written: { line: /general program supplementation\s+GPR\s+B/, positions: [0] },
  };

  it("subtracts the written-in amount from the struck one, in the struck year only", () => {
    const r = readVeto(pages({ 124: VETO_PAGE }), written);
    expect(r.cut).toEqual([3350000, 0]);
    expect(r.struck).toEqual([{ year: 0, figure: "216,790,500" }]);
    expect(r.written).toEqual([{ year: 0, figure: "213,440,500" }]);
  });

  it("removes the whole amount of a line struck with nothing written in", () => {
    const r = readVeto(pages({ 124: VETO_PAGE }), {
      page: 124,
      agency: "20.370",
      appropriation: "(4) (jc)",
      source: "GPR",
      struck: { line: /\(jc\) Echo Lake dam grant/, years: [0, 1] },
    });
    expect(r.cut).toEqual([1000000, 0]);
  });

  it("refuses a written-in amount larger than the struck one", () => {
    const text = VETO_PAGE.replace("213,440,500", "316,790,500");
    expect(() => readVeto(pages({ 124: text }), written)).toThrow(/can only reduce/);
  });

  it("refuses a line pattern that matches no line, or the wrong number of amounts", () => {
    expect(() =>
      readVeto(pages({ 124: VETO_PAGE }), { ...written, struck: { line: /nothing/, years: [0] } }),
    ).toThrow(/0 lines/);
    expect(() =>
      readVeto(pages({ 124: VETO_PAGE }), {
        ...written,
        struck: { ...written.struck, years: [0, 1] },
      }),
    ).toThrow(/struck amounts/);
  });
});

const canScan = rawCached("55") && hasPdftotext() && hasPdfplumber();

describe.skipIf(!canScan)("declared vetoes are every red or boxed amount in the schedule", () => {
  for (const act of ENACTED_ACTS) {
    it(
      act.doc.id,
      () => {
        const path = join(ROOT, "data", "raw", "budgets", "55", act.doc.file);
        const out = execFileSync(
          "python3",
          [
            "-I",
            join(ROOT, "pipeline", "budgets", "wi", "veto_scan.py"),
            path,
            String(act.schedulePages[0]),
            String(act.schedulePages[1]),
          ],
          { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
        );
        const scanned = (JSON.parse(out) as { page: number; kind: string; figure: string }[])
          .map((x) => `${x.kind} p${x.page} ${amountOf(x.figure)}`)
          .sort();
        const pageText = (p: number) =>
          execFileSync("pdftotext", ["-layout", "-f", String(p), "-l", String(p), path, "-"], {
            encoding: "utf8",
          });
        const declared = (VETOES[act.doc.id] ?? [])
          .flatMap((v) => {
            const r = readVeto(pageText, v);
            return [
              ...r.struck.map((s) => `struck p${v.page} ${amountOf(s.figure)}`),
              ...r.written.map((w) => `written p${v.page} ${amountOf(w.figure)}`),
            ];
          })
          .sort();
        expect(declared).toEqual(scanned);
      },
      120_000,
    );
  }
});
