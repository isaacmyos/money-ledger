// Link-preview images: a 1200x630 PNG drawn from an SVG with resvg, cached by content hash so a
// page whose card text is unchanged is never rendered twice.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { esc } from "../ui/html.ts";
import { SITE_NAME } from "../ui/components/frame.ts";
import { SOCIAL_IMAGE } from "./config.ts";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
// Only the preview images use Inter; pages use system fonts, so the files stay out of dist/.
const FONT_DIR = join(ROOT, "site", "seo", "fonts");
// node_modules is already gitignored, and a clean install clears the cache with it.
const CACHE_DIR = join(ROOT, "node_modules", ".cache", "money-ledger", "images");
const FONTS = ["Inter-400.ttf", "Inter-600.ttf", "Inter-700.ttf"].map((f) => join(FONT_DIR, f));

/** Bump when the drawing code below changes in a way the SVG text alone wouldn't show. */
const RENDER_VERSION = "1";

export interface Card {
  /** Place or page name. */
  title: string;
  /** The headline figure, already formatted, or null when there isn't one. */
  figure: string | null;
  /** What the figure is, for example "State and local spending per resident, fiscal 2023". */
  caption: string;
}

// Colors from site/ui/tokens.css, light scheme.
const C = { bg: "#ffffff", surface: "#f5f5f7", ink: "#1d1d1f", ink2: "#6e6e73", accent: "#0b6e63" };

/** Names shrink so the longest (for example "District of Columbia") stays inside the card. */
const fontSizeFor = (text: string, max: number, width: number): number =>
  Math.min(max, Math.floor(width / (text.length * 0.58)));

/** Breaks a caption into at most two lines of about `limit` characters. */
function wrap(text: string, limit: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line !== "" && `${line} ${word}`.length > limit) {
      lines.push(line);
      line = word;
    } else line = line === "" ? word : `${line} ${word}`;
  }
  return [...lines, line].slice(0, 2);
}

export function cardSvg(card: Card): string {
  const { width, height } = SOCIAL_IMAGE;
  const nameSize = fontSizeFor(card.title, 84, 1000);
  const captionLines = wrap(card.caption, 62);
  const caption = captionLines
    .map(
      (l, i) =>
        `<text x="100" y="${470 + i * 40}" font-size="30" fill="${C.ink2}">${esc(l)}</text>`,
    )
    .join("");
  const figure =
    card.figure === null
      ? ""
      : `<text x="100" y="415" font-size="96" font-weight="700" fill="${C.accent}">${esc(card.figure)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter">
<rect width="${width}" height="${height}" fill="${C.surface}"/>
<rect width="14" height="${height}" fill="${C.accent}"/>
<g fill="${C.accent}"><rect x="100" y="78" width="40" height="6" rx="3"/><rect x="100" y="91" width="28" height="6" rx="3"/><rect x="100" y="104" width="16" height="6" rx="3"/></g>
<text x="160" y="106" font-size="34" font-weight="600" fill="${C.ink}">${esc(SITE_NAME)}</text>
<text x="100" y="${card.figure === null ? 330 : 270}" font-size="${nameSize}" font-weight="700" fill="${C.ink}">${esc(card.title)}</text>
${figure}
${caption}
<text x="100" y="580" font-size="26" fill="${C.ink2}">Public records, with sources</text>
</svg>`;
}

export function rasterize(svg: string, width?: number): Buffer {
  const png = new Resvg(svg, {
    ...(width === undefined ? {} : { fitTo: { mode: "width" as const, value: width } }),
    font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Inter" },
  });
  return png.render().asPng();
}

let fontsHash: string | undefined;
async function fontsKey(): Promise<string> {
  if (fontsHash === undefined) {
    const hash = createHash("sha256");
    for (const f of FONTS) hash.update(await readFile(f));
    fontsHash = hash.digest("hex");
  }
  return fontsHash;
}

/** The PNG for a card, from the cache when its content hash has been rendered before. */
export async function cardPng(card: Card): Promise<{ png: Buffer; cached: boolean }> {
  const svg = cardSvg(card);
  const key = createHash("sha256")
    .update(`${RENDER_VERSION}\n${await fontsKey()}\n${svg}`)
    .digest("hex")
    .slice(0, 32);
  const file = join(CACHE_DIR, `${key}.png`);
  try {
    return { png: await readFile(file), cached: true };
  } catch {
    const png = rasterize(svg);
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(file, png);
    return { png, cached: false };
  }
}
