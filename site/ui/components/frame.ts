// The page frame: skip link, header with the five sections and search, the main column, and the
// footer. Styles and the one script are external files, as the Content-Security-Policy requires.
import { REPORT_URL } from "../../repo.ts";
import { cx, esc } from "../html.ts";
import { fontPreloads } from "../fonts.ts";
import { icon } from "../icons.ts";

/** Working name; the final name is still to be decided, so it lives in one place. */
export const SITE_NAME = "Every Tax Dollar";
export const UI_CSS_PATH = "/ui.css";
export const UI_JS_PATH = "/ui.js";

export type NavKey = "places" | "compare" | "federal" | "transparency" | "about";

export const NAV: readonly { key: NavKey; label: string; href: string }[] = [
  { key: "places", label: "Places", href: "/places/" },
  { key: "compare", label: "Compare", href: "/compare/" },
  { key: "federal", label: "Federal", href: "/federal/" },
  { key: "transparency", label: "Transparency", href: "/transparency/" },
  { key: "about", label: "About", href: "/about/" },
];

const FOOTER_LINKS = [
  { label: "Methods", href: "/methods/" },
  { label: "What auditors found", href: "/audit-findings/" },
  { label: "Corrections", href: "/corrections/" },
  { label: "Data downloads", href: "/data/" },
  { label: "Glossary", href: "/glossary/" },
  { label: "Report a problem", href: REPORT_URL },
] as const;

// Three ledger lines, longest first: the "of every $100" bar, folded into a mark.
const LOGO = `<svg class="brand-mark" viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><rect x="2" y="3.5" width="16" height="3" rx="1.5"/><rect x="2" y="8.5" width="11" height="3" rx="1.5"/><rect x="2" y="13.5" width="6" height="3" rx="1.5"/></svg>`;

export function siteHeader(current?: NavKey): string {
  const items = NAV.map(
    (n) =>
      `<li><a href="${n.href}"${n.key === current ? ' aria-current="page"' : ""}>${n.label}</a></li>`,
  ).join("");
  return `<header class="site-head">
<div class="wrap head-row">
<a class="brand" href="/">${LOGO}<span>${SITE_NAME}</span></a>
<nav class="nav" aria-label="Main"><ul>${items}</ul></nav>
<form class="search" role="search" action="/places/" method="get">
<label class="sr" for="site-search">Search states and cities</label>
${icon("search", "icon search-icon")}
<input id="site-search" name="q" type="search" placeholder="Search states and cities" autocomplete="off" enterkeyhint="search">
</form>
<a class="search-link" href="/places/#places-search">${icon("search")}<span class="sr">Search states and cities</span></a>
</div>
</header>`;
}

export interface FooterProps {
  /** Trusted HTML, usually dataStamp(). */
  stamp?: string | undefined;
}

export function siteFooter({ stamp }: FooterProps = {}): string {
  const links = FOOTER_LINKS.map((l) => `<li><a href="${l.href}">${l.label}</a></li>`).join("");
  const options = (["auto", "light", "dark"] as const)
    .map(
      (value) =>
        `<label><input type="radio" name="theme" value="${value}"${value === "auto" ? " checked" : ""}><span>${value === "auto" ? "Auto" : value === "light" ? "Light" : "Dark"}</span></label>`,
    )
    .join("");
  return `<footer class="site-foot">
<div class="wrap foot-grid">
<div class="foot-about">
<p class="foot-brand">${LOGO}<span>${SITE_NAME}</span></p>
<p class="foot-text">A nonpartisan record of how governments raise and spend public money. We show what governments reported, say where Census estimated a figure instead, and link every number to its source.</p>
${stamp ?? ""}
</div>
<nav class="foot-nav" aria-label="Footer"><ul>${links}</ul></nav>
<fieldset class="theme-picker js-only"><legend>Appearance</legend><div class="segmented">${options}</div></fieldset>
</div>
</footer>`;
}

export interface PageProps {
  /** The page's own title; the site name is added. */
  title: string;
  description: string;
  /** Trusted HTML for <main>. */
  body: string;
  current?: NavKey | undefined;
  stamp?: string | undefined;
  /** Extra class on <main>, e.g. "main--wide". */
  mainClass?: string | undefined;
  cssHref?: string | undefined;
  jsHref?: string | undefined;
}

export function page(p: PageProps): string {
  const title = p.title === SITE_NAME ? SITE_NAME : `${p.title} · ${SITE_NAME}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(p.description)}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${fontPreloads()}
<link rel="stylesheet" href="${esc(p.cssHref ?? UI_CSS_PATH)}">
<script src="${esc(p.jsHref ?? UI_JS_PATH)}"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${siteHeader(p.current)}
<main id="main" class="${cx("wrap", "main", p.mainClass)}" tabindex="-1">
${p.body}
</main>
${siteFooter({ stamp: p.stamp })}
</body>
</html>
`;
}
