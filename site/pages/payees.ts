// The payee ledger's pages under a place's Payees tab (data/checkbooks/payees/, schema/
// checkbook-payees.ts), modeled on the Minnesota site's Payees view: every payee in one table the
// reader can search, sort and filter by agency and year (payees-client.ts, reading chunked JSON),
// a page for each of the largest payees with its years and the agencies that paid it, and who
// each agency paid as a section of the same table (the agency filter, and a list of the largest
// agencies). Within PAYEE_BUDGET per place and in all: the long tail is rows of the one table,
// never pages.
//
// Privacy: the ledger holds organizations only; people are one line per list, INDIVIDUALS_LABEL,
// as on the tab. Nothing here can name a person.
import type { PayeeLedgerAgency, PayeeLedgerFile } from "../../schema/checkbook-payees.ts";
import { INDIVIDUALS_LABEL, type CheckbookFile } from "../../schema/checkbook.ts";
import { agencyWords, capitalWord } from "./agency-words.ts";
import type { Amount } from "../../schema/types.ts";
import { nameKey, slug } from "../../shared/names.ts";
import {
  barRows,
  card,
  grid,
  kpis,
  note,
  pageHead,
  stack,
  type BarRow,
} from "../ui/components/kit.ts";
import { searchField } from "../ui/components/layout.ts";
import { count, money, percent, show, wholeChange } from "../ui/format.ts";
import { cleanText, esc, escText } from "../ui/html.ts";
import type { SiteData } from "./data.ts";
import { layerFile } from "./extras-data.ts";
import type { Context, SubPage } from "./place.ts";
import { chips, sourceChip } from "./receipts.ts";
import { firstOf, itemAt, lastOf } from "../../shared/must.ts";

/**
 * Size budget for the payee layer in dist/ (every deploy stores a full copy of the site, under the
 * host's storage cap): per place, its HTML files under the Payees tab besides the tab itself, and
 * the bytes of those pages, the table's JSON and Ask AI's payee file; and those bytes for every
 * place together. tests/site/payees.test.ts holds every place with a payee ledger to it.
 */
export const PAYEE_BUDGET = { files: 60, bytes: 5_000_000, totalBytes: 150_000_000 } as const;
/** Payees with a page of their own: the largest by their total over every year. */
export const PAYEE_PAGES = 25;
/** Rows of the table drawn in the page itself, before the script loads the rest. */
export const STATIC_ROWS = 200;
/** Rows per JSON chunk the table's script loads. */
export const CHUNK_ROWS = 5_000;
/** Agencies listed in the table page's "By agency" section; every one is in the filter. */
export const AGENCY_ROWS = 25;
/** The script that runs the table of every payee (payees-client.ts, bundled by the build). */
export const PAYEES_JS_PATH = "/payees.js";

export function payeeLedger(data: SiteData, id: string): PayeeLedgerFile | null {
  return layerFile(data, "payees", id);
}

export interface PayeePlan {
  /** Payee index → its page's slug. */
  payees: ReadonlyMap<number, string>;
}

const plans = new WeakMap<PayeeLedgerFile, PayeePlan>();

const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Which payees get pages: the PAYEE_PAGES largest by their total over every year. */
export function payeePlan(l: PayeeLedgerFile): PayeePlan {
  const hit = plans.get(l);
  if (hit !== undefined) return hit;
  const order = l.payees
    .map((r, i) => ({ i, total: sumOf(r[2]) }))
    .filter((x) => x.total > 0)
    .sort((a, b) => b.total - a.total || a.i - b.i)
    .slice(0, PAYEE_PAGES);
  const used = new Set<string>();
  const payees = new Map<number, string>();
  for (const { i } of order.sort((a, b) => a.i - b.i)) {
    const base = slug(itemAt(l.payees, i)[0]).slice(0, 80).replace(/-+$/, "") || "payee";
    let s = base;
    for (let k = 2; used.has(s); k++) s = `${base}-${k}`;
    used.add(s);
    payees.set(i, s);
  }
  const plan = { payees };
  plans.set(l, plan);
  return plan;
}

