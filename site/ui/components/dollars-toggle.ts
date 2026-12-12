// Two views of the same money over time: adjusted for inflation (the default) and the dollars
// actually reported. Both are rendered; with JavaScript a toggle shows one at a time. Without it
// only the adjusted view shows, under its label, so a page doesn't carry every chart twice
// (review M13). Uses the same data-view/data-show mechanism as the chart's chart/table toggle.
import { esc } from "../html.ts";

export interface DollarsToggleProps {
  /** Trusted HTML: the inflation-adjusted view. */
  adjusted: string;
  /** Trusted HTML: the same figures in each year's own dollars. */
  actual: string;
  /** Words on the adjusted button, e.g. "In fiscal 2024 dollars". */
  adjustedLabel?: string;
  /** Trusted HTML under the toggle, such as a source chip. */
  note?: string | undefined;
}

export function dollarsToggle(p: DollarsToggleProps): string {
  const adjustedLabel = p.adjustedLabel ?? "Adjusted for inflation";
  return `<div class="dollars" data-view="adjusted">
<div class="dollars-head"><noscript><p class="dollars-label">${esc(adjustedLabel)}</p></noscript><div class="toggle js-only" role="group" aria-label="Show amounts"><button type="button" data-show="adjusted" aria-pressed="true">${esc(adjustedLabel)}</button><button type="button" data-show="actual" aria-pressed="false">Actual dollars</button></div>${p.note ?? ""}</div>
<div class="dollars-view dollars-adjusted">${p.adjusted}</div>
<div class="dollars-view dollars-actual">${p.actual}</div>
</div>`;
}
