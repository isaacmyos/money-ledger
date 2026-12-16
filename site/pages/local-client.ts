// Runs the table of every local government on /<st>/local/ (pages/local.ts, tableCard). The build
// bundles it to /local.js; only that page loads it. It reads the state's index.json (names, kinds,
// counties, links), then one file per year (y2022.json, …) as the reader picks a year. Without it
// the page shows the largest governments of the lead year.
import { count, money } from "../ui/format.ts";
import { unpackNames } from "./local-names.ts";

interface Index {
  years: number[];
  complete: number[];
  lead: number;
  names: string;
  words: string[];
  types: string;
  counties: string;
  county: number[];
  links: [number, string][];
}
/** pages/local.ts, LocalYearFile. */
interface YearFile {
  i: number[];
  p: number[];
  x: number[];
  r: number[];
  d: number[];
  e: number[];
}
interface Shown {
  i: number;
  name: string;
  people: number;
  vals: [number | null, number | null, number | null, number | null];
}

const STEP = 100;
const KIND: Record<string, string> = {
  c: "County",
  m: "City or town",
  t: "Township",
  s: "Special district",
  d: "School district",
};
const LETTER: Record<string, string> = {
  county: "c",
  municipality: "m",
  township: "t",
  special_district: "s",
  school_district: "d",
};

const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch,
  );
const $ = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/\bsaint\b/g, "st")
    .replace(/[^a-z0-9 ]+/g, " ");

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.json()) as T;
}

