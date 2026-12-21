// The site's only script: theme choice, share, instant search, the tab bar, popover placement,
// drawers, the chart/table toggle, the chart readout and filtering a list of places as the reader
// types. Everything it enhances already works or reads correctly without it.
// Loaded in <head> without defer so the saved theme applies before first paint (no flash);
// the rest waits for the DOM. It imports only DOM-free helpers (search-rank.ts), which the build
// bundles in, so it ships as one small file.
//
// The JSON it reads (the search indexes, a chart's readings) is the build's own, so it is cast to
// the build's types, not parsed with a schema: zod would not fit a page's 50 KB of JavaScript.
import {
  countWords,
  findHref,
  fromPlace,
  fromSite,
  rank,
  type PlaceIndex,
  type Row,
  type SiteEntry,
} from "./search-rank.ts";
import { initFeedback } from "../feedback/form-client.ts";

const THEME_KEY = "ml-theme";
type Theme = "auto" | "light" | "dark";
const root = document.documentElement;

function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" || t === "dark" ? t : "auto";
  } catch {
    return "auto";
  }
}

function applyTheme(theme: Theme): void {
  if (theme === "auto") delete root.dataset.theme;
  else root.dataset.theme = theme;
}

applyTheme(savedTheme());
root.classList.add("js");

function saveTheme(theme: Theme): void {
  try {
    if (theme === "auto") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private browsing can refuse storage; the choice still applies to this page.
  }
}

// The header's three theme buttons: light, match the device, dark.
function initTheme(): void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("[data-theme-set]")];
  const mark = (theme: Theme) => {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.themeSet === theme));
  };
  mark(savedTheme());
  for (const b of buttons)
    b.addEventListener("click", () => {
      const theme = (b.dataset.themeSet ?? "auto") as Theme;
      applyTheme(theme);
      saveTheme(theme);
      mark(theme);
    });
}

let toastTimer = 0;
function toast(text: string): void {
  const el = document.querySelector<HTMLElement>(".toast");
  if (el === null) return;
  el.textContent = text;
  el.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.remove("is-on");
    toastTimer = window.setTimeout(() => (el.textContent = ""), 300);
  }, 1800);
}

// Share: the device's share sheet where there is one, else copy the address.
async function share(): Promise<void> {
  const url = location.href;
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: document.title, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    toast("Link copied");
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return;
    toast("Copy the address bar to share");
  }
}

function initShare(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>(".share"))
    b.addEventListener("click", () => void share());
}

