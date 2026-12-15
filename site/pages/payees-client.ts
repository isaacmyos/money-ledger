// Runs the table of every payee on /<place>/agencies/payees/ (pages/payees.ts, tablePage). The
// build bundles it to /payees.js; only that page loads it. It reads the place's index.json, then
// the payees in chunks (p0.json, p1.json, …), largest first, and an agency's file when the reader
// filters by agency. Without it the page shows the largest payees of the latest year, and the
// find form still submits.
//
// Privacy: the files hold organizations only; people are the one line under the table.
import { money, wholeChange } from "../ui/format.ts";

interface Index {
  years: number[];
  labels: string[];
  lead: number;
  chunks: number;
  count: number;
  lines: number[][];
  agencyYears: number[];
  agencies: [string, string][];
  pages: [number, string][];
}
type Row = [string, "o" | "g", number[]];
/** A chunk of the table, by column (pages/payees.ts, PayeeChunk). */
interface Chunk {
  n: string;
  k: string;
  a: number[][];
}
interface AgencyFile {
  r: number[][];
  l: (number[] | null)[];
}
interface Shown {
  i: number;
  name: string;
  amount: number;
  prev: number | null;
  total: number;
}

const STEP = 100;
const LINES = [
  [
    "Payments to individuals (names not shown)",
    "Every payment to a person, and every payee whose name was withheld, counted together",
  ],
  ["Paid in bulk, not itemized", "Lines the source records without a payee"],
  [
    "Names not confirmed as organizations",
    "Held back: nothing in the name or the source shows they are organizations",
  ],
  ["Every other payee", "Smaller payees, those the source doesn't list by payee, and rounding"],
] as const;

const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch,
  );
const $ = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

async function json<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.json()) as T;
}

