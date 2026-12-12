// The site's only script: theme choice, popover placement, drawers, the chart/table toggle,
// the chart readout and filtering a list of places as the reader types. Everything it enhances already works or reads correctly without it.
// Loaded in <head> without defer so the saved theme applies before first paint (no flash);
// the rest waits for the DOM. No imports, so the build can ship it as one small file.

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
  if (theme === "auto") delete root.dataset["theme"];
  else root.dataset["theme"] = theme;
}

applyTheme(savedTheme());
root.classList.add("js");

function initTheme(): void {
  const current = savedTheme();
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="theme"]')) {
    input.checked = input.value === current;
    input.addEventListener("change", () => {
      const theme = input.value as Theme;
      applyTheme(theme);
      try {
        if (theme === "auto") localStorage.removeItem(THEME_KEY);
        else localStorage.setItem(THEME_KEY, theme);
      } catch {
        // Private browsing can refuse storage; the choice still applies to this page.
      }
    });
  }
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
      if (pop.hasAttribute("popover") && (event as ToggleEvent).newState === "open")
        placePopover(pop);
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
      const dialog = document.getElementById(link.dataset["drawer"] ?? "");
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
    const view = button.dataset["show"] ?? "chart";
    // Adjusted or actual dollars is one choice for the whole page: every chart follows it, so
    // no two charts on a page are in different dollars. The tapped toggle stays where it was on
    // screen even when charts above it change height.
    const before = button.getBoundingClientRect().top;
    const targets = figure.classList.contains("dollars")
      ? [...document.querySelectorAll<HTMLElement>(".dollars[data-view]")]
      : [figure];
    for (const target of targets) setView(target, view);
    const shift = button.getBoundingClientRect().top - before;
    if (Math.abs(shift) > 1) window.scrollBy(0, shift);
  });
}

function setView(figure: HTMLElement, view: string): void {
  figure.dataset["view"] = view;
  // Views can nest (a chart's chart/table toggle inside an inflation toggle): only this
  // toggle's own buttons change.
  for (const b of figure.querySelectorAll<HTMLButtonElement>("[data-show]")) {
    if (b.closest("[data-view]") === figure)
      b.setAttribute("aria-pressed", String(b.dataset["show"] === view));
  }
}

interface Reading {
  x: number;
  y: number | null;
  label: string;
  value: string;
}

function initChart(chart: HTMLElement): void {
  const readings = JSON.parse(chart.dataset["readings"] ?? "[]") as Reading[];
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
  const list = document.getElementById(input.dataset["filter"] ?? "");
  if (list === null) return;
  const rows = [...list.querySelectorAll<HTMLElement>("li")];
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
      (row) => row.querySelector(".link-label")?.textContent?.trim().toLowerCase() === words,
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

document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-filter]"))
    initFilter(input);
  initPopovers();
  initDrawers();
  initToggles();
  for (const chart of document.querySelectorAll<HTMLElement>(".chart[data-readings]"))
    initChart(chart);
});