// The header search: a combobox over /data/search.json (places and the national pages), and on a
// place's pages over that place's own index too (its agencies, payees, job titles, local
// governments and tabs), named by its tab bar's data-search-index. Both are fetched the first
// time search has focus. Results come in groups (search-rank.ts); every word typed must match,
// and exact and leading matches come first. Without JavaScript the form submits to /places/?q=.
function initSearch(input: HTMLInputElement): void {
  const box = document.getElementById(input.getAttribute("aria-controls") ?? "");
  if (box === null) return;
  const status = document.getElementById(`${box.id}-count`);
  const placeUrl = document.querySelector<HTMLElement>("[data-search-index]")?.dataset.searchIndex;
  let site: Row[] = [];
  let place: PlaceIndex | null = null;
  let placeRows: Row[] = [];
  let asked = false;
  let rows: HTMLAnchorElement[] = [];
  let active = -1;
  let said = 0;
  const say = (text: string) => {
    if (status === null) return;
    clearTimeout(said);
    // Once typing pauses, so a screen reader isn't read a count per key.
    said = window.setTimeout(() => (status.textContent = text), 500);
  };
  const close = () => {
    box.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };
  const span = (cls: string, text: string) => {
    const el = document.createElement("span");
    el.className = cls;
    el.textContent = text;
    return el;
  };
  const option = (href: string, parts: HTMLElement[], cls = "result") => {
    const a = document.createElement("a");
    a.className = cls;
    a.href = href;
    a.id = `r-${rows.length}`;
    a.setAttribute("role", "option");
    a.setAttribute("aria-selected", "false");
    a.tabIndex = -1;
    a.append(...parts);
    rows.push(a);
    return a;
  };
  const group = (label: string, head: string | null, options: HTMLElement[]) => {
    const g = document.createElement("div");
    g.setAttribute("role", "group");
    g.setAttribute("aria-label", label);
    if (head !== null) {
      const h = span("result-group", head);
      h.setAttribute("aria-hidden", "true");
      g.append(h);
    }
    g.append(...options);
    return g;
  };
  const render = () => {
    const typed = input.value.trim();
    if (typed === "" || (site.length === 0 && placeRows.length === 0)) {
      close();
      return;
    }
    rows = [];
    const groups = rank([...site, ...placeRows], typed, place === null ? 10 : 5, place?.labels);
    const parts = groups.map((g) =>
      group(
        g.label,
        g.total > g.rows.length ? `${g.label} \u00b7 ${g.rows.length} of ${g.total}` : g.label,
        g.rows.map((r) =>
          option(r.href, [
            span("result-name", r.name),
            span("result-sub", r.sub),
            ...(r.value === "" ? [] : [span("result-val", r.value)]),
          ]),
        ),
      ),
    );
    const more = [
      ...(place?.find.p === undefined
        ? []
        : [
            option(
              findHref(place.find.p, typed),
              [span("result-name", `Search every payee in ${place.name} for \u201c${typed}\u201d`)],
              "result result--all",
            ),
          ]),
      option(
        `/places/?q=${encodeURIComponent(typed)}`,
        [span("result-name", `Search all places for \u201c${typed}\u201d`)],
        "result result--all",
      ),
    ];
    box.replaceChildren(...parts, group("More searches", null, more));
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
    setActive(-1);
    say(countWords(groups));
  };
  const setActive = (i: number) => {
    rows.forEach((r, n) => {
      r.classList.toggle("is-active", n === i);
      r.setAttribute("aria-selected", String(n === i));
    });
    active = i;
    const row = rows[i];
    if (row === undefined) input.removeAttribute("aria-activedescendant");
    else {
      input.setAttribute("aria-activedescendant", row.id);
      row.scrollIntoView({ block: "nearest" });
    }
  };
  // The indexes are the build's own files, written from validated data.
  const load = (url: string, use: (data: unknown) => void) =>
    fetch(url)
      .then((r) => r.json())
      .then((data) => {
        use(data);
        if (document.activeElement === input) render();
      })
      .catch(() => {
        // Without an index the form still submits to /places/.
      });
  input.addEventListener("focus", () => {
    if (asked) {
      render();
      return;
    }
    asked = true;
    void load(input.dataset.index ?? "", (data) => (site = (data as SiteEntry[]).map(fromSite)));
    if (placeUrl !== undefined)
      void load(placeUrl, (data) => {
        place = data as PlaceIndex;
        placeRows = fromPlace(place);
      });
  });
  input.addEventListener("input", render);
  input.addEventListener("keydown", (event) => {
    if (box.hidden && event.key !== "ArrowDown") {
      if (event.key === "Escape" && input.value !== "") input.value = "";
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (box.hidden) {
        render();
        return;
      }
      const step = event.key === "ArrowDown" ? 1 : -1;
      // Past either end the input itself is active again (-1), as in MN's dropdown.
      const next = active + step;
      setActive(next >= rows.length ? -1 : next < -1 ? rows.length - 1 : next);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      location.href = rows[active]?.href ?? "/places/";
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
      input.focus();
    }
  });
  document.addEventListener("click", (event) => {
    if (!(input.form ?? box).contains(event.target as Node)) close();
  });
  input.form?.addEventListener("focusout", (event) => {
    if (!(input.form as HTMLFormElement).contains(event.relatedTarget as Node | null)) close();
  });
}

