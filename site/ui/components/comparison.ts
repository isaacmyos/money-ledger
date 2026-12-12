// The one comparison each number gets. Neutral ink and an arrow: more or less, never good or bad,
// so the color never implies a judgment about spending. A comparison with detail (a change after
// inflation, with the actual-dollar change behind it) opens like an exact figure.
import type { Comparison } from "../format.ts";
import { esc, stableId } from "../html.ts";
import { icon } from "../icons.ts";
import { popover } from "../popover.ts";

export function comparison(c: Comparison | null | undefined): string {
  if (c === null || c === undefined) return "";
  const mark = icon(c.direction === "same" ? "same" : c.direction, "icon compare-icon");
  if (c.detail === undefined) return `<p class="compare">${mark}<span>${esc(c.text)}</span></p>`;
  const id = stableId("chg", c.text, c.detail.text);
  const body = `<span class="pop-label">${esc(c.detail.label)}</span><span class="pop-text">${esc(c.detail.text)}</span>`;
  return `<p class="compare">${mark}<button type="button" class="compare-tap" popovertarget="${esc(id)}">${esc(c.text)}<span class="sr">, show the change in actual dollars</span></button>${popover({ id, label: c.detail.label, body, kind: "figure" })}</p>`;
}
