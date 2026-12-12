// Places side by side on one zero-based scale. The place the page is about is drawn in the accent
// and named in bold; the others are neutral. Missing values say so instead of drawing a stub.
import type { Amount } from "../../../schema/types.ts";
import { show, type ValueFormat } from "../format.ts";
import { figure } from "../figure.ts";
import { cx, esc, heading, pct, type HeadingLevel } from "../html.ts";

export const ROW_BAR_HEIGHT = 16;

export interface CompareRow {
  label: string;
  amount: Amount;
  /** The place this page is about. */
  subject?: boolean;
  /** Where the row's name links, such as the place's own page. */
  href?: string | undefined;
  /** Trusted HTML from receiptBody(), shown under the exact value on tap. */
  receipt?: string | undefined;
}

export interface ComparisonBarProps {
  title: string;
  rows: readonly CompareRow[];
  format?: ValueFormat;
  description?: string | undefined;
  /** Added to each exact-figure label: ", per resident, fiscal 2024". */
  context?: string | undefined;
  level?: HeadingLevel;
}

export function comparisonBar(p: ComparisonBarProps): string {
  const values = p.rows.flatMap((r) => (r.amount.kind === "value" ? [r.amount.amount] : []));
  if (values.some((v) => v < 0)) throw new RangeError(`"${p.title}" has a negative value`);
  const max = Math.max(0, ...values);
  const rows = p.rows
    .map((r) => {
      const fraction = r.amount.kind === "value" && max > 0 ? r.amount.amount / max : 0;
      // A 4px square at the baseline keeps the bar's start flat while its end stays rounded.
      // A missing value is stated where its bar would be, so the value column stays numbers only.
      const track =
        r.amount.kind === "value"
          ? `<svg class="cmp-svg" width="100%" height="${ROW_BAR_HEIGHT}" aria-hidden="true"><rect class="cmp-bar" width="${pct(fraction)}" height="${ROW_BAR_HEIGHT}" rx="4"/>${fraction > 0.02 ? `<rect class="cmp-bar" width="4" height="${ROW_BAR_HEIGHT}"/>` : ""}</svg>`
          : figure({
              display: show(r.amount),
              label: `${r.label}${p.context ?? ""}`,
              size: "small",
            });
      const name =
        r.href === undefined ? esc(r.label) : `<a href="${esc(r.href)}">${esc(r.label)}</a>`;
      const label = r.subject === true ? `${name}<span class="sr"> (this place)</span>` : name;
      return `<li class="${cx("cmp-row", r.subject === true && "cmp-row--subject")}">
<span class="cmp-label">${label}</span>
<span class="cmp-track">${track}</span>
<span class="cmp-value">${r.amount.kind === "value" ? figure({ display: show(r.amount, p.format ?? "money"), label: `${r.label}${p.context ?? ""}`, size: "small", receipt: r.receipt }) : ""}</span>
</li>`;
    })
    .join("\n");
  const sub = p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}</p>`;
  return `<section class="block">
<header class="block-head">${heading(p.level ?? 3, p.title, "block-title")}${sub}</header>
<ol class="cmp">
${rows}
</ol>
</section>`;
}