// The place tab bar: the current tab is brought into view, and the edges fade while there is
// more to scroll to.
function initTabs(nav: HTMLElement): void {
  const list = nav.querySelector<HTMLElement>(".tabs-list");
  if (list === null) return;
  const current = list.querySelector<HTMLElement>("[aria-current]")?.closest("li");
  // The tab before the current one starts the visible row, so the current tab shows with its
  // neighbor and no tab is cut at the left edge. Measured on screen: offsetLeft counts from the
  // sticky bar, not from the list.
  if (current && list.scrollWidth > list.clientWidth) {
    const first = (current.previousElementSibling ?? current).getBoundingClientRect();
    const l = list.getBoundingClientRect();
    list.scrollLeft += first.left - l.left - parseFloat(getComputedStyle(list).paddingLeft);
  }
  const fades = () => {
    nav.classList.toggle("fade-l", list.scrollLeft > 2);
    nav.classList.toggle("fade-r", list.scrollLeft + list.clientWidth < list.scrollWidth - 2);
  };
  fades();
  list.addEventListener("scroll", fades, { passive: true });
  addEventListener("resize", fades, { passive: true });
}

// Popovers open natively. On wide screens we place them beside the button that opened them;
// on phones CSS shows them as a bottom sheet, which needs no placement.
const narrow = matchMedia("(max-width: 639px)");
let invoker: HTMLElement | null = null;

function placePopover(pop: HTMLElement): void {
  if (narrow.matches || invoker === null) {
    pop.classList.remove("is-anchored");
    return;
  }
  const r = invoker.getBoundingClientRect();
  pop.classList.add("is-anchored");
  const width = pop.offsetWidth;
  const height = pop.offsetHeight;
  const left = Math.min(Math.max(8, r.left), innerWidth - width - 8);
  const below = r.bottom + 8;
  const top = below + height > innerHeight - 8 ? Math.max(8, r.top - height - 8) : below;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function initPopovers(): void {
  document.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>("[popovertarget]");
    if (button !== null && !button.classList.contains("pop-close")) invoker = button;
  });
  document.addEventListener(
    "toggle",
    (event) => {
      const pop = event.target as HTMLElement;
      if (pop.hasAttribute("popover") && event.newState === "open") placePopover(pop);
    },
    true,
  );
  // A placed popover would drift from its button on scroll, so it closes instead.
  addEventListener(
    "scroll",
    () => {
      if (narrow.matches) return;
      for (const pop of document.querySelectorAll<HTMLElement>(".pop.is-anchored:popover-open"))
        pop.hidePopover();
    },
    { passive: true },
  );
}

function initDrawers(): void {
  document.addEventListener("click", (event) => {
    const target = event.target as Element;
    const link = target.closest<HTMLElement>("[data-drawer]");
    if (link !== null) {
      const dialog = document.getElementById(link.dataset.drawer ?? "");
      if (dialog instanceof HTMLDialogElement) {
        event.preventDefault();
        dialog.showModal();
      }
      return;
    }
    // A tap on the backdrop lands on the dialog itself, outside its sheet.
    if (target instanceof HTMLDialogElement && target.classList.contains("drawer")) target.close();
  });
}

function initToggles(): void {
  document.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>("[data-show]");
    const figure = button?.closest<HTMLElement>("[data-view]");
    if (button === null || button === undefined || figure === null || figure === undefined) return;
    const view = button.dataset.show ?? "chart";
    // Adjusted or actual dollars is one choice for the whole page: every chart follows it, so
    // no two charts on a page are in different dollars. The tapped toggle stays where it was on
    // screen even when charts above it change height.
    const before = button.getBoundingClientRect().top;
    // The hero's three views and every dollars toggle are one choice too: a control that has the
    // chosen view takes it, and one that lacks it (per person, on a dollars toggle) keeps its own.
    const synced = figure.classList.contains("dollars") || figure.classList.contains("views");
    const targets = synced
      ? [
          ...document.querySelectorAll<HTMLElement>(".dollars[data-view], .views[data-view]"),
        ].filter((t) => t === figure || t.querySelector(`[data-show="${view}"]`) !== null)
      : [figure];
    for (const target of targets) setView(target, view);
    const shift = button.getBoundingClientRect().top - before;
    if (Math.abs(shift) > 1) window.scrollBy(0, shift);
  });
}

