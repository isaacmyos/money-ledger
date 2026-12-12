// "Of every $100": one whole split into its biggest parts. Six named parts and "Everything else",
// in whole dollars that always add up to exactly $100, rounded the same way as the category list
// (categories.ts), so the two never show different numbers for one row. Geometry uses exact
// shares; only the words are rounded.
import { splitTop, type Part } from "../categories.ts";
import { esc, heading, num, pct, type HeadingLevel } from "../html.ts";
import { splitNotes } from "./split-notes.ts";

export const BAR_HEIGHT = 24;

export interface PerHundredProps {
  /** "Of every $100 Example State spends" */
  title: string;
  parts: readonly Part[];
  description?: string | undefined;
  level?: HeadingLevel;
  /** Inside a card with its own rows: the legend is read aloud but not shown twice. */
  compact?: boolean;
}

function dollars(d: number): string {
  return d === 0 ? "Under $1" : `$${d}`;
}

export function perHundredBar(p: PerHundredProps): string {
  const split = splitTop(p.parts);
  if (split.total <= 0) throw new RangeError(`"${p.title}" has nothing to split`);
  const items = split.top.map((s, i) => ({
    label: s.label,
    share: s.share,
    whole: s.whole,
    tone: `seg-${i + 1}`,
    note: "",
  }));
  // "Everything else" that rounds to no dollars at all (one tiny leftover) stays out of the bar:
  // the six rows already make $100, and the list below names it.
  if (split.restShare !== null && (split.restWhole ?? 0) > 0) {
    items.push({
      label: "Everything else",
      share: split.restShare,
      whole: split.restWhole ?? 0,
      tone: "seg-rest",
      note: split.restNote,
    });
  }
  const whole = items.map((i) => i.whole);
  let start = 0;
  const rects: string[] = [];
  const gaps: string[] = [];
  items.forEach((item, i) => {
    const words = `${item.label}: ${dollars(whole[i] ?? 0)} of every $100`;
    rects.push(
      `<rect class="seg-part ${item.tone}" x="${pct(start)}" y="0" width="${pct(item.share)}" height="${BAR_HEIGHT}"><title>${esc(words)}</title></rect>`,
    );
    if (i > 0)
      gaps.push(
        `<line class="seg-gap" x1="${pct(start)}" x2="${pct(start)}" y1="0" y2="${BAR_HEIGHT}"/>`,
      );
    start += item.share;
  });
  const summary = items.map((item, i) => `${item.label} ${dollars(whole[i] ?? 0)}`).join(", ");
  const legend = items
    .map(
      (item, i) =>
        `<li class="legend-row"><span class="swatch ${item.tone}" aria-hidden="true"></span><span class="legend-label">${esc(item.label)}${item.note === "" ? "" : `<span class="legend-note">${esc(item.note)}</span>`}</span><span class="legend-value">${dollars(whole[i] ?? 0)}</span></li>`,
    )
    .join("");
  // In a compact card the rows below say what isn't counted, once.
  const missing = p.compact === true ? "" : splitNotes(split);
  const sub = p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}</p>`;
  return `<section class="block per100">
<header class="block-head">${heading(p.level ?? 3, p.title, "block-title")}${sub}</header>
<div class="seg-bar"><svg width="100%" height="${num(BAR_HEIGHT)}" role="img" aria-label="${esc(`${p.title}: ${summary}`)}">${rects.join("")}${gaps.join("")}</svg></div>
<ul class="${p.compact === true ? "legend sr" : "legend"}">${legend}</ul>
${missing}
</section>`;
}