function init(): void {
  const app = $("pe-app");
  const table = $<HTMLTableElement>("pe-table");
  const body = table?.tBodies[0];
  const input = $<HTMLInputElement>("pe-q");
  const yearSel = $<HTMLSelectElement>("pe-year");
  const agencySel = $<HTMLSelectElement>("pe-agency");
  const status = $("pe-status");
  const empty = $("pe-empty");
  const more = $<HTMLButtonElement>("pe-more");
  const lines = $("pe-lines");
  const head = $("pe-h1");
  if (app === null || body === undefined || input === null || yearSel === null) return;
  const base = app.dataset["base"] ?? "";
  const pages = app.dataset["pages"] ?? "";

  let index: Index | null = null;
  let slugs = new Map<number, string>();
  const rows: Row[] = [];
  let loaded = false;
  const agencyFiles = new Map<string, AgencyFile>();
  let sortCol = 1;
  let limit = STEP;
  const params = new URLSearchParams(location.search);
  input.value = params.get("q") ?? input.value;
  let agency = params.get("agency") ?? "";

  const yearIndex = (): number => {
    const i = index?.years.indexOf(Number(yearSel.value)) ?? -1;
    return i < 0 ? (index?.lead ?? 0) : i;
  };

  const linesHtml = (vals: readonly number[]): string =>
    `<ul class="rows rows--totals">${LINES.map(([label, small], k) => ({
      label,
      small,
      v: vals[k] ?? 0,
    }))
      .filter((x, k) => k === 0 || x.v !== 0)
      .map(
        (x) =>
          `<li class="row row--none"><span class="row-name">${esc(x.label)}<small>${esc(x.small)}</small></span><span class="row-val"><span class="fig fig--small">${esc(money(x.v))}</span></span></li>`,
      )
      .join("")}</ul>`;

  const render = (): void => {
    if (index === null) return;
    const idx = index;
    const y = yearIndex();
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const af = agency === "" ? undefined : agencyFiles.get(agency);
    let list: Shown[] = [];
    let label = `Paid, ${idx.labels[y] ?? ""}`;
    let lineVals: number[] = (idx.lines[y] ?? []).slice(1);
    if (af !== undefined) {
      const ay = idx.agencyYears.indexOf(idx.years[y] ?? 0);
      const prevAy = ay > 0 && idx.agencyYears[ay - 1] === (idx.years[y] ?? 0) - 1 ? ay - 1 : -1;
      for (const r of af.r) {
        const i = r[0]!;
        const amount = r[1 + ay] ?? 0;
        const row = rows[i];
        if (row === undefined || (amount === 0 && words.length === 0)) continue;
        list.push({
          i,
          name: row[0],
          amount,
          prev: prevAy < 0 ? null : (r[1 + prevAy] ?? 0),
          total: row[2].reduce((s, x) => s + x, 0),
        });
      }
      const name = idx.agencies.find((a) => a[0] === agency)?.[1] ?? "";
      label = `Paid by ${name}, ${idx.labels[y] ?? ""}`;
      lineVals = (af.l[ay] ?? []).slice(1);
    } else
      rows.forEach((row, i) => {
        const amount = row[2][y] ?? 0;
        if (amount === 0 && words.length === 0) return;
        list.push({
          i,
          name: row[0],
          amount,
          prev: y > 0 ? (row[2][y - 1] ?? 0) : null,
          total: row[2].reduce((s, x) => s + x, 0),
        });
      });
    if (words.length > 0) {
      list = list.filter((x) => {
        const n = x.name.toLowerCase();
        return words.every((w) => n.includes(w));
      });
    }
    const change = (x: Shown): number =>
      x.prev === null || x.prev <= 0 ? -Infinity : x.amount / x.prev - 1;
    const key = [null, (x: Shown) => x.amount, change, (x: Shown) => x.total][sortCol];
    list.sort((a, b) =>
      key === null || key === undefined
        ? a.name < b.name
          ? -1
          : a.name > b.name
            ? 1
            : 0
        : key(b) - key(a) || a.i - b.i,
    );
    body.innerHTML = list
      .slice(0, limit)
      .map((x) => {
        const row = rows[x.i]!;
        const s = slugs.get(x.i);
        const nm =
          s === undefined
            ? `<span class="pe-nm">${esc(x.name)}</span>`
            : `<a class="pe-nm" href="${esc(`${pages}${s}/`)}">${esc(x.name)}</a>`;
        const ch = x.prev === null || x.prev <= 0 ? "–" : wholeChange(x.amount / x.prev - 1);
        return `<tr><th scope="row">${nm}<span class="st-sub">${row[1] === "g" ? "Government" : "Organization"}</span></th><td>${esc(money(x.amount))}</td><td>${esc(ch)}</td><td>${esc(money(x.total))}</td></tr>`;
      })
      .join("");
    if (head !== null) head.textContent = label;
    if (empty !== null) empty.hidden = list.length > 0;
    if (more !== null) {
      more.hidden = list.length <= limit;
      more.textContent = `Show ${Math.min(STEP, list.length - limit).toLocaleString("en-US")} more`;
    }
    if (status !== null) {
      const n = list.length.toLocaleString("en-US");
      const shown = Math.min(limit, list.length).toLocaleString("en-US");
      const of = list.length > limit ? `the first ${shown} of ` : "";
      status.textContent = loaded
        ? `Showing ${of}${n} payee${list.length === 1 ? "" : "s"}${words.length > 0 ? ` matching “${input.value.trim()}”` : ""}.`
        : `Loading every payee: ${rows.length.toLocaleString("en-US")} of ${idx.count.toLocaleString("en-US")} so far.`;
    }
    if (lines !== null) lines.innerHTML = linesHtml(lineVals);
    const p = new URLSearchParams();
    if (input.value.trim() !== "") p.set("q", input.value.trim());
    if (y !== idx.lead) p.set("year", String(idx.years[y]));
    if (agency !== "") p.set("agency", agency);
    const qs = p.toString();
    history.replaceState(null, "", qs === "" ? location.pathname : `${location.pathname}?${qs}`);
  };

  /** Years with agency × payee are the only ones an agency filter can show. */
  const syncYears = (): void => {
    if (index === null) return;
    const allowed = agency === "" ? null : new Set(index.agencyYears.map(String));
    for (const o of yearSel.options) o.disabled = allowed !== null && !allowed.has(o.value);
    if (allowed !== null && !allowed.has(yearSel.value))
      yearSel.value = String(index.agencyYears.at(-1) ?? yearSel.value);
  };

  const setAgency = async (id: string): Promise<void> => {
    agency = id;
    if (agencySel !== null) agencySel.value = id;
    if (id !== "" && !agencyFiles.has(id)) {
      try {
        agencyFiles.set(id, await json<AgencyFile>(`${base}a/${encodeURIComponent(id)}.json`));
      } catch {
        agency = "";
        if (agencySel !== null) agencySel.value = "";
      }
    }
    syncYears();
    limit = STEP;
    render();
  };

  const start = async (): Promise<void> => {
    try {
      index = await json<Index>(`${base}index.json`);
      slugs = new Map(index.pages);
      const y = params.get("year");
      if (y !== null && index.years.includes(Number(y))) yearSel.value = y;
      for (let k = 0; k < index.chunks; k++) {
        const c = await json<Chunk>(`${base}p${k}.json`);
        c.n.split("\n").forEach((name, j) => {
          rows.push([name, c.k[j] === "g" ? "g" : "o", c.a.map((ys) => ys[j] ?? 0)]);
        });
        if (k === 0) {
          if (agency !== "" && index.agencies.some((a) => a[0] === agency)) await setAgency(agency);
          else {
            agency = "";
            render();
          }
        }
      }
      loaded = true;
      render();
    } catch {
      if (status !== null)
        status.textContent =
          "The full list couldn't load here. The largest payees of the latest year are shown.";
    }
  };

  for (const b of document.querySelectorAll<HTMLButtonElement>(".pe-sort button"))
    b.addEventListener("click", () => {
      for (const o of document.querySelectorAll(".pe-sort button"))
        o.setAttribute("aria-pressed", String(o === b));
      sortCol = Number(b.dataset["col"] ?? 1);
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
  yearSel.addEventListener("change", () => {
    limit = STEP;
    render();
  });
  agencySel?.addEventListener("change", () => void setAgency(agencySel.value));
  more?.addEventListener("click", () => {
    limit += STEP;
    render();
  });
  void start();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();

export {};