function setView(figure: HTMLElement, view: string): void {
  figure.dataset.view = view;
  // Views can nest (a chart's chart/table toggle inside an inflation toggle): only this
  // toggle's own buttons change.
  for (const b of figure.querySelectorAll<HTMLButtonElement>("[data-show]")) {
    if (b.closest("[data-view]") === figure)
      b.setAttribute("aria-pressed", String(b.dataset.show === view));
  }
}

interface Reading {
  x: number;
  y: number | null;
  label: string;
  value: string;
}

function initChart(chart: HTMLElement): void {
  const readings = JSON.parse(chart.dataset.readings ?? "[]") as Reading[];
  const svg = chart.querySelector<SVGSVGElement>(".chart-svg");
  const cross = chart.querySelector<SVGLineElement>(".cross");
  const dot = chart.querySelector<SVGCircleElement>(".cross-dot");
  const readout = chart.querySelector<HTMLElement>(".readout");
  if (readings.length === 0 || svg === null || cross === null || dot === null || readout === null)
    return;
  const live = document.createElement("span");
  live.className = "sr";
  live.setAttribute("aria-live", "polite");
  chart.append(live);
  let index = readings.length - 1;

  const show = (i: number, announce: boolean) => {
    const r = readings[i];
    if (r === undefined) return;
    index = i;
    const x = `${r.x * 100}%`;
    cross.setAttribute("x1", x);
    cross.setAttribute("x2", x);
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", String(r.y ?? 0));
    chart.classList.toggle("has-gap", r.y === null);
    const value = document.createElement("strong");
    value.textContent = r.value;
    const label = document.createElement("span");
    label.textContent = r.label;
    readout.replaceChildren(value, label);
    chart.classList.add("is-reading");
    // The plot sits right of the value-label gutter, so place the readout over the plot's own x.
    const width = chart.clientWidth;
    const plot = svg.getBoundingClientRect();
    const at = plot.left - chart.getBoundingClientRect().left + r.x * plot.width;
    const half = readout.offsetWidth / 2;
    readout.style.left = `${Math.round(Math.min(Math.max(at, half), width - half))}px`;
    if (announce) live.textContent = `${r.label}: ${r.value}`;
  };
  const hide = () => chart.classList.remove("is-reading");

  chart.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const fx = (event.clientX - box.left) / box.width;
    let nearest = 0;
    readings.forEach((r, i) => {
      if (Math.abs(r.x - fx) < Math.abs((readings[nearest]?.x ?? 0) - fx)) nearest = i;
    });
    show(nearest, false);
  });
  chart.addEventListener("pointerleave", hide);
  chart.addEventListener("blur", hide);
  chart.addEventListener("keydown", (event) => {
    const keys: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: readings.length - 1,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    show(Math.min(Math.max(next, 0), readings.length - 1), true);
  });
}

// A search field with data-filter="<list id>" hides the list's rows that don't match. Without
// JavaScript the form still submits and the full list shows. "?q=" fills the field; a search that
// matches exactly one place goes straight to it.
function initFilter(input: HTMLInputElement): void {
  // One list, or several by id ("places places-cities"); the first names the status and empty ids.
  const lists = (input.dataset.filter ?? "")
    .split(/\s+/)
    .map((id) => document.getElementById(id))
    .filter((l): l is HTMLElement => l !== null);
  const list = lists[0];
  if (list === undefined) return;
  const rows = lists.flatMap((l) => [...l.querySelectorAll<HTMLElement>("li, tr")]);
  const empty = document.getElementById(`${list.id}-empty`);
  const status = document.getElementById(`${list.id}-status`);
  const visible = () => rows.filter((row) => !row.hidden);
  const apply = () => {
    const words = input.value.trim().toLowerCase();
    for (const row of rows)
      row.hidden = words !== "" && !(row.textContent ?? "").toLowerCase().includes(words);
    const shown = visible().length;
    if (empty !== null) empty.hidden = shown > 0;
    if (status !== null)
      status.textContent = words === "" ? "" : `${shown} place${shown === 1 ? "" : "s"} found`;
  };
  // The one place meant: the only row left, or the row whose name is exactly what was typed
  // ("Minnesota" also matches "Minneapolis, Minnesota").
  const only = () => {
    const rows = visible();
    const words = input.value.trim().toLowerCase();
    const exact = rows.find(
      (row) =>
        row.querySelector(".link-label, .rank-name, th")?.textContent?.trim().toLowerCase() ===
        words,
    );
    const row = exact ?? (rows.length === 1 ? rows[0] : undefined);
    return row?.querySelector("a") ?? null;
  };
  const query = new URLSearchParams(location.search).get("q");
  if (query !== null && input.value === "") input.value = query;
  apply();
  if (query !== null && query.trim() !== "") {
    const match = only();
    if (match !== null) location.replace(match.href);
  }
  input.addEventListener("input", apply);
  input.form?.addEventListener("submit", (event) => {
    const match = only();
    if (match === null) return;
    event.preventDefault();
    location.href = match.href;
  });
}

