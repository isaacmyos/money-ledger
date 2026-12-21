// Texas's layout reader (pipeline/tax-breaks/tx/layout.ts) on lines as pdftotext -layout prints
// them: names that wrap around their figures, sections that wrap, sections with parts and their
// "Total for" lines, and the report's marks.
import { describe, expect, it } from "vitest";
import { readTable, segments, txCell } from "../../pipeline/tax-breaks/tx/layout.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

const YEARS = "2025       2026       2027       2028       2029       2030";

const sample = [
  "   Table 2",
  "   Value of Sales Tax Exemptions",
  "   Fiscal 2025 to 2030 – In millions of dollars",
  "    Tax Code",
  `                                               Exemption                              ${YEARS}`,
  "    Section",
  "    151.302    Sales for resale                                                        cbe        cbe        cbe        cbe        cbe        cbe",
  "    151.308    Items taxed by other law",
  "               Crude oil                                                                0.0        0.0        0.0        0.0        0.0        0.0",
  "               Motor vehicles                                                       6,345.5    6,475.4    6,608.6    6,745.0    6,884.1    7,026.3",
  "               Total for items taxed by other law                                   6,345.5    6,475.4    6,608.6    6,745.0    6,884.1    7,026.3",
  "    151.325    Basic fee for internet access service",
  "    151.326    Clothing and footwear for a limited period                                85.1       91.2       97.0      102.8      108.8      115.2",
  "    151.3186   Property used in cable television, internet access or telecommunications      50.0       50.0       50.0       50.0       50.0       50.0",
  "               services",
  "    151.3595   Property used in certain large data center projects                          **         **         **         **         **         **",
  "   Total                                                                                 6,480.6    6,616.6    6,755.6    6,897.8    7,042.9    7,191.5",
  "  * Amount is negligible.",
  "",
  "   Table 7",
  "     Credits and Refunds",
  `      Tax Code Section                                         Item                                         ${YEARS}`,
  "                              Optional subtraction of $1 million from total revenue for determi-",
  "      171.101(a)(1)(B)(i)                                                                              13.6      13.6      13.6       13.5      13.5      13.5",
  "                              nation of taxable margin",
  "      171.602 -",
  "                              Tax credit for a clean energy project                                            0.0       0.0       0.0       0.0       0.0       0.0",
  "      Subchapter L",
  "      Total                   Credits and Refunds                                                           $13.6     $13.6     $13.6     $13.5     $13.5     $13.5",
  "     Note: Totals may not sum due to rounding.",
].join("\n");

describe("Texas layout reader", () => {
  const segs = segments(sample);

  it("maps the report's marks, never to zero", () => {
    expect(txCell("*", "t")).toBe("small");
    expect(txCell("**", "t")).toBe("incl");
    expect(txCell("cbe", "t")).toBe("na");
    expect(txCell("$1,234.5", "t")).toBe(1_234_500_000);
    expect(txCell("0.0", "t")).toBe(0);
  });

  it("rebuilds sections with parts, blank lines and wrapped names", () => {
    const t = readTable(
      2,
      segs.filter((s) => s.table === 2),
      true,
    );
    expect(t.rows.map((r) => [r.ref, r.name, r.group])).toEqual([
      ["151.302", "Sales for resale", null],
      ["151.308", "Crude oil", "Items taxed by other law"],
      ["151.308", "Motor vehicles", "Items taxed by other law"],
      ["151.325", "Basic fee for internet access service", null],
      ["151.326", "Clothing and footwear for a limited period", null],
      [
        "151.3186",
        "Property used in cable television, internet access or telecommunications services",
        null,
      ],
      ["151.3595", "Property used in certain large data center projects", null],
    ]);
    // The line printed with no figure or mark is no estimate, not zero.
    expect(itemAt(t.rows, 3).values).toEqual(["na", "na", "na", "na", "na", "na"]);
    expect(t.subtotals.map((s) => [s.label, s.of])).toEqual([
      ["Total for items taxed by other law", [1, 2]],
      ["Total", [0, 1, 2, 3, 4, 5, 6]],
    ]);
  });

  it("joins names that wrap around their figures and sections that wrap", () => {
    const t = readTable(
      7,
      segs.filter((s) => s.table === 7),
      true,
    );
    expect(t.rows.map((r) => [r.ref, r.name, r.group])).toEqual([
      [
        "171.101(a)(1)(B)(i)",
        "Optional subtraction of $1 million from total revenue for determination of taxable margin",
        "Credits and Refunds",
      ],
      ["171.602 - Subchapter L", "Tax credit for a clean energy project", "Credits and Refunds"],
    ]);
    expect(firstOf(t.subtotals).values[0]).toBe(13_600_000);
  });
});
