// The page frame: skip link, header, the place's tab bar (when it has one), the main column and
// the footer. Every page on the site is drawn by page() here, so they all share one header, one
// footer and Ask AI. Styles and the one script are external files, as the Content-Security-Policy
// requires. The header is the Minnesota sites' (docs/redesign-2026-12.md §3.1): the brand tile,
// the five sections inline (in a menu on narrow screens, on every page), search with instant
// results, Ask, share and the theme buttons. Without JavaScript, search submits to /places/?q=
// and Ask, share and theme stay hidden.
import { REPORT_URL } from "../../repo.ts";
import { cx, esc } from "../html.ts";
import { fontPreloads } from "../fonts.ts";
import { icon } from "../icons.ts";
import { liftPopovers } from "../popover.ts";
import { askParts, type AskWhere } from "../../ask/mount.ts";
import { feedbackForm } from "../../feedback/form.ts";

/** Working name; the final name is still to be decided, so it lives in one place. */
export const SITE_NAME = "Every Tax Dollar";
export const UI_CSS_PATH = "/ui.css";
/** The style guide's stylesheet: ui.css with every part (site/ui/assets.ts). */
export const STYLEGUIDE_CSS_PATH = "/styleguide.css";
/**
 * Rules only some pages need, each a small second stylesheet the frame links when the page has
 * what it styles, so ui.css stays the one file every page shares (site/ui/assets.ts).
 */
export const PART_SHEETS = [
  {
    href: "/extra.css",
    part: "extra",
    markers: [
      'class="block map-figure"',
      'class="find"',
      'class="rank"',
      'class="rank rank--bounded"',
      'class="tl"',
      'class="kpi-pending"',
      'class="hist chart-figure"',
      'class="hero-caveat"',
      'class="row-note"',
      'class="first-after"',
      'class="prose"',
      'class="exec-year"',
    ],
  },
  { href: "/compare.css", part: "compare", markers: ['class="picker"', 'class="cmp"'] },
  // The Workforce tab's payroll layer and its agency, division and job pages (pages/payroll.ts).
  { href: "/payroll.css", part: "payroll", markers: ['class="pr"'] },
  // The Payees tab's table of every payee, and its payee pages (pages/payees.ts).
  { href: "/payees.css", part: "payees", markers: ['class="pe"'] },
  // The Local tab's table of every local government (pages/local.ts), on top of payees.css.
  { href: "/local.css", part: "local", markers: ['class="lg"'] },
  // The feedback inbox (site/feedback/inbox-page.ts).
  { href: "/inbox.css", part: "inbox", markers: ['class="inbox"'] },
] as const;

const MARKERS = new RegExp(
  PART_SHEETS.flatMap((s) => s.markers)
    .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|"),
  "g",
);
export const UI_JS_PATH = "/ui.js";
/** The search index the header's results read on first focus (site/pages/search-data.ts); a
 *  place's pages add the place's own, named by its tab bar (site/pages/place-search.ts). */
export const SEARCH_JSON_PATH = "/data/search.json";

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

// Three ledger lines, longest first: the "of every $100" bar, folded into a mark, on MN's tile.
const TILE = `<span class="brand-tile" aria-hidden="true"><svg viewBox="0 0 20 20" width="22" height="22" focusable="false"><rect x="4" y="5" width="12" height="2.4" rx="1.2"/><rect x="4" y="8.8" width="8" height="2.4" rx="1.2"/><rect x="4" y="12.6" width="4.5" height="2.4" rx="1.2"/></svg></span>`;

const THEMES = [
  { value: "light", label: "Light theme", icon: "sun" },
  { value: "auto", label: "Match device", icon: "device" },
  { value: "dark", label: "Dark theme", icon: "moon" },
] as const;

function navItems(current: NavKey | undefined): string {
  return NAV.map(
    (n) =>
      `<li><a href="${n.href}"${n.key === current ? ' aria-current="page"' : ""}>${n.label}</a></li>`,
  ).join("");
}

export interface HeaderProps {
  current?: NavKey | undefined;
  /** Trusted HTML: the Ask button (site/ask/mount.ts), before share. */
  ask?: string | undefined;
}

/**
 * The one header every page has. Below 1024px the sections are in a menu on every page, not only
 * on pages with a tab bar, so the header looks and works the same everywhere (the owner's request,
 * December 2026); the theme buttons move into that menu on a narrow phone so search keeps its room.
 */