// A ranked list (components/rank-list.ts) comes highest first; its toggle re-sorts it A to Z and
// back by moving the rows, so the order read aloud is the order shown.
function initRank(root: HTMLElement): void {
  const list = root.querySelector<HTMLElement>(".rank-list");
  const buttons = [...root.querySelectorAll<HTMLButtonElement>(".rank-sort button")];
  if (list === null) return;
  for (const b of buttons)
    b.addEventListener("click", () => {
      const by = b.dataset.sort === "name" ? "name" : "rank";
      for (const o of buttons) o.setAttribute("aria-pressed", String(o === b));
      const rows = [...list.children] as HTMLElement[];
      const of = (r: HTMLElement): string => r.dataset[by] ?? "";
      rows.sort((x, y) =>
        by === "rank" ? Number(of(x)) - Number(of(y)) : of(x) < of(y) ? -1 : of(x) > of(y) ? 1 : 0,
      );
      list.append(...rows);
    });
}

// The US maps (components/map.ts). A state drawn earlier has half its outline painted over by
// its neighbors, so the hovered or focused state is copied onto a layer drawn last: its whole
// outline shows. The layer has a group for picked states (the compare map) under the one for the
// state in hand. A small tooltip in the site's style names the state and its value.
const SVG_NS = "http://www.w3.org/2000/svg";
const lifts = new WeakMap<SVGSVGElement, (state: Element | null, focus?: boolean) => void>();

function initMap(svg: SVGSVGElement): void {
  const frame = svg.parentElement;
  if (frame === null) return;
  const top = document.createElementNS(SVG_NS, "g");
  top.setAttribute("class", "map-top");
  top.setAttribute("aria-hidden", "true");
  const picked = document.createElementNS(SVG_NS, "g");
  picked.setAttribute("class", "map-top-picked");
  const hot = document.createElementNS(SVG_NS, "g");
  top.append(picked, hot);
  svg.append(top);
  const tip = document.createElement("div");
  tip.className = "map-tip";
  tip.hidden = true;
  frame.append(tip);
  const lift = (state: Element | null, focus = false) => {
    hot.replaceChildren();
    tip.hidden = state === null;
    if (state === null) return;
    for (const shape of state.querySelectorAll(".map-shape, .map-chip")) {
      const copy = shape.cloneNode() as SVGElement;
      copy.classList.add(focus ? "map-ring" : "map-hl");
      hot.append(copy);
    }
    const [abbr, rest = ""] = (state.getAttribute("aria-label") ?? "").split(/, (.*)/s);
    const [name = abbr ?? "", value = ""] = rest.split(/: (.*)/s);
    const b = document.createElement("b");
    b.textContent = name;
    tip.replaceChildren(b, value === "" ? "" : ` ${value}`);
    const box = (state.querySelector(".map-shape") ?? state).getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    tip.style.left = `${Math.min(Math.max(box.left + box.width / 2 - f.left, 60), f.width - 60)}px`;
    // Above the state, or below it near the top edge, where a card would clip it.
    const below = box.top - f.top < 40;
    tip.classList.toggle("is-below", below);
    tip.style.top = `${(below ? box.bottom : box.top) - f.top}px`;
  };
  lifts.set(svg, lift);
  let focused: Element | null = null;
  svg.addEventListener("pointerover", (e) => lift((e.target as Element).closest(".map-state")));
  svg.addEventListener("pointerleave", () => lift(focused, true));
  svg.addEventListener("focusin", (e) => {
    focused = (e.target as Element).closest(".map-state");
    lift(focused, true);
  });
  svg.addEventListener("focusout", () => {
    focused = null;
    lift(null);
  });
}

