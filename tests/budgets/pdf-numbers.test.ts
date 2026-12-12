// The second reading (pdf_numbers.py) closes digits that pdfplumber sets apart, and reports both
// the line as printed and with the gaps closed.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../pipeline/budgets/lib/pdf_numbers.py",
);

/** Run closed() and numbers() from pdf_numbers.py on each line (no pdfplumber needed). */
function read(lines: string[]): { closed: string; numbers: number[]; closedNumbers: number[] }[] {
  const code = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("pdf_numbers", sys.argv[1])
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
print(json.dumps([{"closed": m.closed(l), "numbers": m.numbers(l), "closedNumbers": m.numbers(m.closed(l))} for l in json.loads(sys.argv[2])]))
`;
  return JSON.parse(
    execFileSync("python3", ["-I", "-c", code, SCRIPT, JSON.stringify(lines)], {
      encoding: "utf8",
    }),
  );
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
