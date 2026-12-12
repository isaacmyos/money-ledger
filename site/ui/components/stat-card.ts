// A card with at most three numbers. The first leads; the others sit beside it.
// Each number carries one comparison, and the receipt sits at the foot.
import type { Comparison, Display } from "../format.ts";
import { cx, esc, heading, type HeadingLevel } from "../html.ts";
import { figure } from "../figure.ts";
import { comparison } from "./comparison.ts";

export const MAX_CARD_FIGURES = 3;

export interface StatFigure {
  /** Short label above the number: "Per resident". */
  label: string;
  display: Display;
  comparison?: Comparison | null | undefined;
  /** Longer name for the exact-figure popover; defaults to the card title and label. */
  exactLabel?: string | undefined;
}

export interface StatCardProps {
  title: string;
  figures: readonly StatFigure[];
  /** Trusted HTML, usually receiptChip(). */
  receipt?: string | undefined;
  /** Trusted HTML shown under the figures, such as a notApplicable() note. A card may have a note and no figures. */
  note?: string | undefined;
  whyHref?: string | undefined;
  level?: HeadingLevel;
}

export function statCard(p: StatCardProps): string {
  if (p.figures.length > MAX_CARD_FIGURES) {
    throw new RangeError(
      `A stat card shows at most ${MAX_CARD_FIGURES} figures, got ${p.figures.length}`,
    );
  }
  // A card with no figures is only allowed when a note explains why (e.g. a service not run here).
  if (p.figures.length === 0 && p.note === undefined) {
    throw new RangeError(
      "A stat card needs at least one figure, or a note saying why there are none",
    );
  }
  const figures = p.figures
    .map((f, i) => {
      const size = i === 0 ? "large" : "medium";
      return `<div class="${cx("stat", i === 0 && "stat--lead")}">
<p class="stat-label">${esc(f.label)}</p>
${figure({ display: f.display, label: f.exactLabel ?? `${p.title}: ${f.label}`, size, whyHref: p.whyHref })}
${f.display.kind === "value" ? comparison(f.comparison) : ""}
</div>`;
    })
    .join("\n");
  const foot = p.receipt === undefined ? "" : `<footer class="card-foot">${p.receipt}</footer>`;
  return `<section class="card stat-card">
${heading(p.level ?? 3, p.title, "card-title")}
${figures === "" ? "" : `<div class="stats">\n${figures}\n</div>`}
${p.note ?? ""}
${foot}
</section>`;
}
