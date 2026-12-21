import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { SiteData } from "../../site/pages/data.ts";
import { LAUNCHED, SITE_URL } from "../../site/seo/config.ts";
import { finishSite, prepareFinish, type Finisher } from "../../site/seo/index.ts";
import { siteData, sitePages, type SitePages } from "./site-pages.ts";
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const MAX_IMAGE_BYTES = 150 * 1024;
let data: SiteData;
let pages: SitePages;
let finisher: Finisher;

beforeAll(async () => {
  data = await siteData();
  // Every page, read from disk one at a time (site-pages.ts), and finished as the build does.
  pages = await sitePages("site");
  finisher = await prepareFinish(pages.paths, data, join(ROOT, "site", "static"));
}, 300_000);

/** Every page as the build writes it, one at a time: what finishSite's pages are. */
function* finished(): Generator<{ path: string; html: string }> {
  for (const p of pages) yield { path: p.path, html: finisher.head(p.path, p.html) };
}

const html = (path: string): string => {
  const found = pages.get(path);
  if (found === undefined) throw new Error(`No page at /${path}/`);
  return finisher.head(path, found);
};
const meta = (page: string, attr: "name" | "property", key: string): string | undefined =>
  new RegExp(`<meta ${attr}="${key}" content="([^"]*)">`).exec(page)?.[1];

describe("link-preview tags", () => {
  for (const path of ["", "mn", "mn/minneapolis", "federal", "methods", "compare/ia-mn"]) {
    it(`/${path}/ has a title, description, canonical URL, Open Graph and Twitter tags`, () => {
      const page = html(path);
      const url = `${SITE_URL}/${path === "" ? "" : `${path}/`}`;
      expect(page).toContain(`<link rel="canonical" href="${url}">`);
      expect(page.split("</head>")[0]?.match(/<title>/g)).toHaveLength(1);
      expect(meta(page, "name", "description")).toBeTruthy();
      expect(meta(page, "property", "og:url")).toBe(url);
      expect(meta(page, "property", "og:title")).toBeTruthy();
      expect(meta(page, "property", "og:description")).toBe(meta(page, "name", "description"));
      expect(meta(page, "property", "og:image")).toMatch(
        new RegExp(`^${SITE_URL}/og/[a-z0-9-]+\\.png$`),
      );
      expect(meta(page, "property", "og:image:width")).toBe("1200");
      expect(meta(page, "property", "og:image:height")).toBe("630");
      expect(meta(page, "name", "twitter:card")).toBe("summary_large_image");
      expect(meta(page, "name", "twitter:image")).toBe(meta(page, "property", "og:image"));
    });
  }

  it("keeps pages noindex until launch, like the header in vercel.json", () => {
    expect(html("mn").includes('<meta name="robots" content="noindex, nofollow">')).toBe(!LAUNCHED);
  });

  it("gives every page exactly one icon link to the SVG, and the manifest", () => {
    for (const p of finished()) {
      expect(p.html.match(/<link rel="icon" href="\/favicon\.svg"/g), p.path).toHaveLength(1);
      expect(p.html, p.path).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    }
  });
  // The whole site (about 1,300 pages since the redesign's tabs) renders here: give it time
  // on a busy runner.
}, 60_000);

