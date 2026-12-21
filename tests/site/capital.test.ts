// The Capital page under a place's Budget tab (site/pages/capital.ts), rendered from the real
// data: it exists where a place's capital data is built, states each dataset's amount in its
// publisher's words and that capital amounts aren't payments; the Budget tab leads to it or says
// why it's missing; agency pages show an agency's capital lines where the crosswalk's keys match
// exactly; and the place's search index has a row.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSiteData } from "../../site/load.ts";
import { placeAgencies } from "../../site/pages/agency-join.ts";
import { agencyCapital, capitalFile } from "../../site/pages/capital-data.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { layerFile } from "../../site/pages/extras-data.ts";
import { placeSearchIndex } from "../../site/pages/place-search.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { entryOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const BUILT = readdirSync(join(ROOT, "data", "capital")).map((f) => f.replace(".json", ""));
let data: SiteData;
const pagesOf = new Map<string, Map<string, string>>();

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const placeOf = (id: string) => data.places.find((x) => x.place.id === id)!;

function pages(id: string): Map<string, string> {
  let m = pagesOf.get(id);
  if (m === undefined) {
    m = new Map(renderPlace(data, placeOf(id)).map((p) => [p.path, p.html]));
    pagesOf.set(id, m);
  }
  return m;
}

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
}, 180_000);

describe("the Capital page", () => {
  it("exists exactly where a place's capital data is built", () => {
    for (const id of [...BUILT, "5363000", "48"]) {
      const f = placeOf(id);
      expect(pages(id).has(`${f.place.slug}/budget/capital`), id).toBe(BUILT.includes(id));
    }
  });

  it("states each amount in its publisher's words, and that it isn't money paid", () => {
    for (const id of BUILT) {
      const f = capitalFile(data, id)!;
      const t = text(entryOf(pages(id), `${placeOf(id).place.slug}/budget/capital`));
      expect(t).toContain("not money paid");
      for (const d of f.datasets) {
        expect(t).toContain(d.amountDefinition.slice(0, 50));
        expect(t).toContain(d.coverage.slice(0, 50));
      }
    }
  });
});

describe("the Budget tab", () => {
  it("leads to the page, or says why the place's capital data isn't here", () => {
    const boston = placeOf("2507000").place.slug;
    expect(pages("2507000").get(`${boston}/budget`)).toContain(`href="/${boston}/budget/capital/"`);
    const seattle = placeOf("5363000").place.slug;
    expect(text(entryOf(pages("5363000"), `${seattle}/budget`))).toContain(
      "Capital budget data isn't on this site: Seattle publishes",
    );
  });
});

describe("agency pages", () => {
  it("show an agency's capital lines where the crosswalk's keys match exactly, and nowhere else", () => {
    let joined = 0;
    for (const id of BUILT) {
      const file = placeOf(id);
      const crosswalk = layerFile(data, "agencies", id);
      if (crosswalk === null) continue;
      for (const a of placeAgencies(data, file)) {
        const rows = agencyCapital(data, file, a.entry, crosswalk.agencies);
        const html = [...pages(id)].find(([p]) => p.endsWith(`/agencies/${a.entry.slug}`))?.[1];
        if (html === undefined) continue;
        expect(html.includes('id="capital"'), `${id} ${a.entry.slug}`).toBe(rows.length > 0);
        if (rows.length > 0) joined++;
      }
    }
    expect(joined).toBeGreaterThan(5);
  });
});

describe("search", () => {
  it("leads to the page from the place's search index", () => {
    const rows = placeSearchIndex(data, placeOf("2507000"))!.rows.map((r) => [r[1], r[3]]);
    expect(rows).toContainEqual(["Capital plan", "budget/capital/"]);
    const ny = placeSearchIndex(data, placeOf("3651000"))!.rows.map((r) => [r[1], r[3]]);
    expect(ny).toContainEqual(["Capital budget", "budget/capital/"]);
  });
});
