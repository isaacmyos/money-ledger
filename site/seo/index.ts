// The build's finishing pass: adds link-preview tags and images to every page, and writes the
// sitemap, robots.txt, manifest, icons and the 404 page.
import type { RenderedPage } from "../pages/site.ts";
import type { SiteData } from "../pages/data.ts";
import { cardsFor, type PageCard } from "./cards.ts";
import { iconFiles, manifestJson, robotsTxt, sitemapXml, type OutFile } from "./files.ts";
import { withHead } from "./head.ts";
import { UNLISTED_PATHS } from "./config.ts";
import { cardPng } from "./image.ts";
import { renderNotFound } from "./not-found.ts";

export interface Finished {
  pages: RenderedPage[];
  files: OutFile[];
  /** Preview images drawn and read from the cache, and the time they took. */
  images: { rendered: number; cached: number; ms: number };
}

export async function finishSite(
  rendered: readonly RenderedPage[],
  data: SiteData,
  staticDir: string,
): Promise<Finished> {
  const cards = cardsFor(
    data,
    rendered.map((p) => p.path),
  );
  const images = new Map<string, Buffer>();
  const tally = { rendered: 0, cached: 0, ms: 0 };
  const started = performance.now();
  for (const { key, card } of new Set(cards.values())) {
    if (images.has(key)) continue;
    const { png, cached } = await cardPng(card);
    images.set(key, png);
    tally[cached ? "cached" : "rendered"] += 1;
  }
  tally.ms = performance.now() - started;
  const home = cards.get("");
  const headed = (path: string, html: string, found: PageCard | undefined): string => {
    if (found === undefined) throw new Error(`No card for /${path}/`);
    const figure = found.card.figure === null ? "" : `: ${found.card.figure}`;
    return withHead({
      path,
      html,
      image: `/og/${found.key}.png`,
      imageAlt: `${found.card.title}${figure}. ${found.card.caption}`,
    });
  };
  const pages = rendered.map((p) => ({
    path: p.path,
    html: headed(p.path, p.html, cards.get(p.path)),
  }));
  const files: OutFile[] = [
    ...[...images].map(([key, png]) => ({ path: `og/${key}.png`, body: png })),
    // Vercel serves /404.html for any address that isn't a page; it isn't a page of the sitemap.
    { path: "404.html", body: headed("404", renderNotFound(data), home) },
    ...(await iconFiles(staticDir)),
    {
      path: "sitemap.xml",
      body: sitemapXml(
        rendered.map((p) => p.path).filter((path) => !UNLISTED_PATHS.has(path)),
        data.updated,
      ),
    },
    { path: "robots.txt", body: robotsTxt() },
    { path: "manifest.webmanifest", body: manifestJson() },
  ];
  return { pages, files, images: tally };
}
