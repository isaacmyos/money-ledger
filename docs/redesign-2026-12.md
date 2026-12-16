# Redesign, December 2026: the Minnesota and Minneapolis look, at national depth

> **History.** This is the spec the December 2026 redesign was built from; the redesign is done and this file is kept as the record of its decisions, not updated. For the design system as it is now, read `site/ui/styleguide.ts` (built to `/styleguide/`) and `site/ui/`; later reviews are `docs/ux-review-2.md` and `docs/code-review.md`.

A buildable spec for giving Every Tax Dollar the same look, feel and depth as Minnesota Money Ledger (MN) and Minneapolis Money Ledger (Mpls), without losing what the national site does better: receipts, audit findings, transparency evidence, compare, the map, inflation handling, accessibility and accuracy.

Spec only. Nothing in `site/` changes with this document. Side-by-side screenshots are in [`images/redesign/`](images/redesign/) (index at the end).

## 0. Summary

- **Look:** MN's. Zinc neutrals, one money-green accent, Inter Tight for figures and titles, bordered rounded cards, and a hero card with a giant green number, a plain headline and a line chart on a soft green glow.
- **Structure:** MN's. Every place gets a tab bar (Overview · Where it comes from · Where it goes · … · Sources). Each tab is its own static page, so it works without JavaScript and can be linked to.
- **Rules:** the national site's. Same CSP, no inline styles or scripts, under 50 KB of JS per page, WCAG 2.2 AA, every number tappable to its receipt, missing never shown as zero, each dataset with its own year label.
- **What changes for readers:**
  - a sticky header with instant search, share and theme;
  - a hero with Dollars / After inflation / Per person;
  - a 4-stat row;
  - "Where it goes" with a household-share calculator;
  - tabs that only appear when there is data behind them.

### Decisions this spec makes, for Isaac to confirm

| # | Decision | Why | If no |
| --- | --- | --- | --- |
| D1 | **Accent changes from teal `#0b6e63` to MN green `#0c8a54` / `#34d399`.** Every ramp (the "of every $100" bar, the maps) is re-derived in green with the same lightness steps and the same contrast rules (§2.3) | One family of sites, one color. Green isn't a US party color, which was the reason for avoiding red and blue | Keep teal; everything else in this spec still applies |
| D2 | **Self-host Inter and Inter Tight** (latin subset, woff2, five files; budget ≤ 100 KB, measured in step 2) and change CSP `font-src 'none'` to `font-src 'self'` | MN's character is mostly Inter Tight 600 in the figures. No third party is involved: same origin and cached | Ship with the system stack (§2.5). On Apple devices SF Pro is close; on Windows and Android it is plainer |
| D3 | **The hero's big number is the total** ("$60.7B"), as on MN. Per resident leads the sub-sentence and the first stat card | It matches MN and reads as "the size of it". Fair comparison still leads everywhere a comparison is made: charts default to per person, after inflation | Keep per resident as the big number; the hero layout is the same |
| D4 | **Transparency evidence moves** from `/transparency/<st>/` to `/<st>/transparency/`, with a 308 redirect | So it lives inside the place's tabs | Keep the old URL and have the tab link out to it; it then loses the tab bar |
| D5 | **The MN Ask button and chat drawer are not ported.** Ask AI isn't built (`PROJECT.md`, phase 3), and a button that does nothing is worse than none | | |

## 1. What was studied

- **Sources.** MN: `public/index.html` (30 KB CSS, 705 KB script with data; rendered client-side from hash routes). Mpls: `index.html` plus `source/src`. National: `site/ui` (tokens, components, `styleguide.ts`), `site/pages`, `docs/PROJECT.md`, `docs/design-review-2026-12.md` and `dist/` at `fdd99af`, served with the production headers from `vercel.json`.
- **Screenshots.** Playwright with local Chrome, 1280×900 and 390×844, light and dark, full page and first screen:
  - every MN tab: Overview, Agencies, Payees, Finances, Grants, Audits, Closer look, Workforce, Local, Federal, Sources;
  - every Mpls tab: Overview, 2027 proposals, Timeline, Revenue, Spending, Departments, Property taxes, Capital & debt, Sources;
  - national pages: home, `/mn/`, `/mn/state-and-local/`, `/mn/minneapolis/`, `/federal/`, `/compare/`, `/transparency/`, `/transparency/mn/`, `/audit-findings/`, `/mn/audit-findings/`, `/places/`, `/styleguide/`.
- **Interactions.** The three hero views; the household calculator set to 4; search for "police"; the share toast; the theme buttons; the Ask drawer; a payee row opened; the phone tab bar scrolled; and on the national site, the receipt popover, the drawer and the inflation toggle. That's 304 images. The curated pairs are in `images/redesign/`.

### What we learned from the two sites (and won't copy)

1. **MN's green fails small text.** `#0c8a54` is 4.39:1 on white: fine for marks and figures 24px and up, not for text under 24px. Mpls already added a darker `--acct: #0a6e44` (6.31:1) for that. We keep both (§2.2).
2. **MN's `--faint` (`#9a9aa6`) is used for text at 2.78:1**, in `.kpi .s` and `.fine`. Mpls fixed some of these. Here it becomes non-text only.
3. **MN's input borders (`#ebebef`, 1.19:1) don't identify controls** (WCAG 1.4.11). Inputs get a 3:1 border here.
4. **On a phone, MN's current tab can be off-screen.** On Sources the bar still shows Overview…Finances (`07-header-phone.jpg`). Mpls scrolls the current tab into view and fades the edges. We take Mpls's version.
5. **On a phone, the MN Ask button covers the hero chart's end labels** (`04-hero-toggle.jpg`).
6. **MN and Mpls break this site's CSP.** They use inline styles everywhere (`style="width:…"`, `--len`, `--x`), Google Fonts and one giant inline script. Every pattern below is restated without them.
7. **Without JavaScript, MN and Mpls show "Loading…".** The national site's static pages are better and stay.

## 2. Tokens

The token file is still `site/ui/tokens.css`, and components still read only tokens. Values are `light-dark(light, dark)`.

### 2.1 Neutrals: MN zinc replaces the Apple grays

| National token | Today | MN source | New value | Use |
| --- | --- | --- | --- | --- |
| `--bg` | `#ffffff, #000000` | `--bg` | `light-dark(#ffffff, #09090b)` | Page |
| `--surface` | `#f5f5f7, #1c1c1e` | `--card` | `light-dark(#fbfbfc, #111114)` | Cards, KPI tiles, chart panels |
| `--surface-raised` | `#ffffff, #2c2c2e` | `--bg` (popovers, pressed thumb) | `light-dark(#ffffff, #09090b)` | Popovers, search results, the pressed segment, drawers |
| `--chip` *(new)* | | `--chip` | `light-dark(#f3f3f5, #18181c)` | Segmented track, input fill, hover fill, tags |
| `--ink` | `#1d1d1f, #f5f5f7` | `--ink` | `light-dark(#0b0b0f, #f4f4f5)` | Text |
| `--ink-2` | `#6e6e73, #a1a1a6` | `--mute` | `light-dark(#62626d, #a1a1aa)` | Secondary text: 5.82:1 on the light card, 7.35:1 on the dark card |
| `--ink-3` *(new)* | | `--faint` | `light-dark(#9a9aa6, #71717a)` | **Non-text only:** icons beside a label, the hover rule in charts. Never text |
| `--line` | `#d2d2d7, #38383a` | `--line` | `light-dark(#ebebef, #222228)` | Card borders, row dividers, grid lines (decorative) |
| `--line-strong` | `#86868b, #636366` | (new, 3:1) | `light-dark(#80808b, #6b6b76)` | Borders of inputs and selects, the chart baseline. 3.78:1 on the light card, 3.58:1 on the dark card |
| `--track` *(new)* | | `--track` | `light-dark(#ececf0, #202026)` | Empty part of a bar |
| `--grid` | | | `var(--line)` | |
| `--skeleton` | | | `var(--track)` | |
| `--bar-neutral` | `#86868b, #636366` | replaces MN `--acc2` | unchanged | Neutral or decrease bars. `--acc2` (1.62:1) fails 3:1 for a meaningful mark |
| `--scrim` | | | unchanged | |

### 2.2 Accent and attention

| Token | Value | Contrast | Use |
| --- | --- | --- | --- |
| `--accent` | `light-dark(#0c8a54, #34d399)` | 4.39:1 on white, 10.35:1 on `#09090b` | Marks: chart lines, bars, dots, the brand tile, the focus ring (≥3:1), the eyebrow dot. **Text only at 24px and up** (hero number, accent KPI value) |
| `--accent-text` *(new)* | `light-dark(#0a6e44, #34d399)` | 6.31:1 on white, 5.56:1 on the wash | Accent text under 24px: links inside notes, "Included" badges, the current step in a status list |
| `--accent-ink` | `light-dark(#ffffff, #09090b)` | 6.31:1 on `--accent-text`, 10.35:1 on dark `--accent` | Text on a solid accent fill (only on `--accent-text` in light mode) |
| `--accent-wash` | `light-dark(#e9f3ec, #142b21)` | | Badge and pill fills. Replaces MN's `color-mix(… 16%)` with a fixed value |
| `--attention`, `--attention-wash` | unchanged (`#b35100` / `#ffa94d`; `#fdf1e7` / `#2e1f0f`) | 4.96:1 on the light card | Errors, unmet transparency criteria, the estimate and understatement caveats. Never spending. MN's red `.pill.fail` is retired |

**Buttons.** Solid buttons are ink on bg, as MN `.btn` does (home "Go", "Show more"). The current teal "Go" becomes `background: var(--ink); color: var(--bg)`.

