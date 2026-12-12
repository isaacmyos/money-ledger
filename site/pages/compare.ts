// /compare/: pick 2 to 4 states and see spending per resident side by side. Neighboring states
// and a few popular pairs are pre-rendered (/compare/ia-mn/), so comparing works without
// JavaScript; with it, the picker renders any pick from /compare/data.json in the browser.
import { page } from "../ui/components/frame.ts";
import { linkList, pageIntro, searchField, section } from "../ui/components/layout.ts";
import { emptyState } from "../ui/components/notices.ts";
import { esc } from "../ui/html.ts";
import { compareData, type CompareData, type CompareScope } from "./compare-data.ts";
import { compareTitle, MAX_PICKS, renderComparison } from "./compare-view.ts";
import type { SiteData } from "./data.ts";
import { SCOPE_LABELS } from "./labels.ts";
import { commonPairs, comparePath } from "./neighbors.ts";
import type { RenderedPage } from "./place.ts";

/** The compare page's one script: the site's interactions plus the comparison renderer. */
export const COMPARE_JS_PATH = "/compare.js";

/** The picker; on a page that already shows a comparison it folds away behind "Change states". */
function picker(data: CompareData, picked: readonly string[], scope: CompareScope): string {
  const selects = Array.from({ length: MAX_PICKS }, (_, i) => {
    const options = data.places
      .map(
        (p) =>
          `<option value="${esc(p.slug)}"${picked[i] === p.slug ? " selected" : ""}>${esc(p.name)}</option>`,
      )
      .join("");
    const optional = i >= 2 ? " (optional)" : "";
    return `<label>State ${i + 1}${optional}<select name="s"><option value="">Choose a state</option>${options}</select></label>`;
  }).join("");
  const scopes = (["state_and_local", "state_government"] as const)
    .map(
      (s) =>
        `<label><input type="radio" name="scope" value="${s}"${s === scope ? " checked" : ""}><span>${esc(SCOPE_LABELS[s].short)}</span></label>`,
    )
    .join("");
  const form = `<form class="picker" action="/compare/" method="get" id="compare-form">
<div class="picker-states">${selects}</div>
<fieldset><legend>Which governments</legend><div class="segmented">${scopes}</div></fieldset>
<div class="picker-actions"><button class="button" type="submit">Compare</button></div>
</form>`;
  // Open on the bare page; folded once a comparison shows (compare-client folds it after rendering).
  return `<details class="picker-fold js-only" id="picker"${picked.length === 0 ? " open" : ""}><summary>${picked.length === 0 ? "Choose states" : "Change states"}</summary>${form}</details>`;
}

function pairItems(data: CompareData, only?: (pair: readonly [string, string]) => boolean) {
  const names = new Map(data.places.map((p) => [p.slug, p.name]));
  return commonPairs(new Set(names.keys()))
    .filter((pair) => only === undefined || only(pair))
    .map(([a, b]) => {
      const [first, second] = [names.get(a) ?? a, names.get(b) ?? b].sort();
      return { label: `${first} and ${second}`, href: comparePath([a, b]) };
    })
    .sort((x, y) => (x.label < y.label ? -1 : x.label > y.label ? 1 : 0));
}

/**
 * Under a comparison, only the pairs that share a state with it, then the way to all of them: the
 * full list of every neighboring pair is a page of its own, not a footnote to this one.
 */
function relatedPairs(data: CompareData, picked: readonly string[]): string {
  const current = comparePath([...picked]);
  const items = pairItems(
    data,
    ([a, b]) => (picked.includes(a) || picked.includes(b)) && comparePath([a, b]) !== current,
  );
  return section({
    id: "common",
    title: "More comparisons",
    intro: "Each of these states beside its neighbors.",
    body: linkList({
      items: [...items, { label: "Every common comparison", href: "/compare/#common" }],
      dense: true,
      label: "More comparisons",
    }),
  });
}

function pairList(data: CompareData): string {
  const items = pairItems(data);
  return section({
    id: "common",
    title: "Common comparisons",
    intro: "Neighboring states, and a few large states people often compare.",
    body: `${searchField({ id: "pair-search", label: "Find a state", placeholder: "Type a state's name", action: "/compare/", filters: "pairs" })}
<p class="sr" id="pairs-status" aria-live="polite"></p>
${linkList({ items, id: "pairs", dense: true, label: "Common comparisons" })}
<div id="pairs-empty" hidden>${emptyState({ title: "No comparison with that name", body: "Try another spelling, or pick any states with the form above.", level: 3 })}</div>`,
  });
}

function comparePage(
  data: CompareData,
  title: string,
  description: string,
  picked: readonly string[],
  scope: CompareScope,
  result: string,
): string {
  const body = `${pageIntro({ context: "Compare", title, lede: "Spending per resident, side by side, for the same year and the same governments." })}
${picker(data, picked, scope)}
<noscript><p class="block-note">Picking any states needs JavaScript. Every common pair has its own page${picked.length === 0 ? " below" : ", listed below"}.</p></noscript>
<div id="compare-result" class="compare-result">${result}</div>
${picked.length === 0 ? pairList(data) : relatedPairs(data, picked)}`;
  // A pair has a page per scope; the state-government one says so in its tab title, so the two
  // never share a title in a browser tab, a bookmark or a search result (review M2).
  const tabTitle =
    picked.length > 0 && scope === "state_government"
      ? `${title}, ${SCOPE_LABELS[scope].short.toLowerCase()}`
      : title;
  return page({
    title: tabTitle,
    description,
    body,
    current: "compare",
    jsHref: COMPARE_JS_PATH,
  });
}

export function renderCompare(site: SiteData): RenderedPage[] {
  const data = compareData(site);
  const landing: RenderedPage = {
    path: "compare",
    html: comparePage(
      data,
      "Compare states",
      "Compare what states spend per resident on schools, health, roads and more, for the same year and the same governments.",
      [],
      "state_and_local",
      "",
    ),
  };
  const pairs = commonPairs(new Set(data.places.map((p) => p.slug))).flatMap(([a, b]) =>
    (["state_and_local", "state_government"] as const).map((scope) => {
      const slugs = [a, b];
      const path = comparePath(slugs, scope === "state_government" ? scope : undefined);
      const title = compareTitle(data, slugs);
      const result = renderComparison(
        data,
        { slugs, scope },
        { scopeHref: (s) => comparePath(slugs, s === "state_government" ? s : undefined) },
      );
      return {
        path: path.replace(/^\/|\/$/g, ""),
        html: comparePage(
          data,
          title,
          `${title}: spending per resident by function, ${SCOPE_LABELS[scope].short.toLowerCase()}.`,
          slugs,
          scope,
          result,
        ),
      };
    }),
  );
  return [landing, ...pairs];
}
