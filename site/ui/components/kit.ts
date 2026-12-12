// The redesign's building blocks, ported from the Minnesota and Minneapolis sites
// (docs/redesign-2026-12.md §3.1) without their inline styles: cards with a head control, the
// segmented control, KPI tiles, bar rows, link and area cards, notes, the coverage list, jump
// chips, the as-of pill, and the small marks (sparkline, histogram, mix bar). Widths are SVG
// geometry or stylesheet rules keyed on structure; nothing here writes a style attribute.
import type { Comparison, Display } from "../format.ts";
import { figure, type FigureSize } from "../figure.ts";
import { cx, esc, heading, num, pct, stableId, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";
import { popover } from "../popover.ts";
import { comparison } from "./comparison.ts";

const DOT = `<span class="dot" aria-hidden="true"></span>`;

// ---------- Card ----------

export interface CardProps {
  /** Anchor; unique on the page. */
  id?: string | undefined;
  title: string;
  /** Trusted HTML: one plain sentence under the title. */
  cap?: string | undefined;
  /** Trusted HTML: a segmented control or a link chip, right of the title. */
  control?: string | undefined;
  /** Trusted HTML. */
  body: string;
  /** Trusted HTML pinned to the bottom: chips, a source line, a link. */
  foot?: string | undefined;
  level?: HeadingLevel;
  className?: string | undefined;
}

/** MN's card: a titled, bordered panel. The head holds the title, its caption and a control. */
export function card(p: CardProps): string {
  const titleId = p.id === undefined ? stableId("card", p.title) : `${p.id}-title`;
  const cap = p.cap === undefined ? "" : `<p class="cap">${p.cap}</p>`;
  const control = p.control === undefined ? "" : `<div class="phead-control">${p.control}</div>`;
  const foot = p.foot === undefined || p.foot === "" ? "" : `<div class="card-end">${p.foot}</div>`;
  const id = p.id === undefined ? "" : ` id="${esc(p.id)}"`;
  return `<section class="${cx("card", "kcard", p.className)}"${id} aria-labelledby="${esc(titleId)}">
<header class="phead"><div class="phead-text">${heading(p.level ?? 2, p.title, "card-h", titleId)}${cap}</div>${control}</header>
${p.body}
${foot}
</section>`;
}

/** Cards side by side: two or three to a row on wide screens, one on phones. */
export function grid(cols: 2 | 3, ...items: string[]): string {
  return `<div class="g${cols}">${items.filter((i) => i !== "").join("")}</div>`;
}

/** A column of cards with the standard gap. */
export function stack(...items: string[]): string {
  return `<div class="stack">${items.filter((i) => i !== "").join("\n")}</div>`;
}

// ---------- Segmented control ----------

export interface SegButton {
  /** The view this button shows (data-show). */
  value: string;
  label: string;
  pressed: boolean;
}

/**
 * Buttons that switch views already on the page (with JavaScript; hidden without it). The thumb
 * slides under the pressed button; its position comes from the stylesheet (:has), not inline.
 */
export function segButtons(
  label: string,
  options: readonly SegButton[],
  className?: string,
): string {
  const buttons = options
    .map(
      (o) =>
        `<button type="button" data-show="${esc(o.value)}" aria-pressed="${o.pressed}">${esc(o.label)}</button>`,
    )
    .join("");
  return `<div class="${cx("seg", "js-only", className)}" role="group" aria-label="${esc(label)}">${buttons}</div>`;
}

export interface SegLink {
  label: string;
  href: string;
  current: boolean;
}

/** Links between views at their own addresses: works without JavaScript and can be linked to. */
export function segLinks(label: string, options: readonly SegLink[]): string {
  const links = options
    .map(
      (o) =>
        `<a href="${esc(o.href)}"${o.current ? ' aria-current="page"' : ""}>${esc(o.label)}</a>`,
    )
    .join("");
  return `<nav class="seg seg--links" aria-label="${esc(label)}">${links}</nav>`;
}

// ---------- KPI row ----------

export interface Kpi {
  display: Display;
  /** Words under the value: "Spent per resident". */
  label: string;
  /** For the exact-figure popover: "Spending per resident, fiscal 2024". */
  exactLabel: string;
  receipt?: string | undefined;
  /** One change, as words with an arrow: never colored up or down. */
  change?: Comparison | null | undefined;
  /** A quiet second line. Trusted HTML. */
  sub?: string | undefined;
  accent?: boolean;
  whyHref?: string | undefined;
  /**
   * Words in place of the figure for a step that hasn't happened yet ("Not yet"): a budget not
   * adopted isn't a figure the source failed to report.
   */
  pending?: string | undefined;
}

const ARROW = { up: "▲", down: "▼", same: "●" } as const;

/** The change pill: arrow plus the percent, the rest of the words for screen readers. */
export function changePill(c: Comparison | null | undefined): string {
  if (c === null || c === undefined) return "";
  const m = /^([\d.,]+%) (more|less)(.*)$/.exec(c.text);
  // "About the same as fiscal 2025, after inflation": the pill says the first words, the rest is
  // read aloud, so a long comparison never runs out of its tile.
  const same = /^(About the same)(.*)$/.exec(c.text);
  if (same !== null)
    return `<span class="chg"><span aria-hidden="true">${ARROW[c.direction]} </span>${esc(same[1] ?? "")}<span class="sr">${esc(same[2] ?? "")}</span></span>`;
  if (m === null) return `<span class="chg">${esc(c.text)}</span>`;
  const [, size = "", , rest = ""] = m;
  return `<span class="chg"><span aria-hidden="true">${ARROW[c.direction]} </span>${esc(size)}<span class="sr"> ${esc(`${m[2]}${rest}`)}</span></span>`;
}

/**
 * MN's KPI tiles. A missing value keeps its tile and shows the figure's missing state, so the row
 * never reflows into a different meaning.
 */
export function kpis(label: string, tiles: readonly Kpi[]): string {
  const items = tiles
    .map((t) => {
      const value =
        t.pending !== undefined
          ? `<span class="kpi-pending">${esc(t.pending)}</span>`
          : figure({
              display: t.display,
              label: t.exactLabel,
              size: "kpi",
              receipt: t.receipt,
              whyHref: t.whyHref,
            });
      const chg = t.display.kind === "value" ? changePill(t.change) : "";
      const sub = t.sub === undefined ? "" : `<p class="kpi-sub">${t.sub}</p>`;
      return `<div class="${cx("kpi", t.accent === true && "kpi--accent")}"><p class="kpi-value">${value}</p><p class="kpi-label">${esc(t.label)}${chg === "" ? "" : ` ${chg}`}</p>${sub}</div>`;
    })
    .join("");
  return `<section class="kpis" data-n="${tiles.length}" aria-label="${esc(label)}">${items}</section>`;
}

// ---------- Bar rows ----------

export interface BarRow {
  /** Trusted HTML: the name (may hold a glossary term). */
  name: string;
  /** Trusted HTML: the small line under the name. */
  small?: string | undefined;
  display: Display;
  exactLabel: string;
  receipt?: string | undefined;
  /** The bar's length as a share of the longest row, 0-1; null draws no bar. */
  bar: number | null;
  /** The whole row is a link. */
  href?: string | undefined;
  /** A decrease or a neutral comparison: the bar is gray. */
  quiet?: boolean;
  /** The unrounded per-resident value, for the household calculator. */
  perPerson?: number | undefined;
  /** A median or reference mark, 0-1. */
  mark?: number | undefined;
  size?: FigureSize;
}

function track(fraction: number, quiet: boolean, mark?: number): string {
  const f = Math.max(0, Math.min(1, fraction));
  const m =
    mark === undefined
      ? ""
      : `<rect class="mark" x="${pct(Math.max(0, Math.min(1, mark)))}" y="-3" width="2" height="14"/>`;
  return `<svg class="${cx("row-track", quiet && "row-track--quiet")}" width="100%" height="8" aria-hidden="true" overflow="visible"><rect class="track" width="100%" height="8" rx="4"/>${f > 0 ? `<rect class="fill" width="${pct(f)}" height="8" rx="4"/>` : ""}${m}</svg>`;
}

/** MN's bar rows: name and a small line, a track, the value. A missing value has no bar. */
export function barRows(
  rows: readonly BarRow[],
  className?: string,
  /**
   * Show only the first rows until the reader asks for all, as the sort tables do: a checkbox
   * after the list, so it works without JavaScript. `noun` names the rows: "Show all 104 agencies".
   */
  limit?: { rows: number; noun: string },
): string {
  const cut = limit !== undefined && rows.length > limit.rows + 4 ? limit.rows : null;
  const items = rows
    .map((r, i) => {
      const none = r.bar === null || r.display.kind !== "value";
      const small = r.small === undefined ? "" : `<small>${r.small}</small>`;
      const name = `<span class="row-name">${r.name}${small}</span>`;
      const value = `<span class="row-val"${r.perPerson === undefined ? "" : ` data-per-person="${num(r.perPerson)}"`}>${figure({ display: r.display, label: r.exactLabel, size: r.size ?? "small", receipt: r.receipt })}</span>`;
      const bar = none ? "" : track(r.bar ?? 0, r.quiet === true, r.mark);
      const cls = cx(
        "row",
        none && "row--none",
        r.quiet === true && "row--quiet",
        cut !== null && i >= cut && "st-x",
      );
      // A whole-row link can't hold the figure's button, so the link is the name.
      const linked =
        r.href === undefined
          ? name
          : `<a class="row-link" href="${esc(r.href)}">${r.name}${small}</a>`;
      return `<li class="${cls}">${r.href === undefined ? linked : `<span class="row-name">${linked}</span>`}${bar}${value}</li>`;
    })
    .join("");
  const list = `<ul class="${cx("rows", className)}">${items}</ul>`;
  if (cut === null || limit === undefined) return list;
  return `<div class="fold">${list}<label class="st-more"><input class="st-more-in" type="checkbox"><span class="st-more-off">Show all ${rows.length} ${esc(limit.noun)}</span><span class="st-more-on">Show the first ${cut}</span></label></div>`;
}

// ---------- Link cards, area cards ----------

export interface LinkCardProps {
  href: string;
  eyebrow: string;
  /** The big figure or words. */
  big: string;
  /** Trusted HTML. */
  text: string;
  external?: boolean;
  wide?: boolean;
}

/** MN's "more" cards: a whole-card link with an eyebrow, a big figure and a line. */
export function linkCard(p: LinkCardProps): string {
  const ext = p.external === true ? icon("external", "icon lk-ext") : "";
  return `<a class="${cx("card", "lk", p.wide === true && "lk--wide")}" href="${esc(p.href)}"><span class="eyebrow">${DOT}${esc(p.eyebrow)}${ext}</span><b>${esc(p.big)}</b><span class="lk-text">${p.text}</span></a>`;
}

export interface AreaCardProps {
  href: string;
  name: string;
  sub?: string | undefined;
  /** The bar along the bottom, 0-1; null draws none. */
  bar?: number | null;
}

/** MN's area cards: name, a line and a bar; inverts on hover and focus. */
export function areaCard(p: AreaCardProps): string {
  const sub = p.sub === undefined ? "" : `<span class="kid-sub">${esc(p.sub)}</span>`;
  const bar =
    p.bar === null || p.bar === undefined
      ? ""
      : `<svg class="kid-bar" width="100%" height="4" aria-hidden="true"><rect class="kid-fill" width="${pct(Math.max(0.01, Math.min(1, p.bar)))}" height="4"/></svg>`;
  return `<a class="kid" href="${esc(p.href)}"><span class="kid-name">${esc(p.name)}</span>${sub}${bar}</a>`;
}

export function areaGrid(cards: readonly string[], label?: string): string {
  const l = label === undefined ? "" : ` aria-label="${esc(label)}"`;
  return `<ul class="kids"${l}>${cards.map((c) => `<li>${c}</li>`).join("")}</ul>`;
}

// ---------- Notes, coverage, jump chips, as-of ----------

/** MN's dashed note, for "What these numbers can't show" and "Not counted here". */
export function note(body: string, title?: string, level: HeadingLevel = 3): string {
  const t = title === undefined ? "" : heading(level, title, "note-title");
  return `<div class="note">${t}${body}</div>`;
}

/**
 * A note that leads with a sentence or two and folds the rest: the full lists of what a dataset
 * includes and leaves out, and its source line. A native <details>, so it opens without
 * JavaScript; folded text is still in the page for search and for screen readers that ask.
 */
export function foldedNote(p: {
  title: string;
  /** Trusted HTML: one or two sentences, in a <p>. */
  summary: string;
  /** Words on the disclosure, e.g. "What's included". */
  more: string;
  /** Trusted HTML, shown when opened. Empty: no disclosure. */
  details: string;
  level?: HeadingLevel;
}): string {
  const more =
    p.details === ""
      ? ""
      : `<details class="note-more"><summary>${esc(p.more)}</summary><div class="note-more-body">${p.details}</div></details>`;
  return note(`${p.summary}${more}`, p.title, p.level);
}

export type GapStatus = "included" | "coming" | "not_available" | "found" | "not_found";

const BADGE: Record<GapStatus, string> = {
  included: "Included",
  coming: "Coming",
  not_available: "Not available",
  found: "Found",
  not_found: "Not found",
};

export interface GapItem {
  status: GapStatus;
  title: string;
  /** Trusted HTML. */
  body: string;
}

/** MN's coverage list: a badge beside each dataset or criterion. */
export function gapList(items: readonly GapItem[]): string {
  const rows = items
    .map((g) => {
      const alert = g.status === "not_found" ? icon("alert", "icon") : "";
      return `<li class="gap-item"><span class="badge badge--${g.status.replace("_", "-")}">${alert}${BADGE[g.status]}</span><div><p class="gap-title">${esc(g.title)}</p><div class="gap-body">${g.body}</div></div></li>`;
    })
    .join("");
  return `<ul class="gap">${rows}</ul>`;
}

/** Jump chips to sections of a long page: plain anchors. */
export function jump(links: readonly { label: string; href: string }[]): string {
  if (links.length === 0) return "";
  return `<nav class="jump" aria-label="On this page">${links.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join("")}</nav>`;
}

/** The eyebrow line: an accent dot and quiet words. */
export function eyebrow(text: string): string {
  return `<p class="eyebrow">${DOT}${esc(text)}</p>`;
}

// ---------- Page head ----------

export interface PageHeadProps {
  title: string;
  /** Trusted HTML. */
  sub?: string | undefined;
  /** Trusted HTML: the as-of pill (dataStamp) or an eyebrow, above the title. */
  above?: string | undefined;
  /** Trusted HTML: a scope switch, under the sub. */
  control?: string | undefined;
}

/** A tab page's head: MN's big title, a lede and its controls. */
export function pageHead(p: PageHeadProps): string {
  const sub = p.sub === undefined ? "" : `<p class="sub">${p.sub}</p>`;
  return `<header class="page-head">${p.above ?? ""}${heading(1, p.title, "page-title")}${sub}${p.control ?? ""}</header>`;
}

// ---------- Small marks ----------

/** A 96×26 line of values, for a table cell. The values are always in the cells beside it. */
export function sparkline(values: readonly (number | null)[]): string {
  const vals = values.map((v) => (v === null || !Number.isFinite(v) ? null : v));
  const present = vals.filter((v): v is number => v !== null);
  if (present.length < 2) return "";
  const W = 96;
  const H = 26;
  const lo = Math.min(...present);
  const hi = Math.max(...present);
  const y = (v: number) => (hi === lo ? H / 2 : 3 + (H - 6) * (1 - (v - lo) / (hi - lo)));
  const x = (i: number) => (vals.length === 1 ? W / 2 : 3 + ((W - 8) * i) / (vals.length - 1));
  let d = "";
  let pen = false;
  vals.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${num(x(i))} ${num(y(v))}`;
    pen = true;
  });
  const lastI = vals.length - 1 - [...vals].reverse().findIndex((v) => v !== null);
  const last = vals[lastI] ?? 0;
  return `<svg class="spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}"/><circle cx="${num(x(lastI))}" cy="${num(y(last))}" r="2.6"/></svg>`;
}

export interface MixPart {
  label: string;
  /** Trusted HTML: the value shown in the legend. */
  value: string;
  amount: number;
}

/** A stacked bar with a legend in words (full-time and part-time; taxes, aid and charges). */
export function mixBar(parts: readonly MixPart[], label: string): string {
  const total = parts.reduce((s, p) => s + Math.max(0, p.amount), 0);
  if (total <= 0) return "";
  let x = 0;
  const rects = parts
    .map((p, i) => {
      const w = Math.max(0, p.amount) / total;
      const r = `<rect class="mix-${(i % 4) + 1}" x="${pct(x)}" width="${pct(w)}" height="14"/>`;
      x += w;
      return r;
    })
    .join("");
  const leg = parts
    .map(
      (p, i) =>
        `<li><span class="sw mix-${(i % 4) + 1}" aria-hidden="true"></span><span>${esc(p.label)}</span> <span class="leg-val">${p.value}</span></li>`,
    )
    .join("");
  return `<div class="mix"><svg class="mix-bar" width="100%" height="14" role="img" aria-label="${esc(label)}">${rects}</svg><ul class="leg">${leg}</ul></div>`;
}

export interface HistBar {
  label: string;
  amount: number | null;
  /** Words for the bar's <title> and the table: "$5.2 billion". */
  text: string;
}

/**
 * MN's small histogram (checkbook months), as SVG rects with heights in attributes, with the same
 * numbers in a table behind a Chart/Table toggle.
 */
export function histogram(
  id: string,
  title: string,
  bars: readonly HistBar[],
  under?: string,
): string {
  const max = Math.max(0, ...bars.map((b) => b.amount ?? 0));
  const H = 96;
  const n = bars.length;
  const gap = 0.006;
  const w = n === 0 ? 0 : (1 - gap * (n - 1)) / n;
  const rects = bars
    .map((b, i) => {
      const h = max > 0 && b.amount !== null ? Math.max(2, (H * b.amount) / max) : 0;
      return b.amount === null
        ? ""
        : `<rect class="hist-bar" x="${pct(i * (w + gap))}" y="${num(H - h)}" width="${pct(w)}" height="${num(h)}" rx="3"><title>${esc(`${b.label}: ${b.text}`)}</title></rect>`;
    })
    .join("");
  const first = bars[0]?.label ?? "";
  const mid = bars[Math.floor(n / 2)]?.label ?? "";
  const last = bars.at(-1)?.label ?? "";
  const rows = bars
    .map((b) => `<tr><th scope="row">${esc(b.label)}</th><td>${esc(b.text)}</td></tr>`)
    .join("");
  return `<figure class="hist chart-figure" id="${esc(id)}" data-view="chart">
<figcaption class="chart-head"><h4 class="hist-title">${esc(title)}</h4>${segButtons("Show as", [
    { value: "chart", label: "Chart", pressed: true },
    { value: "table", label: "Table", pressed: false },
  ])}</figcaption>
<div class="chart hist-plot"><svg width="100%" height="${H}" role="img" aria-label="${esc(title)}">${rects}</svg><p class="hist-axis" aria-hidden="true"><span>${esc(first)}</span><span>${esc(mid)}</span><span>${esc(last)}</span></p></div>
<div class="chart-table"><table><caption class="sr">${esc(title)}</caption><thead><tr><th scope="col">Month</th><th scope="col">Paid</th></tr></thead><tbody>${rows}</tbody></table></div>
${under === undefined ? "" : `<p class="cap">${under}</p>`}
</figure>`;
}

export interface NStat {
  /** Trusted HTML: a figure. */
  value: string;
  label: string;
}

/** Four big stats in a row, 2×2 on phones (Workforce, Pensions). */
export function nstats(items: readonly NStat[]): string {
  return `<dl class="nstats">${items.map((i) => `<div><dt>${esc(i.label)}</dt><dd>${i.value}</dd></div>`).join("")}</dl>`;
}

/**
 * A change inside a sentence, with its actual-dollar detail a tap away: "4.3% more than fiscal
 * 2023". `text` replaces the comparison's own words when the sentence says the rest.
 */
export function changeInline(c: Comparison, text = c.text): string {
  if (c.detail === undefined) return esc(text);
  const id = stableId("chg", c.text, c.detail.text);
  const body = `<span class="pop-label">${esc(c.detail.label)}</span><span class="pop-text">${esc(c.detail.text)}</span>`;
  return `<button type="button" class="compare-tap" popovertarget="${esc(id)}">${esc(text)}<span class="sr">, show the change in actual dollars</span></button>${popover({ id, label: c.detail.label, body, kind: "figure" })}`;
}

/** The comparison line in MN's quiet style, for cards (not KPI tiles). */
export { comparison };
