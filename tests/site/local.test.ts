// The Local tab and its pages (site/pages/local.ts), rendered from Minnesota's real file: the tab
// leads with the state's totals and the table of every local government, the largest governments
// have pages and every link among them resolves, the site's own cities link to their city pages,
// the layer stays inside its size budget, and reader text follows the site's rules. Ask AI's
// get_local reads the same file, computes its figures in code and passes the number check.
import { beforeAll, describe, expect, it } from "vitest";
import { join } from "node:path";
import {
  LOCAL_BUDGET,
  LOCAL_TYPES,
  TYPE_WORDS as SCHEMA_WORDS,
  type LocalFile,
} from "../../schema/local.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { TYPE_LETTER as ASK_LETTER, TYPE_WORDS as ASK_WORDS } from "../../site/ask/tools/local.ts";
import { isError, type Facts, type ToolResult } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { allowedFrom, checkNumbers } from "../../site/ask/verify.ts";
import { loadSiteData } from "../../site/load.ts";
import { RereadFiles } from "../../site/reread-files.ts";
import type { SiteData } from "../../site/pages/data.ts";
import {
  LOCAL_PAGES,
  localDataFiles,
  localFile,
  localPlan,
  STATIC_ROWS,
  TYPE_LETTER,
} from "../../site/pages/local.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { unpackNames } from "../../site/pages/local-names.ts";
import { placeScopes, tabsFor } from "../../site/pages/tabs.ts";
import { layerFiles } from "../../site/pages/extras-data.ts";
import { capture, entryOf, firstOf, itemAt, lastOf } from "../../shared/must.ts";
import { z } from "zod";
import { cityList } from "../../pipeline/cities/list.ts";
import { parseJson, readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: Map<string, string>;
let facts: Facts;

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&");

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  const mn = data.places.find((f) => f.place.id === "27")!;
  pages = new Map(renderPlace(data, mn).map((p) => [p.path, p.html]));
  facts = memoryFacts(askData(data));
}, 120_000);

