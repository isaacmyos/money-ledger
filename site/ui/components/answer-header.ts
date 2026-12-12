// The first thing on a page: one plain sentence that answers the question, then one big number
// with one comparison. Everything else waits below.
import type { Comparison, Display } from "../format.ts";
import { esc, heading, type HeadingLevel } from "../html.ts";
import { figure } from "../figure.ts";
import { comparison } from "./comparison.ts";

export interface AnswerHeaderProps {
  /** Who and what this is about: "Example State · State government". */
  context: string;
  /** The answer, as a sentence: "Example State's government spent $62.4 billion in fiscal 2024." */
  sentence: string;
  /** One more plain sentence under the headline, for what the headline leaves out. */
  lede?: string | undefined;
  /**
   * Trusted HTML for what a reader must know before trusting the figure (for example, that it
   * is mostly Census's estimate), shown right under the headline.
   */
  caveat?: string | undefined;
  display: Display;
  /** Names the big number for the exact-figure popover: "Spending per resident, fiscal 2024". */
  label: string;
  /** Words after the big number: "per resident". */
  unit?: string | undefined;
  comparison?: Comparison | null | undefined;
  /** Trusted HTML, usually dataStamp(). */
  stamp?: string | undefined;
  whyHref?: string | undefined;
  level?: HeadingLevel;
}

export function answerHeader(p: AnswerHeaderProps): string {
  const unit =
    p.unit === undefined || p.display.kind !== "value"
      ? ""
      : `<span class="answer-unit">${esc(p.unit)}</span>`;
  return `<header class="answer">
<p class="answer-context">${esc(p.context)}</p>
${heading(p.level ?? 1, p.sentence, "answer-sentence")}
${p.caveat === undefined ? "" : `<div class="answer-caveat">${p.caveat}</div>`}
${p.lede === undefined ? "" : `<p class="answer-lede">${esc(p.lede)}</p>`}
<div class="answer-figure">${figure({ display: p.display, label: p.label, size: "hero", whyHref: p.whyHref })}${unit}</div>
${comparison(p.comparison)}
${p.stamp ?? ""}
</header>`;
}