// ---------- Paths ----------

const tabBase = (c: Pick<Context, "file">) => `/${c.file.place.slug}/agencies`;
export const payeesHref = (c: Pick<Context, "file">) => `${tabBase(c)}/payees/`;
const dataBase = (c: Pick<Context, "file">) => `${tabBase(c)}/payees/data/`;
export const payeePageHref = (c: Pick<Context, "file">, s: string) => `${tabBase(c)}/payee/${s}/`;
const findHref = (c: Pick<Context, "file">, q: string) =>
  `${payeesHref(c)}?q=${encodeURIComponent(q)}`;
export const agencyFilterHref = (c: Pick<Context, "file">, id: string) =>
  `${payeesHref(c)}?agency=${encodeURIComponent(id)}#pe-all`;

/**
 * Links the tab's own tables use: a payee's page (or its row in the table of every payee) and an
 * agency's page, by the names the checkbook file gives them. Null when the place has no ledger.
 */
export interface PayeeLinks {
  all: string;
  listed: (fiscalYear: number) => number | null;
  payee: (name: string) => string;
  agency: (id: string) => string | null;
}

export function payeeLinks(c: Context): PayeeLinks | null {
  const l = payeeLedger(c.data, c.file.place.id);
  if (l === null) return null;
  const plan = payeePlan(l);
  const byName = new Map<string, number>();
  l.payees.forEach((r, i) => {
    if (!byName.has(r[0])) byName.set(r[0], i);
  });
  return {
    all: payeesHref(c),
    listed: (fy) => l.years.find((y) => y.fiscalYear === fy)?.listed ?? null,
    payee: (name) => {
      const i = byName.get(name);
      const s = i === undefined ? undefined : plan.payees.get(i);
      return s === undefined ? findHref(c, name) : payeePageHref(c, s);
    },
    agency: (id) => (l.agencies.some((a) => a.id === id) ? agencyFilterHref(c, id) : null),
  };
}

/**
 * The payee page for an organization another record names (a grant recipient, a contract vendor),
 * when the place's ledger has a page for a payee of the same name, as nameKey() reads it.
 */
export function payeeHrefs(c: Context): (name: string) => string | null {
  const l = payeeLedger(c.data, c.file.place.id);
  if (l === null) return () => null;
  const plan = payeePlan(l);
  const byKey = new Map<string, string>();
  for (const [i, s] of plan.payees) {
    const k = nameKey(itemAt(l.payees, i)[0]);
    if (k !== "" && !byKey.has(k)) byKey.set(k, payeePageHref(c, s));
  }
  return (name) => byKey.get(nameKey(name)) ?? null;
}

/**
 * An agency's name as two publications both spell it, near enough: "Human Services Dept",
 * "HUMAN SERVICES, DEPARTMENT OF" and "Department of Human Services" are one key. Only case,
 * punctuation, "&", "department", "of" and "the" are set aside; nothing is guessed.
 */
export const agencyKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w !== "" && !["department", "dept", "of", "the", "and"].includes(w))
    .join(" ");

/**
 * The Payees tab's table filtered to what one agency paid, for an agency another dataset names
 * (the Workforce tab's): only when exactly one of the ledger's agencies has the same key, so a
 * near miss links nowhere rather than to the wrong agency.
 */
export function agencyPaymentsHref(c: Context, name: string): string | null {
  const l = payeeLedger(c.data, c.file.place.id);
  const key = agencyKey(name);
  if (l === null || key.length < 4 || layerFile(c.data, "checkbooks", c.file.place.id) === null)
    return null;
  const hits = l.agencies.filter((a) => agencyKey(a.name) === key);
  return hits.length === 1 ? agencyFilterHref(c, firstOf(hits).id) : null;
}

// ---------- Shared parts ----------

