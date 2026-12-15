// /transparency/ while scores aren't published: the evidence itself, never a score, rank or count
// of answers per state. A criterion picker over a map colored by each state's answer to it, a
// line counting the answers to that one criterion, and the matrix of every answer, state by state.
//
// The picker is a native <select>; the stylesheet shows the picked criterion with :has(), so it
// works without JavaScript. Each state on the map carries one class per criterion ("c3f2", "c5y")
// and the rules below color it; with JavaScript, interactions.ts also renames each state for the
// tooltip and screen readers.
import {
  CATEGORIES,
  CRITERIA,
  criterion,
  type Evidence,
} from "../../pipeline/transparency/evidence.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { SiteData } from "./data.ts";
import type { TransparencyData } from "./transparency-data.ts";
import { statePath, statesByFips } from "./transparency-parts.ts";
import { NOT_CHECKED, valueWords } from "./transparency-words.ts";

/** The criterion shown first: whether payment data can be downloaded in bulk. */
export const DEFAULT_CRITERION = 2;
const FIGURE_GROUPS = 4;

const isFigure = (n: number): boolean => {
  const kind = criterion(n).kind;
  return kind === "days" || kind === "years";
};

/** Short column heads for the matrix; the full name is in each head too. */
const SHORT: Record<number, string> = {
  1: "Search",
  2: "Bulk",
  3: "Lag",
  4: "History",
  5: "Contracts",
  10: "Pay",
  6: "Enacted",
  7: "Proposed",
  13: "One site",
  16: "Tax exp.",
  8: "ACFR",
  9: "Opinion",
  11: "Single audit",
  14: "Debt",
  15: "Upkeep",
  12: "Open data",
};

/** Columns in category order, as the state pages list them. */
const ORDER = CATEGORIES.flatMap((c) => c.criteria);

interface Groups {
  breaks: number[];
  labels: string[];
}

/** Four groups of a figure criterion's values, at rounded quartiles; they describe, never grade. */
function figureGroups(values: readonly number[], unit: string): Groups {
  const sorted = [...values].sort((a, b) => a - b);
  const breaks: number[] = [];
  const round = (x: number) => (x >= 50 ? Math.round(x / 10) * 10 : Math.round(x));
  for (let i = 1; i < FIGURE_GROUPS; i++) {
    const b = round(sorted[Math.floor((i * sorted.length) / FIGURE_GROUPS)] ?? 0);
    if (b > (breaks.at(-1) ?? -Infinity) && b > (sorted[0] ?? 0)) breaks.push(b);
  }
  const labels = breaks.map((b, i) =>
    i === 0 ? `Under ${b} ${unit}` : `${breaks[i - 1]} to ${b - 1} ${unit}`,
  );
  labels.push(breaks.length === 0 ? `Every value` : `${breaks.at(-1)} ${unit} or more`);
  return { breaks, labels };
}

const groupOf = (g: Groups, v: number): number => g.breaks.filter((b) => v >= b).length;

const UNIT: Record<number, string> = { 3: "days", 4: "years", 8: "days" };

