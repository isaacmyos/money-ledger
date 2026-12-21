// The compare page's script, bundled by the build into /compare.js: the site's usual interactions,
// plus rendering any pick from the form ("?s=mn&s=wi&scope=…") with the same renderer the build
// uses for the pre-rendered pairs. Without JavaScript the pre-rendered pairs still work.
// /compare/data.json is the build's own file, so it is cast to the build's type, not parsed with a
// schema: zod would not fit a page's 50 KB of JavaScript.
import "../ui/interactions.ts";
import type { CompareData } from "./compare-data.ts";
import { compareTitle, parsePick, pickQuery, renderComparison } from "./compare-view.ts";
import { errorState } from "../ui/components/notices.ts";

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
      body: "Something went wrong fetching the figures. Reload the page, or choose one of the popular comparisons below.",
      level: 2,
      live: true,
    });
    return;
  }
  const pick = parsePick(location.search, data);
  result.innerHTML = renderComparison(data, pick, {
    scopeHref: (scope) => pickQuery(pick.slugs, scope),
  });
  // A comparison on the bare page: the map gives way, so the result is near the top.
  if (pick.slugs.length >= 2) document.querySelector(".pick")?.classList.add("has-result");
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
    selects[0]?.dispatchEvent(new Event("change"));
    for (const radio of form.querySelectorAll<HTMLInputElement>('input[name="scope"]'))
      radio.checked = radio.value === pick.scope;
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * The pickers and the map are one choice: clicking a state adds it to the first empty picker (or
 * takes it out), the chips list the picks, and "Add another state" shows a third and fourth
 * picker. The selects stay the form's fields, so Compare submits them as before.
 */
function initPicker(): void {
  const form = document.getElementById("compare-form");
  if (!(form instanceof HTMLFormElement)) return;
  const selects = [...form.querySelectorAll("select")];
  const labels = selects.map((s) => s.closest("label") as HTMLElement);
  const add = document.getElementById("picker-add");
  const status = document.getElementById("picker-status");
  const states = [...document.querySelectorAll<SVGAElement>("#pick-map .map-state")];
  const slugOf = (a: Element) => (a.getAttribute("href") ?? "").replace(/\//g, "");
  const say = (text: string) => {
    if (status !== null) status.textContent = text;
  };
  const sync = () => {
    selects.forEach((s, i) => {
      if (s.value !== "" && labels[i] !== undefined) labels[i].hidden = false;
    });
    const order = selects.map((s) => s.value).filter((v) => v !== "");
    // Picked states sit on the map's top layer (interactions.ts) with their number, so their
    // whole outline shows and the number matches the picker.
    const layer = document.querySelector("#pick-map .map-top-picked");
    layer?.replaceChildren();
    for (const a of states) {
      const n = order.indexOf(slugOf(a)) + 1;
      a.classList.toggle("is-picked", n > 0);
      a.setAttribute("aria-pressed", String(n > 0));
      // A toggle's name is the state alone ("MN, Minnesota"); pressed says whether it's chosen.
      a.setAttribute("aria-label", (a.getAttribute("aria-label") ?? "").replace(/: .*$/, ""));
      if (n === 0 || layer === null) continue;
      for (const shape of a.querySelectorAll(".map-shape, .map-chip")) {
        const copy = shape.cloneNode() as SVGElement;
        copy.classList.add("map-picked");
        layer.append(copy);
      }
      const label = a.querySelector(".map-label");
      const x = label?.getAttribute("x") ?? "0";
      const y = Number(label?.getAttribute("y") ?? 0) - 3.5;
      const badge = document.createElementNS(SVG_NS, "circle");
      badge.setAttribute("class", "map-badge");
      badge.setAttribute("cx", x);
      badge.setAttribute("cy", String(y));
      badge.setAttribute("r", "14");
      const num = document.createElementNS(SVG_NS, "text");
      num.setAttribute("class", "map-badge-n");
      num.setAttribute("x", x);
      num.setAttribute("y", String(y + 6));
      num.setAttribute("text-anchor", "middle");
      num.textContent = String(n);
      layer.append(badge, num);
    }
    const hidden = labels.findIndex((l) => l.hidden);
    if (add !== null) add.hidden = hidden === -1;
  };
  const reveal = () => {
    const next = labels.find((l) => l.hidden);
    if (next !== undefined) next.hidden = false;
    return next?.querySelector("select") ?? null;
  };
  for (const a of states) {
    // Without JavaScript each state is a link to its page; here it is a toggle.
    a.setAttribute("role", "button");
    a.addEventListener("keydown", (event) => {
      if (event.key !== " ") return;
      event.preventDefault();
      a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    a.addEventListener("click", (event) => {
      event.preventDefault();
      const slug = slugOf(a);
      const name = a.getAttribute("aria-label")?.split(", ")[1] ?? slug;
      const has = selects.find((s) => s.value === slug);
      if (has !== undefined) {
        has.value = "";
        say(`${name} removed`);
      } else {
        const empty =
          selects.find((s) => s.value === "" && !(s.closest("label") as HTMLElement).hidden) ??
          reveal();
        if (empty === null || empty === undefined) {
          say("Up to 4 states: take one out first");
          return;
        }
        empty.value = slug;
        say(`${name} added`);
      }
      sync();
    });
  }
  add?.addEventListener("click", () => {
    reveal()?.focus();
    sync();
  });
  for (const s of selects) s.addEventListener("change", sync);
  sync();
}

document.addEventListener("DOMContentLoaded", () => {
  initPicker();
  void run();
});
