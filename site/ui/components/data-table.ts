// A plain table of figures: a caption for screen readers, column heads, and rows of trusted HTML.
// The leading columns name the rows and the rest hold figures, right-aligned. It has no sorting
// and no figure buttons, so a page of many such tables stays light; sort-table.ts is the sortable
// one. Wide tables scroll inside their own frame on a phone.
import { cx, escText } from "../html.ts";

export interface DataTableProps {
  /** Read by screen readers and named on the scrolling frame. */
  caption: string;
  heads: readonly string[];
  /** Trusted HTML rows, usually from dataRow(). */
  rows: readonly string[];
  /** Classes beside st-table, such as "gr-table". */
  className?: string;
  /** How many leading columns hold text rather than figures; 1 unless said. */
  textColumns?: number;
}

export function dataTable(p: DataTableProps): string {
  const text = p.textColumns ?? 1;
  const heads = p.heads
    .map((h, i) => `<th scope="col"${i < text ? "" : ' class="st-num"'}>${escText(h)}</th>`)
    .join("");
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="${escText(p.caption)}"><table class="${cx("st-table", p.className)}"><caption class="sr">${escText(p.caption)}</caption><thead><tr>${heads}</tr></thead><tbody>${p.rows.join("")}</tbody></table></div>`;
}

/** A row: its header cell, then one cell per column, each trusted HTML. */
export function dataRow(head: string, ...cells: readonly string[]): string {
  return `<tr><th scope="row">${head}</th>${cells.map((x) => `<td>${x}</td>`).join("")}</tr>`;
}

/** Text that qualifies the row it is in: "Every other (12)", "not given". */
export function muted(text: string): string {
  return `<span class="muted">${escText(text)}</span>`;
}

/** A name, linked where it has a page. */
export function linkOr(name: string, href: string | null): string {
  return href === null ? escText(name) : `<a href="${escText(href)}">${escText(name)}</a>`;
}
