// A state's Local tab (data/local/<fips>.json, schema/local.ts), modeled on the Minnesota site's
// "Cities, counties & schools": every county, city and town, township, special district and school
// district Census lists in the state, in one table the reader can search, filter by type, sort and
// switch to per-resident figures (local-client.ts, reading one JSON file per year), and a page for
// each of the largest governments with its years, where its money comes from and goes, its
// employees and how it compares with governments of its size. Within LOCAL_BUDGET per state: the
// long tail is rows of the one table, never pages. The site's own cities (data/cities.json) link
// to their city pages instead of getting a second one.
//
// The page reuses the payee ledger's part sheet (class="pe": find, filters, sort, tables), so the
// two big tables of the site look and work alike.
import {
  E,
  F,
  functionsAt,
  LOCAL_TYPES,
  S,
  T,
  TYPE_WORDS,
  type LocalFile,
  type LocalType,
  type LocalUnit,
} from "../../schema/local.ts";
import type { Amount } from "../../schema/types.ts";
import { fiscalYearEnding } from "../../shared/census-years.ts";
import { slug } from "../../shared/names.ts";
import { MONTHS } from "../../shared/months.ts";
import {
  barRows,
  card,
  grid,
  kpis,
  note,
  pageHead,
  segButtons,
  stack,
  type BarRow,
} from "../ui/components/kit.ts";
import { count, money, percent, show, wholeChange } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { layerFile, layerFiles } from "./extras-data.ts";
import { revenueLabel, spendingLabel } from "./labels.ts";
import type { Context, SubPage } from "./place.ts";
import { chips, sourceChip } from "./receipts.ts";
import { packNames } from "./local-names.ts";
import { gapFor, whyPanel } from "./gap-tabs.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../shared/must.ts";
/** Governments with a page of their own, at most. */
export const LOCAL_PAGES = 40;
/** At least this many of each type get a page, when the type has them, before the rest by size. */
export const LOCAL_PAGES_PER_TYPE = 4;
/** Rows drawn in the tab itself, before the script loads the rest. */
export const STATIC_ROWS = 100;
/** The script that runs the table (local-client.ts, bundled by the build). */
export const LOCAL_JS_PATH = "/local.js";

export function localFile(data: SiteData, stateId: string): LocalFile | null {
  return layerFile(data, "local", stateId);
}

// ---------- Which governments get pages ----------

export interface LocalPlan {
  /** Unit index -> the address of its page: its own under the tab, or the site's city page. */
  links: ReadonlyMap<number, string>;
  /** Unit index -> its page's slug, for the units with a page under the tab. */
  pages: ReadonlyMap<number, string>;
  /** The year the tab leads with: the latest in which Census listed every government. */
  lead: number;
}

const plans = new WeakMap<LocalFile, LocalPlan>();

const rowOf = (u: LocalUnit, year: number) => u.f.find((r) => r[F.year] === year);
/** A year's totals: the file has them for every year it covers (schema/local.ts checks). */
const totalsIn = (f: LocalFile, year: number) =>
  must(
    f.totals.find((t) => t.year === year),
    `totals for ${year}`,
  );
const latestRow = (u: LocalUnit) => u.f.at(-1);
const spendingIn = (u: LocalUnit, year: number) => rowOf(u, year)?.[F.spending] ?? 0;
/** Size for ranking: spending in the lead year, else the latest year the unit has. */
const sizeOf = (u: LocalUnit, lead: number) =>
  rowOf(u, lead)?.[F.spending] ?? latestRow(u)?.[F.spending] ?? 0;

export function leadYear(f: LocalFile): number {
  return f.censusYears.at(-1) ?? lastOf(f.financeYears);
}

export function localPlan(data: SiteData, f: LocalFile): LocalPlan {
  const hit = plans.get(f);
  if (hit !== undefined) return hit;
  const lead = leadYear(f);
  const base = `/${stateSlug(data, f)}/local`;
  const cities = new Map(data.places.map((p) => [p.place.id, p.place.slug]));
  const links = new Map<number, string>();
  f.units.forEach((u, i) => {
    const city = u.placeId === undefined ? undefined : cities.get(u.placeId);
    if (city !== undefined) links.set(i, `/${city}/`);
  });
  const order = f.units
    .map((u, i) => ({ u, i, size: sizeOf(u, lead) }))
    .filter((x) => x.size > 0 && !links.has(x.i))
    .sort((a, b) => b.size - a.size || a.i - b.i);
  const chosen = new Set<number>();
  for (const type of LOCAL_TYPES)
    for (const x of order.filter((o) => o.u.type === type).slice(0, LOCAL_PAGES_PER_TYPE))
      chosen.add(x.i);
  for (const x of order) {
    if (chosen.size >= LOCAL_PAGES) break;
    chosen.add(x.i);
  }
  const used = new Set<string>();
  const pages = new Map<number, string>();
  for (const i of [...chosen].sort((a, b) => a - b)) {
    const b = slug(itemAt(f.units, i).name).slice(0, 70).replace(/-+$/, "") || "government";
    let s = b;
    for (let k = 2; used.has(s); k++) s = `${b}-${k}`;
    used.add(s);
    pages.set(i, s);
    links.set(i, `${base}/${s}/`);
  }
  const plan = { links, pages, lead };
  plans.set(f, plan);
  return plan;
}