/** Lifts a state onto its map's top layer, as hovering it does (the federal list's rows). */
function liftState(state: Element, on: boolean): void {
  const svg = state.closest<SVGSVGElement>(".map-svg");
  if (svg !== null) lifts.get(svg)?.(on ? state : null);
}

// A map and a list of the same places light up together: hovering or focusing a state marks its
// row, and the other way round.
function initPairs(): void {
  const mark = (event: Event, on: boolean) => {
    const fips = (event.target as Element).closest?.<HTMLElement>("[data-fips]")?.dataset.fips;
    if (fips === undefined) return;
    for (const el of document.querySelectorAll(`[data-fips="${fips}"]`)) {
      el.classList.toggle("is-hot", on);
      if (el.matches(".map-state") && !el.contains(event.target as Node)) liftState(el, on);
    }
  };
  for (const [type, on] of [
    ["pointerover", true],
    ["focusin", true],
    ["pointerout", false],
    ["focusout", false],
  ] as const)
    document.addEventListener(type, (event) => mark(event, on));
}

// The household calculator (redesign §5.4): each row's per-resident amount times the people in
// the household, whole dollars at display. The rows' exact figures on tap stay the per-resident
// receipts; only the visible text changes.
const dollars = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;

function initCalc(form: HTMLFormElement): void {
  const input = form.querySelector<HTMLInputElement>("input[type=number]");
  const out = form.querySelector("output");
  const card = form.closest(".card");
  const each = Number(form.dataset.perPerson);
  if (input === null || out === null || card === null || !Number.isFinite(each)) return;
  const apply = () => {
    const n = Math.min(20, Math.max(1, Math.round(Number(input.value) || 1)));
    out.textContent = dollars(each * n);
    for (const cell of card.querySelectorAll<HTMLElement>("[data-per-person]")) {
      if (cell === form) continue;
      const per = Number(cell.dataset.perPerson);
      const shown = cell.querySelector<HTMLElement>('[aria-hidden="true"]');
      const spoken = cell.querySelector<HTMLElement>(".fig .sr");
      if (shown === null || !Number.isFinite(per)) continue;
      shown.textContent = dollars(per * n);
      if (spoken !== null)
        spoken.textContent =
          n === 1 ? `${dollars(per)} per resident` : `${dollars(per * n)} for ${n} people`;
    }
  };
  form.addEventListener("input", apply);
  form.addEventListener("submit", (event) => event.preventDefault());
}

// Links to sections of a place's old single page (/mn/#debt) go to the tab that has them now.
const OLD_ANCHORS: Record<string, string> = {
  categories: "spending",
  trend: "spending",
  debt: "debt",
  "federal-money": "federal-money",
  about: "sources",
  "who-runs-what": "spending",
};

function oldAnchor(): void {
  const key = location.hash.slice(1);
  const tab = OLD_ANCHORS[key];
  const overview = document.querySelector('.tabs li:first-child a[aria-current="page"]');
  if (tab === undefined || overview === null || document.getElementById(key) !== null) return;
  const link = document.querySelector<HTMLAnchorElement>(`.tabs a[href$="/${tab}/"]`);
  if (link !== null) location.replace(key === "who-runs-what" ? `${link.href}#${key}` : link.href);
}

// A link to a folded section (a Sources year, #fy2021) opens it.
function openTarget(): void {
  const target = location.hash.length > 1 ? document.getElementById(location.hash.slice(1)) : null;
  const fold = target?.closest("details");
  if (target && fold && !fold.open) {
    fold.open = true;
    target.scrollIntoView();
  }
}

