// /compare/: pick 2 to 4 states and see spending per resident side by side. Neighboring states
// and a few popular pairs are pre-rendered (/compare/ia-mn/), so comparing works without
// JavaScript; with it, the picker renders any pick from /compare/data.json in the browser.
import { page } from "../ui/components/frame.ts";
import { pageIntro, section } from "../ui/components/layout.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { esc } from "../ui/html.ts";
import { compareData, type CompareData, type CompareScope } from "./compare-data.ts";
import { compareTitle, MAX_PICKS, renderComparison } from "./compare-view.ts";
import type { SiteData } from "./data.ts";
import { SCOPE_LABELS } from "./labels.ts";
import { commonPairs, comparePath } from "./neighbors.ts";
import type { RenderedPage } from "./place.ts";

/** The compare page's one script: the site's interactions plus the comparison renderer. */
export const COMPARE_JS_PATH = "/compare.js";

/** The state pickers: two shown, two more one tap away ("Add another state"). */
function pickerForm(data: CompareData, picked: readonly string[], scope: CompareScope): string {
  const selects = Array.from({ length: MAX_PICKS }, (_, i) => {
    const options = data.places
      .map(
        (p) =>
          `<option value="${esc(p.slug)}"${picked[i] === p.slug ? " selected" : ""}>${esc(p.name)}</option>`,
      )
      .join("");
    const optional = i >= 2 ? " (optional)" : "";
    const more = i >= 2 && picked[i] === undefined ? " hidden" : "";
    return `<label${more}>State ${i + 1}${optional}<select name="s"><option value="">Choose a state</option>${options}</select></label>`;
  }).join("");
  const scopes = (["state_and_local", "state_government"] as const)
    .map(
      (s) =>
        `<label><input type="radio" name="scope" value="${s}"${s === scope ? " checked" : ""}><span>${esc(SCOPE_LABELS[s].short)}</span></label>`,
    )
    .join("");
  return `<form class="picker" action="/compare/" method="get" id="compare-form">
<div class="picker-states">${selects}</div>
<button class="picker-add" type="button" id="picker-add">+ Add another state</button>
<fieldset><legend>Which governments</legend><div class="segmented">${scopes}</div></fieldset>
<div class="picker-actions"><button class="button" type="submit">Compare</button></div>
<p class="sr" id="picker-status" aria-live="polite"></p>
</form>`;
}

/**
 * The bare page: pickers beside a map to click states on. Without JavaScript the map's states
 * link to their own pages, and the suggestions are pre-rendered comparisons.
 */
function pickerPanel(data: CompareData): string {
  const slugOf = new Map(data.places.map((p) => [p.name, p.slug]));
  const values: Record<string, MapValue> = {};
  for (const p of US_MAP_PLACES) {
    const slug = slugOf.get(p.name);
    values[p.fips] = {
      bucket: slug === undefined ? null : 0,
      label: slug === undefined ? "not on this site" : "its page",
      href: slug === undefined ? "/places/" : `/${slug}/`,
    };
  }
  const map = usMap({
    id: "pick-map",
    title: "Or click states on the map",
    values,
    legend: { title: "States on the map", buckets: ["Not chosen", "Chosen"] },
    valueLabel: "Chosen",
    level: 2,
    list: false,
  });
  return `<div class="pick">
<div class="pick-form js-only"><h2 class="pick-title">Choose 2 states, or up to 4</h2>${pickerForm(data, [], "state_and_local")}</div>
<div class="pick-map">${map}</div>
</div>`;
}

/** On a comparison's page the picker folds away behind "Change states". */
function picker(data: CompareData, picked: readonly string[], scope: CompareScope): string {
  return `<details class="picker-fold js-only" id="picker"><summary>Change states</summary>${pickerForm(data, picked, scope)}</details>`;
}

/** A few pre-rendered comparisons as chips: pairs people often look at. */
const SUGGESTED: readonly (readonly [string, string])[] = [
  ["ca", "tx"],
  ["fl", "ny"],
  ["ca", "ny"],
  ["fl", "tx"],
  ["mn", "wi"],
  ["il", "in"],
];

function pairChips(
  data: CompareData,
  pairs: readonly (readonly [string, string])[],
  label: string,
): string {
  const names = new Map(data.places.map((p) => [p.slug, p.name]));
  const known = new Set(commonPairs(new Set(names.keys())).map(([a, b]) => comparePath([a, b])));
  const links = pairs
    .filter(([a, b]) => known.has(comparePath([a, b])))
    .map(([a, b]) => {
      const [first, second] = [names.get(a) ?? a, names.get(b) ?? b].sort();
      return `<a href="${esc(comparePath([a, b]))}">${esc(`${first} and ${second}`)}</a>`;
    });
  return links.length === 0
    ? ""
    : `<nav class="jump" aria-label="${esc(label)}">${links.join("")}</nav>`;
}

/** Under a comparison: the other pre-rendered pairs that share one of its states. */
function relatedPairs(data: CompareData, picked: readonly string[]): string {
  const current = comparePath([...picked]);
  const pairs = commonPairs(new Set(data.places.map((p) => p.slug))).filter(
    ([a, b]) => (picked.includes(a) || picked.includes(b)) && comparePath([a, b]) !== current,
  );
  const chips = pairChips(data, pairs, "More comparisons");
  return chips === ""
    ? ""
    : section({ id: "common", title: "Compare with neighbors", body: chips });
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
${picked.length === 0 ? pickerPanel(data) : picker(data, picked, scope)}
<div id="compare-result" class="compare-result">${result}</div>
${picked.length === 0 ? `<noscript><p class="block-note">Picking any states needs JavaScript. These comparisons have pages of their own:</p></noscript>${section({ id: "common", title: "Popular comparisons", body: pairChips(data, SUGGESTED, "Popular comparisons") })}` : relatedPairs(data, picked)}`;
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