describe("preview images", () => {
  const files = (): Map<string, Buffer | string> =>
    new Map(finisher.files.map((f) => [f.path, f.body]));

  it("exist for every page's og:image, as PNGs under 150 KB", () => {
    const byPath = files();
    for (const p of finished()) {
      const src = /property="og:image" content="[^"]*?\/(og\/[^"]+)"/.exec(p.html)?.[1];
      const body = src === undefined ? undefined : byPath.get(src);
      expect(Buffer.isBuffer(body), `/${p.path}/ -> ${src}`).toBe(true);
      const png = body as Buffer;
      expect(png.subarray(1, 4).toString(), src).toBe("PNG");
      expect(png.readUInt32BE(16), src).toBe(1200);
      expect(png.readUInt32BE(20), src).toBe(630);
      expect(png.length, src).toBeLessThan(MAX_IMAGE_BYTES);
    }
  });

  it("has a card for the home, federal, transparency, every state and every city", () => {
    const keys = new Set(finisher.files.map((f) => f.path));
    for (const key of ["home", "federal"]) expect(keys.has(`og/${key}.png`), key).toBe(true);
    for (const f of data.places)
      expect(keys.has(`og/${f.place.slug.replace(/\//g, "-")}.png`), f.place.slug).toBe(true);
  });
});

describe("each scope has its own card (review M3)", () => {
  it("shows the figure its own page leads with", async () => {
    const { cardsFor } = await import("../../site/seo/cards.ts");
    const { headline } = await import("../../site/pages/place.ts");
    const { money } = await import("../../site/ui/format.ts");
    const mn = data.places.find((f) => f.place.slug === "mn");
    if (mn === undefined) throw new Error("no Minnesota");
    const cards = cardsFor(data, ["mn", "mn/state-and-local"]);
    const own = headline(mn, "state_government")?.perResident ?? null;
    const both = headline(mn, "state_and_local")?.perResident ?? null;
    expect(cards.get("mn")?.card.figure).toBe(own === null ? null : money(own));
    expect(cards.get("mn")?.card.caption).toMatch(/^State government spending per resident/);
    expect(cards.get("mn/state-and-local")?.card.figure).toBe(both === null ? null : money(both));
    expect(cards.get("mn")?.key).not.toBe(cards.get("mn/state-and-local")?.key);
  });
});

describe("cities are named with their state", () => {
  it("in the title, description, preview title and preview image text", async () => {
    const { cardsFor } = await import("../../site/seo/cards.ts");
    const page = html("ak/anchorage");
    expect(page).toContain("<title>Anchorage, Alaska · Every Tax Dollar</title>");
    expect(meta(page, "name", "description")).toContain("Anchorage, Alaska");
    expect(meta(page, "property", "og:title")).toContain("Anchorage, Alaska");
    expect(cardsFor(data, ["ak/anchorage"]).get("ak/anchorage")?.card.title).toBe(
      "Anchorage, Alaska",
    );
    // Two Charlestons and two Portlands stay apart.
    const titles = cardsFor(data, ["sc/charleston", "wv/charleston"]);
    expect(titles.get("sc/charleston")?.card.title).toBe("Charleston, South Carolina");
    expect(titles.get("wv/charleston")?.card.title).toBe("Charleston, West Virginia");
  });
});

describe("sitemap.xml and robots.txt", () => {
  const body = (name: string): string =>
    String(finisher.files.find((f) => f.path === name)?.body ?? "");

  it("is well-formed and lists every page once, with the data date as lastmod", () => {
    const xml = body("sitemap.xml");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns=')).toBe(true);
    expect(xml.trimEnd().endsWith("</urlset>")).toBe(true);
    const entries = [
      ...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g),
    ];
    expect(entries.length).toBe((xml.match(/<url>/g) ?? []).length);
    const locs = entries.map((e) => e[1]);
    expect(new Set(locs).size).toBe(locs.length);
    const expected = pages.paths.map((p) => `${SITE_URL}/${p === "" ? "" : `${p}/`}`);
    expect([...locs].sort()).toEqual([...expected].sort());
    for (const e of entries) expect(e[2]).toBe(data.updated);
    expect(data.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("disallows everything while LAUNCHED is false", () => {
    const robots = body("robots.txt");
    if (LAUNCHED) expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    else expect(robots).toBe("User-agent: *\nDisallow: /\n");
  });
});

describe("the style guide (review M15)", () => {
  it("is never in the sitemap, and is never indexed", async () => {
    const extra = await finishSite(
      [
        { path: "", html: pages.html("") },
        { path: "styleguide", html: pages.html("") },
      ],
      data,
      join(ROOT, "site", "static"),
    );
    const xml = String(extra.files.find((f) => f.path === "sitemap.xml")?.body ?? "");
    expect(xml).not.toContain("/styleguide/");
    expect(extra.pages.find((p) => p.path === "styleguide")?.html).toContain(
      '<meta name="robots" content="noindex, nofollow">',
    );
  });
});

describe("404 page and manifest", () => {
  it("is written as 404.html with a search form and popular places", () => {
    const page = String(finisher.files.find((f) => f.path === "404.html")?.body);
    expect(page).toContain('action="/places/"');
    expect(page).toContain('href="/federal/"');
    expect(page).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(page).not.toContain('rel="canonical"');
  });

  it("has a manifest whose icons are all built", () => {
    const manifest = parseJson(
      String(finisher.files.find((f) => f.path === "manifest.webmanifest")?.body),
      z.looseObject({ icons: z.array(z.looseObject({ src: z.string() })) }),
      "manifest.webmanifest",
    );
    const paths = new Set(finisher.files.map((f) => `/${f.path}`));
    for (const i of manifest.icons)
      expect(paths.has(i.src) || i.src === "/favicon.svg", i.src).toBe(true);
  });
});