// The transparency picker colors the map by stylesheet; here each state's name, read by the
// tooltip and screen readers, takes its answer to the picked criterion from the matrix.
function initPicker(select: HTMLSelectElement): void {
  const states = [...document.querySelectorAll(".trx .map-state")];
  const apply = () => {
    const head = document.querySelector(`.trx-table th[data-c="${select.value}"]`);
    const col = head === null ? -1 : [...(head.parentElement?.children ?? [])].indexOf(head);
    const words = new Map<string, string>();
    for (const row of document.querySelectorAll<HTMLTableRowElement>(".trx-table tbody tr")) {
      const cell = row.cells[col];
      words.set(
        row.cells[0]?.textContent ?? "",
        (cell?.querySelector(".sr") ?? cell)?.textContent ?? "",
      );
    }
    for (const a of states) {
      const who = (a.getAttribute("aria-label") ?? "").split(": ")[0] ?? "";
      a.setAttribute("aria-label", `${who}: ${words.get(who.split(", ")[1] ?? "") ?? ""}`);
    }
  };
  select.addEventListener("change", apply);
  apply();
}

// A page's contents rail marks the section being read (Methods).
function initToc(nav: Element): void {
  const links = new Map(
    [...nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')].map((a) => [a.hash.slice(1), a]),
  );
  const seen = new IntersectionObserver(
    (entries) => {
      const hit = entries.find((e) => e.isIntersecting);
      if (hit === undefined) return;
      for (const a of links.values())
        a.classList.toggle("is-current", a === links.get(hit.target.id));
    },
    { rootMargin: "0px 0px -70% 0px" },
  );
  for (const id of links.keys()) {
    const h = document.getElementById(id);
    if (h !== null) seen.observe(h);
  }
}

// A long sort table draws only its first order; another order is a list of row numbers, turned
// into rows the first time the reader picks it (components/sort-table.ts, LAZY_ROWS).
function initSortOrders(): void {
  document.addEventListener("change", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.matches(".st-sort input")) return;
    const n = /st-opt-(\d)/.exec(input.className)?.[1];
    const table = input.closest(".st");
    const body = table?.querySelector<HTMLElement>(`tbody.st-by-${n ?? ""}`);
    const order = body?.dataset.order;
    if (table == null || body == null || order === undefined || body.childElementCount > 0) return;
    const rows = [...table.querySelectorAll<HTMLTableRowElement>("tbody.st-by-0 > tr")];
    const cut = rows.filter((r) => !r.classList.contains("st-x")).length;
    order.split(",").forEach((k, i) => {
      const tr = rows[Number(k)]?.cloneNode(true);
      if (!(tr instanceof HTMLTableRowElement)) return;
      tr.classList.toggle("st-x", cut < rows.length && i >= cut);
      body.append(tr);
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  oldAnchor();
  initSortOrders();
  const toc = document.querySelector(".ref-toc");
  if (toc !== null) initToc(toc);
  const pick = document.getElementById("trx-pick");
  if (pick instanceof HTMLSelectElement) initPicker(pick);
  openTarget();
  addEventListener("hashchange", openTarget);
  for (const form of document.querySelectorAll<HTMLFormElement>("form.calc")) initCalc(form);
  for (const form of document.querySelectorAll<HTMLFormElement>("form[data-feedback]"))
    initFeedback(form);
  initTheme();
  initShare();
  for (const input of document.querySelectorAll<HTMLInputElement>("input[role=combobox]"))
    initSearch(input);
  for (const nav of document.querySelectorAll<HTMLElement>("nav.tabs")) initTabs(nav);
  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-filter]"))
    initFilter(input);
  for (const svg of document.querySelectorAll<SVGSVGElement>(".map-svg")) initMap(svg);
  for (const rank of document.querySelectorAll<HTMLElement>(".rank")) initRank(rank);
  if (document.querySelector(".rank [data-fips]") !== null) initPairs();
  initPopovers();
  initDrawers();
  initToggles();
  for (const chart of document.querySelectorAll<HTMLElement>(".chart[data-readings]"))
    initChart(chart);
});