function stateSlug(data: SiteData, f: LocalFile): string {
  return data.places.find((p) => p.place.id === f.stateId)?.place.slug ?? f.state.toLowerCase();
}

export const localHref = (c: Pick<Context, "file">) => `/${c.file.place.slug}/local/`;
const dataBase = (c: Pick<Context, "file">) => `/${c.file.place.slug}/local/data/`;

// ---------- Words ----------

const k = (thousands: number): Amount => ({ kind: "value", amount: thousands * 1000 });
const v = (n: number): Amount => ({ kind: "value", amount: n });
export const typeWord = (t: LocalType) => TYPE_WORDS[t].one.replace(/^./, (c) => c.toUpperCase());
const typeMany = (t: LocalType) => TYPE_WORDS[t].many.replace(/^./, (c) => c.toUpperCase());
const perWord = (t: LocalType) => (t === "school_district" ? "student" : "resident");

/** "the year ending December 31, 2021" for a unit's fiscal year in a Census survey year. */
function fiscalWords(u: LocalUnit, survey: number): string {
  if (u.fyEnd === null) return `Census's ${survey} survey`;
  const y = fiscalYearEnding(survey, u.fyEnd);
  return `the year ending ${MONTHS[u.fyEnd - 1]} ${y}`;
}

const surveyNote = (lead: number) =>
  `Census's ${lead} survey covers each government's fiscal year that ended between July 1, ${lead - 1}, and June 30, ${lead}: calendar ${lead - 1} for most counties, cities and townships, and the ${lead - 1}–${String(lead).slice(2)} school year for school districts.`;

/** Residents for general-purpose governments, students for school districts, else none. */
function people(u: LocalUnit, year: number): number | null {
  if (u.type === "school_district") {
    const s = u.s.find((r) => r[S.year] === year);
    return s === undefined || itemAt(s, S.enrollment) <= 0 ? null : itemAt(s, S.enrollment);
  }
  if (u.type === "special_district") return null;
  const r = rowOf(u, year);
  return r === undefined || itemAt(r, F.population) <= 0 ? null : itemAt(r, F.population);
}

const employeesIn = (u: LocalUnit, year: number): number | null => {
  const r = u.e.find((x) => x[E.year] === year);
  return r === undefined ? null : itemAt(r, E.fullTime) + itemAt(r, E.partTime);
};

// ---------- Peers ----------

/** Size bands, by residents (students for school districts). Special districts have none. */
const BANDS: Readonly<Record<LocalType, readonly number[]>> = {
  county: [250_000, 50_000, 20_000, 0],
  municipality: [50_000, 20_000, 5_000, 1_000, 0],
  township: [5_000, 1_000, 0],
  special_district: [],
  school_district: [10_000, 2_500, 1_000, 0],
};

function bandOf(t: LocalType, n: number): { lo: number; hi: number | null } | null {
  const bands = BANDS[t];
  const i = bands.findIndex((lo) => n >= lo);
  if (i < 0) return null;
  return { lo: itemAt(bands, i), hi: i === 0 ? null : itemAt(bands, i - 1) - 1 };
}

function bandWords(t: LocalType, b: { lo: number; hi: number | null }): string {
  const what = t === "school_district" ? "students" : "residents";
  if (b.hi === null) return `${count(b.lo)} ${what} or more`;
  if (b.lo === 0) return `under ${count(b.hi + 1)} ${what}`;
  return `${count(b.lo)} to ${count(b.hi)} ${what}`;
}

const median = (xs: readonly number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? itemAt(s, m) : (itemAt(s, m - 1) + itemAt(s, m)) / 2;
};

/** Spending per resident (or student) of a unit, in dollars. */
function perHead(u: LocalUnit, year: number): number | null {
  const n = people(u, year);
  const r = rowOf(u, year);
  return n === null || r === undefined ? null : (itemAt(r, F.spending) * 1000) / n;
}

export interface Peers {
  words: string;
  count: number;
  median: number;
}

/** Each type's [people, spending per head] in a year: worked out once per file and year. */
const peerTables = new WeakMap<LocalFile, Map<number, Map<LocalType, [number, number][]>>>();
function peerTable(f: LocalFile, year: number): Map<LocalType, [number, number][]> {
  const byYear = peerTables.get(f) ?? new Map<number, Map<LocalType, [number, number][]>>();
  peerTables.set(f, byYear);
  let t = byYear.get(year);
  if (t === undefined) {
    t = new Map();
    for (const x of f.units) {
      const m = people(x, year);
      const per = perHead(x, year);
      if (m === null || per === null || per <= 0) continue;
      const list = t.get(x.type) ?? [];
      list.push([m, per]);
      t.set(x.type, list);
    }
    byYear.set(year, t);
  }
  return t;
}