A unit test (`tests/tokens-contrast.test.ts`) parses `tokens.css` and asserts each pair in this section and the next at the ratio given, in both themes.

### 2.3 Ramps in green (same lightness steps, MN hue)

Derived in OKLCH at MN's green hue (157° light, 163° dark), then solved to the national site's contrast rules: every light segment at least 3:1 on the card, about 1.35:1 between neighbors, map neighbors at least 1.4:1, and the lowest dark map step at least 3:1 on the page.

| Token | Light | on `#fbfbfc` | Dark | on `#111114` |
| --- | --- | --- | --- | --- |
| `--seg-1` | `#012d18` | 14.61 | `#a3f8d0` | 15.16 |
| `--seg-2` | `#034528` | 10.77 | `#84d9b2` | 11.26 |
| `--seg-3` | `#025e37` | 7.64 | `#67bb96` | 8.19 |
| `--seg-4` | `#017445` | 5.66 | `#4da27d` | 6.09 |
| `--seg-5` | `#248958` | 4.24 | `#338a66` | 4.46 |
| `--seg-6` | `#41a16e` | 3.10 | `#137351` | 3.23 |
| `--seg-rest` | `#86868b` | 3.50 | `#6b6b76` | 3.58 |

Steps between segments: 1.34–1.41 light, 1.35–1.38 dark.

| Token | Light | on white | Label ink (ratio) | Dark | on `#09090b` | Label ink (ratio) |
| --- | --- | --- | --- | --- | --- | --- |
| `--map-1` | `#97dfb3` | 1.55 | `#0b0b0f` (12.65) | `#1f6d4f` | 3.18 | `#f4f4f5` (5.69) |
| `--map-2` | `#5bbb86` | 2.36 | `#0b0b0f` (8.32) | `#418b6c` | 4.86 | `#09090b` (4.86) |
| `--map-3` | `#49986c` | 3.51 | `#0b0b0f` (5.60) | `#5ea886` | 7.03 | `#09090b` (7.03) |
| `--map-4` | `#36704f` | 5.85 | `#ffffff` (5.85) | `#81cba9` | 10.47 | `#09090b` (10.47) |
| `--map-5` | `#244c35` | 9.72 | `#ffffff` (9.72) | `#abf6d2` | 15.96 | `#09090b` (15.96) |

Map neighbors are 1.49–1.67 apart in light and 1.45–1.53 in dark. `--map-ink-N` takes the ink column. Every map keeps its legend in words and its list.

### 2.4 Shape, depth, space, layout, motion