const v = (amount: number): Amount => ({ kind: "value", amount });
const fy = (y: number) => `fiscal ${y}`;
const yearWords = (y: PayeeLedgerFile["years"][number]) =>
  y.complete ? fy(y.fiscalYear) : `${fy(y.fiscalYear)} so far`;
/** The latest complete year, the one every table leads with. */
function leadIndex(l: PayeeLedgerFile): number {
  let lead = l.years.length - 1;
  l.years.forEach((y, i) => {
    if (y.complete) lead = i;
  });
  return lead;
}
const kindWord = (k: "o" | "g") => (k === "g" ? "Government" : "Organization");

function crumbs(items: readonly { label: string; href?: string }[]): string {
  return `<nav class="pe-crumbs" aria-label="Breadcrumb"><ol>${items
    .map((i) =>
      i.href === undefined
        ? `<li><span aria-current="page">${escText(i.label)}</span></li>`
        : `<li><a href="${escText(i.href)}">${escText(i.label)}</a></li>`,
    )
    .join("")}</ol></nav>`;
}

/** The checkbook's source chip for a year's payees. */
function payeeChip(data: SiteData, cb: CheckbookFile, fiscalYear: number, label: string): string {
  const r = cb.years.find((y) => y.fiscalYear === fiscalYear)?.receipts.payees;
  if (r === undefined) return "";
  return chips(
    sourceChip(
      data,
      r.sourceId,
      label,
      [],
      `How to reproduce it: ${r.query}${r.note === undefined ? "" : ` ${r.note}`}`,
      "payees",
    ),
  );
}

/** The lines under a list: people as one total, bulk lines, held names, smaller payees. */
function linesRows(
  parts: { individuals: number; notItemized: number; held: number; below?: number; other: number },
  label: string,
  belowWords: string,
): string {
  const row = (name: string, small: string, amount: number): BarRow => ({
    name: escText(name),
    small: escText(small),
    display: show(v(amount)),
    exactLabel: `${name}, ${label}`,
    bar: null,
  });
  const rows: BarRow[] = [
    row(
      INDIVIDUALS_LABEL,
      "Every payment to a person, and every payee whose name was withheld, counted together",
      parts.individuals,
    ),
  ];
  if (parts.notItemized !== 0)
    rows.push(
      row(
        "Paid in bulk, not itemized",
        "Lines the source records without a payee",
        parts.notItemized,
      ),
    );
  if (parts.held !== 0)
    rows.push(
      row(
        "Names not confirmed as organizations",
        "Held back: nothing in the name or the source shows they are organizations",
        parts.held,
      ),
    );
  const small = (parts.below ?? 0) + parts.other;
  if (small !== 0) rows.push(row("Every other payee", belowWords, small));
  return barRows(rows, "rows--totals");
}

// ---------- The table of every payee ----------