function init(): void {
  const app = $("lg-app");
  const table = $<HTMLTableElement>("lg-table");
  const body = table?.tBodies[0];
  const input = $<HTMLInputElement>("lg-q");
  const yearSel = $<HTMLSelectElement>("lg-year");
  const typeSel = $<HTMLSelectElement>("lg-type");
  const status = $("lg-status");
  const empty = $("lg-empty");
  const more = $<HTMLButtonElement>("lg-more");
  if (app === null || body === undefined || input === null || yearSel === null || typeSel === null)
    return;
  const base = app.dataset["base"] ?? "";
  const perButtons = [...document.querySelectorAll<HTMLButtonElement>(".lg-per [data-show]")];

  let index: Index | null = null;
  let names: string[] = [];
  let counties: string[] = [];
  let links = new Map<number, string>();
  const years = new Map<number, YearFile>();
  let per = false;
  let sortCol = 2;
  let limit = STEP;
  const params = new URLSearchParams(location.search);
  input.value = params.get("q") ?? input.value;
  if (params.get("type") !== null) typeSel.value = params.get("type") ?? "";
  if (params.get("per") === "1") per = true;

  const heads = (): void => {
    const label = per
      ? [
          "Government",
          "Residents or students",
          "Spending per resident",
          "Revenue per resident",
          "Debt per resident",
          "Employees per 1,000 residents",
        ]
      : ["Government", "Residents or students", "Spending", "Revenue", "Debt", "Employees"];
    label.forEach((text, i) => {
      const th = $(`lg-h${i}`);
      if (th !== null) th.textContent = text;
    });
    for (const b of perButtons)
      b.setAttribute("aria-pressed", String((b.dataset["show"] === "per") === per));
  };

  const render = (): void => {
    if (index === null) return;
    const y = Number(yearSel.value);
    const file = years.get(y);
    if (file === undefined) return;
    const words = norm(input.value).split(/\s+/).filter(Boolean);
    const kind = LETTER[typeSel.value] ?? "";
    const list: Shown[] = [];
    file.i.forEach((i, j) => {
      if (kind !== "" && index!.types[i] !== kind) return;
      const name = names[i] ?? "";
      if (words.length > 0) {
        const hay = norm(`${name} ${counties[i] ?? ""}`);
        if (!words.every((w) => hay.includes(w))) return;
      }
      const people = file.p[j] ?? 0;
      const emp = file.e[j] ?? -1;
      const amounts = [file.x[j] ?? 0, file.r[j] ?? 0, file.d[j] ?? 0].map((v) => v * 1000);
      const vals: Shown["vals"] = per
        ? ([
            ...amounts.map((v) => (people > 0 ? v / people : null)),
            emp < 0 || people <= 0 ? null : (emp * 1000) / people,
          ] as Shown["vals"])
        : [amounts[0]!, amounts[1]!, amounts[2]!, emp < 0 ? null : emp];
      list.push({ i, name, people, vals });
    });
    const key = (x: Shown): number | null =>
      sortCol === 1 ? (x.people > 0 ? x.people : null) : sortCol >= 2 ? x.vals[sortCol - 2]! : null;
    list.sort((a, b) => {
      if (sortCol === 0) return a.name < b.name ? -1 : a.name > b.name ? 1 : a.i - b.i;
      const ka = key(a);
      const kb = key(b);
      if (ka === null && kb === null) return a.i - b.i;
      if (ka === null) return 1;
      if (kb === null) return -1;
      return kb - ka || a.i - b.i;
    });
    const fmt = (v: number | null, col: number): string => {
      if (v === null) return "–";
      if (col === 3) return per ? v.toFixed(1) : count(v);
      return per ? money(Math.round(v), { style: "exact" }) : money(v);
    };
    body.innerHTML = list
      .slice(0, limit)
      .map((x) => {
        const href = links.get(x.i);
        const nm =
          href === undefined
            ? `<span class="pe-nm">${esc(x.name)}</span>`
            : `<a class="pe-nm" href="${esc(href)}">${esc(x.name)}</a>`;
        const t = index!.types[x.i] ?? "";
        const county = counties[x.i] ?? "";
        const sub = `${KIND[t] ?? ""}${county === "" || t === "c" ? "" : `, ${county} County`}`;
        return `<tr><th scope="row">${nm}<span class="st-sub">${esc(sub)}</span></th><td>${x.people > 0 ? esc(count(x.people)) : "–"}</td>${x.vals.map((v, c) => `<td>${esc(fmt(v, c))}</td>`).join("")}</tr>`;
      })
      .join("");
    if (empty !== null) empty.hidden = list.length > 0;
    if (more !== null) {
      more.hidden = list.length <= limit;
      more.textContent = `Show ${Math.min(STEP, list.length - limit).toLocaleString("en-US")} more`;
    }
    if (status !== null) {
      const n = list.length.toLocaleString("en-US");
      const shown = Math.min(limit, list.length).toLocaleString("en-US");
      const of = list.length > limit ? `the first ${shown} of ` : "";
      const sample = index.complete.includes(y)
        ? ""
        : ` Census's ${y} file lists a sample of local governments, not every one.`;
      status.textContent = `Showing ${of}${n} local government${list.length === 1 ? "" : "s"} in ${y}${words.length > 0 ? ` matching “${input.value.trim()}”` : ""}.${sample}`;
    }
    const p = new URLSearchParams();
    if (input.value.trim() !== "") p.set("q", input.value.trim());
    if (typeSel.value !== "") p.set("type", typeSel.value);
    if (y !== index.lead) p.set("year", String(y));
    if (per) p.set("per", "1");
    const qs = p.toString();
    history.replaceState(null, "", qs === "" ? location.pathname : `${location.pathname}?${qs}`);
  };

  const loadYear = async (y: number): Promise<void> => {
    if (years.has(y)) return;
    const file = await json<YearFile>(`${base}y${y}.json`);
    // Unit indices come as gaps from the one before.
    let at = 0;
    file.i = file.i.map((gap) => (at += gap));
    years.set(y, file);
  };

  const start = async (): Promise<void> => {
    try {
      index = await json<Index>(`${base}index.json`);
      names = unpackNames(index.names, index.words);
      const list = index.counties.split("\n");
      counties = index.county.map((k) => list[k] ?? "");
      links = new Map(index.links);
      const y = Number(params.get("year"));
      if (index.years.includes(y)) yearSel.value = String(y);
      await loadYear(Number(yearSel.value));
      heads();
      render();
    } catch {
      if (status !== null)
        status.textContent =
          "The full list couldn't load here. The largest local governments are shown.";
    }
  };

  for (const b of document.querySelectorAll<HTMLButtonElement>("#lg-app .pe-sort button"))
    b.addEventListener("click", () => {
      for (const o of document.querySelectorAll("#lg-app .pe-sort button"))
        o.setAttribute("aria-pressed", String(o === b));
      sortCol = Number(b.dataset["col"] ?? 2);
      render();
    });
  for (const b of perButtons)
    b.addEventListener("click", () => {
      per = b.dataset["show"] === "per";
      heads();
      render();
    });
  let timer = 0;
  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      limit = STEP;
      render();
    }, 120);
  });
  input.form?.addEventListener("submit", (e) => {
    e.preventDefault();
    limit = STEP;
    render();
  });
  typeSel.addEventListener("change", () => {
    limit = STEP;
    render();
  });
  yearSel.addEventListener("change", () => {
    limit = STEP;
    void loadYear(Number(yearSel.value)).then(render);
  });
  more?.addEventListener("click", () => {
    limit += STEP;
    render();
  });
  void start();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();

export {};