| Token | Value (MN source) |
| --- | --- |
| `--radius-card` | `24px`, and `20px` at ≤600px (`.card`) |
| `--radius-tile` | `20px` (`.kpi`, `.acard`, `.note`) |
| `--radius-panel` | `18px` (`.fig.panel`, `.kid`, `.results`) |
| `--radius-16` | `16px` (`.kpis.k2 .kpi`, `.side`) |
| `--radius-12` | `12px` (calculator input, result rows) |
| `--radius-8` | `8px` (tooltip; MN uses 9) |
| `--radius-full` | `999px` (chips, segmented controls, search, tabs) |
| `--shadow-thumb` | `0 1px 2px rgb(0 0 0 / 0.08), 0 0 0 1px var(--line)` (pressed segment, theme button) |
| `--shadow-raised` | `0 0 0 1px var(--ring-color), 0 18px 40px var(--shadow-color)`, with `--shadow-color: light-dark(rgb(0 0 0 / .14), rgb(0 0 0 / .5))` (search results, popovers) |
| `--gap-grid` | `18px` (`.stack`, `.g2`, `.g3`) |
| `--gap-kpis` | `12px` |
| `--pad-card` | `clamp(18px, 2.6vw, 30px)` |
| `--pad-hero` | `clamp(22px, 3.4vw, 40px)` |
| `--page-top` | `clamp(18px, 3vw, 34px)` (space above the first card) |
| `--page-head-pad` | `clamp(22px, 4vw, 44px) 0 22px` (`.page-head` on tab pages) |
| `--page-max` | `1240px` (`.wrap`; today 72rem) |
| `--gutter` | `max(4vw, 16px)` (today 16/32px) |
| `--head-h` | `64px` desktop row, `56px` phone row |
| `--tabs-h` | `48px` |
| `--tap` | `44px` (unchanged; MN's 36–40px controls grow their hit area to 44, §3.3) |
| `--ease-thumb` | `cubic-bezier(.3, .8, .2, 1)`, 450ms |
| `--ease-draw` | `cubic-bezier(.4, .1, .2, 1)`, 1100ms, 50ms delay |
| `--ease-rise` | `cubic-bezier(.2, .7, .2, 1)`, 500ms |
| durations | `--duration-fast: 120ms`, `--duration: 200ms` (hover, color), `--duration-slow: 320ms` (drawer) |

The existing `@media (prefers-reduced-motion: reduce)` block zeroes every duration, and every keyframe animation gets `animation: none` there.

**Hero glow** (exact MN):

```css
.hero-glow {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(55% 80% at 88% 8%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 70%),
    radial-gradient(45% 60% at 6% 108%, color-mix(in oklab, var(--accent) 10%, transparent), transparent 70%);
}
```

Only the hero gets the glow.

### 2.5 Type

| Token | Value | MN source |
| --- | --- | --- |
| `--font-sans` | `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", system-ui, Roboto, "Helvetica Neue", Arial, sans-serif` | body |
| `--font-display` | `"Inter Tight", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif` | figures, titles, brand |
| `--font-mono` | unchanged | |

Sizes are in rem, so the reader's text size is respected. MN's px values at 16px are kept exactly.

| Role | Size | Line height | Tracking | Weight, family |
| --- | --- | --- | --- | --- |
| Hero number `.hero-num` | `clamp(3.625rem, 8vw, 7rem)` (58–112px) | .92 | −0.05em | 600 display, accent, tabular. Unit `<small>` .26em, `--ink-2`, 500, tracking −0.01em, margin-left .3em |
| Page title `h1` (tab pages) | `clamp(2rem, 4.6vw, 3.375rem)` (32–54px) | 1.04 | −0.035em | 600 display, `text-wrap: balance` |
| Hero headline `.hero-title` (the h1 on the Overview) | `clamp(1.375rem, 2.4vw, 1.875rem)` (22–30px) | 1.15 | −0.02em | 600 display |
| `h2` card title | `clamp(1.3125rem, 2.2vw, 1.625rem)` (21–26px) | 1.15 | −0.02em | 600 display |
| `h3` | 1.0625rem (17px) | 1.3 | −0.01em | 600 display |
| KPI value | `clamp(1.625rem, 2.6vw, 2.125rem)` (26–34px); 1.5rem at ≤600px | 1.05 | −0.035em | 600 display, tabular |
| Big link figure (`.lk b`, `.nstats b`) | `clamp(1.75rem, 3vw, 2.25rem)` | 1.05 | −0.02em | 600 display |
| Lede `.sub`, `.hero-detail` | 1.0625rem (17px) / 1rem | 1.55 | | 400, `--ink-2`, max 64ch / 52ch |
| Body | 1rem | 1.55 | | 400 |
| Nav, tab | .90625rem (14.5px) | | | 500, `--ink-2`; current `--ink` |
| Caption `.cap` | .875rem (14px) | | | `--ink-2`, max 72ch |
| Source line, `.count` | .8125rem (13px) | | | `--ink-2` |
| Small (`.chg`, `.tag`, legend) | .78125rem (12.5px) | | | 500–600 |
| Chart axis | 12.5px | | | 500 sans, `--ink-2`, with a halo: `paint-order: stroke; stroke: var(--surface); stroke-width: 4px` |
| Chart value | 15px, end value 17px | | | 600 display; the end value in `--accent` (it's a large mark beside the dot; also in the table) |
| Brand | 1.0625rem (17px) | 1 | −0.01em | 600 display |

**Fonts (D2).** Files go in `site/static/fonts/`:

- `InterTight-600.woff2`, `InterTight-700.woff2`, `Inter-400.woff2`, `Inter-500.woff2`, `Inter-600.woff2`;
- latin subset (U+0000-00FF, U+2010-2027, U+2190-2193, U+2212, U+20AC);
- `font-display: swap`;
- plus fallback faces (`@font-face { font-family: "Inter Tight Fallback"; src: local("Arial"); size-adjust: 96%; ascent-override: 90%; }`), so the swap doesn't shift layout;
- `<link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/InterTight-600.woff2">` on every page, and Inter 400 only.

They are fetched by a script with SHA-256 pinned (the OFL license sits beside them, as in `site/seo/fonts/OFL.txt`). With D2 declined, delete the two names from the stacks; nothing else changes.

## 3. Components

All markup below is built server-side by `site/ui/components/*.ts`. There are no `style` attributes: widths are SVG geometry attributes (as `category-list.ts` does today) or stylesheet rules keyed on `data-*` or `:has()`. `js-only` keeps meaning "hidden until `ui.js` runs".

### 3.1 Port from MN and Mpls

#### Frame: header (`frame.ts`, replaces `siteHeader`)

```html
<header class="top">
  <div class="wrap bar">
    <a class="brand" href="/"><span class="brand-tile" aria-hidden="true"><svg viewBox="0 0 20 20"><rect x="4" y="5" width="12" height="2.4" rx="1.2"/><rect x="4" y="8.8" width="8" height="2.4" rx="1.2"/><rect x="4" y="12.6" width="4.5" height="2.4" rx="1.2"/></svg></span><span class="brand-name">Every Tax Dollar</span></a>
    <nav class="site-nav" aria-label="Main"><ul><li><a href="/places/" aria-current="page">Places</a></li>…</ul></nav>
    <details class="menu"><summary aria-label="Menu">…icon…</summary><ul>…same five links…</ul></details>
    <div class="tools">
      <form class="search" role="search" action="/places/" method="get">
        <label class="sr" for="site-search">Search states and cities</label>
        <svg class="search-icon" aria-hidden="true">…</svg>
        <input id="site-search" name="q" type="search" placeholder="Search" autocomplete="off" enterkeyhint="search"
               role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="site-results">
        <div class="results" id="site-results" role="listbox" hidden></div>
      </form>
      <button class="ibtn share js-only" type="button" aria-label="Share this page"><svg aria-hidden="true">…</svg></button>
      <div class="theme js-only" role="group" aria-label="Color theme">
        <button type="button" data-theme="light" aria-pressed="false" aria-label="Light theme">…</button>
        <button type="button" data-theme="auto" aria-pressed="true" aria-label="Match device">…</button>
        <button type="button" data-theme="dark" aria-pressed="false" aria-label="Dark theme">…</button>
      </div>
    </div>
  </div>
</header>
<div class="toast" role="status" aria-live="polite"></div>
```

- **Brand tile:** 22px square, radius 7px, `--accent` fill. Inside, the national site's three ledger lines in `--bg` (the national logo, inside MN's tile).
- **Header surface:** `background: color-mix(in oklab, var(--bg) 86%, transparent); backdrop-filter: saturate(1.4) blur(12px); border-bottom: 1px solid var(--line)`.
- **Site nav (desktop):** inline after the brand. Links are MN pills: 14.5px/500, padding 8px 10px, radius full. Current: `--ink` on `--chip`, plus a 2px accent underline inset 10px, so it never relies on color alone (the national rule).
- **≥1024px:** brand · site nav · tools, all on one row (`--head-h` 64px). The menu is hidden.
- **<1024px:**
  - pages without place tabs: row 2 is the site nav, scrolling sideways (today's behavior);
  - place pages: row 2 is the place tabs, and the site nav sits in `<details class="menu">` (a 44px summary; works without JS);
  - the brand name hides under 420px, as MN does.
- **Search:** pill, height 40px (44 on touch), `--chip` fill, border `--line-strong`, focus border `--accent`. Width 200px; on phones it flexes to fill the row.
- **Search results.** Without JS, the form submits to `/places/?q=` as today. With JS, the first focus fetches `/data/search.json`, which the build writes (one entry per place, 116 today: name, kind, "City · Minnesota", headline per-resident figure with its year, href; plus the national pages). It's then an MN dropdown:
  - **Matching:** every word in the query must match.
  - **Order:** prefix matches first; up to 10 rows.
  - **Last row:** "Search all places for '…'".
  - **Row:** `<a role="option" id="r-n">` with name, a small subtitle, and the right-aligned value in tabular figures.
  - **Keys:** ArrowUp/Down set `aria-activedescendant` and `.is-active`; Enter follows; Escape closes and returns focus.
  - **Shape:** panel radius 18px, `--shadow-raised`, max-height 70vh. On phones it's `position: fixed; left/right: 12px; top: 58px`.
- **Share:**
  - `navigator.share({ title, url })` where available, else `clipboard.writeText(url)` and the toast "Link copied";
  - on failure, the toast "Copy the address bar to share";
  - an AbortError stays silent.
- **Toast:** fixed, centered, 80px from the bottom. Ink fill, bg text, radius full, 14px, opacity transition. Shows 1.8s.
- **Theme:** the three-icon segmented control. Each button is 34×32px (40×40 on touch) with a 44px hit area. Pressed: `--surface-raised` with `--shadow-thumb`. It keeps the `ml-theme` storage key and the no-flash head script. **Retire** the footer theme radio group.

#### Frame: place tabs (`components/tabs.ts`, new)

```html
<nav class="tabs" aria-label="Minnesota">
  <div class="wrap"><ul class="tabs-list">
    <li><a href="/mn/" aria-current="page">Overview</a></li>
    <li><a href="/mn/revenue/">Where it comes from</a></li>
    …
  </ul></div>
</nav>
```

- These are links to pages: no `role="tablist"`.
- **Styling:** same pills as the site nav. The list scrolls sideways, with no scrollbar and `scroll-snap-type: x proximity`.
- **Edge fades (Mpls):** `.tabs.fade-r` and `.fade-l` set masks `linear-gradient(90deg, #000 calc(100% - 48px), transparent)` and the mirror. Without JS, a static right fade shows whenever the list overflows (a CSS scroll-driven rule where supported; else always on below 1024px).
- **JS:** on load, `[aria-current]` is scrolled to center (`scrollIntoView({ inline: "center", block: "nearest" })`, no smooth scrolling on load), and a passive scroll listener toggles the fades.
- **Sticky (§7):** desktop `top: var(--head-h)` under a sticky header; phone `top: 0`, with the header scrolling away.

#### Hero (`components/hero.ts`, replaces `answerHeader` on Overviews)

```html
<section class="card hero" aria-labelledby="hero-title">
  <div class="hero-glow" aria-hidden="true"></div>
  <div class="hero-body">
    <div>
      <p class="eyebrow"><span class="dot" aria-hidden="true"></span>State government spending · fiscal 2024 (July 2023 – June 2024)</p>
      <p class="hero-num">{figure size="hero-num" display=total label="Spending, fiscal 2024"} </p>
      <h1 class="hero-title" id="hero-title">Minnesota's state government spent $60.7 billion in fiscal 2024</h1>
      <div class="hero-caveat">{estimate or understatement notice, when there is one}</div>
      <p class="hero-detail">That's $10,477 per resident, 4.3% more than fiscal 2023 after inflation. It took in $63 billion, mostly from federal aid and income taxes.</p>
    </div>
    <div class="seg js-only" role="group" aria-label="Show the chart in">
      <button type="button" data-show="actual" aria-pressed="false">Dollars</button>
      <button type="button" data-show="adjusted" aria-pressed="false">After inflation</button>
      <button type="button" data-show="per-person" aria-pressed="true">Per person</button>
    </div>
  </div>
  <div class="hero-chart" data-view="per-person">
    <noscript><p class="views-label">Per person, in fiscal 2024 dollars</p></noscript>
    <div class="fig-panel view view--actual">{trendChart}</div>
    <div class="fig-panel view view--adjusted">{trendChart}</div>
    <div class="fig-panel view view--per-person">{trendChart}</div>
    <p class="src" data-for="per-person">Per resident, in fiscal 2024 dollars: up {N}% since 2012. {chips}</p>
    <p class="src" data-for="adjusted">…</p><p class="src" data-for="actual">…</p>
    <p class="src">{years-with-notes link, §8}</p>
  </div>
</section>
```

- **Layout:** `.hero-body` and `.hero-chart` sit in a grid `minmax(0,.9fr) minmax(0,1.25fr)`, gap 22px 36px, padding `--pad-hero`. Below 900px they stack.
- **Body:** `.hero-body` is a column with `justify-content: space-between`, so the control sits at the bottom of the left column, as on MN.
- **Big number:** `.hero-num` is the figure component at a new size, `hero-num`. It's tappable (dotted underline, exact value, receipt) and accent colored. The unit is `<small>B</small>` with `<span class="sr">billion</span>`.
- **Missing total:** the number shows the missing state in `--ink-2` at the same size: "Not reported", with the "Why" link.
- **Chart panel:** `.fig-panel` is radius 18px, `background: color-mix(in oklab, var(--bg) 70%, transparent)`, 1px `--line`, min-height 340px (260px at ≤600px).
- **Views:** only `.view--{data-view}` shows; CSS keys on `.hero-chart[data-view="…"]`. JS sets `data-view` and `aria-pressed`.
- **Segmented thumb:** slides (§3.1, segmented control).
- **Chart/Table:** each view keeps the trend chart's Chart/Table toggle. The table shows all three series as columns (Dollars, After inflation, Per person), so a reader without JS still has every number.

#### KPI row (`components/kpis.ts`; restyles `statCard` for one-figure tiles)

```html
<section class="kpis" aria-label="Key figures, fiscal 2024">
  <div class="kpi kpi--accent"><p class="kpi-value">{figure size="kpi"}</p><p class="kpi-label">Spent per resident <span class="chg">▲ 4.3%<span class="sr"> from fiscal 2023, after inflation</span></span></p></div>
  …
</section>
```

- **Tile:** border 1px `--line`, `--surface`, radius 20px, padding 16px 18px (14px at ≤600px).
- **Value:** KPI size, accent for `.kpi--accent`. Label 14px `--ink-2`; an optional `.kpi-sub` 12.5px `--ink-2` (not `--faint`).
- **Grid (Mpls rules):** 4 tiles at 4 columns, 2×2 at ≤760px. For 5 tiles: 5 columns, then a 6-column grid with spans at ≤1060px, then 2 columns with the last one full width.
- **`.chg` pill:** 12.5px/600, `--chip` fill, `--ink-2`, radius full. The arrow comes with words: never color alone, never green or red for up or down.
- **Missing value:** the figure's missing state. The tile keeps its label.

#### Card and section (`components/layout.ts`)

`.card`:

- border 1px `--line`, `--surface`, radius `--radius-card`, padding `--pad-card`, `overflow: hidden`;
- title `h2`, a `.cap` under it, a footer row with chips and `.src`;
- `.g2` and `.g3` grids use gap 18px. Cards in a row are equal height, with the footer pinned to the bottom (`margin-top: auto`, Mpls).

`section()` becomes a card with `id` and `aria-labelledby`. The `<hr>`-style dividers between sections are retired: cards separate content, with `.stack` gap 18px.

#### Card head with control (`.phead`, MN)

Title and `.cap` on the left, a segmented control or a link chip on the right, wrapping under the title on phones. This is where every chart's view control now lives. It resolves the review's open item on the inflation toggle above chart titles.

#### Segmented control (`.seg`, replaces `.toggle`, `.switch` and `.segmented` visuals)

- **Track:** `--chip`, border 1px `--line`, radius full, padding 4px.
- **Buttons:** 38px tall (40 on touch), with a `::before` hit area to 44px; 14px/500, `--ink-2`; pressed `--ink`.
- **Thumb:** `.seg::before`, absolutely placed, `--surface-raised`, `--shadow-thumb`, radius full. Width `calc((100% - 8px) / var(--n))`, transform `translateX(calc(100% * var(--x)))`, transition 450ms `--ease-thumb`.
- **CSS variables from the stylesheet, not inline:**
  - `.seg:has(> :nth-child(3):last-child) { --n: 3 }` (and 2 and 4);
  - `.seg:has(> :nth-child(2)[aria-pressed="true"], > :nth-child(2)[aria-current]) { --x: 1 }` (and 2 and 3).
- **Two kinds:** buttons (JS views, `aria-pressed`, `role="group"` with a label), and links (scope switch: `<nav aria-label="Which governments">` with `aria-current="page"`; works without JS, can be linked to).
- **Syncing:** every view control on a page is synced (the existing behavior and scroll anchoring from review #15). A control that lacks the chosen view keeps its own.

#### Bar rows (`components/rows.ts`; replaces `category-list` rows and MN `bars()`)

```html
<ul class="rows">
  <li class="row">
    <span class="row-name">Public welfare, including Medicaid<small>$24.3B total · ▲ 6% vs fiscal 2023</small></span>
    <svg class="row-track" width="100%" height="8" aria-hidden="true"><rect class="track" width="100%" height="8" rx="4"/><rect class="fill" width="62.4%" height="8" rx="4"/></svg>
    <span class="row-val">{figure size="small" data-per-person="4192.3"}</span>
  </li>
</ul>
```

- **Grid:** `minmax(0,1.25fr) minmax(0,1fr) auto`, gap 14px, padding 9px 0, divider `--line`. At ≤600px the track moves to a second row spanning both columns.
- **Text:** name 15px/500, small 13px `--ink-2`; value 15px/600 display, tabular, right-aligned, min-width 4.8em.
- **Variants:**
  - `a.row` (whole row is a link; hover turns the name `--accent-text`);
  - `.row--quiet` (fill `--bar-neutral`, for decreases);
  - `.row--none` (no bar, for a zero or missing value; the value cell shows the missing state);
  - a median marker as a 2px `<rect class="mark">` in `--ink`.
- **The last row, "Everything else",** stays a drawer link (national).

#### Trend chart restyle (`trend-chart.ts`)

- **Kept:** the national geometry (fixed-height plot, % x positions, non-scaling strokes, gaps for missing years, the labels' own SVG gutter so lines never cross them, the readout, Chart/Table).
- **Gutter on the right:** labels left-aligned at `W − mR + 10`, as MN.
- **Grid:** `--line` gridlines across the plot to the gutter; baseline `--line-strong`.
- **Area:** `<linearGradient>` from the accent at .24 to 0. The stops use classes (`.stop-top { stop-color: var(--accent); stop-opacity: .24 }`), not style attributes. Gradient ids come from `stableId`.
- **Line:** 3px `--accent`, round caps and joins.
- **Draw-in:** `pathLength="1"` on the path, with CSS `stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1.1s var(--ease-draw) .05s forwards`. The area and dots fade in (.7s, .45s delay). No inline `--len`.
- **Dots:** the first is r4, `--surface` fill, 2px accent stroke, with its value label (15px/600 `--ink`). The last is r6 accent with a 3px `--surface` stroke and its value label (17px accent). Label placement keeps the national avoid-the-line rule (review #14).
- **Readout:** a dashed hover rule in `--ink-3`, a r5 accent dot, and MN's tooltip: an ink pill with bg text, 13px/600, radius 8, the value, and the year in `<small>` 11.5px at .7 opacity. The `aria-live` readout stays.

#### Sparkline (new, for tables)

An SVG 96×26 with `aria-hidden`: a 1.7px polyline in `currentColor` (accent) and an r2.6 end dot. The values are always in the cells next to it.

#### Histogram, mix bar, stat strip (for Workforce, Pensions, checkbook months)

All MN geometry, as SVG rects with heights in attributes, so no inline styles:

- **`.hist`:** an h4 13.5px `--ink-2`; the plot 96px tall, columns gap 3px, accent, radius 4/4/1/1; the x labels at the ends and middle; a sentence under it. Each bar carries a `<title>` with its count, and a table alternative sits behind a Chart/Table toggle. Used for checkbook months.
- **`.mix`:** a 14px stacked bar with radius full, then a `.leg` legend.
- **`.nstats`:** four stats, 2×2 at ≤760px.

#### Tables (restyle `sort-table.ts`, add `.tbar`)

The national no-JS sort (radio orders and `:has()`) stays. The MN look on top:

- **Toolbar `.tbar`:**
  - filter field: pill, 40px (44 on touch), `--chip`, border `--line-strong`, search icon;
  - an optional `<select>` with the same pill and a CSS chevron background image from a static file, `url("/icons/chevron.svg")` (`img-src 'self'`);
  - the count, "122 of 122", 13px at the right.
- **Headers:** 13px/500 `--ink-2`; the sorted one `--ink` with " ↓" or " ↑".
- **Cells:** padding 11px 8px, dividers `--line`, numbers right-aligned and tabular, the first column sticky with `--surface`.
- **Scroll cues:** a right fade while there's more to see, and a shadow on the sticky column once scrolled.
- **"Show more":** a pill button. Without JS every row renders.
- **Row details** open in the national drawer (below), not MN's inline `tr.det`. The row name is a `drawerLink`, so it works without JS through `:target`.

#### Link cards `.lk` (MN `.more3`; replaces `goDeeper` and the "More" link lists)

```html
<a class="card lk" href="/mn/audit-findings/"><span class="eyebrow"><span class="dot" aria-hidden="true"></span>What auditors found</span><b>25 findings</b><span>in Minnesota's fiscal 2025 single audit of its federal programs, 13 of them repeats</span></a>
```

- Three per row (`.g3`); one column at ≤900px.
- Hover: `translateY(-2px)` and border `--line-strong`. Focus-visible: accent ring.
- `goDeeper` (Minnesota, Minneapolis) uses this card, with an external-link icon and the eyebrow "Go deeper".

#### Area cards `.kid` (MN; for `/places/`, Cities, Workforce areas)

- **Card:** radius 18px, border `--line`, `--bg`, padding 14px 16px 40px, min-height 104px (92px at ≤600px).
- **Content:** name 15.5px/600 display; a sub line 13px at .7 opacity; a count badge bottom-right (26px circle, ink fill, bg text); a 4px bar along the bottom (an SVG rect).
- **Hover and focus:** the card inverts to ink fill and bg text, and the badge inverts too.
- **Grid:** `repeat(auto-fill, minmax(230px, 1fr))`, 2 columns at ≤600px.

#### Eyebrow and as-of pill (`.eyebrow`, Mpls `.asof`; restyles `dataStamp`)

A 7px accent dot (aligned to the first line), 14px `--ink-2`. `.asof` adds a pill: `--chip` fill, 1px `--line`, 13px/500, padding 3px 12px. `dataStamp` renders as `.asof`: "● Data through fiscal 2024 · Updated December 12, 2026", linked to `/corrections/`.

#### Note `.note` (MN)

A dashed 1px `--line` border, radius 20px, padding 18px 20px, 15px. Used for "What these numbers can't show" and "Not counted here".

#### Coverage list `.gap` (MN Sources; for Sources and Transparency evidence)

A grid of a 5.6em badge column and the text. The title is 600, and the paragraph 14.5px `--ink-2`. Badges:

- **"Included":** `--accent-wash` fill, `--accent-text` text.
- **"Coming":** `--chip` fill, `--ink-2` text.
- **"Not available":** `--chip` fill, `--ink-2` text.
- **Transparency's "Not found":** `--attention-wash` fill, `--attention` text, with the alert icon.

#### Section jump chips `.jump` (MN)

A row of 36px pill links (40 on touch, with the 44px hit area) to `#ids` in the page: plain anchors, no JS. For long tabs such as Federal money and Audits.

#### Household-share calculator (`components/calc.ts`, new): §5.4

#### Budget-tier components (Mpls; port when a place has a budget in progress, not in this redesign)

- `.status` steps;
- `.tl` timeline;
- `.opt` option cards with subgrid;
- `.sides`;
- `.two` rows;
- `.amend`.

Their structure is in the Mpls source (`source/src/base.css`, `extra.css`). The palette rules above apply, and `.pill.fail` becomes the attention pill.

### 3.2 Keep from the national site, restyled

| Component | Keep | Restyle |
| --- | --- | --- |
| `figure` + exact popover + `fig--tap` | Everything: tap a number, get the exact value and its receipt; missing, not-applicable and outside-basis states | New sizes `hero-num` and `kpi` (§2.5); display font; tabular |
| `receiptChip`, `chips()`, popovers | Everything | Chip: 30px, radius full, border `--line`, `--bg` fill, 12.5px `--ink-2`, source icon. Popover `--surface-raised`, radius 18, `--shadow-raised`; bottom sheet on phones |
| `drawer` | `<dialog>`, `:target` fallback, side sheet or bottom sheet | Sheet `--surface-raised`, radius 24 (top corners on phones), header row like MN `.chat-h` (title 17px display, 36px close `.ibtn`) |
| `perHundredBar` | The math and words ("Under $1", always $100) | 14px tall, radius full (MN `.mix`), green ramp, gaps `--surface`; legend 13px |
| `notices` (missing, n/a, empty, error, loading) | All states and words | Inside a card: `.note` look; error uses attention; skeleton shimmer uses `--track` |
| Estimate and understatement notices | Copy, placement right under the headline, links | `.hero-caveat`: radius 16, `--attention-wash`, icon `--attention`, 15px |
| `glossaryTerm` | Dotted underline and popover | Dotted `--line-strong` |
| `map` | Projection, list-first on phones, legend in words | Green ramp, map ink tokens, inside a card; the "All 51 as a list" bar becomes a `.lk`-style row |
| `comparison`, `comparison-bar` | Words ("4.3% more than…, after inflation"), tap for actual dollars | `.chg` pill in KPI tiles; elsewhere the existing line at 14px |
| `sortTable` | No-JS sorting, at most four orders, ties by name | `.tbar` and MN table look (§3.1) |
| `linkList` | Used in footers and drawers | Divider `--line`, 15px/500, chevron `--ink-3` |
| `searchField` (home) | Form, datalist, filter | Large MN `.askteaser`-like pill: height 54px, border `--line-strong`, ink "Go" button inside at the right |
| `splitNotes`, `prose`, `pageIntro` | Content | `pageIntro` becomes `.page-head`: h1 at the page-title size, `.sub`, optional `.asof` |
| `dollarsToggle` | The two pre-rendered views and the no-JS label | Moves into the card head as a `.seg` |
| Findings and transparency page parts (`findings*.ts`, `transparency*.ts`, their CSS) | Content and filters | Cards, chips, `.gap` badges; tokens only (they read tokens already) |

### 3.3 Retire

- `answerHeader`'s layout (`.answer`, `.first`, `.first-aside`). `sentence()` and `lede()` move to the hero.
- `.section` dividers and the 2-column "first screen with $100 bars beside it".
- The footer theme picker; the header `.search-link` icon on phones (the search field is now in row 1).
- `.switch` and `.toggle` looks (now `.seg`); `--seg-*` and `--map-*` teal values; `--accent` teal; the black dark background.
- From MN, never ported:
  - inline styles and `<style>` and `<script>` blocks;
  - Google Fonts;
  - hash routing;
  - `--faint` as a text color;
  - `.pill.fail` red;
  - the Ask FAB and chat;
  - `.glow` on anything but the hero;
  - `transition: all`.

## 4. Information architecture for a place

### 4.1 Tabs

| Tab (label) | Path | State | City | Federal | Shown when | When the data isn't there |
| --- | --- | --- | --- | --- | --- | --- |
| Overview | `/mn/` | ✓ | ✓ | ✓ | Always | (Census finances always exist) |
| Where it comes from | `/mn/revenue/` | ✓ | ✓ | ✓ | At least one revenue source has a value in the latest record | Hidden; the Overview card says "Census didn't publish a breakdown for fiscal 2024" |
| Where it goes | `/mn/spending/` | ✓ | ✓ | ✓ | At least one function has a value | Same |
| Agencies & payees | `/mn/agencies/` | where `data/checkbooks/<id>.json` exists (about 28 states) | not yet: `schema/checkbook.ts` is state-only | | File exists | Hidden. Sources lists "State checkbook": "Coming" only if the checkbook pipeline covers this state; otherwise "Not available: Minnesota doesn't publish payment records we can read", linking to the transparency evidence |
| Workforce | `/mn/workforce/` (and `/mn/state-and-local/workforce/`) | when `data/workforce/<id>.json` has the scope (`schema/workforce.ts`: `state_government`, `state_and_local`, `city_government`) | same | | File exists with a value for the scope's latest year | Hidden; Sources lists it as "Coming" or "Not available" by the same rule |
| Debt → Pensions & debt | `/mn/debt/` (and the scoped path) | ✓ | ✓ | "Deficit & debt" `/federal/debt/` | Debt outstanding exists (now) | Label is "Debt" until `data/pensions/<id>.json` exists for the place (`schema/pensions.ts`: states by level, cities by attributed system), then "Pensions & debt". The path stays `/debt/` |
| Federal money | `/mn/federal-money/` | ✓ | ✓ | "Money to states" `/federal/states/` | Flows file exists (all 116 today) | Hidden |
| Audits | `/mn/audit-findings/` (existing path) | ✓ | ✓ | | Findings file exists (all 116) | A place with no single audit on file keeps the tab and its existing empty-state words. That's a finding in itself, not an empty tab |
| Transparency | `/mn/transparency/` (D4) | ✓ | | | `data/transparency/<id>.json` (states and DC) | Hidden for cities and federal |
| Cities | `/mn/cities/` | ✓ | | | At least one city in this state in the dataset | Hidden (DC) |
| Budget | `/<city>/budget/` | | budget tier only | | Budget data exists (later) | Hidden |
| This year so far | `/federal/this-year/` | | | ✓ | `data/federal/ytd.json` | Hidden |
| Sources | `/mn/sources/` | ✓ | ✓ | ✓ | Always | |

- **Order on a state:** Overview · Where it comes from · Where it goes · Agencies & payees · Workforce · Pensions & debt · Federal money · Audits · Transparency · Cities · Sources.
- **On a city:** Overview · Where it comes from · Where it goes · Workforce · Debt (Pensions & debt) · Federal money · Audits · Budget · Sources. Agencies & payees join after Where it goes if city checkbooks are ever added.
- **Federal:** Overview · Where it comes from · Where it goes · Deficit & debt · This year so far · Money to states · Sources.
- **The tab bar is computed from data,** by one function: `tabsFor(file, data): Tab[]`, unit-tested per kind. No tab is ever rendered empty, and no tab says "coming soon". Future data is explained only on Sources.
- **Scope.** Overview, Where it comes from, Where it goes, Workforce and Debt exist in both scopes. Paths: `/mn/state-and-local/`, `/mn/state-and-local/revenue/`, `/mn/state-and-local/spending/`, `/mn/state-and-local/workforce/`, `/mn/state-and-local/debt/`. Pensions map their level to the scope (`state` with the state government, `state_and_local` with state and local). The scope `.seg` link control sits in the page head of those four. In the state-and-local scope, the tab bar links to the scoped versions where they exist and to the main paths otherwise. DC keeps its sole-government wording.
- **Old links.** `/mn/` anchors that moved (`#categories`, `#trend`, `#debt`, `#federal-money`, `#about`, `#who-runs-what`) are mapped by about 200 bytes of `ui.js` to the new paths with `location.replace`. `/transparency/<st>/` gets a 308 in `vercel.json` (D4). The sitemap, compare links, the transparency map and `deep-links.ts` point to new paths.
- **Page count.** About 1,300 pages, up from 570. The build must stay under 5s; step 6 measures it.

### 4.2 What each tab shows

**Overview (§5).**

**Where it comes from:**

- `.page-head` "Where Minnesota's state government's money comes from", `.sub` with the lede, the scope `.seg`, and the as-of pill.
- **Card "Of every $100":** the per-hundred bar for all sources.
- **Card "Taxes, aid and charges":** a `.mix` bar grouping the 12 sources into taxes (property, sales, individual income, corporate income, other), money from other governments (federal, state, local aid) and charges and other. The legend gives dollars and shares.
- **Card "Every source":** a sortable table with one row per source:
  - source (glossary term);
  - latest year (tap for its receipt);
  - per resident;
  - share;
  - change since the first year, after inflation, per resident;
  - a sparkline.

  `not_reported`, `not_applicable` and `outside_basis` rows show their words, never a zero or a bar. "Not counted in this measure" items are listed under the table.
- **Card "How revenue has changed":** the trend chart with a `.seg` (Dollars / After inflation / Per person), synced with the page.
- `federalAidPointer` when Census shows $0 of direct federal aid.

**Where it goes:** the same layout with the 18 functions. For cities, "Who runs what" notices (not-applicable cards) sit right above the table, and the Overview's household calculator is linked ("Your household's share →").

**Agencies & payees (checkbooks, `schema/checkbook.ts`):**

- **KPIs:**
  - total paid in `latestCompleteYear`;
  - agencies;
  - organizations paid;
  - the 10 largest payees' share.

  A year with `complete: false` is shown as "so far" and never compared with a complete year (the schema's rule).
- **A `.note` on what this measure is:** "These are payments recorded in Minnesota's own accounting system for fiscal 2026. They're a different measure from the Census figures on the other tabs and won't match them."
- **Cards:**
  - "What they bought": bar rows of `CHECKBOOK_CATEGORIES` with `CHECKBOOK_CATEGORY_LABELS`, modeled on MN's "Where it goes". Each row's drawer lists the state's own categories and codes (`stateCategories`) with the mapping rule id.
  - Every agency: MN agencies table with name; base year (`.seg` over the years the file has, at most three); latest; change; after inflation; trend sparkline.
  - Payees: search, a kind filter (organization or government), latest, change, trend. Each row opens a drawer with the payee's years, `originalNames` ("recorded as …") and the receipt query.
  - Months: a 12-bar histogram of `monthly`, showing that the months add up.
- **Rules:**
  - **No individuals.** Payments to people and withheld payees are one row, labeled exactly `INDIVIDUALS_LABEL` ("Payments to individuals (names not shown)"). The redaction log is a `.note` with payees and dollars by reason.
  - **Reconciliation** checks show as `.gap` badges in the Sources tab.
  - **Missing years** (`missingYears`) are gaps with their reason, never zero.
  - **Year labels** are the checkbook's own.
  - **Never added to Census figures.**

**Workforce (`schema/workforce.ts`, Census ASPEP):** MN's Workforce look, adapted to what ASPEP is: employees and March payroll by function. There are no individuals, tenure or salary distributions, so MN's hire-year and salary histograms are not ported.

- **Node card (`.nstats`):**
  - total employees;
  - full-time equivalent;
  - March payroll (labeled "March payroll, a one-month figure", never annualized);
  - employees per 1,000 residents, using the file's own population (July 1 of the same year), with a formula receipt.
- **Schedule:** a `.mix` bar of full-time and part-time employees.
- **"By function":** bar rows of the ASPEP leaf functions, grouped under the site's spending categories (`spendingFunction`). The rows show FTE and the share of the total. Census's subtotals (police, fire, education) are row groups, and so are checked, not stored.
- **"How it has changed":** total FTE per 1,000 residents over the years, with Chart/Table.
- **Cross-links:** each function row links to the matching spending category on Where it goes. The two are never divided, since the years and measures differ.
- **Notes:** the file's notes go in Sources. `not_applicable` (for example, no state liquor stores) shows its words.

**Pensions & debt:**

- **Debt card:** debt outstanding, per resident, change, the trend chart with `.seg`, the utility debt note, and `debtKind` wording, only setting like kinds side by side.
- **With `data/pensions` (`schema/pensions.ts`, Census ASPP):**
  - KPIs for the scope's level:
    - assets;
    - funded ratio (fiduciary net position ÷ total pension liability, for the systems that reported both, with "N of M systems reported");
    - active members;
    - beneficiaries.
  - Cash-flow card: bar rows of employee contributions, government contributions and benefits paid.
  - Systems table: name, administered by, assets, total pension liability, fiduciary net position, and funded ratio as a bar row. `estimated` fields carry "Census estimate". The GASB 67 receipt names the RP01 and RP15 items.
  - Notes:
    - in sample years (not Census of Governments years), figures carry Census's coefficient of variation in the receipt;
    - "Census counts every system in 2012, 2017 and 2022, and a sample in other years";
    - `not_applicable` levels (Hawaii's local systems) show their words.
  - Pension figures are never added to Census debt.

**Federal money:** today's `flowsSection`, in cards.

- **KPIs:** awards, grants, per resident (grants only where contracts dominate, review #19), share to the state government.
- **Cards:** grants by program (bar rows, "Everything else" drawer), award types, and the caveats `.note` (obligations, not cash; place of performance; direct payments left out).
- **Census comparison:** the Census federal aid figure side by side, with both year labels, never added.
- **Links:** to the federal map.

**Audits:** today's findings page for the place, restyled.

- KPIs (findings, material weaknesses, significant deficiencies, repeat findings);
- "What a single audit covers" as a `.note`;
- the filter chips (`.jump` style, `aria-pressed`);
- finding cards with program, type tags, the auditor's words and the FAC receipt.

**Transparency (states):** today's evidence page restyled.

- The "evidence first, no scores" banner as an `.asof`-style pill.
- **Per category:** a card with a `.gap` list:
  - "Found" (accent wash) or "Not found" (attention, with icon), as the evidence says;
  - the note;
  - the official link;
  - the date checked.
- No scores, ranks or bands until the criteria are approved.

**Cities (states):**

- A sortable table of this state's cities in the dataset: city, population, spent per resident and its year, the estimate or understatement flag, and a link.
- `.kid` cards on phones.
- The note "City governments only. Their budgets are part of the state-and-local figures, not the state government's."

**Sources:**

- **Coverage:** a `.gap` list of every dataset behind this place's pages, with its years and receipt chip. "Included" covers Census finances 2012–2024 (cities 2011–2024), population, CPI-U, USAspending, FAC and transparency evidence. "Coming" and "Not available" follow the §4.1 rule.
- **"About these numbers":** `readerNotes()` for every record, grouped by year. This is where every anomaly note lives (§8).
- **Links:** methods, corrections, glossary, and "Download this place's data" (`/data/places/<id>.json`, which the build starts publishing in step 6; today `/data/` has only the index).
- **Compare and nearby:** "Compare Minnesota with" neighbor chips and the state link for cities.

## 5. The Overview

### 5.1 Copy pattern

The **eyebrow** is `{who, title case} spending · {fiscal year long}`:

- "State government spending · fiscal 2024 (July 2023 – June 2024)";
- "State and local governments' spending · fiscal 2024 (…)";
- "City government spending · fiscal 2023 (January – December 2023)";
- "Federal spending · fiscal 2026 (October 2025 – September 2026)".

The **headline (h1)** is exactly `sentence(c)` from `place.ts` today, without the final period (MN headlines have none):

- "Minnesota's state government spent $60.7 billion in fiscal 2024";
- estimated: "Census estimates {who} spent $X in {fy}";
- known short: "Census counts $1.1 billion of spending by Minneapolis's city government in fiscal 2023";
- missing: "{who} hasn't reported its fiscal 2024 spending";
- federal: "The federal government spent $7.4 trillion in fiscal 2026".

The **sub-sentence (`.hero-detail`)** has up to three parts, each dropped when it can't be said honestly:

1. "That's {per resident} per resident" + (if `changeFrom` gives one) ", {4.3% more than fiscal 2023} after inflation" + (if the first year and the latest are both clean, with no estimate or understatement in either) " and {N}% more than fiscal 2012" + ".".
   - The long change is per resident, after inflation: a new derived figure with a formula receipt, computed the way `realChange` computes it.
   - With no same-year population: "Per-resident figures wait for Census's population estimate for fiscal 2024."
2. `lede(c)`: "It took in $63 billion, mostly from federal aid and income taxes." (Already dropped for estimated or understated records.)
3. Federal only: "It took in $5.4 trillion, so it borrowed to cover a deficit of $2 trillion." (Today's federal lede; the deficit is computed at display.)

The **caveat** is `estimateNotice` or `understatementNotice`, unchanged, between the headline and the sub-sentence.

**Chart captions** (`.src`, one per view):

- Per person: "Per resident, in fiscal 2024 dollars: up {N}% since 2012."
- After inflation: "In fiscal 2024 dollars: up {N}% since 2012."
- Dollars: "In each year's dollars: from $33 billion in 2012 to $60.7 billion in 2024." (Minnesota state government, Census.)

Then the source chips (spending, population, prices) and the BLS gap clause when it applies. "Nearly doubled" style words only come from a rule: ×2 and up says "more than doubled"; otherwise give the percent. Wording is neutral: "up", "down", "about the same" (within ±1%).

### 5.2 The four stats

| Slot | State | City | Federal |
| --- | --- | --- | --- |
| 1, accent | Spent per resident ({fy}), `.chg` vs previous year after inflation | Same | Spent per person ({fy}) once the same-year population exists; until then, "Spending per person waits for Census's {year} population estimate" in the missing state |
| 2 | Took in (revenue total, {fy}) | Same | Took in (receipts, {fy}) |
| 3 | Debt outstanding ({end of fy}), sub "$2,938 per resident" | Same | Deficit ({fy}), computed at display |
| 4 | Federal awards obligated (federal fiscal 2025: its own label in the tile) | Federal awards to the city government (FFY 2025). Per resident is left off this tile where contracts are at least half of awards (review open item) | Debt held by the public (September 30, 2026) |

Every value is a tappable figure with its receipt. A missing value shows its missing state; the tile never disappears, so the row never reflows into a different meaning.

### 5.3 "Where it goes" and "Where it comes from" cards (`.g2` under the stats)

- **Where it goes:**
  - `h2` "Where it goes";
  - `.cap` "Fiscal 2024 spending by category, divided by everyone who lives in Minnesota.";
  - the calculator (§5.4);
  - the per-hundred bar (green ramp);
  - bar rows for the six largest functions plus "Everything else" (drawer);
  - each row: name, small "{total} total · {▲ change} vs fiscal 2023 after inflation", track, value = per resident × household (whole dollars);
  - footer: chips, plus "Every category →" to `/mn/spending/`.
- **Where it comes from:**
  - `.cap` "Fiscal 2024 revenue by source: $63 billion.";
  - the per-hundred bar, and bar rows for the six largest sources plus "Everything else";
  - each row's value is the total, and its small line "{share} of revenue";
  - no calculator here: a household "share of revenue" would read as a tax bill;
  - footer: chips, plus "Every source →" to `/mn/revenue/`.
- **Federal:** the same two cards with Treasury's functions and receipts.
- **Cities:** "Where it goes" lists only what the city runs; the "Who runs what" line sits under the rows ("Schools and transit here are run by separate governments and aren't in these figures") with a link.

### 5.4 Household-share calculator (honest version)

```html
<form class="calc js-only" aria-describedby="calc-what">
  <label for="hh">People in your household</label>
  <input id="hh" name="hh" type="number" min="1" max="20" value="1" inputmode="numeric">
  <p class="calc-res">Your household's share of this spending: <output for="hh" id="hh-total" aria-live="polite">$10,477</output></p>
</form>
<p class="calc-what" id="calc-what">Spending divided by Minnesota's 5.8 million residents, times the people in your household. It isn't your tax bill: federal aid, fees and borrowing pay for part of it, and businesses and visitors pay taxes too.</p>
```

- **Layout (MN):** a flex row, gap 10px. The input is 5em wide, 40px tall (44 on touch), radius 12, border `--line-strong`, 16px/600. The result is pushed right (`margin-left: auto`) and moves under the input at ≤600px. The total is 24px/600 display in `--accent` (large text).
- **Math:**
  - `n` is clamped to 1–20;
  - each row = its exact per-resident amount × `n`, rounded to whole dollars at display;
  - the total = per-resident total × `n`, so it always matches the headline per-resident figure at `n = 1`;
  - it uses the record's own same-year population; with none, the calculator isn't rendered and the card says why.
- **State government scope:** `.calc-what` adds "It includes aid the state passes to cities, counties and school districts."
- **Federal:** "Your household's share of federal spending", divided by the US population for the same year. If that's missing, the latest year with both, said in the label ("in fiscal 2025, the latest year with a population estimate").
- **Without JS:** the form is hidden. The rows show per-resident values with the column label "Per resident", and `.calc-what` still shows (with "times the people in your household" dropped).
- **Rows** carry `data-per-person` with the unrounded number. `ui.js` rewrites the visible value text, not the receipt popover (the exact figure stays the total).

### 5.5 Below the cards

1. `.g3` link cards. State:
   - "Federal money · $24.8B obligated for work in Minnesota in federal fiscal 2025";
   - "What auditors found · 25 findings in the fiscal 2025 single audit";
   - "Transparency · evidence for 16 of 16 criteria".

   City: federal money, audits, debt. Federal: this year so far, money to states, deficit & debt.

   Minnesota and Minneapolis get a fourth, wide `.lk` "Go deeper · Minnesota Money Ledger", after the three.
2. Compare: chips to the four neighbor comparisons (states), or "Cities in Minnesota" chips (up to six, then "All cities").
3. `.note` "What these numbers can't show":
   - who was paid (unless there's a checkbook tab);
   - whether spending was proper ("That's the auditors' job: see Audits");
   - Census lags about two years;
   - the place's own "not counted in this measure" items;
   - link to Sources.
4. The as-of pill.

## 6. Home and national pages

- **Home (`/`):**
  - A hero card: eyebrow "All 50 states and DC · fiscal 2024". The big number "$4.7T" (state and local governments spent, tappable). h1 "Where public money comes from, and where it goes". Sub "The federal government spent $7.4 trillion in fiscal 2026, and state and local governments $4.7 trillion in fiscal 2024. Each figure keeps its own year; they're never added." The right panel holds the US map (state and local spending per resident) in the `.fig-panel`, with the legend under it, and "All 51 as a list" as a `.lk` row.
  - The big search (`searchField`, MN pill).
  - KPI row:
    - federal spent (FY2026);
    - state and local spent (FY2024);
    - federal debt held by the public;
    - "116 places" with a link to `/places/`.
  - `.g3` link cards: Compare states · Transparency · What auditors found.
  - "Every state" stays the short link list (review #9); the `.kid` grid lives on `/places/`.
  - "How to read this site" `.note`.
- **Places:** `.page-head` with the search field (filters as you type), then the federal card, then `.kid` grids: States (51), then Cities grouped by state. Each card shows name, "$10,477 per resident · fiscal 2024" with any estimate flag, and a bar scaled to the highest per resident in its group.
- **Compare:** each pair is a card with `.two` rows (category · place A · place B, per resident, same year, same scope), using bar rows in accent and `--bar-neutral` (the place in question is the accent). Per-function scales and the existing intro note stay (review #5). The picker becomes the `.seg` and select pills.
- **Federal:** the place template with federal tabs (§4.1).
- **Transparency (national):** hero-style page head; the map card; the ranked-evidence table in a card (no scores until approved); `.kid` grid for states.
- **What auditors found (national):** page head, KPIs, the program table in a card.
- **Methods, glossary, corrections, about, data:** `.page-head` + `prose` in a centered 840px column (MN Sources), with `.gap` lists where a page lists datasets.
- **404:** page head with search.

## 7. Mobile behavior (≤760px unless stated)

- **Header:**
  - Row 1 (56px): brand tile (the name hides under 420px), search (flex 1), share (44×44), theme (3 × 40px). It isn't sticky on phones.
  - Row 2: on place pages, the tab bar, sticky at `top: 0`, 48px, `--bg` at 86% with blur, a bottom border. Otherwise, the site nav scrolling sideways, not sticky.
  - At ≥1024px the header is sticky at `top: 0` and the tab bar at `top: var(--head-h)`.
  - `html { scroll-padding-top: calc(var(--tabs-h) + 16px) }` (phones) or `calc(var(--head-h) + var(--tabs-h) + 16px)` (desktop), so anchors and focused elements are never hidden under the sticky bars (WCAG 2.2 2.4.11).
- **Tab bar:** sideways scroll, no scrollbar, 44px targets. The current tab is centered on load and the edges fade (§3.1). Without JS, the current tab is first in view when it is among the first three, and there's a static right fade.
- **Hero stacking order:**
  1. eyebrow;
  2. number (58px floor; "$60.7B" is about 190px wide at 390);
  3. headline;
  4. caveat;
  5. detail;
  6. `.seg` full width, three equal buttons at 13px;
  7. chart panel (min-height 260px);
  8. caption.

  Padding `--pad-hero` (22px). The end label stays clear of the edge (national placement rules).
- **Stats:** 2×2.
- **Cards:** one column (`.g2` at ≤760px, `.g3` and the hero at ≤900px). Card radius 20px.
- **Bar rows:** the track drops under the name.
- **Tables:** the first column is sticky (min-width 8.5em); scroll fades; `hide-s` columns (trend, base year) are hidden; the count goes full width.
- **Drawers and popovers:** bottom sheets (unchanged).
- **Search results:** fixed under the header, full width minus 24px.
- **Toast:** 80px above the bottom, clear of iOS bars (`env(safe-area-inset-bottom)`).
- **No floating buttons.**

## 8. Keep, so nothing regresses

Every one of these has a test today or gets one in the step that touches it.

1. **Receipts on every number.** Each `figure` opens its exact value and receipt, and every chip shows source, table, lines, year, retrieval, fingerprint, terms and link. Derived numbers (per resident, after inflation, the deficit, the long change) show their formula.
2. **Missing is not zero.** `not_reported`, `not_applicable` and `outside_basis` keep their words in figures, rows (no bar), tables, charts (gaps with "No figure reported for 2014 and 2015") and the calculator (row skipped, said in the row).
3. **Estimates and understatements.**
   - The headline variants, the caveat under the headline, "as Census estimated it" and "as Census counts it" in the $100 titles;
   - no change is led with across an estimated or understated year;
   - lists flag them (the places grid, Cities).
4. **Notes.**
   - `readerNotes` for every record (Sources tab), and the scope note under the scope switch;
   - "Who runs what";
   - the federal aid pointer;
   - the contracts note on awards;
   - the single-audit caveats;
   - the flows caveats;
   - the debt-kind and utility-debt notes.
5. **Anomaly notes.** When any record in a chart's range carries a note, the chart's caption adds "Notes on 2021, 2022 and 2023" (years named), linking to those years on the Sources tab. The table view adds a Notes column with "See note" links. The checked anomaly list in `docs/data-anomalies.md` doesn't change.
6. **Year labels.**
   - Each dataset keeps its own year ("federal fiscal 2025", "Census 2024 · spending", "on June 30, 2026");
   - figures from different years are side by side, never added or divided;
   - the as-of pill on every page;
   - per resident only with the same year's population.
7. **Inflation.** CPI-U by each place's fiscal year, the BLS gap clause, actual dollars a tap away, and one synced choice per page.
8. **Fairness.** Charts default to per person after inflation, compare is the same year and scope, the place in question is the accent, there are no rankings we chose, and ties are said ("tied for 5th").
9. **Neutral words.**
   - No judging adjectives;
   - no grading spending;
   - attention color only for errors, caveats and unmet criteria;
   - up and down arrows never colored green or red.
10. **No individuals named** (checkbooks: `INDIVIDUALS_LABEL` only; workforce is counts by function).
11. **Transparency** shows evidence without scores until the criteria are approved.
12. **Platform.**
    - CSP unchanged except `font-src 'self'` (D2);
    - no `style=` attributes, no inline `<script>` or `<style>`, no external requests;
    - `noindex` until launch.
13. **Accessibility.**
    - WCAG 2.2 AA (axe in e2e), 44px targets, focus-visible rings, sticky bars that don't hide focus;
    - every chart `role="img"` with a summary plus a table;
    - no-JS pages complete; reduced motion honored; text in rem.

## 9. Budgets

- **JS:** `ui.js` is 4.9 KB today. The additions (estimated minified):

  | Addition | Size |
  | --- | --- |
  | search combobox | 2.5 KB |
  | share and toast | 0.6 KB |
  | theme buttons (replacing the radio code) | +0.3 KB |
  | three-view sync | 0.8 KB |
  | calculator | 0.6 KB |
  | tab scroll and fades | 0.5 KB |
  | chart tooltip restyle | 0.3 KB |
  | old-anchor map | 0.2 KB |

  That's about 11 KB on every page. With `compare.js` (25.4 KB) on compare pages, about 37 KB. The cap stays 50 KB per page, tested by a build check that sums the `<script src>` sizes per page.
- **`/data/search.json`:** about 15 KB gzip, fetched on first focus only.
- **CSS:** `ui.css` is 48.6 KB today. The target is ≤ 60 KB after the retired rules are deleted.
- **Fonts (D2):** ≤ 100 KB total, two preloaded.
- **Build:** under 5s with about 1,300 pages. If it isn't, render tab pages from shared, memoized parts (the receipts and chips are the expensive part).

## 10. Build plan

Each step is one pull request that ships on its own and leaves the site whole. Every step runs `npm run check`, `npm test` and `npx playwright test` (axe included), plus the **screenshot set**:

- **Sizes and themes:** 390×844 and 1280×900, light and dark, full page and first screen.
- **Pages:**
  - `/`, `/places/`;
  - `/mn/` and `/mn/state-and-local/`, `/wy/`, `/dc/`;
  - `/mn/minneapolis/`, plus a city whose latest record is mostly estimated and one known to be understated (pick with `estimated()` and `understated()`);
  - `/federal/`, `/compare/mn-wi/`, `/transparency/`, `/mn/audit-findings/`, `/styleguide/`;
  - every new tab of `/mn/` once it exists.
- **Automatic checks:**
  - no horizontal overflow;
  - nothing past the right edge;
  - targets ≥ 44px;
  - no console or CSP errors;
  - no `style=` in `dist/**/*.html`;
  - JS per page < 50 KB.

Before and after pairs go in `docs/images/redesign/steps/`, beside the MN/Mpls reference image named in the step.

0. **Visual harness.**
   - **Work:** commit `e2e/visual.spec.ts`: the screenshot set above, against a per-run build as `playwright.config.ts` does now, writing to `test-results/visual/`. Plus the automatic checks as assertions.
   - **Accept:** runs in under 3 minutes; the current site passes every check (record any it doesn't as known, with a reason).
1. **Tokens.**
   - **Work:** §2.1–2.4 values in `tokens.css`, the green ramps, new tokens, `tests/tokens-contrast.test.ts`, and an audit of `color: var(--accent)` uses (text under 24px moves to `--accent-text`). No markup changes.
   - **Accept:** the contrast tests pass; axe passes; the maps and $100 bars are green; the dark background is `#09090b`.
   - **Screenshots:** styleguide and `/mn/`, compared with `01-overview-desktop-light.jpg` and `13-home-dark.jpg` for color only.
2. **Fonts (only if D2).**
   - **Work:** woff2 files with a pinned-hash fetch script, `@font-face` with fallback metrics, preloads, CSP `font-src 'self'` in `vercel.json` and `e2e/headers.ts`.
   - **Accept:** no layout shift on load (CLS 0 in a Playwright trace of `/mn/`); fonts ≤ 100 KB; the CSP test passes.
3. **Frame.**
   - **Work:** the header (brand tile, inline site nav, `details` menu, search combobox with `search.json`, share, toast, theme buttons), the footer restyle, retiring the footer theme picker, the sticky behavior and `scroll-padding-top`.
   - **Accept:**
     - keyboard: Tab order brand → nav → search → share → theme; the combobox works with arrows, Enter and Escape;
     - no-JS: search submits to `/places/?q=`; share and theme are hidden;
     - focus is never hidden under the sticky header (an e2e test tabs through `/mn/` and checks each focused rect is below the bars).
   - **Screenshots:** compare with `06-header-desktop.jpg` and `07-header-phone.jpg`; also search open and the toast.
4. **Core components.**
   - **Work:** card, `.phead`, `.seg` (button and link kinds, sliding thumb, sync), KPI row, bar rows, link cards, `.kid`, `.note`, `.gap`, `.jump`, `.asof`, the table look over `sortTable`, the drawer, chip and popover restyles. Every component goes on `/styleguide/` in all its states (default, hover, focus, pressed or current, missing, not applicable, outside basis, loading, no-JS).
   - **Accept:** the style guide renders every state in both themes; unit tests for `.seg` markup (`aria-pressed` and `aria-current`), rows (no bar for a missing value), KPI (missing state); axe passes on the style guide.
   - **Screenshots:** compare the styleguide with `08-agencies-table.jpg`, `11-audits.jpg` and `12-sources-transparency.jpg` (component level).
5. **Hero and charts.**
   - **Work:** the `hero` component, the `hero-num` figure size, the three pre-rendered views with all three series in the table, the trend chart restyle (right gutter, gradient, dots, `pathLength` draw-in, tooltip), the sparkline, and the anomaly-years caption.
   - **Accept:**
     - no-JS shows the per-person view with its label;
     - with JS, the three views switch and sync with other charts on the page;
     - end labels never overlap the line (the existing tests);
     - reduced motion shows no animation;
     - the chart's `aria-label` summary matches the view.
   - **Screenshots:** compare the hero on `/mn/`, `/mn/minneapolis/` and `/federal/` with `04-hero-toggle.jpg`, `01-overview-desktop-light.jpg` and `02-city-desktop-dark.jpg`, all three views.
6. **Overview + tabs skeleton.**
   - **Work:**
     - `tabsFor()` and the tab bar;
     - the Overview page (§5: hero, four stats, the two cards with the calculator, link cards, compare chips, the "can't show" note);
     - the Where it comes from, Where it goes, Debt, Federal money, Audits (move into the tab frame at its existing path), Cities and Sources tabs, for states, both scopes and cities;
     - the old-anchor map;
     - sitemap and link updates;
     - the page-count and build-time check.
   - **Accept:**
     - every page from `tabsFor()` exists, and no tab is empty (a test renders every place and asserts each tab page has at least one figure or one notice);
     - hidden tabs are absent for places without the data (DC has no Cities; cities have no Transparency);
     - the calculator matches the per-resident headline at `n = 1`, and rows times `n` sum to the total within rounding;
     - every §8 item still renders (the existing page tests move to the new paths);
     - build under 5s.
   - **Screenshots:** compare `/mn/` and its tabs at 390 and 1280 with `03-overview-phone.jpg` and `05-where-it-goes-cards.jpg`.
7. **Transparency tab.**
   - **Work:** move the state evidence page to `/<st>/transparency/` in the tab frame, add the 308 from `/transparency/<st>/` in `vercel.json`, update the map and table links.
   - **Accept:** the old URLs redirect (`e2e/serve.ts` learns the redirects from `vercel.json`, as it does the headers, and an e2e test follows one); no scores shown.
   - **Screenshots:** compare with `12-sources-transparency.jpg`.
8. **Federal.**
   - **Work:** the federal tabs (Overview with the per-person rule, Where it comes from, Where it goes, Deficit & debt, This year so far, Money to states with the map, Sources).
   - **Accept:** the deficit is computed at display; the per-person stat shows the missing state while the population year is missing.
   - **Screenshots:** compare with `10-federal.jpg`.
9. **National pages.**
   - **Work:** home (§6), places with `.kid` grids, compare, national transparency, national audit findings, methods, glossary, corrections, about, data, 404.
   - **Accept:** the home is shorter than today's on a phone (today 3,886px at 1280; at 390 it must not grow); compare keeps the per-function scale note.
   - **Screenshots:** compare with `13-home-dark.jpg`.
10. **Data-gated tabs, one PR per dataset as each lands:**
    - Agencies & payees (`data/checkbooks`), then Workforce (`data/workforce`), then Pensions (`data/pensions`, relabeling the Debt tab). The schemas are `schema/checkbook.ts`, `schema/workforce.ts` and `schema/pensions.ts`, uncommitted on 2026-12-12 and to be read again at build time.
    - **Accept:**
      - tabs appear only for places with files;
      - payees render only `payees.rows` and `INDIVIDUALS_LABEL` (a test asserts no other payee name appears);
      - incomplete checkbook years are never compared;
      - March payroll is never annualized;
      - year labels are the dataset's own;
      - never added to Census figures.
    - **Screenshots:** compare with `08-agencies-table.jpg` and `09-workforce.jpg`.
11. **Polish pass:** the three readers from the December review (parent on a phone, curious citizen, skeptical journalist) over the full screenshot set, fixes inside the design system, and a write-up in `docs/review/`.

## 11. Mockups

The side-by-side screenshots are in `docs/images/redesign/`. ETD = Every Tax Dollar at `fdd99af`; MN and Mpls are the live sites on 2026-12-12.

| File | Shows |
| --- | --- |
| `01-overview-desktop-light.jpg` | MN Overview vs ETD `/mn/`, 1280 light: the hero, stats and cards to match |
| `02-city-desktop-dark.jpg` | Mpls Overview vs ETD `/mn/minneapolis/`, dark: the glow, the zinc dark background, the understatement caveat that must survive |
| `03-overview-phone.jpg` | MN, Mpls and ETD at 390, light and dark: the hero stacking |
| `04-hero-toggle.jpg` | MN's three hero views (390) vs ETD's per-chart toggle |
| `05-where-it-goes-cards.jpg` | MN "Where it goes" with a household of 4 vs ETD "By category" |
| `06-header-desktop.jpg` | MN header: brand tile, search, share, theme, section nav |
| `07-header-phone.jpg` | Phone headers: Mpls scrolls the current tab into view, MN doesn't, ETD today |
| `08-agencies-table.jpg` | MN agencies table, an opened payee row, ETD places |
| `09-workforce.jpg` | MN Workforce and Finances: the look for the data-gated tabs (the ASPEP version drops the hire-year and salary histograms, §4.2) |
| `10-federal.jpg` | MN Federal vs ETD `/federal/` |
| `11-audits.jpg` | MN Audits vs ETD `/mn/audit-findings/` |
| `12-sources-transparency.jpg` | MN Sources coverage list vs ETD transparency evidence |
| `13-home-dark.jpg` | MN Overview vs ETD home, dark |
| `14-tools.jpg` | MN search, share toast, Ask drawer (not ported); ETD receipt popover and drawer |
| `15-mpls-components.jpg` | Mpls option cards, as-of pill, notes and tables (budget tier) |

## Decisions (lead, 2026-12-12, from Isaac's direction "same UI/UX as the MN and Minneapolis sites")

- D1: yes. Use MN's green as the accent, darkened where needed to pass WCAG AA (4.5:1) for small text; MN's exact hue is kept for large type and fills.
- D2: yes. Self-host Inter and Inter Tight (OFL), with `font-src 'self'`.
- D3: yes. The hero number is total spending, as on MN; per resident goes in the first stat card.
- D4: yes. Move transparency to `/<st>/transparency/`, with redirects.
- D5: not now. Ask AI is a separate feature; leave room for the button.
- Also fix MN's own contrast misses, and the phone tab bar must scroll the current tab into view.
