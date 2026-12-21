// "Data through …" stamps name the year of the figures on the page they sit on. The Census year
// belongs only on the tabs built from Census finances; the Federal money tab names USAspending's
// federal fiscal year, and tabs with their own years (budget, payroll, payees and so on) carry no
// Census stamp in the footer.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { capture, entryOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
const pages = new Map<string, string>();

const stamps = (html: string): string[] =>
  [...html.matchAll(/class="stamp-part">Data through ([^<]+)</g)].map((m) => capture(m, 1).trim());
const footer = (html: string): string => html.slice(html.indexOf('<footer class="site-foot"'));

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  for (const id of ["27", "25"]) {
    const file = data.places.find((f) => f.place.id === id)!;
    for (const p of renderPlace(data, file)) pages.set(p.path, p.html);
  }
}, 300_000);

describe("data-through stamps", () => {
  it("name the federal fiscal year on the Federal money tab", () => {
    const html = entryOf(pages, "mn/federal-money");
    const year = entryOf(data.flows.byPlace, "27").fiscalYear;
    expect(stamps(html)).toEqual([`federal fiscal ${year}`]);
  });

  it("keep the Census year in the footer of Census tabs only", () => {
    expect(stamps(footer(entryOf(pages, "mn/spending")))).toHaveLength(1);
    for (const tab of ["budget", "workforce", "agencies", "federal-money", "audit-findings"]) {
      const html = pages.get(`ma/${tab}`) ?? pages.get(`mn/${tab}`);
      if (html === undefined) continue;
      expect(stamps(footer(html)), tab).toEqual([]);
    }
  });
});
