// The rows of spending functions and revenue sources the Overview's cards list: the largest
// first, with the rest in one "Everything else" row that opens a drawer, and each one's change
// from the year before, after inflation.
import type { FinanceRecord } from "../../schema/types.ts";
import { splitTop, wholePercent, type Part, type Slice } from "../ui/categories.ts";
import { drawer, drawerLink } from "../ui/components/drawer.ts";
import { glossaryTerm } from "../ui/components/glossary.ts";
import { barRows, type BarRow } from "../ui/components/kit.ts";
import { splitNotes } from "../ui/components/split-notes.ts";
import { figure } from "../ui/figure.ts";
import { money, percent, show, showPerPerson, type Display } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { population } from "./data.ts";
import { changeFrom, fyOf, type Context } from "./place.ts";

export const people = (c: Context, r: FinanceRecord = c.latest): number | null =>
  population(c.file, r.fiscalYear);

/** A share of $100 can't be negative; a rare negative line stays in the full lists. */
export const positive = (parts: Part[]): Part[] =>
  parts.filter((p) => p.amount.kind !== "value" || p.amount.amount >= 0);

interface RowsOptions {
  kind: "spending" | "revenue";
  /** Per resident values (spending, with the calculator) or totals (revenue). */
  perResident: boolean;
  drawerId: string;
  /** Changes from the year before, by label, after inflation. */
  changes?: ReadonlyMap<string, string> | undefined;
}

export function sliceRows(
  c: Context,
  parts: Part[],
  o: RowsOptions,
): { rows: string; extra: string } {
  const split = splitTop(positive(parts));
  const pop = people(c);
  const per = o.perResident && pop !== null;
  const largest = Math.max(split.top[0]?.amount ?? 0, split.restAmount ?? 0);
  const totalOf = (s: { amount: number }) => money(s.amount);
  const row = (s: Slice): BarRow => {
    const change = o.changes?.get(s.label);
    const small =
      o.kind === "spending"
        ? `${esc(totalOf(s))} total${change === undefined ? "" : ` · ${shortChange(change)}`}`
        : `${esc(wholePercent(s.whole))} of revenue${change === undefined ? "" : ` · ${shortChange(change)}`}`;
    const display: Display = per
      ? showPerPerson({ kind: "value", amount: s.amount }, pop)
      : show({ kind: "value", amount: s.amount });
    // The name keeps its definition (federal aid paid directly) and its note (a pass-through tax).
    const name =
      s.definition === undefined
        ? esc(s.label)
        : glossaryTerm({ term: s.label, definition: s.definition.text, href: s.definition.href });
    return {
      name,
      small: s.note === undefined ? small : `${small}<span class="row-note">${esc(s.note)}</span>`,
      display,
      exactLabel: `${s.label}${per ? " per resident" : ""}, ${c.fy}`,
      receipt: s.receipt,
      bar: largest > 0 ? s.amount / largest : 0,
      perPerson: per && pop !== null ? s.amount / pop : undefined,
    };
  };
  const rows = split.top.map(row);
  let extra = "";
  if (split.restAmount !== null) {
    const rest = split.restAmount;
    rows.push({
      name: drawerLink({
        target: o.drawerId,
        content: `Everything else${icon("chevron", "icon cat-chevron")}`,
        className: "row-link",
      }),
      small: esc(split.restNote),
      display: per
        ? showPerPerson({ kind: "value", amount: rest }, pop)
        : show({ kind: "value", amount: rest }),
      exactLabel: `Everything else${per ? " per resident" : ""}, ${c.fy}`,
      bar: largest > 0 ? rest / largest : 0,
      quiet: true,
      perPerson: per && pop !== null ? rest / pop : undefined,
    });
    const detail = split.rest
      .map(
        (s) =>
          `<li class="detail-row"><span>${esc(s.label)}</span><span class="detail-figures">${figure({ display: { kind: "value", text: money(s.amount, { style: "exact" }), exact: money(s.amount, { style: "exact" }), spoken: money(s.amount, { words: true }) }, label: `${s.label}, ${c.fy}`, size: "small", receipt: s.receipt })}<span class="cat-share">${esc(percent(s.share))}</span></span></li>`,
      )
      .join("");
    extra = drawer({
      id: o.drawerId,
      title: "Everything else",
      description: `${split.restNote}, together ${money(rest)}, ${c.fy}`,
      body: `<ol class="detail-list">${detail}</ol>`,
    });
  }
  return {
    rows: barRows(rows),
    extra: `${splitNotes(split, { zeros: true, period: c.fy })}${extra}`,
  };
}

/**
 * "▲ 6% vs fiscal 2023": the arrow with words, never color alone; the full sentence ("more than
 * fiscal 2023, after inflation") is read aloud. The card's caption says changes are after inflation.
 */
function shortChange(text: string): string {
  const m = /^([\d.,]+%) (more|less) than (.+), after inflation$/.exec(text);
  if (m === null) return esc(text);
  const [, size = "", dir = "", when = ""] = m;
  return `<span aria-hidden="true">${dir === "more" ? "▲" : "▼"} ${esc(size)} vs ${esc(when)}</span><span class="sr">${esc(`${size} ${dir} than ${when}, after inflation`)}</span>`;
}

/** Each category's change from the year before, after inflation, in a few words. */
export function categoryChanges(
  c: Context,
  entries: { part: Part }[],
  before: { part: Part }[],
  kind: "spending" | "revenue",
): Map<string, string> {
  const map = new Map<string, string>();
  if (c.previous === undefined) return map;
  const prevLabel = fyOf(c, c.previous.fiscalYear);
  const was = new Map(before.map((e) => [e.part.label, e.part.amount]));
  for (const e of entries) {
    const now = e.part.amount;
    const then = was.get(e.part.label);
    if (now.kind !== "value" || then?.kind !== "value") continue;
    const cmp = changeFrom(c, now.amount, then.amount, prevLabel, kind);
    if (cmp === null || !cmp.text.endsWith(", after inflation")) continue;
    map.set(e.part.label, cmp.text);
  }
  return map;
}
