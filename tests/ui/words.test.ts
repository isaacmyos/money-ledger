import { describe, expect, it } from "vitest";
import { noteHtml, plainWords } from "../../site/ui/words.ts";

describe("plainWords (review M8)", () => {
  it("writes fiscal years, dates and dashes one way", () => {
    expect(plainWords("FY2011-FY2027, latest partial")).toBe("Fiscal 2011 to 2027, latest partial");
    expect(plainWords("Volcker Alliance (2021 edition, FY2015-2019)")).toBe(
      "Volcker Alliance (2021 edition, fiscal 2015 to 2019)",
    );
    expect(plainWords("the FY2025 ACFR")).toBe("the fiscal 2025 ACFR");
    expect(plainWords("data runs through 2026-11-30, 12 days")).toBe(
      "data runs through November 30, 2026, 12 days",
    );
    expect(plainWords("updated 12/10/2026.")).toBe("updated December 10, 2026.");
    expect(plainWords("K-12 education")).toBe("K–12 education");
    expect(plainWords("for Salt Lake City City (Census")).toBe("for Salt Lake City (Census");
  });
});

describe("noteHtml (reviews I6 and M7)", () => {
  it("links a raw address by its host, so it can wrap", () => {
    const html = noteHtml(
      "The same report is on the state's site at https://www.michigan.gov/budget/-/media/Project/Websites/budget/Ar/2025.pdf.",
    );
    expect(html).toContain(
      '<a href="https://www.michigan.gov/budget/-/media/Project/Websites/budget/Ar/2025.pdf">www.michigan.gov</a>.',
    );
  });

  it("links repository paths and escapes the rest", () => {
    const html = noteHtml("each request body is in data/raw-manifests/flows.json); <b>");
    expect(html).toContain(
      '<a href="https://github.com/isaacmyos/money-ledger/blob/main/data/raw-manifests/flows.json">data/raw-manifests/flows.json</a>)',
    );
    expect(html).toContain("&lt;b&gt;");
  });
});