/** Every state's answer token per criterion: y, p, n, u, or f1 to f4 for a figure. */
function tokens(t: TransparencyData): {
  token: (fips: string, n: number) => string;
  groups: Map<number, Groups>;
} {
  const groups = new Map<number, Groups>();
  for (const c of CRITERIA)
    if (isFigure(c.id)) {
      const values = [...t.evidence.values()].flatMap((list) => {
        const v = list[c.id - 1]?.value;
        return typeof v === "number" ? [v] : [];
      });
      if (values.length > 0) groups.set(c.id, figureGroups(values, UNIT[c.id] ?? ""));
    }
  const token = (fips: string, n: number): string => {
    const v = t.evidence.get(fips)?.[n - 1]?.value;
    if (v === undefined || v === "unknown") return "u";
    if (typeof v === "number") {
      const g = groups.get(n);
      return g === undefined ? "u" : `f${groupOf(g, v) + 1}`;
    }
    return v === "yes" ? "y" : v === "partial" ? "p" : "n";
  };
  return { token, groups };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One line counting the answers to one criterion, across the states: never a state's total. */
function summaryLine(t: TransparencyData, n: number): string {
  const all = [...t.evidence.values()].map((list) => list[n - 1]).filter((e) => e !== undefined);
  const unknown = all.filter((e) => e.value === "unknown").length;
  const notChecked =
    unknown === 0 ? "" : `; we couldn't confirm ${plural(unknown, "state", "states")}`;
  if (isFigure(n)) {
    const values = all.flatMap((e) => (typeof e.value === "number" ? [e.value] : []));
    values.sort((a, b) => a - b);
    const unit = UNIT[n] ?? "";
    const median = values[Math.floor(values.length / 2)] ?? 0;
    return `From ${values[0] ?? 0} to ${values.at(-1) ?? 0} ${unit}${n === 3 ? " behind" : n === 8 ? " after year end" : ""}, with ${median} the median${notChecked}.`;
  }
  const count = (v: string) => all.filter((e) => e.value === v).length;
  const parts = [
    `${plural(count("yes"), "state", "states")} yes`,
    ...(criterion(n).kind === "graded" ? [`${count("partial")} partly`] : []),
    `${count("no")} no`,
  ];
  return `${parts.join(", ")}${notChecked}, of the 50 states and DC.`;
}

const TONES = [
  { token: "y", label: "Yes" },
  { token: "p", label: "Partly" },
  { token: "n", label: "No" },
] as const;

function legend(n: number, groups: Map<number, Groups>): string {
  const swatch = (cls: string, words: string) =>
    `<li><span class="trx-sw ${cls}" aria-hidden="true"></span>${esc(words)}</li>`;
  const items = isFigure(n)
    ? (groups.get(n)?.labels ?? []).map((l, i) => swatch(`trx-f${i + 1}`, l))
    : TONES.filter((x) => x.token !== "p" || criterion(n).kind === "graded").map((x) =>
        swatch(`trx-${x.token}`, x.label),
      );
  return `<ul class="trx-legend">${items.join("")}${swatch("trx-u", NOT_CHECKED)}</ul>`;
}

/** Per category, how the yes, partly and no answers split, across its yes-or-no criteria. */
function categoryBars(t: TransparencyData): string {
  const rows = CATEGORIES.map((c) => {
    const list = c.criteria.filter((n) => !isFigure(n));
    const answers = [...t.evidence.values()].flatMap((e) => list.map((n) => e[n - 1]?.value));
    const k = (v: string) => answers.filter((a) => a === v).length;
    const parts = [
      { cls: "trx-y", n: k("yes"), w: "yes" },
      { cls: "trx-p", n: k("partial"), w: "partly" },
      { cls: "trx-n", n: k("no"), w: "no" },
      { cls: "trx-u", n: k("unknown"), w: "couldn't confirm" },
    ].filter((x) => x.n > 0);
    const total = parts.reduce((s, x) => s + x.n, 0);
    if (total === 0) return "";
    let x = 0;
    const rects = parts
      .map((p) => {
        const w = (100 * p.n) / total;
        const r = `<rect class="${p.cls}" x="${x.toFixed(2)}%" width="${w.toFixed(2)}%" height="8"/>`;
        x += w;
        return r;
      })
      .join("");
    const words = parts.map((p) => `${p.n} ${p.w}`).join(", ");
    return `<li><span class="trx-cat-name">${esc(c.name)}</span><svg class="trx-bar" width="100%" height="8" aria-hidden="true" focusable="false">${rects}</svg><span class="trx-cat-words">${esc(words)}</span></li>`;
  }).join("");
  return `<section class="trx-cats" aria-labelledby="trx-cats-title"><h2 class="trx-side-title" id="trx-cats-title">Answers by category</h2><p class="trx-side-sub">Every yes-or-no answer in each group, across the 50 states and DC.</p><ul>${rows}</ul></section>`;
}

/** The hero: the picker and the map, with the picked criterion's count and key beside it. */
export function explorer(data: SiteData, t: TransparencyData): string {
  const byFips = statesByFips(data);
  const { token, groups } = tokens(t);
  const values: Record<string, MapValue> = {};
  for (const s of US_MAP_PLACES) {
    const file = byFips.get(s.fips);
    const e = t.evidence.get(s.fips)?.[DEFAULT_CRITERION - 1];
    values[s.fips] = {
      // One group for every state: the stylesheet colors each by its answer.
      bucket: 0,
      label: e === undefined ? NOT_CHECKED : valueWords(e),
      href: file === undefined ? "/transparency/" : `/${statePath(file)}/`,
    };
  }
  let map = usMap({
    id: "transparency-map",
    title: "Each state's answer",
    values,
    legend: { title: "Answer", buckets: ["Any", "Any"] },
    valueLabel: "Answer",
    level: 2,
    list: false,
  });
  // Each state's tokens, as classes on its link, and a stripe pattern for "partly".
  map = map.replace(
    /<a class="map-state"([^>]*) data-fips="(\d{2})"/g,
    (_, rest: string, fips: string) => {
      const cls = CRITERIA.map((c) => `c${c.id}${token(fips, c.id)}`).join(" ");
      return `<a class="map-state ${cls}"${rest} data-fips="${fips}"`;
    },
  );
  map = map.replace(
    "</defs>",
    `<pattern id="trx-stripes" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="trx-stripe-bg" width="6" height="6"/><rect class="trx-stripe" width="3" height="6"/></pattern></defs>`,
  );
  // The generic legend and list would describe "Any"; the key beside the map replaces them.
  map = map.replace(/<div class="map-legend">[\s\S]*?<\/div>\n/, "");
  const options = CATEGORIES.map(
    (c) =>
      `<optgroup label="${esc(c.name)}">${c.criteria
        .map(
          (n) =>
            `<option value="${n}"${n === DEFAULT_CRITERION ? " selected" : ""}>${esc(criterion(n).name)}</option>`,
        )
        .join("")}</optgroup>`,
  ).join("");
  const sums = ORDER.map(
    (n) =>
      `<div class="trx-sum trx-sum-${n}"><p class="trx-sum-name">${esc(criterion(n).name)}</p><p class="trx-sum-line">${esc(summaryLine(t, n))}</p>${legend(n, groups)}</div>`,
  ).join("");
  return `<section class="trx" aria-labelledby="trx-title">
<h2 class="sr" id="trx-title">Each state's answer, one criterion at a time</h2>
<div class="trx-main">
${map}
<p class="trx-note">Tap a state for all 16 of its answers, each with a note and the official page.</p>
</div>
<div class="trx-pickbox"><label class="trx-pick-label" for="trx-pick">Criterion</label>
<select class="trx-pick" id="trx-pick">${options}</select></div>
<div class="trx-side">
<div class="trx-sums" aria-live="polite">${sums}</div>
${categoryBars(t)}
</div>
</section>`;
}

/** A mark per answer, so a cell never relies on its color: the words are read aloud. */
const GLYPH: Record<string, string> = { y: "✓", p: "◐", n: "✕", u: "?" };

/** Every answer, state by state: rows are states, columns the 16 criteria in category order. */
export function matrix(data: SiteData, t: TransparencyData): string {
  const byFips = statesByFips(data);
  const { token } = tokens(t);
  const groupHead = CATEGORIES.map(
    (c) => `<th scope="colgroup" colspan="${c.criteria.length}">${esc(c.name)}</th>`,
  ).join("");
  const heads = ORDER.map(
    (n) =>
      `<th scope="col" data-c="${n}" title="${esc(criterion(n).name)}"><span aria-hidden="true">${esc(SHORT[n] ?? String(n))}</span><span class="sr">${esc(criterion(n).name)}</span></th>`,
  ).join("");
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const rows = [...t.evidence.keys()]
    .flatMap((fips) => {
      const file = byFips.get(fips);
      return file === undefined ? [] : [{ fips, file }];
    })
    .sort((a, b) => cmp(a.file.place.name, b.file.place.name))
    .map(({ fips, file }) => {
      const list = t.evidence.get(fips) ?? [];
      const base = `/${statePath(file)}/`;
      const cells = ORDER.map((n) => {
        const e: Evidence | undefined = list[n - 1];
        const tok = token(fips, n);
        const words = e === undefined ? NOT_CHECKED : valueWords(e);
        // A figure shows its number; an answer its word, drawn as a mark; unknown a "?".
        const shown =
          tok.startsWith("f") && typeof e?.value === "number"
            ? String(e.value)
            : (GLYPH[tok] ?? "?");
        const sr = shown === words ? "" : `<span class="sr">${esc(words)}</span>`;
        return `<td class="trx-${tok}"><a href="${esc(base)}#c${n}"><span aria-hidden="true">${esc(shown)}</span>${sr}</a></td>`;
      }).join("");
      return `<tr><th scope="row"><a href="${esc(base)}">${esc(file.place.name)}</a></th>${cells}</tr>`;
    })
    .join("\n");
  return `<section class="section trx-matrix" id="evidence" aria-labelledby="evidence-title">
<header class="section-head"><h2 class="section-title" id="evidence-title">Every answer, state by state</h2><p class="section-intro">Each cell links to the note and official page behind it. Figures are days or years; a question mark means we couldn't confirm it.</p></header>
<form class="find trx-find" role="search" action="/transparency/" method="get"><label class="find-label" for="trx-filter">Find a state</label><div class="find-row">${icon("search", "icon find-icon")}<input class="find-input" id="trx-filter" name="q" type="search" placeholder="Type a state" autocomplete="off" data-filter="trx-rows"></div></form>
<p class="sr" id="trx-rows-status" aria-live="polite"></p>
<div class="trx-wrap" tabindex="0" role="region" aria-labelledby="evidence-title"><table class="tr-table trx-table">
<caption class="sr">Each state's answer to each of the 16 criteria, in name order</caption>
<thead><tr><td></td>${groupHead}</tr><tr><th scope="col">State</th>${heads}</tr></thead>
<tbody id="trx-rows">
${rows}
</tbody></table></div>
</section>`;
}

/**
 * The rules that color the map for the picked criterion. One rule per answer, each listing the
 * 16 criteria: `.trx:has(#trx-pick [value="3"]:checked) .c3y`.
 */
export function explorerCss(): string {
  const on = (n: number) => `.trx:has(#trx-pick [value="${n}"]:checked)`;
  const rule = (tok: string, body: string, only: (n: number) => boolean) => {
    const sel = CRITERIA.filter((c) => only(c.id))
      .map((c) => `${on(c.id)} .c${c.id}${tok}`)
      .join(",\n");
    return `${sel} {\n  ${body}\n}\n`;
  };
  const answer = (n: number) => !isFigure(n);
  const figure = (n: number) => isFigure(n);
  const sums = CRITERIA.map((c) => `${on(c.id)} .trx-sum-${c.id}`).join(",\n");
  return [
    rule("y", "--trx-fill: var(--trx-yes); --trx-ink: var(--trx-yes-ink);", answer),
    rule("p", "--trx-fill: url(#trx-stripes); --trx-ink: var(--ink);", answer),
    rule("n", "--trx-fill: var(--trx-no); --trx-ink: var(--trx-no-ink);", answer),
    ...[1, 2, 3, 4].map((g) =>
      rule(`f${g}`, `--trx-fill: var(--map-${g + 1}); --trx-ink: var(--map-ink-${g + 1});`, figure),
    ),
    `${sums} {\n  display: block;\n}\n`,
  ].join("\n");
}
