// Adds the canonical URL, Open Graph and Twitter tags, icons and the manifest link to a page's
// <head>. The title and description are read from the head the page already has, so there is
// one source for them.
import { esc } from "../ui/html.ts";
import { SITE_NAME } from "../ui/components/frame.ts";
import { LAUNCHED, SITE_URL, SOCIAL_IMAGE, UNLISTED_PATHS, pageUrl } from "./config.ts";

export interface HeadInput {
  path: string;
  html: string;
  /** Root-relative path of the page's link-preview image. */
  image: string;
  imageAlt: string;
}

const unesc = (s: string): string =>
  s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

export function readTitleAndDescription(html: string, path: string): [string, string] {
  const title = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1];
  const description = /<meta name="description" content="([^"]*)">/.exec(html)?.[1];
  if (title === undefined || description === undefined || description === "") {
    throw new Error(`/${path}/ needs a <title> and a meta description`);
  }
  return [unesc(title), unesc(description)];
}

const ICONS = `<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icons/icon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">`;

export function withHead({ path, html: page, image, imageAlt }: HeadInput): string {
  // Only the head is read and changed: the body (up to 1 MB on a checkbook page) is joined back
  // untouched, rather than searched and copied twice per page.
  const end = page.indexOf("</head>");
  if (end < 0) throw new Error(`/${path}/ has no </head>`);
  const html = page.slice(0, end + "</head>".length);
  const rest = page.slice(end + "</head>".length);
  const [title, description] = readTitleAndDescription(html, path);
  const url = pageUrl(path);
  const img = `${SITE_URL}${image}`;
  // The 404 page answers many addresses, so it has no canonical URL and is never indexed.
  const missing = path === "404";
  const tags = [
    ...(missing ? [] : [`<link rel="canonical" href="${esc(url)}">`]),
    ...(LAUNCHED && !missing && !UNLISTED_PATHS.has(path)
      ? []
      : ['<meta name="robots" content="noindex, nofollow">']),
    ICONS,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(SITE_NAME)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    ...(missing ? [] : [`<meta property="og:url" content="${esc(url)}">`]),
    `<meta property="og:image" content="${esc(img)}">`,
    `<meta property="og:image:width" content="${SOCIAL_IMAGE.width}">`,
    `<meta property="og:image:height" content="${SOCIAL_IMAGE.height}">`,
    `<meta property="og:image:alt" content="${esc(imageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(img)}">`,
    `<meta name="twitter:image:alt" content="${esc(imageAlt)}">`,
  ];
  const withoutOwnIcon = html.replace(/<link rel="icon" href="\/favicon\.svg"[^>]*>\n?/, "");
  return `${withoutOwnIcon.replace("</head>", `${tags.join("\n")}\n</head>`)}${rest}`;
}