function tablePage(c: Context, cb: CheckbookFile, l: PayeeLedgerFile): SubPage {
  const plan = payeePlan(l);
  const lead = leadIndex(l);
  const y = itemAt(l.years, lead);
  const prev = lead > 0 && itemAt(l.years, lead - 1).complete ? lead - 1 : null;
  const isCity = c.file.place.kind === "city";
  const agencyWord = agencyWords(cb, isCity).one;
  const sorted = l.payees
    .map((r, i) => ({ r, i }))
    .filter((x) => x.r[2][lead] !== 0)
    .sort((a, b) => itemAt(b.r[2], lead) - itemAt(a.r[2], lead) || a.i - b.i);
  const top = sorted.slice(0, STATIC_ROWS);
  const total = (r: PayeeLedgerFile["payees"][number]) => r[2].reduce((s, x) => s + x, 0);
  const nameCell = (i: number, name: string) => {
    const s = plan.payees.get(i);
    return s === undefined
      ? `<span class="pe-nm">${escText(name)}</span>`
      : `<a class="pe-nm" href="${escText(payeePageHref(c, s))}">${escText(name)}</a>`;
  };
  const rows = top
    .map(({ r, i }) => {
      const before = prev === null ? 0 : itemAt(r[2], prev);
      const ch = prev === null || before <= 0 ? "–" : wholeChange(itemAt(r[2], lead) / before - 1);
      return `<tr><th scope="row">${nameCell(i, r[0])}<span class="st-sub">${escText(kindWord(r[1]))}</span></th><td>${esc(money(itemAt(r[2], lead)))}</td><td>${escText(ch)}</td><td>${esc(money(total(r)))}</td></tr>`;
    })
    .join("");
  const yearOptions = [...l.years]
    .map((x, i) => ({ x, i }))
    .reverse()
    .map(
      ({ x, i }) =>
        `<option value="${x.fiscalYear}"${i === lead ? " selected" : ""}>${escText(yearWords(x).replace(/^f/, "F"))}</option>`,
    )
    .join("");
  const agencyOptions = l.agencies
    .map((a) => `<option value="${escText(a.id)}">${escText(a.name)}</option>`)
    .join("");
  const agencyYearsWords =
    l.agencyYears.length === 0
      ? ""
      : l.agencyYears.length === 1
        ? fy(firstOf(l.agencyYears))
        : `${fy(firstOf(l.agencyYears))} to ${fy(lastOf(l.agencyYears))}`;
  const span = `${fy(firstOf(l.years).fiscalYear)} to ${fy(lastOf(l.years).fiscalYear)}`;
  const filters = `<div class="pe-filters js-only">
<label class="pe-filter"><span>Year</span><select id="pe-year" name="year">${yearOptions}</select></label>
${
  l.agencies.length === 0
    ? ""
    : `<label class="pe-filter"><span>Paid by</span><select id="pe-agency" name="agency"><option value="">Every ${escText(agencyWord)}</option>${agencyOptions}</select></label>`
}
</div>`;
  const form = searchField({
    id: "pe-q",
    label: "Find a payee",
    placeholder: "Health plan, county, university…",
    action: payeesHref(c),
    extra: filters,
  });
  const heads = ["Payee", "Paid", "Change", "All years"];
  const sort = `<div class="pe-sort js-only" role="group" aria-label="Sort by"><span class="pe-sort-label" aria-hidden="true">Sort by</span>${[
    "Name",
    "Paid",
    "Change",
    "All years",
  ]
    .map(
      (h, i) =>
        `<button type="button" data-col="${i}" aria-pressed="${i === 1}">${escText(h)}</button>`,
    )
    .join("")}</div>`;
  const table = `<div class="st-wrap" tabindex="0" role="region" aria-label="Every payee"><table class="st-table pe-table" id="pe-table"><caption class="sr">Payees, largest first</caption><thead><tr>${heads
    .map(
      (h, i) =>
        `<th scope="col" id="pe-h${i}">${escText(i === 1 ? `Paid, ${fy(y.fiscalYear)}` : h)}</th>`,
    )
    .join("")}</tr></thead><tbody>${rows}</tbody></table></div>
<p class="cap" id="pe-empty" hidden>No payee matches. Names are as the source records them, often shortened: try one word.</p>
<p class="cap" id="pe-status" aria-live="polite">The ${esc(count(top.length))} largest of ${esc(count(sorted.length))} payees in ${escText(yearWords(y))}.<span class="js-only"> Loading the rest…</span></p>
<button type="button" class="pe-more js-only" id="pe-more" hidden>Show more</button>
<div id="pe-lines">${linesRows(y, yearWords(y), "Smaller payees, those the source doesn't list by payee, and rounding")}</div>`;
  const app = `<div id="pe-app" data-base="${escText(dataBase(c))}" data-pages="${escText(`${tabBase(c)}/payee/`)}">${form}${sort}${table}</div>`;
  const shares = (n: number) => {
    const s = sorted.slice(0, n).reduce((a, x) => a + itemAt(x.r[2], lead), 0);
    return y.total > 0 ? s / y.total : 0;
  };
  const big = sorted.filter((x) => itemAt(x.r[2], lead) >= 100_000_000).length;
  const tiles = kpis(`Payees, ${fy(y.fiscalYear)}`, [
    {
      display: show(v(l.payees.length), "count"),
      label: `Payees listed, ${span}`,
      exactLabel: `Payees listed by name, ${span}`,
      accent: true,
    },
    {
      display: show(v(shares(10)), "percent"),
      label: `Paid to the 10 largest in ${fy(y.fiscalYear)}`,
      exactLabel: `The 10 largest payees' share of payments, ${y.label}`,
    },
    {
      display: show(v(shares(100)), "percent"),
      label: "Paid to the 100 largest",
      exactLabel: `The 100 largest payees' share of payments, ${y.label}`,
    },
    {
      display: show(v(big), "count"),
      label: "Payees paid $100 million or more",
      exactLabel: `Payees paid $100 million or more, ${y.label}`,
    },
  ]);
  const byAgency = agencySection(c, cb, l);
  const about = note(
    `<ul><li>${escText(l.threshold.reason)}</li><li>Names are as ${isCity ? "the city" : "the state"} records them; spellings that differ only in case, spacing or punctuation are one row.</li><li>People are never named: every payment to a person, and every payee whose name was withheld, is one line, “${escText(INDIVIDUALS_LABEL)}”. Names with nothing to show they belong to an organization are held back too.</li>${
      l.agencyYears.length === 0
        ? `<li>The source doesn't say which ${escText(agencyWord)} paid each payee in a form this site reads, so the table has no ${escText(agencyWord)} filter.</li>`
        : `<li>Which ${escText(agencyWord)} paid each payee: ${escText(agencyYearsWords)}.</li>`
    }${l.notes.map((n) => `<li>${escText(n)}</li>`).join("")}</ul>`,
    "About this list",
  );
  const body = `<div class="pe">${crumbs([{ label: "Payees", href: `${tabBase(c)}/` }, { label: "Every payee" }])}${pageHead(
    {
      title: "Every payee",
      sub: `Every organization ${escText(isCity ? `the ${c.govNoun}` : `${c.name}'s state government`)} paid, ${escText(span)}: ${esc(count(l.payees.length))} payees. Search by name, sort, or choose a year${l.agencies.length === 0 ? "" : ` and the ${escText(agencyWord)} that paid`}. The ${esc(count(plan.payees.size))} largest open to a page of their own.`,
    },
  )}${stack(
    tiles,
    card({
      id: "pe-all",
      title: "Payees",
      body: app,
      foot: payeeChip(c.data, cb, y.fiscalYear, `Payees, ${y.label}`),
    }),
    byAgency,
    about,
  )}</div><script src="${PAYEES_JS_PATH}" defer></script>`;
  return {
    path: payeesHref(c).slice(1, -1),
    title: "Every payee · Payees",
    description: `Every organization ${c.name}'s ${isCity ? "city" : "state"} government paid, ${span}: search, sort and filter by year${l.agencies.length === 0 ? "" : ` and ${agencyWord}`}.`,
    body,
  };
}

