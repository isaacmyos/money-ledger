// The biggest categories as a list: six rows plus "Everything else", which opens a drawer with
// the rest. Each row has two numbers: the amount (exact on tap) and its share of the total.
import {
  CATEGORIES,
  splitTop,
  wholePercent,
  type Noun,
  type Part,
  type Slice,
} from "../categories.ts";
import { money, percent, show, type Display } from "../format.ts";
import { figure } from "../figure.ts";
import { esc, heading, pct, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";
import { drawer, drawerLink } from "./drawer.ts";
import { glossaryTerm } from "./glossary.ts";
import { splitNotes } from "./split-notes.ts";

export interface CategoryListProps {
  title: string;
  parts: readonly Part[];
  /** Id for the "Everything else" drawer; unique on the page. */
  drawerId: string;
  /** Added to each exact-figure label: ", fiscal 2024". */
  context?: string | undefined;
  description?: string | undefined;
  level?: HeadingLevel;
  /** The year the list is for, in words ("fiscal 2024"), for the line naming zeros. */
  period?: string | undefined;
  /** What the rows are: categories (the default) or programs. */
  noun?: Noun;
  /** Read aloud but not shown: the card around the list already says what it is. */
  quietTitle?: boolean | undefined;
}

function bar(fraction: number): string {
  return `<svg class="cat-bar" width="100%" height="4" aria-hidden="true"><rect class="cat-track" width="100%" height="4" rx="2"/><rect class="cat-fill" width="${pct(fraction)}" height="4" rx="2"/></svg>`;
}

/** In the drawer the surface is already exact; a tap still shows the source when there is one. */
function exactFigure(s: Slice, label: string): string {
  const exact = money(s.amount, { style: "exact" });
  if (s.receipt === undefined) return `<span>${esc(exact)}</span>`;
  const display: Display = {
    kind: "value",
    text: exact,
    exact,
    spoken: money(s.amount, { words: true }),
  };
  return figure({ display, label, size: "small", receipt: s.receipt });
}

/** A row's name, with its definition a tap away when it has one. */
function name(s: Slice): string {
  const label =
    s.definition === undefined
      ? esc(s.label)
      : glossaryTerm({ term: s.label, definition: s.definition.text, href: s.definition.href });
  // A note under the name says what the figure includes (a pass-through entity tax).
  return s.note === undefined ? label : `${label}<span class="cat-note">${esc(s.note)}</span>`;
}

export function categoryList(p: CategoryListProps): string {
  const split = splitTop(p.parts, undefined, p.noun ?? CATEGORIES);
  const largest = Math.max(split.top[0]?.amount ?? 0, split.restAmount ?? 0);
  const scale = (amount: number) => (largest > 0 ? amount / largest : 0);
  const context = p.context ?? "";
  const row = (s: Slice) => `<li class="cat">
<span class="cat-name">${name(s)}</span>
<span class="cat-figures">${figure({ display: show({ kind: "value", amount: s.amount }), label: `${s.label}${context}`, size: "small", receipt: s.receipt })}<span class="cat-share">${wholePercent(s.whole)}</span></span>
${bar(scale(s.amount))}
</li>`;
  const rows = split.top.map(row);
  let restDrawer = "";
  if (split.restAmount !== null && split.restShare !== null) {
    const content = `<span class="cat-name">Everything else${icon("chevron", "icon cat-chevron")}<span class="cat-note">${esc(split.restNote)}</span></span>
<span class="cat-figures"><span class="fig fig--small">${esc(money(split.restAmount))}</span><span class="cat-share">${wholePercent(split.restWhole ?? 0)}</span></span>
${bar(scale(split.restAmount))}`;
    rows.push(
      `<li class="cat cat--rest">${drawerLink({ target: p.drawerId, content, className: "cat-link" })}</li>`,
    );
    const detail = split.rest
      .map(
        (s) =>
          `<li class="detail-row"><span>${name(s)}</span><span class="detail-figures">${exactFigure(s, `${s.label}${context}`)}<span class="cat-share">${percent(s.share)}</span></span></li>`,
      )
      .join("");
    restDrawer = drawer({
      id: p.drawerId,
      title: "Everything else",
      description: `${split.restNote}, together ${money(split.restAmount)}${context}`,
      body: `<ol class="detail-list">${detail}</ol>`,
    });
  }
  const missing = splitNotes(split, { zeros: true, period: p.period });
  const sub = p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}</p>`;
  return `<section class="block">
${p.quietTitle === true && sub === "" ? heading(p.level ?? 3, p.title, "sr") : `<header class="block-head">${heading(p.level ?? 3, p.title, "block-title")}${sub}</header>`}
<ol class="cats">
${rows.join("\n")}
</ol>
${missing}
${restDrawer}
</section>`;
}