export function siteHeader({ current, ask = "" }: HeaderProps = {}): string {
  const items = navItems(current);
  const theme = THEMES.map(
    (t) =>
      `<button type="button" data-theme-set="${t.value}" aria-pressed="${t.value === "auto"}" aria-label="${t.label}">${icon(t.icon)}</button>`,
  ).join("");
  const menu = `<details class="menu"><summary aria-label="Sections">${icon("menu")}</summary><div class="menu-panel"><nav aria-label="Sections"><ul>${items}</ul></nav><div class="theme theme--menu js-only" role="group" aria-label="Color theme">${theme}</div></div></details>`;
  return `<header class="top">
<div class="wrap bar">
<a class="brand" href="/">${TILE}<span class="brand-name">${SITE_NAME}</span></a>
<nav class="site-nav" aria-label="Main"><ul>${items}</ul></nav>
${menu}<div class="tools">
<form class="search" role="search" action="/places/" method="get">
<label class="sr" for="site-search">Search the site</label>
${icon("search", "icon search-icon")}
<input id="site-search" name="q" type="search" placeholder="Search" autocomplete="off" enterkeyhint="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="site-results" data-index="${SEARCH_JSON_PATH}">
<div class="results" id="site-results" role="listbox" aria-label="Search results" hidden></div>
<p class="sr" id="site-results-count" role="status"></p>
</form>
${ask}<button class="ibtn share js-only" type="button" aria-label="Share this page">${icon("share")}</button>
<div class="theme js-only" role="group" aria-label="Color theme">${theme}</div>
</div>
</div>
</header>`;
}

export interface FooterProps {
  /** Trusted HTML, usually dataStamp(). */
  stamp?: string | undefined;
  /** Trusted HTML: the feedback form (site/feedback/form.ts), or "" when the build has none. */
  feedback?: string | undefined;
}

export function siteFooter({ stamp, feedback = "" }: FooterProps = {}): string {
  const links = FOOTER_LINKS.map((l) => `<li><a href="${l.href}">${l.label}</a></li>`).join("");
  return `<footer class="site-foot">
<div class="wrap foot-grid${feedback === "" ? "" : " foot-grid--fb"}">
<div class="foot-about">
<p class="foot-brand">${TILE}<span>${SITE_NAME}</span></p>
<p class="foot-text">A nonpartisan record of how governments raise and spend public money. We show what governments reported, say where Census estimated a figure instead, and link every number to its source.</p>
${stamp ?? ""}
</div>
<nav class="foot-nav" aria-label="Footer"><ul>${links}</ul></nav>${feedback === "" ? "" : `\n${feedback}`}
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
  /** Trusted HTML: the place's tab bar (components/tabs.ts), between the header and the page. */
  tabs?: string | undefined;
  /**
   * Which questions Ask AI suggests (site/ask/mount.ts). Every page has Ask when the build does;
   * without this the kind is read from the page: a place's tab bar, or its section.
   */
  ask?: AskWhere | undefined;
  /**
   * False leaves out the footer's feedback form (the inbox page). Otherwise every page has it
   * when the build has an inbox token (site/feedback/config.ts).
   */
  feedback?: boolean | undefined;
}

/** The kind of page for Ask's suggestions, when the page doesn't say. */
export function askWhere(p: Pick<PageProps, "ask" | "current">, hasTabs: boolean): AskWhere {
  if (p.ask !== undefined) return p.ask;
  if (hasTabs) return "place";
  switch (p.current) {
    case "compare":
    case "transparency":
    case "about":
      return p.current;
    default:
      return "national";
  }
}

export function page(p: PageProps): string {
  const title = p.title === SITE_NAME ? SITE_NAME : `${p.title} · ${SITE_NAME}`;
  const hasTabs = p.tabs !== undefined && p.tabs !== "";
  const { html: body, popovers } = liftPopovers(p.body);
  // On every page, shown only when the build has an API key (askEnabled).
  const ask = askParts(askWhere(p, hasTabs));
  // The style guide's own stylesheet has every part.
  const parts =
    p.cssHref === STYLEGUIDE_CSS_PATH
      ? ""
      : (() => {
          // One pass over the page for every marker, rather than one per marker.
          const found = new Set([...body.matchAll(MARKERS)].map((m) => m[0]));
          return PART_SHEETS.filter((s) => s.markers.some((m) => found.has(m)))
            .map((s) => `\n<link rel="stylesheet" href="${s.href}">`)
            .join("");
        })();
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
<link rel="stylesheet" href="${esc(p.cssHref ?? UI_CSS_PATH)}">${parts}
<script src="${esc(p.jsHref ?? UI_JS_PATH)}"></script>${ask.head}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${siteHeader({ current: p.current, ask: ask.button })}
${hasTabs ? p.tabs : ""}
<main id="main" class="${cx("wrap", "main", p.mainClass)}" tabindex="-1">
${body}
</main>
${siteFooter({ stamp: p.stamp, feedback: p.feedback === false ? "" : feedbackForm() })}${popovers === "" ? "" : `\n<div class="pops">${popovers}</div>`}${ask.drawer}
<div class="toast" role="status" aria-live="polite"></div>
</body>
</html>
`;
}
