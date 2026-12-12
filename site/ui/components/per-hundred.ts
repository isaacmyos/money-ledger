// "Of every $100": one whole split into its biggest parts. Six named parts and "Everything else",
// in whole dollars that always add up to exactly $100. Geometry uses exact shares; only the
// words are rounded.
import { dollarsOfHundred, splitTop, type Part } from "../categories.ts";
import { esc, heading, num, pct, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";

export const BAR_HEIGHT = 24;

export interface PerHundredProps {
  /** "Of every $100 Example State spends" */
  title: string;
  parts: readonly Part[];
  description?: string | undefined;
  level?: HeadingLevel;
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
    tone: `seg-${i + 1}`,
    note: "",
  }));
  if (split.restShare !== null) {
    const n = split.rest.length;
    items.push({
      label: "Everything else",
      share: split.restShare,
      tone: "seg-rest",
      note: `${n} smaller categor${n === 1 ? "y" : "ies"}`,
    });
  }
  const whole = dollarsOfHundred(items.map((i) => i.share));
  let start = 0;
  const rects: string[] = [];
  const gaps: string[] = [];
  items.forEach((item, i) => {
    const words = `${item.label}: ${dollars(whole[i] ?? 0)} of every $100`;
    rects.push(
      `<rect class="seg ${item.tone}" x="${pct(start)}" y="0" width="${pct(item.share)}" height="${BAR_HEIGHT}"><title>${esc(words)}</title></rect>`,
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
  const missing =
    split.notReported.length === 0
      ? ""
      : `<p class="block-note">${icon("gap", "icon")}<span>Not reported, so not included: ${esc(split.notReported.join(", "))}.</span></p>`;
  const sub = p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}</p>`;
  return `<section class="block per100">
<header class="block-head">${heading(p.level ?? 3, p.title, "block-title")}${sub}</header>
<div class="seg-bar"><svg width="100%" height="${num(BAR_HEIGHT)}" role="img" aria-label="${esc(`${p.title}: ${summary}`)}">${rects.join("")}${gaps.join("")}</svg></div>
<ul class="legend">${legend}</ul>
${missing}
</section>`;
}
