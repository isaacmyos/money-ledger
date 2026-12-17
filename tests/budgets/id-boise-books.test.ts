// Boise's readers (pipeline/budgets/id-boise/1608830.ts): the edition footer, page labels, display
// names for the small-capitals face, the Authorized Staffing Levels figures and the news release
// figures, on lines copied from the City's books and releases.
import { describe, expect, it } from "vitest";
import {
  displayName,
  folio,
  footerEdition,
  newsFigure,
  staffingFigure,
} from "../../pipeline/budgets/id-boise/1608830.ts";
import { nameKey } from "../../pipeline/budgets/lib/normalize.ts";

describe("Boise edition footer", () => {
  it("reads the adopted edition and year from both footer forms", () => {
    expect(footerEdition("FY 2027 Adopted BUdGet                  51")).toEqual({
      fiscalYear: 2027,
      edition: "adopted",
    });
    expect(footerEdition("   | Adopted FY 2022 Budget              33")).toEqual({
      fiscalYear: 2022,
      edition: "adopted",
    });
  });

  it("finds no edition on a page without the footer", () => {
    expect(footerEdition("FY 2027 Proposed Budget")).toBeNull();
    expect(footerEdition("City of Boise, Idaho     32")).toBeNull();
  });
});

describe("Boise page labels", () => {
  it("takes the printed page number from the footer, on either side", () => {
    expect(folio("rows\n50                    FY 2027 Adopted BUdGet\n", 52)).toBe(
      "printed page 50",
    );
    expect(folio("rows\nFY 2027 Adopted BUdGet               51\n", 53)).toBe("printed page 51");
    expect(folio("rows\n  | Adopted FY 2022 Budget        33\n", 34)).toBe("printed page 33");
  });

  it("falls back to the PDF page", () => {
    expect(folio("rows only\n", 7)).toBe("PDF page 7");
  });
});

describe("Boise display names", () => {
  it("restores the capitals the small-capitals face drops, without changing the key", () => {
    for (const [printed, name] of [
      ["parks and Recreation", "Parks and Recreation"],
      ["police", "Police"],
      ["Housing - HUd Funds", "Housing - HUD Funds"],
      ["Contractual Services*", "Contractual Services"],
      ["Mayor - Comm. engagement", "Mayor - Comm. Engagement"],
      ["Arts and History", "Arts and History"],
    ] as const) {
      expect(displayName(printed)).toBe(name);
      expect(nameKey(displayName(printed))).toBe(nameKey(printed));
    }
  });
});

describe("Boise Authorized Staffing Levels", () => {
  const fy2027 = [
    "    General Fund                41.28          0.23           0.00         41.51",
    " total",
    "    All Funds                2,140.75         13.90          24.00      2,178.65",
    "  Summary totals by Fund",
    " tax Funds",
    "     General Fund           1,579.28           6.43          (4.70)     1,581.01",
  ].join("\n");

  it("reads the General Fund row of the summary, not a department's General Fund row", () => {
    const f = staffingFigure(fy2027, /^\s*General Fund\s+[\d(]/, /Summary Totals by Fund/i);
    expect(f.amount).toBe(1581.01);
    expect(f.label).toBe("General Fund");
  });

  it("drops the FY 2025 Comments column's n/a", () => {
    const line =
      "     total All Funds               2,052.25          7.05     52.70         2,112.00 n/a";
    const f = staffingFigure(line, /^\s*total\s+All Funds\s+[\d(]/i);
    expect(f.amount).toBe(2112);
    expect(f.label).toBe("total All Funds");
  });

  it("takes the last figure where earlier columns run together (FY 2023)", () => {
    const text =
      "Summary Totals by Fund\nTax Funds\n    General Fund        \u00081,454.008.19 37.83 1,500.02";
    expect(staffingFigure(text, /^\s*General Fund\s+[\d(]/, /Summary Totals by Fund/i).amount).toBe(
      1500.02,
    );
  });

  it("refuses a line that does not end in an FTE figure, or two matching lines", () => {
    expect(() =>
      staffingFigure("  total All Funds  2,052.25 Comments", /total All Funds/),
    ).toThrow();
    expect(() =>
      staffingFigure("total All Funds 1.00 2.00\ntotal All Funds 1.00 3.00", /total All Funds/),
    ).toThrow(/2 lines/);
  });
});

describe("Boise news release figures", () => {
  const text =
    "Mayor McLean Presents Proposed 2023 Budget June 17, 2022 The proposed FY 2023 budget for the General Fund totals $306,028,033 including $15.2 million in federal recovery money";

  it("reads the stated General Fund total", () => {
    expect(
      newsFigure(
        text,
        /The proposed FY 2023 budget for the General Fund totals \$([\d,]+) including/,
      ),
    ).toBe(306028033);
  });

  it("refuses a sentence that is missing", () => {
    expect(() => newsFigure(text, /The FY 2022 Proposed Budget .* \$([\d,]+) and/)).toThrow();
  });
});
