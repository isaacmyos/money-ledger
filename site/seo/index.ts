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

/** The finishing pass for a set of pages: their head tags one page at a time, and the files. */
export interface Finisher {
  /** A page with its link-preview tags; throws for a path the finisher wasn't prepared with. */
  head(path: string, html: string): string;
  files: OutFile[];
  /** Preview images drawn and read from the cache, and the time they took. */
  images: { rendered: number; cached: number; ms: number };
}

export async function finishSite(
  rendered: readonly RenderedPage[],
  data: SiteData,
  staticDir: string,
): Promise<Finished> {
  const finisher = await prepareFinish(
    rendered.map((p) => p.path),
    data,
    staticDir,
  );
  const pages = rendered.map((p) => ({ path: p.path, html: finisher.head(p.path, p.html) }));
  return { pages, files: finisher.files, images: finisher.images };
}

/**
 * Everything finishSite does but adding the tags to each page, from the pages' paths alone, so a
 * caller can finish pages one at a time (tests/site/seo.test.ts reads them from disk).
 */
export async function prepareFinish(
  paths: readonly string[],
  data: SiteData,
  staticDir: string,
): Promise<Finisher> {
  const cards = cardsFor(data, paths);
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
  const files: OutFile[] = [
    ...[...images].map(([key, png]) => ({ path: `og/${key}.png`, body: png })),
    // Vercel serves /404.html for any address that isn't a page; it isn't a page of the sitemap.
    { path: "404.html", body: headed("404", renderNotFound(data), home) },
    ...(await iconFiles(staticDir)),
    {
      path: "sitemap.xml",
      body: sitemapXml(
        paths.filter((path) => !UNLISTED_PATHS.has(path)),
        data.updated,
      ),
    },
    { path: "robots.txt", body: robotsTxt() },
    { path: "manifest.webmanifest", body: manifestJson() },
  ];
  return {
    head: (path, html) => headed(path, html, cards.get(path)),
    files,
    images: tally,
  };
}
