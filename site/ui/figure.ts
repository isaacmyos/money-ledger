// A single figure: rounded on the surface, exact on tap.
// Missing and not-applicable figures render words, never a number, and never "$0".
import {
  NOT_APPLICABLE,
  NOT_COUNTED,
  NOT_COUNTED_NOTE,
  NOT_REPORTED,
  type Display,
} from "./format.ts";
import { cx, esc, stableId } from "./html.ts";
import { icon } from "./icons.ts";
import { popover } from "./popover.ts";

/** "hero-num" and "kpi" are the redesign's hero number and KPI tile value (§2.5). */
export type FigureSize = "hero-num" | "hero" | "kpi" | "large" | "medium" | "small";

export interface FigureProps {
  display: Display;
  /** What the number is, shown above the exact figure: "Spending, fiscal 2024". */
  label: string;
  size?: FigureSize;
  /** Where "Not reported" explains itself. */
  whyHref?: string | undefined;
  id?: string | undefined;
  /** Why this figure is outside the measure, for "Not counted here". Defaults to a general note. */
  basisNote?: string | undefined;
  /** Trusted HTML from receiptBody(): the figure's source, shown under the exact value on tap. */
  receipt?: string | undefined;
}

export function figure({
  display,
  label,
  size = "medium",
  whyHref,
  id,
  basisNote,
  receipt,
}: FigureProps): string {
  const base = cx("fig", `fig--${size}`);
  if (display.kind === "not_reported") {
    const why =
      whyHref === undefined
        ? ""
        : `<a class="fig-why" href="${esc(whyHref)}">${icon("info")}<span class="sr">Why ${esc(label)} is not reported</span></a>`;
    return `<span class="${base} fig--missing">${icon("gap", "icon fig-mark")}${NOT_REPORTED}${why}</span>`;
  }
  if (display.kind === "not_applicable") {
    return `<span class="${base} fig--na">${icon("notApplicable", "icon fig-mark")}${NOT_APPLICABLE}</span>`;
  }
  if (display.kind === "outside_basis") {
    const popId = id ?? stableId("basis", label, basisNote ?? "");
    const body = `<span class="pop-label">${esc(label)}</span><span class="pop-title">${NOT_COUNTED}</span><span class="pop-text">${esc(basisNote ?? NOT_COUNTED_NOTE)}</span>${whyHref === undefined ? "" : `<a class="pop-link" href="${esc(whyHref)}">How we define each measure</a>`}`;
    return `<button type="button" class="${base} fig--outside" popovertarget="${esc(popId)}">${icon("outside", "icon fig-mark")}${NOT_COUNTED}<span class="sr">, why</span></button>${popover({ id: popId, label: `${NOT_COUNTED}: ${label}`, body, kind: "term" })}`;
  }
  // The hero number sets its unit small, as MN does: "$60.7" then a small "B".
  const unit = size === "hero-num" ? /^(.*\d)([KMBT])$/.exec(display.text) : null;
  const surface =
    unit === null ? esc(display.text) : `${esc(unit[1] ?? "")}<small>${esc(unit[2] ?? "")}</small>`;
  const words =
    display.spoken === display.text && unit === null
      ? surface
      : `<span aria-hidden="true">${surface}</span><span class="sr">${esc(display.spoken)}</span>`;
  if (display.exact === display.text && receipt === undefined)
    return `<span class="${base}">${words}</span>`;
  const popId = id ?? stableId("fig", label, display.exact);
  const source = receipt === undefined ? "" : `<span class="pop-source">${receipt}</span>`;
  const body = `<span class="pop-label">${esc(label)}</span><span class="pop-exact">${esc(display.exact)}</span>${source}`;
  return `<button type="button" class="${base} fig--tap" popovertarget="${esc(popId)}">${words}<span class="sr">, show exact figure</span></button>${popover({ id: popId, label: `Exact figure: ${label}`, body, kind: "figure" })}`;
}
