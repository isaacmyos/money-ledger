// "Budget and spending so far" on the Budget tab (site/pages/budget-execution.ts), the agency
// pages' spending card (site/pages/agencies.ts) and Ask AI's get_budget, rendered from the real
// data: the year and the date the data runs to are stated, a year in progress is marked, a year
// the data leaves out is said in words and never shown as zero, the funds counted are named, the
// agency join is exact, and the section's weight on the page stays small.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import { placeAgencies } from "../../site/pages/agency-join.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { extras } from "../../site/pages/extras-data.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { entryOf, firstOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const PLACES = { ma: "25", la: "0644000", austin: "4805000", sf: "0667000", mesa: "0446000" };
let data: SiteData;
const pages = new Map<string, Map<string, string>>();
let facts: Facts;

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<span class="sr">[^<]*<\/span>/g, "")
    .replace(/<span class="pop [\s\S]*?<\/button><\/span>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const fileOf = (id: string) => data.places.find((f) => f.place.id === id)!;
const pageOf = (id: string, tab: string) =>
  entryOf(pages, id).get(`${fileOf(id).place.slug}/${tab}`) ?? "";
/** The section's HTML: from its card to the start of the next card after the notes. */
const section = (html: string) => {
  const from = html.indexOf('id="spending-so-far"');
  const to = html.indexOf("What these figures are");
  return from < 0 ? "" : html.slice(from, to < 0 ? undefined : to + 2000);
};

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  for (const id of Object.values(PLACES))
    pages.set(id, new Map(renderPlace(data, fileOf(id)).map((p) => [p.path, p.html])));
  facts = memoryFacts(askData(data));
}, 300_000);

describe("the Budget tab's budget and spending so far", () => {
  it("shows Massachusetts's latest year as in progress, with the date its data runs to", () => {
    const html = pageOf(PLACES.ma, "budget");
    const t = text(section(html));
    const x = extras(data, fileOf(PLACES.ma)).execution!;
    const latest = firstOf([...x.tables].sort((a, b) => b.fiscalYear - a.fiscalYear));
    expect(latest.status).toBe("in_progress");
    expect(t).toContain(`Fiscal ${latest.fiscalYear}, in progress`);
    expect(t).toMatch(
      /data as of [A-Z][a-z]+ \d{1,2}, 20\d\d: spending so far, not the year's total/,
    );
    // The last ended year sits beside it.
    expect(t).toContain(`Fiscal ${latest.fiscalYear - 1}, year ended`);
    // Both scopes are named in the years table, and the panels name the funds they count.
    expect(t).toContain("All funds");
    expect(t).toContain("General Fund");
    expect(html).toContain('class="g2 exec-pair"');
  });

  it("names Los Angeles's scope as the General Fund only, and says why", () => {
    const t = text(pageOf(PLACES.la, "budget"));
    expect(t).toContain("General Fund · data as of");
    expect(t).not.toMatch(/All funds · data as of/);
    expect(t).toContain("General Fund only: the dataset records spending without any budget");
  });

  it("says each year Austin's data leaves out, in words, never as zero", () => {
    const t = text(section(pageOf(PLACES.austin, "budget")));
    expect(t).toContain("Fiscal 2025");
    expect(t).toContain(
      "Fiscal 2022, 2023, 2024, 2025: The dataset holds only the current budget year; earlier years are not published in this form.",
    );
    expect(t).toContain("Fiscal 2025 Not in the data");
    expect(t).not.toMatch(/Fiscal 2025 \$0/);
  });

  it("quotes the source's own definitions and the comparisons with a second figure", () => {
    const t = text(pageOf(PLACES.la, "budget"));
    expect(t).toContain(
      "“Appropriation account amount net of changes and transfers to/from the original budgeted amount”",
    );
    expect(t).toContain("FY 2025 ACFR, General Fund budget and actual (budgetary basis)");
    const mesa = text(pageOf(PLACES.mesa, "budget"));
    expect(mesa).toContain("The same to the dollar.");
    const austin = text(pageOf(PLACES.austin, "budget"));
    expect(austin).toContain("the source names this column without defining it.");
  });

  it("shows San Francisco's budget by program, and says no spending by program is published", () => {
    const html = pageOf(PLACES.sf, "budget");
    const t = text(html);
    expect(html).toContain('id="budget-programs"');
    expect(t).toContain("Budget by program");
    expect(t).toContain(
      "The source publishes no spending by program, so only the budget is shown.",
    );
    expect(html).not.toContain('id="spending-so-far"');
  });

  it("shows Austin's programs with their spending", () => {
    const t = text(pageOf(PLACES.austin, "budget"));
    expect(t).toContain("Budget by program");
    expect(t).toContain("Share spent");
  });

  it("adds no section for a place without the data, and stays small where it has it", () => {
    const tx = renderPlace(
      data,
      data.places.find((f) => f.place.id === "48")!,
    ).find((p) => p.path.endsWith("/budget"));
    expect(tx?.html).not.toContain("Budget and spending so far");
    for (const id of Object.values(PLACES)) {
      const html = pageOf(id, "budget");
      const from = html.indexOf('id="spending-so-far"');
      const programs = html.indexOf('id="budget-programs"');
      const start = from < 0 ? programs : from;
      const end = html.indexOf("What these figures are");
      expect(end - start, id).toBeLessThan(250_000);
    }
  });
});

describe("the agency pages' spending card", () => {
  it("shows a Massachusetts agency's years, matched exactly to the crosswalk's budget name", () => {
    const a = placeAgencies(data, fileOf(PLACES.ma)).find(
      (x) => x.entry.slug === "department-of-revenue",
    );
    expect(a?.execution).not.toBeNull();
    for (const r of a!.execution!.rows) expect(a!.entry.budget!.keys).toContain(r.line.key);
    const html = entryOf(pages, PLACES.ma).get(`ma/agencies/${a!.entry.slug}`) ?? "";
    const t = text(html);
    expect(t).toContain("Budget and spending so far");
    expect(t).toMatch(/Fiscal 2027 In progress, as of Dec \d{1,2}, 2026/);
    expect(t).toContain("All funds, from");
    expect(t).toContain("% spent");
  });

  it("never joins an agency whose names don't match exactly", () => {
    for (const id of [PLACES.austin, PLACES.sf])
      for (const a of placeAgencies(data, fileOf(id))) expect(a.execution, a.entry.slug).toBeNull();
  });
});

describe("Ask AI's get_budget", () => {
  it("adds spending so far, with the year's status and the date, and programs", () => {
    const out = runTool(facts, "get_budget", { place: "Massachusetts" });
    expect(isError(out)).toBe(false);
    const s = (
      out as unknown as { spending_so_far: { years: { status: string; data_as_of: string }[] } }
    ).spending_so_far;
    expect(s.years[0]?.status).toBe("in progress");
    expect(s.years[0]?.data_as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const sf = runTool(facts, "get_budget", { place: "San Francisco" }) as {
      programs?: { largest_programs: { agency?: string }[] };
    };
    expect(sf.programs?.largest_programs[0]?.agency).toBeTruthy();
  });

  it("says when a year isn't in the spending data", () => {
    const out = runTool(facts, "get_budget", { place: "Austin", fiscal_year: 2026 }) as {
      spending_so_far?: { years: unknown };
    };
    expect(Array.isArray(out.spending_so_far?.years)).toBe(true);
    const tx = runTool(facts, "get_budget", { place: "Texas" }) as Record<string, unknown>;
    expect(tx.spending_so_far).toBeUndefined();
  });
});