/**
 * Who each agency paid, as a section of the table page: the largest agencies in the latest year
 * with agency × payee, each a link that filters the table to its payees.
 */
function agencySection(c: Context, cb: CheckbookFile, l: PayeeLedgerFile): string {
  const ay = l.agencyYears.at(-1);
  if (ay === undefined) return "";
  const words = agencyWords(cb, c.file.place.kind === "city");
  const word = words.one;
  const rows = l.agencies
    .map((a) => ({ a, y: a.years.find((x) => x.fiscalYear === ay) }))
    .filter(
      (x): x is { a: PayeeLedgerAgency; y: PayeeLedgerAgency["years"][number] } =>
        x.y !== undefined,
    )
    .slice(0, AGENCY_ROWS)
    .map(({ a, y }) => {
      const top = y.payees[0];
      const lead = top === undefined ? "–" : escText(itemAt(l.payees, top[0])[0]);
      return `<tr><th scope="row"><a href="${escText(agencyFilterHref(c, a.id))}">${escText(a.name)}</a></th><td class="st-num">${esc(money(y.total))}</td><td class="st-num">${esc(count(y.payees.length))}</td><td>${lead}</td></tr>`;
    })
    .join("");
  const more =
    l.agencies.length > AGENCY_ROWS
      ? ` The ${esc(count(AGENCY_ROWS))} that paid the most are below; every one of the ${esc(count(l.agencies.length))} is in the table's “Paid by” filter.`
      : "";
  return card({
    id: "pe-by-agency",
    title: `Who each ${word} paid`,
    cap: `Choose ${words.a} ${word} to see every payee it paid in ${esc(fy(ay))}, in the table above.${more}`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="${escText(`Payees by ${word}, ${fy(ay)}`)}"><table class="st-table pe-agencies"><caption class="sr">${escText(`Payees by ${word}, ${fy(ay)}`)}</caption><thead><tr><th scope="col">${escText(capitalWord(word))}</th><th scope="col" class="st-num">Paid</th><th scope="col" class="st-num">Payees</th><th scope="col">Largest payee</th></tr></thead><tbody>${rows}</tbody></table></div>`,
  });
}

// ---------- One payee ----------

interface Paid {
  agency: PayeeLedgerAgency;
  fiscalYear: number;
  amount: number;
}

function payeePage(
  c: Context,
  cb: CheckbookFile,
  l: PayeeLedgerFile,
  i: number,
  s: string,
  paidBy: readonly Paid[],
): SubPage {
  const r = itemAt(l.payees, i);
  const [name, kind, amounts] = r;
  const lead = leadIndex(l);
  const y = itemAt(l.years, lead);
  const isCity = c.file.place.kind === "city";
  const words = agencyWords(cb, isCity);
  const all = amounts.reduce((a, x) => a + x, 0);
  const paidYears = amounts.filter((x) => x !== 0).length;
  const rank =
    itemAt(amounts, lead) > 0
      ? l.payees.filter((p) => itemAt(p[2], lead) > itemAt(amounts, lead)).length + 1
      : null;
  const span = `${fy(firstOf(l.years).fiscalYear)} to ${fy(lastOf(l.years).fiscalYear)}`;
  const tiles = kpis(name, [
    {
      display: show(v(itemAt(amounts, lead))),
      label: `Paid in ${fy(y.fiscalYear)}`,
      exactLabel: `${name}, ${y.label}`,
      accent: true,
    },
    {
      display: show(v(all)),
      label: `Paid, ${span}`,
      exactLabel: `${name}, ${span}`,
    },
    {
      display:
        y.total > 0
          ? show(v(itemAt(amounts, lead) / y.total), "percent")
          : { kind: "not_reported" },
      label: `Of all payments in ${fy(y.fiscalYear)}`,
      exactLabel: `${name}'s share of payments, ${y.label}`,
    },
    {
      display: rank === null ? { kind: "not_reported" } : show(v(rank), "count"),
      label: `Rank among payees in ${fy(y.fiscalYear)}`,
      exactLabel: `${name}'s rank among payees, ${y.label}`,
    },
  ]);
  const yearRows = [...l.years]
    .map((x, k) => ({ x, k }))
    .reverse()
    .map(({ x, k }) => {
      const share =
        x.total > 0 && itemAt(amounts, k) > 0 ? percent(itemAt(amounts, k) / x.total) : "–";
      return `<tr><th scope="row">${escText(yearWords(x).replace(/^f/, "F"))}</th><td class="st-num">${esc(money(itemAt(amounts, k)))}</td><td class="st-num">${escText(share)}</td></tr>`;
    })
    .join("");
  const years = card({
    id: "pe-years",
    title: "By year",
    cap: `Paid in each ${isCity ? "" : "state "}fiscal year, as the checkbook records it, and its share of all payments. ${paidYears === l.years.length ? "Paid every year." : `Paid in ${count(paidYears)} of ${count(l.years.length)} years.`}`,
    body: `<div class="st-wrap" tabindex="0" role="region" aria-label="${escText(`${name} by year`)}"><table class="st-table"><caption class="sr">${escText(`${name} by year`)}</caption><thead><tr><th scope="col">Year</th><th scope="col" class="st-num">Paid</th><th scope="col" class="st-num">Share of payments</th></tr></thead><tbody>${yearRows}</tbody></table></div>`,
    foot: payeeChip(c.data, cb, y.fiscalYear, `Payees, ${y.label}`),
  });
  const byYear = l.agencyYears
    .slice()
    .reverse()
    .map((ay) => {
      const list = paidBy.filter((p) => p.fiscalYear === ay).sort((a, b) => b.amount - a.amount);
      if (list.length === 0) return "";
      const sum = list.reduce((a, p) => a + p.amount, 0);
      const rows = list
        .map(
          (p) =>
            `<tr><th scope="row"><a href="${escText(agencyFilterHref(c, p.agency.id))}">${escText(p.agency.name)}</a></th><td class="st-num">${esc(money(p.amount))}</td><td class="st-num">${escText(sum > 0 ? percent(p.amount / sum) : "–")}</td></tr>`,
        )
        .join("");
      return `<h3 class="pe-h3">${esc(fy(ay).replace(/^f/, "F"))}</h3><div class="st-wrap" tabindex="0" role="region" aria-label="${escText(`Who paid ${name}, ${fy(ay)}`)}"><table class="st-table"><caption class="sr">${escText(`Who paid ${name}, ${fy(ay)}`)}</caption><thead><tr><th scope="col">${escText(capitalWord(words.one))}</th><th scope="col" class="st-num">Paid</th><th scope="col" class="st-num">Share</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    })
    .join("");
  const agencies =
    l.agencyYears.length === 0
      ? note(
          `<p>The source doesn't say which ${escText(words.one)} paid each payee in a form this site reads.</p>`,
          `Which ${words.many} paid`,
        )
      : card({
          id: "pe-agencies",
          title: `Which ${words.many} paid`,
          cap: `${escText(capitalWord(words.many))} that paid ${escText(name)}, by year. Small differences from the yearly totals are rounding.`,
          body: byYear === "" ? `<p class="cap">None recorded in these years.</p>` : byYear,
        });
  const spellings = r.slice(3) as string[];
  const recorded =
    spellings.length === 0
      ? ""
      : note(
          `<p>The source also spells this payee ${spellings.map((x) => `“${escText(x)}”`).join(", ")}. They are one row here.</p>`,
          "Also recorded as",
        );
  const body = `<div class="pe">${crumbs([
    { label: "Payees", href: `${tabBase(c)}/` },
    { label: "Every payee", href: payeesHref(c) },
    { label: name },
  ])}${pageHead({
    title: cleanText(name),
    sub: `${escText(kindWord(kind))} paid by ${escText(isCity ? `the ${c.govNoun}` : `${c.name}'s state government`)}, ${escText(span)}. <a href="${escText(findHref(c, name))}">Find it in the table of every payee</a>.`,
  })}${stack(
    tiles,
    // The years beside who paid them, so both are on the first screen of a wide window.
    grid(2, years, agencies),
    recorded,
  )}</div>`;
  return {
    path: payeePageHref(c, s).slice(1, -1),
    title: `${name} · Payees`,
    description: `What ${c.name}'s ${isCity ? "city" : "state"} government paid ${name}, ${span}, and which ${words.many} paid it.`,
    body,
  };
}