/** The median spending per resident of the same type and size band in the state, in a year. */
export function peersOf(f: LocalFile, u: LocalUnit, year: number): Peers | null {
  const n = people(u, year);
  if (n === null) return null;
  const band = bandOf(u.type, n);
  if (band === null) return null;
  const values = (peerTable(f, year).get(u.type) ?? [])
    .filter(([m]) => m >= band.lo && (band.hi === null || m <= band.hi))
    .map(([, per]) => per);
  const m = median(values);
  return m === null || values.length < 3
    ? null
    : { words: bandWords(u.type, band), count: values.length, median: m };
}

// ---------- Shared parts ----------

function crumbs(items: readonly { label: string; href?: string }[]): string {
  return `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol>${items
    .map((i) =>
      i.href === undefined
        ? `<li><span aria-current="page">${esc(i.label)}</span></li>`
        : `<li><a href="${esc(i.href)}">${esc(i.label)}</a></li>`,
    )
    .join("")}</ol></nav>`;
}

/** The chips for a year's sources: finance file, and ASPEP or F-33 where used. */
function sourceChips(c: Context, year: number, extra: readonly string[] = []): string {
  return chips(
    sourceChip(
      c.data,
      `cities-census-aslgf-units-${year}`,
      `Local government finances, ${year}`,
      [],
      "Each government's items, summed into the site's categories by data/mappings/census-general.json.",
      "finances",
    ),
    ...extra.map((id) =>
      sourceChip(
        c.data,
        id,
        id.includes("aspep") ? "Local government employees" : "School district finances",
        [],
        undefined,
        id.includes("aspep") ? "employees" : "schools",
      ),
    ),
  );
}

// ---------- The tab ----------

