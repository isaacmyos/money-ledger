// The payroll layer of the Workforce tab and its pages (site/pages/payroll.ts), rendered from the
// real data: what the tab shows, that every agency, large division and job title has its page and
// every link among them resolves, the reader-text rules (dates in words, "per resident" never
// "per person", no annualized March payroll), no names or IDs, and the line a place without a
// payroll file shows. Ask AI's get_workforce reads the same file and passes the number check.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PayrollFile } from "../../schema/payroll.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, runTool, type Facts } from "../../site/ask/tools.ts";
import { allowedFrom, checkNumbers } from "../../site/ask/verify.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { DIVISION_PAGE_MIN } from "../../site/pages/payroll.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: Map<string, string>;
let tx: Map<string, string>;
let facts: Facts;
const file = JSON.parse(
  readFileSync(join(ROOT, "data", "payroll", "27.json"), "utf8"),
) as PayrollFile;

/** Visible words: no tags, scripts or attribute values. */
const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  const mn = data.places.find((f) => f.place.id === "27")!;
  pages = new Map(renderPlace(data, mn).map((p) => [p.path, p.html]));
  const texas = data.places.find((f) => f.place.id === "48")!;
  tx = new Map(renderPlace(data, texas).map((p) => [p.path, p.html]));
  facts = memoryFacts(askData(data));
}, 60_000);

describe("the Workforce tab with a payroll file", () => {
  it("leads with the payroll's key figures and keeps Census as the comparison", () => {
    const html = pages.get("mn/workforce")!;
    const t = text(html);
    const y = file.years.at(-1)!;
    expect(t).toContain("60,373");
    expect(t).toContain("$85,796");
    expect(t).toContain("Median full-time salary");
    expect(t).toContain("Of wages were overtime");
    expect(t).toContain("Years since hire");
    expect(t).toContain("Full-time salary");
    expect(t).toContain("Schedule");
    expect(t).toContain("Most overtime, by agency");
    expect(t).toContain("By year");
    expect(t).toContain("Compared with Census");
    expect(t).toContain("How Minnesota compares with other states");
    expect(t).toContain("Age isn't in the state's files");
    expect(t).toContain("Benefits aren't in the payroll files");
    expect(t).toContain(`Payroll, ${y.label}`);
    // The payroll layer's own stylesheet, and only one h1.
    expect(html).toContain('href="/payroll.css"');
    expect(html.match(/<h1\b/g)?.length).toBe(1);
  });

  it("gives every agency, every division of 25 or more and every job title a page", () => {
    const L = file.latest;
    for (const a of L.agencies) {
      expect(pages.has(`mn/workforce/agency/${a.id}`), a.name).toBe(true);
      for (const d of a.divisions ?? [])
        expect(pages.has(`mn/workforce/agency/${a.id}/${d.id}`), d.name).toBe(
          d.n >= DIVISION_PAGE_MIN,
        );
    }
    for (const j of L.jobs) expect(pages.has(`mn/workforce/job/${j.id}`), j.name).toBe(true);
    expect(pages.has("mn/workforce/jobs")).toBe(true);
  });

  it("links only to pages that exist", () => {
    const missing = new Set<string>();
    for (const [path, html] of pages) {
      if (!path.startsWith("mn/workforce")) continue;
      for (const m of html.matchAll(/href="\/(mn\/workforce[^"#?]*)\/"/g))
        if (!pages.has(m[1]!)) missing.add(`${path} -> ${m[1]}`);
    }
    expect([...missing].slice(0, 10)).toEqual([]);
  });

  it("follows the reader-text rules on every payroll page", () => {
    for (const [path, html] of pages) {
      if (!path.startsWith("mn/workforce")) continue;
      const t = text(html);
      expect(t, path).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
      expect(t, path).not.toMatch(/per person/);
      expect(t, path).not.toMatch(/\b\d{12}\b/);
      expect(html, path).not.toMatch(/style="/);
      expect(html, path).not.toMatch(/<script>(?!<\/script>)/);
    }
  });

  it("shows an agency's histograms, divisions, job titles and its years", () => {
    const a = file.latest.agencies.find((x) => x.divisions !== null && x.divisions.length > 3)!;
    const t = text(pages.get(`mn/workforce/agency/${a.id}`)!);
    expect(t).toContain(a.name);
    expect(t).toContain("Years since hire");
    expect(t).toContain("Job titles");
    expect(t).toContain("divisions");
    expect(t).toContain("fiscal 2016");
    const j = file.latest.jobs[0]!;
    const jt = text(pages.get(`mn/workforce/job/${j.id}`)!);
    expect(jt).toContain("Where they work");
    expect(jt).toContain(j.agencies[0]!.name);
  });
});

describe("a Workforce tab without a payroll file", () => {
  it("keeps Census's view and says the state's payroll isn't here yet", () => {
    const t = text(tx.get("tx/workforce")!);
    expect(t).toContain("March payroll, a one-month figure");
    expect(t).toContain("The state's own payroll");
    expect(t).not.toContain("How Texas compares with other states");
    expect([...tx.keys()].some((k) => k.startsWith("tx/workforce/"))).toBe(false);
  });
});

describe("Ask AI: get_workforce", () => {
  it("answers from the payroll file, with summary numbers that pass the number check", () => {
    const out = runTool(facts, "get_workforce", {
      place: "Minnesota",
      job_title: "corrections officer",
      list: "agencies_by_overtime",
    });
    if (isError(out)) throw new Error(out.error);
    expect(out["employees"]).toBe(60_373);
    expect(out["median_full_time_salary"]).toBe(85_796);
    const jobs = out["job_title_matches"] as { name: string }[];
    expect(jobs.map((j) => j.name)).toContain("Corr Officer 2");
    expect(JSON.stringify(out)).not.toMatch(/\b\d{12}\b/);
    const summary = out.summary.join(" ");
    expect(checkNumbers(summary, allowedFrom([out])).unsupported).toEqual([]);
    expect(out.sources.some((s) => s.href === "/mn/workforce/")).toBe(true);
  });

  it("says when a place has no payroll file, and gives Census's count", () => {
    const out = runTool(facts, "get_workforce", { place: "Texas" });
    if (isError(out)) throw new Error(out.error);
    expect(out["payroll_file"]).toBe(false);
    expect(out.summary.join(" ")).toContain("Census's survey counted");
  });
});
