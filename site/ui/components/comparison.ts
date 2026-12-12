// The one comparison each number gets. Neutral ink and an arrow: more or less, never good or bad,
// so the color never implies a judgment about spending.
import type { Comparison } from "../format.ts";
import { esc } from "../html.ts";
import { icon } from "../icons.ts";

export function comparison(c: Comparison | null | undefined): string {
  if (c === null || c === undefined) return "";
  return `<p class="compare">${icon(c.direction === "same" ? "same" : c.direction, "icon compare-icon")}<span>${esc(c.text)}</span></p>`;
}