/** Every page under the Payees tab, within PAYEE_BUDGET: the table and the largest payees. */
export function payeePages(c: Context): SubPage[] {
  const cb = layerFile(c.data, "checkbooks", c.file.place.id);
  const l = payeeLedger(c.data, c.file.place.id);
  if (cb === null || l === null) return [];
  const plan = payeePlan(l);
  const paidBy = new Map<number, Paid[]>();
  for (const a of l.agencies)
    for (const y of a.years)
      for (const [i, amount] of y.payees)
        if (plan.payees.has(i)) {
          const list = paidBy.get(i) ?? [];
          list.push({ agency: a, fiscalYear: y.fiscalYear, amount });
          paidBy.set(i, list);
        }
  return [
    tablePage(c, cb, l),
    ...[...plan.payees].map(([i, s]) => payeePage(c, cb, l, i, s, paidBy.get(i) ?? [])),
  ];
}

// ---------- The table's data, for payees-client.ts ----------

/** What index.json holds; payees-client.ts reads the same shape. */
export interface PayeeIndex {
  years: number[];
  labels: string[];
  lead: number;
  chunks: number;
  count: number;
  /** Per year: [total, individuals, notItemized, held, below + other]. */
  lines: number[][];
  agencyYears: number[];
  /** [id, name]. */
  agencies: [string, string][];
  /** [payee index, page slug] for the payees with a page. */
  pages: [number, string][];
}

