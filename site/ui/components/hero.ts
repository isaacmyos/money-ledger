// The Overview's hero card (docs/redesign-2026-12.md §3.1): an eyebrow, the giant total, the
// headline, any caveat, one plain sentence, and a chart with three pre-rendered views (dollars,
// after inflation, per person) on MN's soft green glow. Without JavaScript the per-person view
// shows, under its label; with it, the segmented control switches views and syncs every other
// view control on the page.
import { esc } from "../html.ts";
import type { Display } from "../format.ts";
import { figure } from "../figure.ts";
import { segButtons } from "./kit.ts";

export type HeroView = "actual" | "adjusted" | "per-person";

export const HERO_VIEWS: readonly { value: HeroView; label: string }[] = [
  { value: "actual", label: "Dollars" },
  { value: "adjusted", label: "After inflation" },
  { value: "per-person", label: "Per person" },
];

export interface HeroViewContent {
  /** Trusted HTML: the chart for this view (a trendChart). */
  chart: string;
  /** Trusted HTML: the caption under it ("Per resident, in fiscal 2024 dollars: up 39% since 2012."). */
  caption: string;
}

export interface HeroProps {
  eyebrow: string;
  /** The big number: total spending. */
  display: Display;
  label: string;
  receipt?: string | undefined;
  whyHref?: string | undefined;
  /** The h1: "Minnesota's state government spent $60.7 billion in fiscal 2024". */
  title: string;
  /** Trusted HTML: the estimate or understatement notice. */
  caveat?: string | undefined;
  /** Trusted HTML: the sub-sentence. */
  detail?: string | undefined;
  /** The three views; a view that can't be drawn is left out, and the control with it. */
  views: Partial<Record<HeroView, HeroViewContent>>;
  /** The view shown first, and without JavaScript. */
  initial?: HeroView;
  /** Words naming the no-JavaScript view: "Per person, in fiscal 2024 dollars". */
  initialLabel?: string | undefined;
  /** Trusted HTML under every view: source chips, the years-with-notes link. */
  foot?: string | undefined;
}

export function hero(p: HeroProps): string {
  const present = HERO_VIEWS.filter((v) => p.views[v.value] !== undefined);
  const initial =
    p.initial !== undefined && p.views[p.initial] !== undefined
      ? p.initial
      : (present.at(-1)?.value ?? "per-person");
  const control =
    present.length > 1
      ? segButtons(
          "Show the chart in",
          present.map((v) => ({ value: v.value, label: v.label, pressed: v.value === initial })),
          "hero-seg",
        )
      : "";
  const panels = present
    .map(
      (v) => `<div class="fig-panel view view--${v.value}">${p.views[v.value]?.chart ?? ""}</div>`,
    )
    .join("");
  const captions = present
    .map((v) => `<p class="src" data-for="${v.value}">${p.views[v.value]?.caption ?? ""}</p>`)
    .join("");
  const noscript =
    p.initialLabel === undefined || present.length < 2
      ? ""
      : `<noscript><p class="views-label">${esc(p.initialLabel)}</p></noscript>`;
  return `<section class="card hero views" data-view="${initial}" aria-labelledby="hero-title">
<div class="hero-glow" aria-hidden="true"></div>
<div class="hero-body">
<div class="hero-text">
<p class="eyebrow"><span class="dot" aria-hidden="true"></span>${esc(p.eyebrow)}</p>
<p class="hero-num">${figure({ display: p.display, label: p.label, size: "hero-num", receipt: p.receipt, whyHref: p.whyHref })}</p>
<h1 class="hero-title" id="hero-title">${esc(p.title)}</h1>
${p.caveat === undefined || p.caveat === "" ? "" : `<div class="hero-caveat">${p.caveat}</div>`}
${p.detail === undefined || p.detail === "" ? "" : `<p class="hero-detail">${p.detail}</p>`}
</div>
${control}
</div>
<div class="hero-chart">
${noscript}${panels}
${captions}
${p.foot ?? ""}
</div>
</section>`;
}
