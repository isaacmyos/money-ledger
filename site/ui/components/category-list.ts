// The biggest categories as a list: six rows plus "Everything else", which opens a drawer with
// the rest. Each row has two numbers: the amount (exact on tap) and its share of the total.
import { splitTop, type Part, type Slice } from "../categories.ts";
import { money, percent, show } from "../format.ts";
import { figure } from "../figure.ts";
import { esc, heading, pct, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";
import { drawer, drawerLink } from "./drawer.ts";

export interface CategoryListProps {
  title: string;
  parts: readonly Part[];
  /** Id for the "Everything else" drawer; unique on the page. */
  drawerId: string;
  /** Added to each exact-figure label: ", fiscal 2024". */
  context?: string | undefined;
  description?: string | undefined;
  level?: HeadingLevel;
}

function bar(fraction: number): string {
  return `<svg class="cat-bar" width="100%" height="4" aria-hidden="true"><rect class="cat-track" width="100%" height="4" rx="2"/><rect class="cat-fill" width="${pct(fraction)}" height="4" rx="2"/></svg>`;
}

export function categoryList(p: CategoryListProps): string {
  const split = splitTop(p.parts);
  const largest = Math.max(split.top[0]?.amount ?? 0, split.restAmount ?? 0);
  const scale = (amount: number) => (largest > 0 ? amount / largest : 0);
  const context = p.context ?? "";
  const row = (s: Slice) => `<li class="cat">
<span class="cat-name">${esc(s.label)}</span>
<span class="cat-figures">${figure({ display: show({ kind: "value", amount: s.amount }), label: `${s.label}${context}`, size: "small" })}<span class="cat-share">${percent(s.share)}</span></span>
${bar(scale(s.amount))}
</li>`;
  const rows = split.top.map(row);
  let restDrawer = "";
  if (split.restAmount !== null && split.restShare !== null) {
    const n = split.rest.length;
    const content = `<span class="cat-name">Everything else${icon("chevron", "icon cat-chevron")}<span class="cat-note">${n} smaller categor${n === 1 ? "y" : "ies"}</span></span>
<span class="cat-figures"><span class="fig fig--small">${esc(money(split.restAmount))}</span><span class="cat-share">${percent(split.restShare)}</span></span>
${bar(scale(split.restAmount))}`;
    rows.push(
      `<li class="cat cat--rest">${drawerLink({ target: p.drawerId, content, className: "cat-link" })}</li>`,
    );
    const detail = split.rest
      .map(
        (s) =>
          `<li class="detail-row"><span>${esc(s.label)}</span><span class="detail-figures"><span>${esc(money(s.amount, { style: "exact" }))}</span><span class="cat-share">${percent(s.share)}</span></span></li>`,
      )
      .join("");
    restDrawer = drawer({
      id: p.drawerId,
      title: "Everything else",
      description: `${n} smaller categories, together ${money(split.restAmount)}${context}`,
      body: `<ol class="detail-list">${detail}</ol>`,
    });
  }
  const missing =
    split.notReported.length === 0
      ? ""
      : `<p class="block-note">${icon("gap", "icon")}<span>Not reported, so not included: ${esc(split.notReported.join(", "))}.</span></p>`;
  const sub = p.description === undefined ? "" : `<p class="block-sub">${esc(p.description)}</p>`;
  return `<section class="block">
<header class="block-head">${heading(p.level ?? 3, p.title, "block-title")}${sub}</header>
<ol class="cats">
${rows.join("\n")}
</ol>
${missing}
${restDrawer}
</section>`;
}