/**
 * One chunk of the table, by column so it stays small: names one to a line, kinds one letter
 * each ("o" organization, "g" government), and each year's amounts in whole dollars.
 */
export interface PayeeChunk {
  n: string;
  k: string;
  a: number[][];
}

function chunkOf(rows: PayeeLedgerFile["payees"]): PayeeChunk {
  return {
    n: rows.map((r) => r[0].replace(/\s+/g, " ")).join("\n"),
    k: rows.map((r) => r[1]).join(""),
    a: (rows[0]?.[2] ?? []).map((_, y) => rows.map((r) => itemAt(r[2], y))),
  };
}

/** Files under /<place>/agencies/payees/data/: index.json, p<k>.json and a/<agency id>.json. */
export function payeeDataFiles(data: SiteData): { path: string; body: string }[] {
  const out: { path: string; body: string }[] = [];
  for (const f of data.places) {
    const l = payeeLedger(data, f.place.id);
    if (l === null || layerFile(data, "checkbooks", f.place.id) === null) continue;
    const plan = payeePlan(l);
    const base = `${f.place.slug}/agencies/payees/data`;
    const chunks = Math.max(1, Math.ceil(l.payees.length / CHUNK_ROWS));
    const index: PayeeIndex = {
      years: l.years.map((y) => y.fiscalYear),
      labels: l.years.map((y) => yearWords(y)),
      lead: leadIndex(l),
      chunks,
      count: l.payees.length,
      lines: l.years.map((y) => [y.total, y.individuals, y.notItemized, y.held, y.below + y.other]),
      agencyYears: l.agencyYears,
      agencies: l.agencies.map((a) => [a.id, a.name]),
      pages: [...plan.payees],
    };
    out.push({ path: `${base}/index.json`, body: JSON.stringify(index) });
    for (let k = 0; k < chunks; k++)
      out.push({
        path: `${base}/p${k}.json`,
        body: JSON.stringify(chunkOf(l.payees.slice(k * CHUNK_ROWS, (k + 1) * CHUNK_ROWS))),
      });
    for (const a of l.agencies) {
      // [payee index, amount in each agency year (0 when none)], and the lines per agency year.
      const ys = l.agencyYears;
      const rows = new Map<number, number[]>();
      a.years.forEach((y) => {
        const k = ys.indexOf(y.fiscalYear);
        for (const [i, amount] of y.payees) {
          const r = rows.get(i) ?? new Array<number>(ys.length).fill(0);
          r[k] = amount;
          rows.set(i, r);
        }
      });
      const lines = ys.map((yr) => {
        const y = a.years.find((x) => x.fiscalYear === yr);
        return y === undefined ? null : [y.total, y.individuals, y.notItemized, y.held, y.other];
      });
      out.push({
        path: `${base}/a/${a.id}.json`,
        body: JSON.stringify({ r: [...rows].map(([i, amts]) => [i, ...amts]), l: lines }),
      });
    }
  }
  return out;
}
