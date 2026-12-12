// The compare page's script, bundled by the build into /compare.js: the site's usual interactions,
// plus rendering any pick from the form ("?s=mn&s=wi&scope=…") with the same renderer the build
// uses for the pre-rendered pairs. Without JavaScript the pre-rendered pairs still work.
import "../ui/interactions.ts";
import type { CompareData } from "./compare-data.ts";
import { compareTitle, parsePick, pickQuery, renderComparison } from "./compare-view.ts";
import { errorState } from "../ui/components/notices.ts";
import { icon } from "../ui/icons.ts";

async function run(): Promise<void> {
  const result = document.getElementById("compare-result");
  const params = new URLSearchParams(location.search);
  if (result === null || !params.has("s")) return;
  let data: CompareData;
  try {
    const response = await fetch("/compare/data.json");
    if (!response.ok) throw new Error(String(response.status));
    data = (await response.json()) as CompareData;
  } catch {
    result.innerHTML = errorState({
      title: "This comparison didn't load",
      body: "Something went wrong fetching the figures. Reload the page, or choose one of the common comparisons below.",
      level: 2,
      live: true,
    });
    return;
  }
  const pick = parsePick(location.search, data);
  result.innerHTML = renderComparison(data, pick, {
    scopeHref: (scope) => pickQuery(pick.slugs, scope),
  });
  if (pick.slugs.length >= 2) foldPairs();
  const fold = document.getElementById("picker");
  if (pick.slugs.length >= 2 && fold instanceof HTMLDetailsElement) {
    fold.open = false;
    const summary = fold.querySelector("summary");
    if (summary !== null) summary.textContent = "Change states";
  }
  if (pick.slugs.length >= 2) {
    const title = compareTitle(data, pick.slugs);
    document.title = `${title} · Every Tax Dollar`;
    const h1 = document.querySelector("h1");
    if (h1 !== null) h1.textContent = title;
  }
  const form = document.getElementById("compare-form");
  if (form instanceof HTMLFormElement) {
    const selects = form.querySelectorAll("select");
    selects.forEach((select, i) => {
      select.value = pick.slugs[i] ?? "";
    });
    for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="scope"]'))
      radio.checked = radio.value === pick.scope;
  }
}

/**
 * Under a comparison the bare page's list of every pair (130 rows) would bury the footer; it
 * gives way to one link back to it, as the pre-rendered pair pages have.
 */
function foldPairs(): void {
  const common = document.getElementById("common");
  if (common === null) return;
  for (const el of common.querySelectorAll<HTMLElement>(".find, #pairs, #pairs-status"))
    el.hidden = true;
  const intro = common.querySelector(".section-intro");
  if (intro !== null) intro.textContent = "Neighboring states and popular pairs, ready to open.";
  const more = document.createElement("ul");
  more.className = "links";
  more.innerHTML = `<li><a class="link-row" href="/compare/#common"><span class="link-label">Every common comparison</span>${icon("chevron", "icon link-chevron")}</a></li>`;
  common.append(more);
}

document.addEventListener("DOMContentLoaded", () => {
  void run();
});