describe("the Local tab", () => {
  it("replaces Cities in a state's tabs, before Sources, and keeps the Cities page under it", () => {
    const mn = data.places.find((f) => f.place.id === "27")!;
    const keys = tabsFor(data, mn, "state_government").map((t) => t.key);
    expect(keys.slice(-2)).toEqual(["local", "sources"]);
    expect(keys).not.toContain("cities");
    const cities = entryOf(pages, "mn/cities");
    expect(cities).toContain('<a href="/mn/local/" aria-current="page">');
    // A state with neither the layer nor a recorded reason keeps its Cities tab.
    for (const f of data.places.filter((p) => p.place.kind === "state")) {
      const keys = tabsFor(data, f, firstOf(placeScopes(f))).map((t) => t.key);
      const has = localFile(data, f.place.id) !== null || data.gaps?.has(`${f.place.id} local`);
      expect(keys.includes("local"), f.place.slug).toBe(has === true);
    }
  });

  it("says why on the tab of a state held back, with the official page", () => {
    const il = data.places.find((f) => f.place.id === "17")!;
    expect(localFile(data, "17")).toBeNull();
    const html = entryOf(new Map(renderPlace(data, il).map((p) => [p.path, p.html])), "il/local");
    expect(html).toContain("doesn&#39;t yet match its own published totals");
    expect(html).toContain("https://www.census.gov/programs-surveys/gov-finances.html");
    expect(html).toContain('href="/il/state-and-local/"');
  });

  it("leads with the totals and the table of every local government", () => {
    const html = entryOf(pages, "mn/local");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain("Local governments in Minnesota");
    expect(html).toContain('<section class="kpis"');
    expect(html).toContain('id="lg-table"');
    expect(html).toContain('<script src="/local.js" defer></script>');
    const body = html.slice(html.indexOf('id="lg-table"'));
    const rows = body.slice(0, body.indexOf("</tbody>")).match(/<tr>/g)?.length ?? 0;
    expect(rows).toBe(STATIC_ROWS + 1);
    // The site's city links to its own page; no second page for it here.
    expect(html).toContain('<a class="pe-nm" href="/mn/minneapolis/">Minneapolis City</a>');
  });

  it("gives the largest governments pages, every kind among them, and every link resolves", () => {
    const f = localFile(data, "27")!;
    const plan = localPlan(data, f);
    expect(plan.pages.size).toBeLessThanOrEqual(LOCAL_PAGES);
    const kinds = new Set([...plan.pages.keys()].map((i) => itemAt(f.units, i).type));
    expect([...kinds].sort()).toEqual([...LOCAL_TYPES].sort());
    for (const [i, href] of plan.links) {
      const path = href.slice(1, -1);
      expect(
        pages.has(path) || data.places.some((p) => p.place.slug === path),
        `${itemAt(f.units, i).name}: ${href}`,
      ).toBe(true);
    }
    for (const [path, html] of pages)
      if (path.startsWith("mn/local/"))
        for (const m of html.matchAll(/href="(\/mn\/local\/[^"?#]*)"/g))
          expect(pages.has(capture(m, 1).slice(1, -1)), `${path} -> ${m[1]}`).toBe(true);
  });

  it(`stays within ${LOCAL_BUDGET.files} files and ${LOCAL_BUDGET.bytes / 1e6} MB per state`, () => {
    for (const f of layerFiles(data, "local").values()) {
      const slug = data.places.find((p) => p.place.id === f.stateId)!.place.slug;
      const own =
        f.stateId === "27"
          ? pages
          : new Map(
              renderPlace(
                data,
                data.places.find((p) => p.place.id === f.stateId)!,
              ).map((p) => [p.path, p.html]),
            );
      const html = [...own].filter(
        ([p]) => p === `${slug}/local` || p.startsWith(`${slug}/local/`),
      );
      const files = localDataFiles(data).filter((x) => x.path.startsWith(`${slug}/local/`));
      const bytes =
        html.reduce((s, [, h]) => s + Buffer.byteLength(h), 0) +
        files.reduce((s, x) => s + Buffer.byteLength(x.body), 0);
      expect(html.length + files.length, f.name).toBeLessThanOrEqual(LOCAL_BUDGET.files);
      expect(bytes, f.name).toBeLessThanOrEqual(LOCAL_BUDGET.bytes);
      if (f.stateId === "27") expect(bytes).toBeLessThanOrEqual(LOCAL_BUDGET.targetBytes);
    }
  }, 120_000);

  it("shows a county's, a city's and a school district's own figures on their pages", () => {
    const hennepin = entryOf(pages, "mn/local/hennepin-county");
    expect(hennepin).toContain("Where it goes");
    expect(hennepin).toContain("Compared with similar governments");
    expect(hennepin).toContain("Employees, March 2025");
    const school = entryOf(pages, "mn/local/anoka-hennepin-school-district-11");
    expect(school).toContain("Day-to-day spending per student");
    expect(text(school)).toContain("$16,135");
    expect(school).toContain("From the state");
  });

  it("writes dates in words and says per resident, never per person", () => {
    for (const [path, html] of pages) {
      if (!path.startsWith("mn/local")) continue;
      const t = text(html);
      expect(t, path).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
      expect(t, path).not.toMatch(/per person/i);
    }
  });

  it("links every one of the site's cities in a state with the layer to its own page", () => {
    const list = readJson(join(ROOT, "data", "cities.json"), cityList);
    let checked = 0;
    for (const city of list.cities) {
      const f = localFile(data, city.id.slice(0, 2));
      if (f === null) continue;
      const i = f.units.findIndex((u) => u.id === city.financeUnit.censusId);
      expect(i, city.slug).toBeGreaterThanOrEqual(0);
      expect(itemAt(f.units, i).placeId, city.slug).toBe(city.id);
      expect(localPlan(data, f).links.get(i), city.slug).toBe(`/${city.slug}/`);
      checked++;
    }
    expect(checked).toBeGreaterThan(1);
  });

  it("serves the table one file per year, with a row for every government listed", () => {
    const f = localFile(data, "27")!;
    const files = new Map(localDataFiles(data).map((x) => [x.path, x.body]));
    const index = parseJson(
      entryOf(files, "mn/local/data/index.json"),
      z.looseObject({ names: z.string(), words: z.array(z.string()), types: z.string() }),
      "index.json",
    );
    expect(unpackNames(index.names, index.words)).toEqual(f.units.map((u) => u.name));
    expect(index.types).toHaveLength(f.units.length);
    for (const y of f.financeYears) {
      const file = parseJson(
        entryOf(files, `mn/local/data/y${y}.json`),
        z.looseObject({ i: z.array(z.number()) }),
        `y${y}.json`,
      );
      expect(file.i.length).toBe(f.units.filter((u) => u.f.some((r) => r[0] === y)).length);
    }
  });
});

describe("the local files, read on demand", () => {
  it("reads a state when asked, keeps only the last two, and lists every state", () => {
    const dir = join(ROOT, "data", "local");
    const files = new RereadFiles<LocalFile>(
      new Map(["27", "48", "01"].map((id) => [id, join(dir, `${id}.json`)])),
    );
    expect(files.size).toBe(3);
    expect(files.has("27") && !files.has("06")).toBe(true);
    const mn = files.get("27")!;
    expect(mn.name).toBe("Minnesota");
    expect(files.get("27")).toBe(mn);
    files.get("48");
    files.get("01");
    // Minnesota was let go, so this is a fresh read of the same file.
    expect(files.get("27")).not.toBe(mn);
    expect([...files.values()].map((f) => f.state)).toEqual(["MN", "TX", "AL"]);
    expect(layerFiles(data, "local")).toBeInstanceOf(RereadFiles);
  });
});

describe("Ask AI's get_local", () => {
  const run = (input: Record<string, unknown>): ToolResult => {
    const out = runTool(facts, "get_local", input);
    if (isError(out)) throw new Error(out.error);
    return out;
  };
  const passes = (out: ToolResult) =>
    expect(checkNumbers(out.summary.join(" "), allowedFrom([out])).unsupported).toEqual([]);

  it("finds a government by name, with its years computed in code", () => {
    const out = run({ place: "Minnesota", query: "Hennepin", kind: "county" });
    const m = firstOf(
      out.matches as { name: string; years: { year: number; spending: number }[] }[],
    );
    expect(m.name).toBe("Hennepin County");
    expect(lastOf(m.years).year).toBe(2024);
    expect(out.summary[0]).toMatch(/^Hennepin County \(county\) spent \$3\.5 billion/);
    expect(out.sources.some((s) => s.href === "/mn/local/hennepin-county/")).toBe(true);
    passes(out);
  });

  it("ranks within a kind, with the median", () => {
    const out = run({ place: "MN", kind: "county", rank_by: "spending_per_resident", limit: 5 });
    expect(out.count_considered).toBe(87);
    expect((out.results as unknown[]).length).toBe(5);
    expect(typeof out.median).toBe("number");
    passes(out);
  });

  it("summarizes a state, and resolves a city to its state", () => {
    const out = run({ place: "Minneapolis" });
    expect(out.state).toBe("Minnesota");
    expect(out.summary[0]).toContain("$36.6 billion");
    passes(out);
  });

  it("gives the reason for a state held back", () => {
    const out = runTool(facts, "get_local", { place: "California" });
    expect(isError(out) && out.error).toMatch(/doesn't yet match its own published totals/);
  });

  it("uses the schema's words and letters", () => {
    expect(ASK_WORDS).toEqual(SCHEMA_WORDS);
    expect(ASK_LETTER).toEqual(TYPE_LETTER);
  });
});
