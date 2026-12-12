// A single figure: rounded on the surface, exact on tap.
// Missing and not-applicable figures render words, never a number, and never "$0".
import { NOT_APPLICABLE, NOT_REPORTED, type Display } from "./format.ts";
import { cx, esc, stableId } from "./html.ts";
import { icon } from "./icons.ts";
import { popover } from "./popover.ts";

export type FigureSize = "hero" | "large" | "medium" | "small";

export interface FigureProps {
  display: Display;
  /** What the number is, shown above the exact figure: "Spending, fiscal 2024". */
  label: string;
  size?: FigureSize;
  /** Where "Not reported" explains itself. */
  whyHref?: string | undefined;
  id?: string | undefined;
}

export function figure({ display, label, size = "medium", whyHref, id }: FigureProps): string {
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
  const words =
    display.spoken === display.text
      ? esc(display.text)
      : `<span aria-hidden="true">${esc(display.text)}</span><span class="sr">${esc(display.spoken)}</span>`;
  if (display.exact === display.text) return `<span class="${base}">${words}</span>`;
  const popId = id ?? stableId("fig", label, display.exact);
  const body = `<span class="pop-label">${esc(label)}</span><span class="pop-exact">${esc(display.exact)}</span>`;
  return `<button type="button" class="${base} fig--tap" popovertarget="${esc(popId)}">${words}<span class="sr">, show exact figure</span></button>${popover({ id: popId, label: `Exact figure: ${label}`, body, kind: "figure" })}`;
}
