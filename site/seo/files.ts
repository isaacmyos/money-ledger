// The site's non-page files: sitemap.xml, robots.txt, the web app manifest, and icon PNGs drawn
// from favicon.svg.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { esc } from "../ui/html.ts";
import { SITE_NAME } from "../ui/components/frame.ts";
import { LAUNCHED, SITE_URL, pageUrl } from "./config.ts";
import { rasterize } from "./image.ts";

export interface OutFile {
  path: string;
  body: string | Buffer;
}

export function sitemapXml(paths: readonly string[], lastmod: string): string {
  const urls = [...paths]
    .sort()
    .map((p) => `<url><loc>${esc(pageUrl(p))}</loc><lastmod>${esc(lastmod)}</lastmod></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function robotsTxt(): string {
  if (!LAUNCHED) return "User-agent: *\nDisallow: /\n";
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
}

// Theme colors match site/ui/tokens.css (light scheme).
export function manifestJson(): string {
  return `${JSON.stringify(
    {
      name: SITE_NAME,
      short_name: SITE_NAME,
      description: "A nonpartisan record of how governments raise and spend public money.",
      start_url: "/",
      scope: "/",
      display: "browser",
      background_color: "#ffffff",
      theme_color: "#ffffff",
      icons: [
        { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    },
    null,
    2,
  )}\n`;
}

const ICON_SIZES: readonly [string, number][] = [
  ["icon-32.png", 32],
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
];

export async function iconFiles(staticDir: string): Promise<OutFile[]> {
  const svg = await readFile(join(staticDir, "favicon.svg"), "utf8");
  return ICON_SIZES.map(([name, size]) => ({
    path: `icons/${name}`,
    body: rasterize(svg, size),
  }));
}
