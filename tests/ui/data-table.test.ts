// The plain table of figures (site/ui/components/data-table.ts): a labeled, scrollable region
// whose leading columns name the rows and whose other heads are right-aligned, and the small
// helpers its rows use, which collapse the runs of spaces sources pad names with.
import { describe, expect, it } from "vitest";
import { dataRow, dataTable, linkOr, muted } from "../../site/ui/components/data-table.ts";

describe("dataTable", () => {
  it("labels the region and caption, and right-aligns every head after the first", () => {
    const html = dataTable({
      caption: "Paid  by year",
      heads: ["Year", "Paid", "Change"],
      rows: [dataRow("Fiscal 2025", "$1M", "4%")],
    });
    expect(html).toContain('role="region" aria-label="Paid by year"');
    expect(html).toContain('<caption class="sr">Paid by year</caption>');
    expect(html).toContain('<th scope="col">Year</th><th scope="col" class="st-num">Paid</th>');
    expect(html).toContain('<table class="st-table">');
    expect(html).toContain('<tr><th scope="row">Fiscal 2025</th><td>$1M</td><td>4%</td></tr>');
  });

  it("keeps the leading text columns left-aligned and adds the classes asked for", () => {
    const html = dataTable({
      caption: "Audits",
      heads: ["Audit year", "Filed as", "Findings"],
      rows: [],
      className: "af-table",
      textColumns: 2,
    });
    expect(html).toContain('<table class="st-table af-table">');
    expect(html).toContain(
      '<th scope="col">Audit year</th><th scope="col">Filed as</th><th scope="col" class="st-num">Findings</th>',
    );
  });
});

describe("row helpers", () => {
  it("escape source text and collapse its padding", () => {
    expect(muted("Every  other <payee>")).toBe(
      '<span class="muted">Every other &lt;payee&gt;</span>',
    );
    expect(linkOr("PUBLIC  WORKS", null)).toBe("PUBLIC WORKS");
    expect(linkOr("Public Works", "/mn/agencies/a&b/")).toBe(
      '<a href="/mn/agencies/a&amp;b/">Public Works</a>',
    );
  });
});
