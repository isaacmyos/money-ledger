// The second reading (pdf_numbers.py) closes digits that pdfplumber sets apart, and reports both
// the line as printed and with the gaps closed.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { hasPdfplumber } from "../../pipeline/lib/pdf.ts";
import { parseJson } from "../../shared/read-json.ts";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "../../pipeline/lib/pdf_numbers.py");

/** Run closed() and numbers() from pdf_numbers.py on each line (no pdfplumber needed). */
const reading = z.array(
  z.object({
    closed: z.string(),
    numbers: z.array(z.number()),
    closedNumbers: z.array(z.number()),
  }),
);

function read(lines: string[]): z.infer<typeof reading> {
  const code = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("pdf_numbers", sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps([{"closed": m.closed(l), "numbers": m.numbers(l), "closedNumbers": m.numbers(m.closed(l))} for l in json.loads(sys.argv[2])]))
`;
  const out = execFileSync("python3", ["-I", "-c", code, SCRIPT, JSON.stringify(lines)], {
    encoding: "utf8",
  });
  return parseJson(out, reading, "pdf_numbers.py");
}

describe("pdf_numbers.py split digits", () => {
  it("closes a lone first digit before the two digits that end the line (Illinois's walkdown)", () => {
    const [utility, lottery] = read(["Public Utility Taxes 7 04", "Lottery 8 27"]);
    expect(utility?.closed).toBe("Public Utility Taxes 704");
    expect(utility?.closedNumbers).toEqual([704]);
    expect(lottery?.closedNumbers).toEqual([827]);
    // As printed, the line still reads as two figures, so both readings are reported.
    expect(utility?.numbers).toEqual([7, 4]);
  });

  it("leaves other lines alone", () => {
    const lines = [
      "Lottery 827",
      "Sales Taxes 1 23",
      "Income 12 34",
      "Total 10 50 75",
      "Rate 3.5 12",
      "Fees 1,204 12",
      "Fees 9 12 ",
    ];
    const out = read(lines);
    expect(out[0]?.closed).toBe("Lottery 827");
    expect(out[2]?.closed).toBe("Income 12 34");
    expect(out[3]?.closed).toBe("Total 10 50 75");
    expect(out[4]?.closed).toBe("Rate 3.5 12");
    expect(out[5]?.closed).toBe("Fees 1,204 12");
  });

  it("keeps the earlier closings", () => {
    const [a, b, c] = read(["Total 2 23,849,039", "Total 6 ,960,004", "( 1,234)"]);
    expect(a?.closedNumbers).toEqual([223849039]);
    expect(b?.closedNumbers).toEqual([6960004]);
    expect(c?.closedNumbers).toEqual([-1234]);
  });
});

// North Carolina's Tables 3 and 5 (2023-25, 2025-27 and 2026-27 books) are printed sideways on
// portrait pages (/Rotate 0, characters not upright): pdfplumber returns each printed line with its
// characters reversed ("549,165,049,21" for 12,940,561,945). The fixture is a two-page PDF with the
// same layout: page 1 upright, page 2 an upright title over a table printed sideways.
describe("pdf_numbers.py sideways pages", () => {
  const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures/sideways-table.pdf");
  const read = (...pages: number[]): Record<string, number[]> =>
    parseJson(
      execFileSync("python3", ["-I", SCRIPT, FIXTURE, ...pages.map(String)], { encoding: "utf8" }),
      z.record(z.string(), z.array(z.number())),
      "the reader's figures",
    );

  it.skipIf(!hasPdfplumber())("reads the figures of a table printed sideways", () => {
    const page2 = read(2)["2"] ?? [];
    for (const figure of [12940561945, 13250001222, 549165049210]) expect(page2).toContain(figure);
    // pdfplumber alone reads these lines backwards; the page's own text is still reported.
    expect(page2).toContain(54916504921);
  });

  it.skipIf(!hasPdfplumber())("reads an upright page exactly as before", () => {
    expect(read(1)["1"]).toEqual([2, 2, 1234, 1234]);
  });
});