/** The tab of a state held back from the layer: why, and where its local figures are instead. */
export function localGapTab(c: Context): string {
  if (localFile(c.data, c.file.place.id) !== null || gapFor(c, "local") === undefined) return "";
  const slug = c.file.place.slug;
  const cities = c.data.places.some((p) => p.place.stateId === c.file.place.id);
  const items = [
    `<li>Every local government in ${esc(c.inName)} together, counted with the state government: <a href="/${esc(slug)}/state-and-local/">${esc(c.name)} state and local governments</a>.</li>`,
    cities
      ? `<li>The cities in ${esc(c.inName)} with a page of their own: <a href="/${esc(slug)}/cities/">Cities on this site</a>.</li>`
      : "",
  ].join("");
  return `${pageHead({
    title: `Local governments in ${c.name}`,
    sub: `Every county, city, township, special district and school district in ${esc(c.inName)}, from Census. They aren't on this site yet, and this page says why.`,
  })}${stack(whyPanel(c, "local"), card({ id: "instead", title: "What this site shows instead", body: `<ul class="notes">${items}</ul>` }))}`;
}

export function localTab(c: Context): string {
  const f = localFile(c.data, c.file.place.id);
  if (f === null) return "";
  const plan = localPlan(c.data, f);
  const lead = plan.lead;
  const t = totalsIn(f, lead);
  const listed = LOCAL_TYPES.reduce((a, type) => a + (t.byType[type]?.[T.units] ?? 0), 0);
  const statePop = c.file.place.population[String(lead)];
  const people = f.units.reduce((a, u) => a + (employeesIn(u, lead) ?? 0), 0);
  const empYear = f.employeeYears.includes(lead) ? lead : null;
  const tiles = kpis(`Local governments in ${c.name}, ${lead}`, [
    {
      display: show(v(listed), "count"),
      label: `Local governments, ${lead}`,
      exactLabel: `Local governments Census listed in ${c.name}, ${lead}`,
      accent: true,
    },
    {
      display: show(k(t.published.spending)),
      label: `Spent, ${lead}`,
      exactLabel: `Spending by ${c.name}'s local governments, ${lead}, counting money passed between them once`,
    },
    {
      display:
        statePop === undefined
          ? { kind: "not_reported" }
          : show(v(Math.round((t.published.spending * 1000) / statePop))),
      label: "Per resident",
      exactLabel: `Local government spending per ${c.name} resident, ${lead}`,
    },
    {
      display: empYear === null ? { kind: "not_reported" } : show(v(people), "count"),
      label: `Employees, March ${lead}`,
      exactLabel: `Full- and part-time employees of ${c.name}'s local governments, March ${lead}`,
    },
  ]);
  const types = LOCAL_TYPES.filter((type) => (t.byType[type]?.[T.units] ?? 0) > 0);
  const maxType = Math.max(...types.map((type) => itemAt(t.byType[type], T.spending)));
  const byType = card({
    id: "lg-types",
    title: "By kind of government",
    cap: `What each kind spent in ${lead}, its own totals. Counties and school districts pass some of it to other local governments, so the kinds add up to more than the total.`,
    body: barRows(
      types.map((type) => {
        const x = t.byType[type];
        return {
          name: esc(typeMany(type)),
          small: esc(
            `${count(itemAt(x, T.units))} ${x[T.units] === 1 ? TYPE_WORDS[type].one : TYPE_WORDS[type].many}`,
          ),
          display: show(k(itemAt(x, T.spending))),
          exactLabel: `${typeMany(type)} in ${c.name}, spending, ${lead}`,
          bar: maxType > 0 ? itemAt(x, T.spending) / maxType : null,
        } satisfies BarRow;
      }),
    ),
    foot: sourceChips(c, lead),
  });
  const largest = f.units
    .map((u, i) => ({ u, i, s: spendingIn(u, lead) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 10);
  const top = largest[0]?.s ?? 0;
  const largestCard = card({
    id: "lg-largest",
    title: "Largest",
    cap: `The ten local governments that spent the most in ${lead}.`,
    body: barRows(
      largest.map(({ u, i, s }) => ({
        name: esc(u.name),
        small: esc(
          `${typeWord(u.type)}${u.county === "" || u.type === "county" ? "" : `, ${u.county} County`}`,
        ),
        display: show(k(s)),
        exactLabel: `${u.name}, spending, ${lead}`,
        bar: top > 0 ? s / top : null,
        href: plan.links.get(i),
      })),
    ),
  });
  const body = `<div class="pe">${pageHead({
    title: `Local governments in ${c.name}`,
    sub: `Every county, city, township, special district and school district in ${esc(c.inName)}: ${esc(count(listed))} in ${lead}, when Census last counted them all. Together they spent ${esc(money(t.published.spending * 1000, { words: true }))}, counting money passed between them once. The ${esc(count(plan.pages.size))} largest have a page of their own.`,
  })}${stack(tiles, grid(2, byType, largestCard), tableCard(c, f, plan), reconcileCard(c, f), aboutNote(c, f))}</div><script src="${LOCAL_JS_PATH}" defer></script>`;
  return body;
}

function tableCard(c: Context, f: LocalFile, plan: LocalPlan): string {
  const lead = plan.lead;
  const sorted = f.units
    .map((u, i) => ({ u, i }))
    .filter((x) => rowOf(x.u, lead) !== undefined)
    .sort((a, b) => spendingIn(b.u, lead) - spendingIn(a.u, lead) || a.i - b.i);
  const rows = sorted
    .slice(0, STATIC_ROWS)
    .map(({ u, i }) => {
      const r = must(rowOf(u, lead), `${u.name}'s ${lead} row`);
      const href = plan.links.get(i);
      const name =
        href === undefined
          ? `<span class="pe-nm">${esc(u.name)}</span>`
          : `<a class="pe-nm" href="${esc(href)}">${esc(u.name)}</a>`;
      const n = people(u, lead);
      const emp = employeesIn(u, lead);
      const sub = `${typeWord(u.type)}${u.county === "" || u.type === "county" ? "" : `, ${u.county} County`}`;
      return `<tr><th scope="row">${name}<span class="st-sub">${esc(sub)}</span></th><td>${n === null ? "–" : esc(count(n))}</td><td>${esc(money(itemAt(r, F.spending) * 1000))}</td><td>${esc(money(itemAt(r, F.revenue) * 1000))}</td><td>${esc(money(itemAt(r, F.debt) * 1000))}</td><td>${emp === null ? "–" : esc(count(emp))}</td></tr>`;
    })
    .join("");
  const yearOptions = [...f.financeYears]
    .reverse()
    .map(
      (y) =>
        `<option value="${y}"${y === lead ? " selected" : ""}>${y}${f.censusYears.includes(y) ? " (every government)" : " (a sample)"}</option>`,
    )
    .join("");
  const typeOptions = LOCAL_TYPES.filter((type) => f.units.some((u) => u.type === type))
    .map((type) => `<option value="${type}">${esc(typeMany(type))}</option>`)
    .join("");
  const form = `<form class="find" role="search" action="${esc(localHref(c))}" method="get">
<label class="find-label" for="lg-q">Find a local government</label>
<div class="find-row"><input class="find-input" id="lg-q" name="q" type="search" placeholder="County, city, township, school district…" autocomplete="off" enterkeyhint="search"><button class="find-go" type="submit">Go</button></div>
<div class="pe-filters js-only">
<label class="pe-filter"><span>Kind</span><select id="lg-type" name="type"><option value="">Every kind</option>${typeOptions}</select></label>
<label class="pe-filter"><span>Year</span><select id="lg-year" name="year">${yearOptions}</select></label>
</div>
</form>`;
  const per = segButtons(
    "Show",
    [
      { value: "total", label: "Totals", pressed: true },
      { value: "per", label: "Per resident", pressed: false },
    ],
    "lg-per",
  );
  const heads = ["Government", "Residents", "Spending", "Revenue", "Debt", "Employees"];
  const sort = `<div class="pe-sort js-only" role="group" aria-label="Sort by"><span class="pe-sort-label" aria-hidden="true">Sort by</span>${heads
    .map(
      (h, i) =>
        `<button type="button" data-col="${i}" aria-pressed="${i === 2}">${esc(i === 0 ? "Name" : h)}</button>`,
    )
    .join("")}</div>`;
  const table = `<div class="st-wrap" tabindex="0" role="region" aria-label="Every local government"><table class="st-table pe-table" id="lg-table"><caption class="sr">Local governments in ${esc(c.name)}, largest first</caption><thead><tr>${heads
    .map(
      (h, i) => `<th scope="col" id="lg-h${i}">${esc(i === 1 ? "Residents or students" : h)}</th>`,
    )
    .join("")}</tr></thead><tbody>${rows}</tbody></table></div>
<p class="cap" id="lg-empty" hidden>No local government matches. Census spells names its own way (“Saint” as “St”): try one word.</p>
<p class="cap" id="lg-status" aria-live="polite">The ${esc(count(Math.min(STATIC_ROWS, sorted.length)))} largest of ${esc(count(sorted.length))} local governments in ${lead}.<span class="js-only"> Loading the rest…</span></p>
<button type="button" class="pe-more js-only" id="lg-more" hidden>Show more</button>`;
  return card({
    id: "lg-all",
    title: "Every local government",
    cap: `${esc(surveyNote(lead))} Per resident divides by the residents Census lists for each county, city and township, and by students for school districts; special districts have neither. Employees are full- and part-time, in March.`,
    control: per,
    body: `<div class="lg" id="lg-app" data-base="${esc(dataBase(c))}">${form}${sort}${table}</div>`,
    foot: sourceChips(c, lead, [`workforce-aspep-units-${lead}`]),
  });
}

/** How the units tie to Census's own totals for the state's local governments. */
function reconcileCard(c: Context, f: LocalFile): string {
  const rows = f.financeYears
    .slice()
    .reverse()
    .map((y) => {
      const complete = f.censusYears.includes(y);
      const total = f.checks.find(
        (x) =>
          x.year === y &&
          (x.kind === "local_total" ? x.what === "all spending" : x.kind === "coverage"),
      );
      if (total === undefined) return "";
      const units = totalsIn(f, y);
      const n = LOCAL_TYPES.reduce((a, type) => a + (units.byType[type]?.[T.units] ?? 0), 0);
      const words = complete
        ? total.ratio === 1
          ? "Equal"
          : `${percent(total.ratio)} of Census's total`
        : `${percent(total.ratio)} of Census's estimate`;
      return `<tr><th scope="row">${y}${complete ? " (every government)" : ""}</th><td class="st-num">${esc(count(n))}</td><td class="st-num">${esc(money(total.ours * 1000))}</td><td class="st-num">${esc(money(total.theirs * 1000))}</td><td>${esc(words)}</td></tr>`;
    })
    .join("");
  const types = f.checks.filter((x) => x.kind === "type_total").length;
  const emp = f.checks.filter((x) => x.kind === "employees");
  return card({
    id: "lg-reconcile",
    title: "How the governments add up to Census's total",
    cap: `Each year the governments' spending, less what they paid each other, against Census's published total for ${esc(c.inName)}'s local governments, the figure inside the site's state-and-local view. In years Census listed every government they match${types > 0 ? `, kind by kind (${count(types)} checks)` : ""}; in the years between, the listed governments are a sample and cover the share shown.${emp.length > 0 ? ` Employees match the Workforce tab's local figure to within ${percent(Math.max(...emp.map((x) => Math.abs(1 - x.ratio))))} in ${emp.map((x) => x.year).join(", ")}.` : ""}`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="Reconciliation by year"><table class="st-table"><caption class="sr">Local government spending, the listed governments against Census's total</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">Governments listed</th><th scope="col" class="st-num">Their spending, net</th><th scope="col" class="st-num">Census's total</th><th scope="col">Match</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  });
}

function aboutNote(c: Context, f: LocalFile): string {
  const cityLinks = f.units.filter((u) => u.placeId !== undefined).length;
  return note(
    `<ul>${f.notes.map((n) => `<li>${esc(n)}</li>`).join("")}<li>Figures are Census's, the same for every state, so ${esc(c.inName)}'s governments compare with other states'. A government's own audited report or the state auditor's files may count differently.</li>${cityLinks > 0 ? `<li>${cityLinks === 1 ? "One city has" : `${count(cityLinks)} cities have`} a full page on this site; ${cityLinks === 1 ? "its row links" : "their rows link"} there. <a href="/${esc(c.file.place.slug)}/cities/">Cities on this site</a>.</li>` : ""}</ul>`,
    "About these figures",
  );
}

// ---------- One government ----------

function unitPage(c: Context, f: LocalFile, plan: LocalPlan, i: number, s: string): SubPage {
  const u = itemAt(f.units, i);
  const last = lastOf(u.f);
  const year = itemAt(last, F.year);
  const n = people(u, year);
  const school = u.type === "school_district";
  const per = perWord(u.type);
  const emp = u.e.at(-1);
  const sRow = u.s.at(-1);
  const peers = peersOf(f, u, plan.lead);
  const where = u.type === "county" || u.county === "" ? c.name : `${u.county} County, ${c.name}`;
  const span = u.f.length > 1 ? `${firstOf(u.f)[F.year]} to ${year}` : String(year);
  // The government's own fiscal year, for labels: a county's 2024 survey row is fiscal 2023.
  const fy = u.fyEnd === null ? String(year) : `fiscal ${fiscalYearEnding(year, u.fyEnd)}`;
  const tiles = kpis(u.name, [
    {
      display: show(k(itemAt(last, F.spending))),
      label: `Spent, ${fy}`,
      exactLabel: `${u.name}, spending, ${fiscalWords(u, year)}`,
      accent: true,
    },
    school
      ? {
          display:
            sRow === undefined ? { kind: "not_reported" } : show(v(itemAt(sRow, S.perPupil))),
          label: `Day-to-day spending per student, ${sRow?.[S.year] ?? ""}`,
          exactLabel: `${u.name}, current spending per student (Census), fiscal ${sRow?.[S.year] ?? ""}`,
          sub:
            sRow === undefined ? undefined : esc(`${count(itemAt(sRow, S.enrollment))} students`),
        }
      : {
          display:
            n === null
              ? { kind: "not_reported" }
              : show(v(Math.round((itemAt(last, F.spending) * 1000) / n))),
          label: `Per ${per}`,
          exactLabel: `${u.name}, spending per ${per}, ${fiscalWords(u, year)}`,
          sub:
            peers === null
              ? n === null
                ? undefined
                : esc(`${count(n)} residents`)
              : esc(
                  `Median for ${TYPE_WORDS[u.type].many} of ${peers.words}: ${money(Math.round(peers.median), { style: "exact" })} (${plan.lead})`,
                ),
        },
    {
      display: show(k(itemAt(last, F.revenue))),
      label: `Revenue, ${fy}`,
      exactLabel: `${u.name}, general revenue, ${fiscalWords(u, year)}`,
    },
    {
      display:
        emp === undefined
          ? { kind: "not_reported" }
          : show(v(itemAt(emp, E.fullTime) + itemAt(emp, E.partTime)), "count"),
      label: emp === undefined ? "Employees" : `Employees, March ${emp[E.year]}`,
      exactLabel: `${u.name}, full- and part-time employees, March ${emp?.[E.year] ?? ""}`,
      sub: emp === undefined ? undefined : esc(`${count(itemAt(emp, E.fullTime))} full-time`),
    },
  ]);
  const fn = f.spendingKeys
    .map((key, j) => ({ key, amount: itemAt(last, functionsAt + j) }))
    .filter((x) => x.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
  const src = f.revenueKeys
    .map((key, j) => ({ key, amount: itemAt(last, F.sources + j) }))
    .filter((x) => x.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
  /** A plain table: pages stay light (no popover per figure), as the payroll pages do. */
  const table = <K extends string>(
    caption: string,
    list: { key: K; amount: number }[],
    label: (key: K) => string,
  ): string => {
    const total = list.reduce((x, y) => x + y.amount, 0);
    return amountTable(
      `${u.name}: ${caption}`,
      list.map((x) => ({
        label: label(x.key),
        amount: x.amount,
        share: total > 0 ? x.amount / total : null,
        per: n === null ? null : (x.amount * 1000) / n,
      })),
      n === null ? null : per,
    );
  };
  const goes = card({
    id: "lg-goes",
    title: "Where it goes",
    cap: `Spending in ${esc(fiscalWords(u, year))}, by what it paid for.${itemAt(last, F.toLocal) > 0 ? ` ${esc(money(itemAt(last, F.toLocal) * 1000, { words: true }))} of it was paid to other local governments.` : ""}`,
    body:
      fn.length === 0
        ? `<p class="cap">No spending recorded.</p>`
        : table("spending by function", fn, (key) => spendingLabel(key, "city").list),
    foot: sourceChips(c, year),
  });
  const comes =
    school && sRow !== undefined
      ? schoolCard(c, u, sRow)
      : card({
          id: "lg-comes",
          title: "Where it comes from",
          cap: `Revenue in ${esc(fiscalWords(u, year))}, by source.`,
          body:
            src.length === 0
              ? `<p class="cap">No revenue recorded.</p>`
              : table("revenue by source", src, (key) => revenueLabel(key, "city").list),
        });
  const yearsCard = byYear(u);
  const estimated = itemAt(last, F.estimated) >= 50;
  const facts = [
    `${typeWord(u.type)}${u.function === undefined ? "" : ` (${u.function.toLowerCase()})`} in ${where}.`,
    n === null || school ? "" : `${count(n)} residents, as Census lists them for ${year}.`,
    `Census figures, ${span}.`,
  ]
    .filter(Boolean)
    .join(" ");
  const body = `<div class="pe">${crumbs([
    { label: "Local governments", href: localHref(c) },
    { label: u.name },
  ])}${pageHead({
    title: u.name,
    sub: `${esc(facts)} <a href="${esc(`${localHref(c)}?q=${encodeURIComponent(u.name)}`)}">Find it in the table of every local government</a>.`,
  })}${stack(
    estimated
      ? note(
          `<p>Census estimated most of ${esc(u.name)}'s ${year} figures (${last[F.estimated]}% of the dollars), for want of a survey response. Treat them as approximate.</p>`,
          "Mostly Census's estimate",
        )
      : "",
    tiles,
    grid(2, goes, comes),
    yearsCard,
    peers === null ? "" : peerNote(u, peers, plan.lead, perHead(u, plan.lead)),
    note(
      `<ul><li>${esc(surveyNote(year))}</li><li>General revenue and spending: utilities, liquor stores and pension funds the government runs are outside them.</li>${school ? "<li>Students and spending per student are from Census's school finance survey (F-33); spending per student counts day-to-day costs only, as Census does.</li>" : ""}</ul>`,
      "About these figures",
    ),
  )}</div>`;
  return {
    path: `${c.file.place.slug}/local/${s}`,
    title: `${u.name} · Local governments`,
    description: `${u.name}, ${typeWord(u.type).toLowerCase()} in ${where}: spending, revenue, debt and employees, ${span}, from Census.`,
    body,
  };
}

/** Rows of amounts (thousands of dollars), with their share and, where known, per head. */
function amountTable(
  caption: string,
  rows: readonly { label: string; amount: number; share: number | null; per: number | null }[],
  perWord: string | null,
): string {
  const body = rows
    .map(
      (r) =>
        `<tr><th scope="row">${esc(r.label)}</th><td>${esc(money(r.amount * 1000))}</td><td>${r.share === null ? "–" : esc(percent(r.share))}</td>${perWord === null ? "" : `<td>${r.per === null ? "–" : esc(money(Math.round(r.per), { style: "exact" }))}</td>`}</tr>`,
    )
    .join("");
  return `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="st-table pe-table"><caption class="sr">${esc(caption)}</caption><thead><tr><th scope="col">What</th><th scope="col">Amount</th><th scope="col">Share</th>${perWord === null ? "" : `<th scope="col">Per ${esc(perWord)}</th>`}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function schoolCard(c: Context, u: LocalUnit, r: number[]): string {
  const total = itemAt(r, S.federal) + itemAt(r, S.state) + itemAt(r, S.local);
  const row = (label: string, amount: number, share = true) => ({
    label,
    amount,
    share: share && total > 0 ? amount / total : null,
    per: itemAt(r, S.enrollment) > 0 ? (amount * 1000) / itemAt(r, S.enrollment) : null,
  });
  return card({
    id: "lg-comes",
    title: "Where it comes from",
    cap: `Revenue in fiscal ${r[S.year]} (the ${itemAt(r, S.year) - 1}–${String(r[S.year]).slice(2)} school year), its share of revenue, and what the district paid its staff.`,
    body: amountTable(
      `${u.name}: revenue and staff costs, fiscal ${r[S.year]}`,
      [
        row("From the state", itemAt(r, S.state)),
        row("Local, mostly property taxes", itemAt(r, S.local)),
        row("Federal", itemAt(r, S.federal)),
        row("Salaries and wages", itemAt(r, S.salaries), false),
        row("Employee benefits", itemAt(r, S.benefits), false),
        row("Construction and equipment", itemAt(r, S.capital), false),
        row("Debt outstanding", itemAt(r, S.debt), false),
      ],
      "student",
    ),
    foot: chips(
      sourceChip(
        c.data,
        `local-census-f33-${r[S.year]}`,
        "School district finances",
        [],
        undefined,
        "schools",
      ),
    ),
  });
}

function byYear(u: LocalUnit): string {
  const years = [
    ...new Set([
      ...u.f.map((r) => itemAt(r, F.year)),
      ...u.e.map((r) => itemAt(r, E.year)),
      ...u.s.map((r) => itemAt(r, S.year)),
    ]),
  ].sort((a, b) => b - a);
  const school = u.type === "school_district";
  const cell = (x: string) => `<td class="st-num">${esc(x)}</td>`;
  const rows = years
    .map((y) => {
      const r = rowOf(u, y);
      const e = u.e.find((x) => x[E.year] === y);
      const s = u.s.find((x) => x[S.year] === y);
      const n = people(u, y);
      const prev = rowOf(u, y - 1);
      const change =
        r === undefined || prev === undefined || itemAt(prev, F.spending) <= 0
          ? "–"
          : wholeChange(itemAt(r, F.spending) / itemAt(prev, F.spending) - 1);
      return `<tr><th scope="row">${y}${r !== undefined && itemAt(r, F.estimated) >= 50 ? " (Census estimate)" : ""}</th>${cell(r === undefined ? "–" : money(itemAt(r, F.spending) * 1000))}${cell(change)}${cell(r === undefined ? "–" : money(itemAt(r, F.revenue) * 1000))}${cell(r === undefined ? "–" : money(itemAt(r, F.debt) * 1000))}${cell(
        school
          ? s === undefined
            ? "–"
            : money(itemAt(s, S.perPupil), { style: "exact" })
          : r === undefined || n === null
            ? "–"
            : money(Math.round((itemAt(r, F.spending) * 1000) / n), { style: "exact" }),
      )}${cell(school ? (s === undefined ? "–" : count(itemAt(s, S.enrollment))) : n === null ? "–" : count(n))}${cell(e === undefined ? "–" : count(itemAt(e, E.fullTime) + itemAt(e, E.partTime)))}</tr>`;
    })
    .join("");
  const per = school ? "Per student" : "Per resident";
  return card({
    id: "lg-years",
    title: "By year",
    cap: `Every year Census has ${esc(u.name)} in its files. Census lists every government in 2012, 2017 and 2022, and a sample in the years between, so some years are missing.${school ? " Per student is day-to-day spending per student, from Census's school finance survey." : ""}`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="${esc(`${u.name} by year`)}"><table class="st-table pe-table"><caption class="sr">${esc(`${u.name} by year`)}</caption><thead><tr><th scope="col">Census year</th><th scope="col">Spending</th><th scope="col">Change</th><th scope="col">Revenue</th><th scope="col">Debt</th><th scope="col">${per}</th><th scope="col">${school ? "Students" : "Residents"}</th><th scope="col">Employees</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  });
}

function peerNote(u: LocalUnit, p: Peers, year: number, mine: number | null): string {
  const per = perWord(u.type);
  const words =
    mine === null
      ? ""
      : ` ${u.name} spent ${money(Math.round(mine), { style: "exact" })} per ${per}, ${
          Math.abs(mine / p.median - 1) < 0.05
            ? "about the same as"
            : mine > p.median
              ? `${wholeChange(mine / p.median - 1).replace("+", "")} more than`
              : `${wholeChange(1 - mine / p.median).replace("+", "")} less than`
        } the median.`;
  return note(
    `<p>In ${year}, the median spending per ${per} of the ${count(p.count)} ${esc(TYPE_WORDS[u.type].many)} in the state with ${esc(p.words)} was ${esc(money(Math.round(p.median), { style: "exact" }))}.${esc(words)} Size explains only part of the difference: what a government is responsible for, and what the county or state does instead, matter more.</p>`,
    "Compared with similar governments",
  );
}

/** The unit pages under the Local tab, within LOCAL_BUDGET. */
export function localPages(c: Context): SubPage[] {
  const f = localFile(c.data, c.file.place.id);
  if (f === null) return [];
  const plan = localPlan(c.data, f);
  return [...plan.pages].map(([i, s]) => unitPage(c, f, plan, i, s));
}

// ---------- The table's data, for local-client.ts ----------

/** What index.json holds; local-client.ts reads the same shape. */
export interface LocalIndex {
  years: number[];
  complete: number[];
  lead: number;
  /** Names, one per line, in unit order, with common words shortened (see `words`). */
  names: string;
  /** "~" and a base-36 digit in `names` stands for the word at that index. */
  words: string[];
  /** Type initials, one per unit: c county, m municipality, t township, s special, d school. */
  types: string;
  /** County area names, one per line, each once. */
  counties: string;
  /** Per unit, the index of its county in `counties`. */
  county: number[];
  /** [unit index, address] for units with a page here or on the site. */
  links: [number, string][];
}

export const TYPE_LETTER: Readonly<Record<LocalType, string>> = {
  county: "c",
  municipality: "m",
  township: "t",
  special_district: "s",
  school_district: "d",
};

/**
 * One year's rows, by column: unit indices (each as the gap from the one before, to stay small),
 * residents or students (0 when none), spending, revenue and debt in thousands of dollars,
 * employees (-1 when none).
 */
export interface LocalYearFile {
  i: number[];
  p: number[];
  x: number[];
  r: number[];
  d: number[];
  e: number[];
}

/** Files under /<st>/local/data/: index.json and y<year>.json. */
export function localDataFiles(data: SiteData): { path: string; body: string }[] {
  const out: { path: string; body: string }[] = [];
  for (const f of layerFiles(data, "local").values()) {
    const plan = localPlan(data, f);
    const base = `${stateSlug(data, f)}/local/data`;
    const counties = [...new Set(f.units.map((u) => u.county))].sort();
    const at = new Map(counties.map((c, i) => [c, i]));
    const index: LocalIndex = {
      years: f.financeYears,
      complete: f.censusYears,
      lead: plan.lead,
      ...packNames(f.units.map((u) => u.name)),
      types: f.units.map((u) => TYPE_LETTER[u.type]).join(""),
      counties: counties.join("\n"),
      county: f.units.map((u) => entryOf(at, u.county)),
      links: [...plan.links].sort((a, b) => a[0] - b[0]),
    };
    out.push({ path: `${base}/index.json`, body: JSON.stringify(index) });
    for (const y of f.financeYears) {
      const file: LocalYearFile = { i: [], p: [], x: [], r: [], d: [], e: [] };
      let before = 0;
      f.units.forEach((u, i) => {
        const r = rowOf(u, y);
        if (r === undefined) return;
        file.i.push(i - before);
        before = i;
        file.p.push(people(u, y) ?? 0);
        file.x.push(itemAt(r, F.spending));
        file.r.push(itemAt(r, F.revenue));
        file.d.push(itemAt(r, F.debt));
        file.e.push(employeesIn(u, y) ?? -1);
      });
      out.push({ path: `${base}/y${y}.json`, body: JSON.stringify(file) });
    }
  }
  return out;
}
