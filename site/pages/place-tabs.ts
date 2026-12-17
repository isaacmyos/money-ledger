// A place's pages in the redesign's tab frame (docs/redesign-2026-12.md §4, §5): the Overview
// and the tabs built from Census finances and the place's other files. Each tab is its own
// static page, so it works without JavaScript and can be linked to; tabsFor() decides which
// exist, so none is ever empty. The figures and their rules (missing is never zero, estimates
// said up front, no change across an estimated or understated year) come from place.ts.
import type {
  Amount,
  FinanceRecord,
  PlaceFile,
  RevenueSource,
  Scope,
  SpendingFunction,
} from "../../schema/types.ts";
import { isBienniumOnly } from "../../schema/budgets.ts";
import { splitTop, wholePercent, type Part, type Slice } from "../ui/categories.ts";
import { glossaryTerm } from "../ui/components/glossary.ts";
import { drawer, drawerLink } from "../ui/components/drawer.ts";
import { page } from "../ui/components/frame.ts";
import {
  barRows,
  card,
  gapList,
  grid,
  kpis,
  linkCard,
  mixBar,
  note,
  pageHead,
  sparkline,
  stack,
  type BarRow,
  type GapItem,
  type Kpi,
} from "../ui/components/kit.ts";
import { section } from "../ui/components/layout.ts";
import { perHundredBar } from "../ui/components/per-hundred.ts";
import { sortTable } from "../ui/components/sort-table.ts";
import { splitNotes } from "../ui/components/split-notes.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { figure } from "../ui/figure.ts";
import {
  count,
  fiscalYear,
  money,
  percent,
  show,
  showPerPerson,
  surfaceText,
  wholeChange,
  type Display,
} from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { noteHtml } from "../ui/words.ts";
import {
  cities,
  placeLabel,
  population,
  readerNotes,
  series,
  states,
  type SiteData,
} from "./data.ts";
import { deepLinkFor } from "./deep-links.ts";
import { extras, payrollScope } from "./extras-data.ts";
import { findingsPath } from "./findings-words.ts";
import { deflator, pricesUpdated, trendPair } from "./inflation.ts";
import { SCOPE_LABELS } from "./labels.ts";
import { capitalFirst, possessive, possessiveName } from "./names.ts";
import { comparePath, neighbors } from "./neighbors.ts";
import {
  capital,
  changeFrom,
  contractsNote,
  debt,
  estimated,
  federalAidPointer,
  firstScreen,
  flowsSection,
  fyOf,
  headline,
  listWords,
  makeContext,
  responsibilities,
  revenueEntries,
  runsSchools,
  soleGovernment,
  spendingEntries,
  switcher,
  understated,
  yearNotes,
  type CityFlows,
  type Context,
  type RenderedPage,
} from "./place.ts";
import { chip, chips, receiptRows, sourceRows } from "./receipts.ts";
import { placeScopes, placeTabs, scopeBase, tabsFor, type TabKey } from "./tabs.ts";
import { citySingleAudit, transparencyLinkCard } from "./transparency-card.ts";
import {
  agenciesTab,
  budgetTab,
  extraLinkCards,
  pensionsSection,
  workforceTab,
} from "./extra-tabs.ts";
import { payrollPages } from "./payroll.ts";
import { payeePages } from "./payees.ts";
import { grantsPage } from "./grants.ts";
import { contractsPage } from "./contracts.ts";
import { taxBreaksLine, taxBreaksPage } from "./tax-breaks.ts";
import { capitalPage } from "./capital.ts";
import { agencyPages } from "./agencies.ts";
import { localGapTab, localPages, localTab } from "./local.ts";
import { agenciesGapTab, budgetGapTab, gapFor, gapSentence, seeIt } from "./gap-tabs.ts";

// ---------- Frame ----------

/** Tabs whose figures are the Census finances that c.fy dates. */
const CENSUS_TABS: ReadonlySet<TabKey> = new Set([
  "overview",
  "revenue",
  "spending",
  "debt",
  "cities",
]);

function frame(c: Context, key: TabKey, title: string, description: string, body: string): string {
  const label = placeLabel(c.data, c.file);
  const scopes = placeScopes(c.file);
  const scopeWords =
    c.file.place.kind === "city" ? c.govNoun : SCOPE_LABELS[c.scope].short.toLowerCase();
  const where =
    scopes.length > 1 &&
    key !== "federal-money" &&
    key !== "cities" &&
    key !== "local" &&
    key !== "sources"
      ? `${c.name}, ${scopeWords}`
      : label;
  return page({
    title: key === "overview" ? where : `${title} · ${where}`,
    description,
    body,
    current: "places",
    // The footer's "data through" names the Census year, so only the tabs built from Census
    // finances carry it; the others state their own year in their heads.
    stamp: CENSUS_TABS.has(key)
      ? dataStamp({ through: c.fy, updated: c.data.updated, href: "/corrections/" })
      : undefined,
    tabs: placeTabs(c.data, c.file, c.scope, key),
    // Ask AI suggests questions about the tab being read: its workforce, or its payees where the
    // place has a checkbook (a tab that says why there is none keeps the place's questions).
    ask:
      key === "workforce"
        ? "workforce"
        : key === "agencies" && extras(c.data, c.file).checkbook !== null
          ? "payees"
          : undefined,
  });
}

/** Where a tab lives for this place and scope ("/mn/state-and-local/spending/"). */
function tabHref(c: Context, key: TabKey): string {
  const tab = tabsFor(c.data, c.file, c.scope).find((t) => t.key === key);
  return tab === undefined ? `/${scopeBase(c.file, c.scope)}/` : `/${tab.path}/`;
}

function asof(c: Context): string {
  return dataStamp({ through: c.fy, updated: c.data.updated, href: "/corrections/" });
}

const people = (c: Context, r: FinanceRecord = c.latest): number | null =>
  population(c.file, r.fiscalYear);

/** A share of $100 can't be negative; a rare negative line stays in the full lists. */
const positive = (parts: Part[]): Part[] =>
  parts.filter((p) => p.amount.kind !== "value" || p.amount.amount >= 0);

// ---------- Rows for "Where it goes" and "Where it comes from" ----------

interface RowsOptions {
  kind: "spending" | "revenue";
  /** Per resident values (spending, with the calculator) or totals (revenue). */
  perResident: boolean;
  drawerId: string;
  /** Changes from the year before, by label, after inflation. */
  changes?: ReadonlyMap<string, string> | undefined;
}

function sliceRows(c: Context, parts: Part[], o: RowsOptions): { rows: string; extra: string } {
  const split = splitTop(positive(parts));
  const pop = people(c);
  const per = o.perResident && pop !== null;
  const largest = Math.max(split.top[0]?.amount ?? 0, split.restAmount ?? 0);
  const totalOf = (s: { amount: number }) => money(s.amount);
  const row = (s: Slice): BarRow => {
    const change = o.changes?.get(s.label);
    const small =
      o.kind === "spending"
        ? `${esc(totalOf(s))} total${change === undefined ? "" : ` · ${shortChange(change)}`}`
        : `${esc(wholePercent(s.whole))} of revenue${change === undefined ? "" : ` · ${shortChange(change)}`}`;
    const display: Display = per
      ? showPerPerson({ kind: "value", amount: s.amount }, pop)
      : show({ kind: "value", amount: s.amount });
    // The name keeps its definition (federal aid paid directly) and its note (a pass-through tax).
    const name =
      s.definition === undefined
        ? esc(s.label)
        : glossaryTerm({ term: s.label, definition: s.definition.text, href: s.definition.href });
    return {
      name,
      small: s.note === undefined ? small : `${small}<span class="row-note">${esc(s.note)}</span>`,
      display,
      exactLabel: `${s.label}${per ? " per resident" : ""}, ${c.fy}`,
      receipt: s.receipt,
      bar: largest > 0 ? s.amount / largest : 0,
      perPerson: per && pop !== null ? s.amount / pop : undefined,
    };
  };
  const rows = split.top.map(row);
  let extra = "";
  if (split.restAmount !== null) {
    const rest = split.restAmount;
    rows.push({
      name: drawerLink({
        target: o.drawerId,
        content: `Everything else${icon("chevron", "icon cat-chevron")}`,
        className: "row-link",
      }),
      small: esc(split.restNote),
      display: per
        ? showPerPerson({ kind: "value", amount: rest }, pop)
        : show({ kind: "value", amount: rest }),
      exactLabel: `Everything else${per ? " per resident" : ""}, ${c.fy}`,
      bar: largest > 0 ? rest / largest : 0,
      quiet: true,
      perPerson: per && pop !== null ? rest / pop : undefined,
    });
    const detail = split.rest
      .map(
        (s) =>
          `<li class="detail-row"><span>${esc(s.label)}</span><span class="detail-figures">${figure({ display: { kind: "value", text: money(s.amount, { style: "exact" }), exact: money(s.amount, { style: "exact" }), spoken: money(s.amount, { words: true }) }, label: `${s.label}, ${c.fy}`, size: "small", receipt: s.receipt })}<span class="cat-share">${esc(percent(s.share))}</span></span></li>`,
      )
      .join("");
    extra = drawer({
      id: o.drawerId,
      title: "Everything else",
      description: `${split.restNote}, together ${money(rest)}, ${c.fy}`,
      body: `<ol class="detail-list">${detail}</ol>`,
    });
  }
  return {
    rows: barRows(rows),
    extra: `${splitNotes(split, { zeros: true, period: c.fy })}${extra}`,
  };
}

/**
 * "▲ 6% vs fiscal 2023": the arrow with words, never color alone; the full sentence ("more than
 * fiscal 2023, after inflation") is read aloud. The card's caption says changes are after inflation.
 */
function shortChange(text: string): string {
  const m = /^([\d.,]+%) (more|less) than (.+), after inflation$/.exec(text);
  if (m === null) return esc(text);
  const [, size = "", dir = "", when = ""] = m;
  return `<span aria-hidden="true">${dir === "more" ? "▲" : "▼"} ${esc(size)} vs ${esc(when)}</span><span class="sr">${esc(`${size} ${dir} than ${when}, after inflation`)}</span>`;
}

/** Each category's change from the year before, after inflation, in a few words. */
function categoryChanges(
  c: Context,
  entries: { part: Part }[],
  before: { part: Part }[],
  kind: "spending" | "revenue",
): Map<string, string> {
  const map = new Map<string, string>();
  if (c.previous === undefined) return map;
  const prevLabel = fyOf(c, c.previous.fiscalYear);
  const was = new Map(before.map((e) => [e.part.label, e.part.amount]));
  for (const e of entries) {
    const now = e.part.amount;
    const then = was.get(e.part.label);
    if (now.kind !== "value" || then?.kind !== "value") continue;
    const cmp = changeFrom(c, now.amount, then.amount, prevLabel, kind);
    if (cmp === null || !cmp.text.endsWith(", after inflation")) continue;
    map.set(e.part.label, cmp.text);
  }
  return map;
}

// ---------- The household calculator (§5.4) ----------

function calculator(c: Context): { form: string; what: string } {
  const total = c.latest.spending.total;
  const pop = people(c);
  if (total.kind !== "value" || pop === null)
    return {
      form: "",
      what: `<p class="calc-what">Per-resident figures wait for Census's population estimate for ${esc(c.fy)}, so this card shows totals.</p>`,
    };
  const each = total.amount / pop;
  const passes =
    c.scope === "state_government"
      ? " It includes aid the state passes to cities, counties and school districts."
      : "";
  const label = c.file.place.kind === "city" ? c.name : c.inName;
  return {
    form: `<form class="calc js-only" aria-describedby="calc-what" data-per-person="${each}">
<label for="hh">People in your household</label>
<input id="hh" name="hh" type="number" min="1" max="20" value="1" inputmode="numeric">
<p class="calc-res">Your household's share of this spending: <output for="hh" id="hh-total" aria-live="polite">${esc(money(each))}</output></p>
</form>`,
    what: `<p class="calc-what" id="calc-what">Spending divided by ${esc(possessive(label))} ${esc(count(pop))} residents<span class="js-only">, times the people in your household</span>. It isn't your tax bill: federal aid, fees and borrowing pay for part of it, and businesses and visitors pay taxes too.${passes}</p>`,
  };
}

// ---------- Overview (§5) ----------

function overviewKpis(c: Context): string {
  const total = c.latest.spending.total;
  const pop = people(c);
  const perNow = total.kind === "value" && pop !== null ? total.amount / pop : null;
  const before = c.previous;
  const popBefore = before === undefined ? null : people(c, before);
  const perBefore =
    before !== undefined && before.spending.total.kind === "value" && popBefore !== null
      ? before.spending.total.amount / popBefore
      : null;
  const prevLabel = before === undefined ? "" : fyOf(c, before.fiscalYear);
  const debtNow = c.latest.debtOutstanding;
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  const city = flows as (typeof flows & CityFlows) | undefined;
  const ffy = flows === undefined ? "" : `federal fiscal ${flows.fiscalYear}`;
  const geo = flows?.sourceIds.find((id) => id.includes("geography")) ?? flows?.sourceIds[0] ?? "";
  const awards: Kpi =
    flows === undefined
      ? {
          display: { kind: "not_reported" },
          label: "Federal awards",
          exactLabel: "Federal awards",
        }
      : c.file.place.kind === "city" && city?.headline !== undefined
        ? {
            display: show({ kind: "value", amount: city.headline }),
            label: `Federal awards to the ${c.govNoun}, ${ffy}`,
            exactLabel: `Federal awards to the ${c.govNoun}, ${ffy}`,
            receipt: sourceRows(c.data, geo),
            sub:
              contractsNote(flows.byType) === "" && flows.population !== null && city.headline > 0
                ? `${esc(money(city.headline / flows.population.value))} per resident`
                : undefined,
          }
        : {
            display: show({ kind: "value", amount: flows.byType.total }),
            label: `Federal awards obligated, ${ffy}`,
            exactLabel: `Federal awards for work in ${c.inName}, ${ffy}`,
            receipt: sourceRows(c.data, geo),
          };
  const debtPer = debtNow.kind === "value" && pop !== null ? debtNow.amount / pop : null;
  return kpis(`Key figures, ${c.fy}`, [
    {
      display: showPerPerson(total, pop),
      label: `Spent per resident, ${c.fy}`,
      exactLabel: `Spending per resident, ${c.fy}`,
      receipt: receiptRows(c.data, c.latest, "population"),
      change: changeFrom(c, perNow, perBefore, prevLabel, "spending"),
      accent: true,
      whyHref: "/methods/#missing",
    },
    {
      display: show(c.latest.revenue.total),
      label: `Took in, ${c.fy}`,
      exactLabel: `Revenue, ${c.fy}`,
      receipt: receiptRows(c.data, c.latest, "revenue.total"),
      whyHref: "/methods/#missing",
    },
    {
      display: show(debtNow),
      label: `Debt at the end of ${c.fy}`,
      exactLabel: `Debt outstanding, end of ${c.fy}`,
      receipt: receiptRows(c.data, c.latest, "debtOutstanding"),
      sub: debtPer === null ? undefined : `${esc(money(debtPer))} per resident`,
      whyHref: "/methods/#missing",
    },
    awards,
  ]);
}

function whereItGoes(c: Context): string {
  const entries = spendingEntries(c, c.latest);
  const parts = entries.map((e) => e.part);
  if (!parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0)) {
    return card({
      id: "where-it-goes",
      title: "Where it goes",
      body: `<p class="cap">Census didn't publish a breakdown of ${esc(c.fy)} spending for ${esc(c.who)}.</p>`,
    });
  }
  const changes = categoryChanges(
    c,
    entries,
    c.previous === undefined ? [] : spendingEntries(c, c.previous),
    "spending",
  );
  const { form, what } = calculator(c);
  const per = form !== "";
  const { rows, extra } = sliceRows(c, parts, {
    kind: "spending",
    perResident: per,
    drawerId: "spending-rest",
    changes,
  });
  const as = estimated(c.latest)
    ? ", as Census estimated it"
    : understated(c.latest, "spending")
      ? ", as Census counts it"
      : "";
  const bar = perHundredBar({
    title: `Of every $100 ${c.their === "its" ? "it" : "they"} spent${as}`,
    parts: positive(parts),
    level: 3,
    compact: true,
  });
  const whoRuns =
    c.file.place.kind === "city" && c.file.responsibilities !== null
      ? `<p class="cap">${runsSchools(c.file) ? "The city runs its own public schools, so they are in these figures." : "Schools and other services run by separate governments aren't in these figures."} <a href="${tabHref(c, "spending")}#who-runs-what">Who runs what</a></p>`
      : "";
  const label = c.file.place.kind === "city" ? c.name : c.inName;
  return card({
    id: "where-it-goes",
    title: "Where it goes",
    cap: per
      ? `${esc(capital(c.fy))} spending by category, divided by everyone who lives in ${esc(label)}. Per resident unless it says total; changes are after inflation.`
      : `${esc(capital(c.fy))} spending by category.`,
    body: `${form}${what}${bar}${rows}${whoRuns}${extra}`,
    foot: `${chips(chip(c.data, c.latest, "spending.total", `Spending, ${c.fy}`, "spending"), chip(c.data, c.latest, "population", `Population, ${c.fy}`, "population"))}<a class="more" href="${tabHref(c, "spending")}">Every category →</a>`,
  });
}

function whereItComesFrom(c: Context): string {
  const entries = revenueEntries(c, c.latest);
  const parts = entries.map((e) => e.part);
  const total = c.latest.revenue.total;
  if (!parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0)) {
    return card({
      id: "where-it-comes-from",
      title: "Where it comes from",
      body: `<p class="cap">Census didn't publish a breakdown of ${esc(c.fy)} revenue for ${esc(c.who)}.</p>`,
    });
  }
  const { rows, extra } = sliceRows(c, parts, {
    kind: "revenue",
    perResident: false,
    drawerId: "revenue-rest",
  });
  const as = estimated(c.latest)
    ? ", as Census estimated it"
    : understated(c.latest, "revenue")
      ? ", as Census counts it"
      : "";
  return card({
    id: "where-it-comes-from",
    title: "Where it comes from",
    cap: `${esc(capital(c.fy))} revenue by source${total.kind === "value" ? `: ${esc(money(total.amount, { words: true }))}` : ""}.`,
    body: `${perHundredBar({ title: `Of every $100 ${c.their === "its" ? "it" : "they"} took in${as}`, parts: positive(parts), level: 3, compact: true })}${rows}${federalAidPointer(c)}${extra}`,
    foot: `${chips(chip(c.data, c.latest, "revenue.total", `Revenue, ${c.fy}`, "revenue"))}<a class="more" href="${tabHref(c, "revenue")}">Every source →</a>`,
  });
}

function linkCards(c: Context): string {
  const cards: string[] = [];
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  if (flows !== undefined)
    cards.push(
      linkCard({
        href: tabHref(c, "federal-money"),
        eyebrow: "Federal money",
        big: money(flows.byType.total),
        text: `obligated for work in ${esc(c.inName)} in federal fiscal ${flows.fiscalYear}`,
      }),
    );
  const audits = c.data.findings.byPlace.get(c.file.place.id);
  const latest = audits?.audits[0];
  if (audits !== undefined)
    cards.push(
      linkCard({
        href: `/${findingsPath(c.file.place.slug)}/`,
        eyebrow: "What auditors found",
        big:
          latest === undefined
            ? "No audit on file"
            : `${count(latest.counts.findings)} finding${latest.counts.findings === 1 ? "" : "s"}`,
        text:
          latest === undefined
            ? "The Federal Audit Clearinghouse has no recent single audit for this government"
            : `in the latest single audit of federal programs${latest.counts.repeatFindings > 0 ? `, ${count(latest.counts.repeatFindings)} of them repeats` : ""}`,
      }),
    );
  // A state's third card is its transparency evidence; a city's (and DC's, without one) its debt.
  const transparency = transparencyLinkCard(c.data, c.file);
  if (transparency !== "") cards.push(transparency);
  const debtNow = c.latest.debtOutstanding;
  if (transparency === "" && debtNow.kind === "value")
    cards.push(
      linkCard({
        href: tabHref(c, "debt"),
        eyebrow: extras(c.data, c.file).pensionsFor(c.scope) === null ? "Debt" : "Pensions & debt",
        big: money(debtNow.amount),
        text: `owed on bonds and other borrowing at the end of ${esc(c.fy)}`,
      }),
    );
  // The place's other datasets, each a card when its file is here (checkbook, budget, workforce).
  cards.push(...extraLinkCards(c, (key) => tabHref(c, key)));
  const pension = extras(c.data, c.file).pensionsFor(c.scope);
  if (pension !== null && transparency !== "")
    cards.push(
      linkCard({
        href: tabHref(c, "debt"),
        eyebrow: "Pensions & debt",
        big: debtNow.kind === "value" ? money(debtNow.amount) : "Pensions",
        text: `owed at the end of ${esc(c.fy)}, with the public pension systems' assets, members and funded status`,
      }),
    );
  const deep = deepLinkFor(c.file.place.id);
  if (deep !== undefined)
    cards.push(
      linkCard({
        href: deep.href,
        eyebrow: "Go deeper",
        big: deep.name,
        text: esc(deep.line),
        external: true,
        wide: true,
      }),
    );
  return `${cards.length === 0 ? "" : grid(3, ...cards)}${citySingleAudit(c.data, c.file)}`;
}

function compareChips(c: Context): string {
  if (c.file.place.kind === "state") {
    const names = new Map(states(c.data).map((s) => [s.place.slug, s.place.name]));
    const near = neighbors(c.file.place.slug)
      .filter((n) => names.has(n))
      .sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b));
    const list = cities(c.data).filter((p) => p.place.stateId === c.file.place.id);
    const compare =
      near.length === 0
        ? ""
        : `<nav class="jump" aria-label="Compare ${esc(c.inName)} with a neighboring state">${near
            .map(
              (n) =>
                `<a href="${esc(comparePath([c.file.place.slug, n], c.scope === "state_government" ? "state_government" : undefined))}">${esc(c.name)} and ${esc(names.get(n) ?? n)}</a>`,
            )
            .join("")}</nav>`;
    const cityChips =
      list.length === 0
        ? ""
        : `<nav class="jump" aria-label="Cities in ${esc(c.name)}">${list
            .slice(0, 6)
            .map((p) => `<a href="/${esc(p.place.slug)}/">${esc(p.place.name)}</a>`)
            .join(
              "",
            )}${list.length > 6 ? `<a href="/${esc(c.file.place.slug)}/cities/">All cities</a>` : ""}</nav>`;
    return [
      compare === "" ? "" : `<h2 class="chips-h">Compare</h2>${compare}`,
      cityChips === "" ? "" : `<h2 class="chips-h">Cities in ${esc(c.name)}</h2>${cityChips}`,
    ].join("");
  }
  if (c.file.place.kind === "city") {
    const state = c.data.places.find((p) => p.place.id === c.file.place.stateId);
    if (state === undefined) return "";
    return `<h2 class="chips-h">${esc(state.place.name)}</h2><nav class="jump" aria-label="${esc(state.place.name)}"><a href="/${esc(state.place.slug)}/">${esc(state.place.name)} state government</a>${placeScopes(state).includes("state_and_local") ? `<a href="/${esc(scopeBase(state, "state_and_local"))}/">${esc(state.place.name)} state and local governments</a>` : ""}</nav>`;
  }
  return "";
}

function cantShow(c: Context): string {
  const x = extras(c.data, c.file);
  const items = [
    x.checkbook === null
      ? "<li>Who was paid: Census counts spending by category, not payments to anyone.</li>"
      : `<li>Who was paid is on the <a href="${tabHref(c, "agencies")}">Payees</a> tab, from the government's own payment records: a different measure from these figures.</li>`,
    `<li>Whether spending was proper. That's the auditors' job: see <a href="/${esc(findingsPath(c.file.place.slug))}/">Audits</a>.</li>`,
    x.budgets.length === 0
      ? "<li>This year: Census publishes about two years after a fiscal year ends.</li>"
      : `<li>This year: Census publishes about two years after a fiscal year ends, so the ${x.budgets.every(isBienniumOnly) ? "latest two-year budget" : "plan for this year"} is on <a href="${tabHref(c, "budget")}">Budget</a>, from the government's own books.</li>`,
    x.workforceFor(c.scope) === null
      ? ""
      : `<li>Who does the work: employees and their March pay are on <a href="${tabHref(c, "workforce")}">Workforce</a>, a different measure from spending.</li>`,
    x.pensionsFor(c.scope) === null
      ? "<li>Future pension promises: debt here is borrowing only.</li>"
      : `<li>Future pension promises: debt here is borrowing only; pension systems' assets and funded status are on <a href="${tabHref(c, "debt")}">Pensions &amp; debt</a>.</li>`,
    "<li>Utilities, liquor stores and pension funds a government runs as businesses: Census general spending leaves them out by definition.</li>",
  ];
  return note(
    `<ul>${items.join("")}</ul><p><a href="${tabHref(c, "sources")}">Every source and note</a></p>`,
    "What these numbers can't show",
    2,
  );
}

function renderOverview(c: Context): string {
  const body = `${firstScreen(c)}
${switcher(c)}
${stack(overviewKpis(c), grid(2, whereItGoes(c), whereItComesFrom(c)), linkCards(c), compareChips(c), cantShow(c))}`;
  const label = placeLabel(c.data, c.file);
  const scopeWords =
    c.file.place.kind === "city" ? c.govNoun : SCOPE_LABELS[c.scope].short.toLowerCase();
  return frame(
    c,
    "overview",
    "Overview",
    c.file.place.kind === "city"
      ? `Where public money in ${label} comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`
      : `Where ${possessiveName(c.name)} public money comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`,
    body,
  );
}

// ---------- Where it comes from / Where it goes (§4.2) ----------

/** Taxes, money from other governments, and charges and other: the three kinds of revenue. */
function revenueMix(c: Context): string {
  const by = c.latest.revenue.bySource;
  const sum = (keys: readonly string[]) =>
    keys.reduce((s, k) => {
      const a = by[k as keyof typeof by];
      return s + (a.kind === "value" && a.amount > 0 ? a.amount : 0);
    }, 0);
  const taxes = sum([
    "property_tax",
    "sales_tax",
    "individual_income_tax",
    "corporate_income_tax",
    "other_taxes",
  ]);
  const aid = sum(["federal_aid", "state_aid", "local_aid"]);
  const other = sum([
    "charges_fees",
    "utility_revenue",
    "insurance_trust_revenue",
    "other_revenue",
  ]);
  const all = taxes + aid + other;
  if (all <= 0) return "";
  const part = (label: string, amount: number) => ({
    label,
    amount,
    value: `${esc(money(amount))} (${esc(percent(amount / all))})`,
  });
  return card({
    id: "kinds",
    title: "Taxes, aid and charges",
    cap: `The ${esc(c.fy)} sources in three groups: taxes ${esc(c.their === "its" ? "it" : "they")} collected, money from other governments, and charges and everything else.`,
    body: mixBar(
      [part("Taxes", taxes), part("From other governments", aid), part("Charges and other", other)],
      `Taxes ${money(taxes)}, from other governments ${money(aid)}, charges and other ${money(other)}`,
    ),
  });
}

/** The full table of sources or categories: latest, per resident, share, long change, trend. */
function everyRow(c: Context, kind: "spending" | "revenue"): string {
  const pop = people(c);
  const first = c.records.find((r) => r.spending.total.kind === "value") ?? c.records[0];
  const d = deflator(c.data, c.file.place.fiscalYear, c.latest.fiscalYear);
  const entries = (r: FinanceRecord) =>
    kind === "spending" ? spendingEntries(c, r) : revenueEntries(c, r);
  const latest = entries(c.latest);
  const total = kind === "spending" ? c.latest.spending.total : c.latest.revenue.total;
  const totalAmount = total.kind === "value" ? total.amount : null;
  // Earlier years need only their amounts, not their receipts.
  const amountOf = (r: FinanceRecord, key: string): Amount | undefined =>
    kind === "spending"
      ? r.spending.byFunction[key as SpendingFunction]
      : r.revenue.bySource[key as RevenueSource];
  const byYear = c.records.map((r) => ({
    r,
    map: { get: (key: string) => amountOf(r, key) },
  }));
  const clean =
    first !== undefined &&
    !estimated(first) &&
    !estimated(c.latest) &&
    !understated(first, kind) &&
    !understated(c.latest, kind);
  // A real zero is named once under the table, never listed as "$0" (review M4).
  const isZero = (e: { part: Part }) =>
    e.part.amount.kind === "value" && e.part.amount.amount === 0;
  const zeros = latest.filter(isZero).map((e) => e.part.label);
  const rows = latest
    .filter((e) => e.part.amount.kind !== "not_applicable" && !isZero(e))
    .map((e) => {
      const a = e.part.amount;
      const perRes =
        a.kind === "value" && pop !== null
          ? showPerPerson(a, pop)
          : a.kind === "value"
            ? { kind: "not_reported" as const }
            : show(a);
      const share =
        a.kind === "value" && totalAmount !== null && totalAmount > 0
          ? a.amount / totalAmount
          : null;
      // Per resident after inflation, from the first year to the latest, only between clean years.
      const firstAmt =
        first === undefined ? undefined : byYear.find((y) => y.r === first)?.map.get(e.key);
      const firstPop = first === undefined ? null : population(c.file, first.fiscalYear);
      let change: number | null = null;
      if (
        clean &&
        d !== null &&
        first !== undefined &&
        firstAmt?.kind === "value" &&
        a.kind === "value" &&
        firstPop !== null &&
        pop !== null &&
        firstAmt.amount > 0
      ) {
        const then = d.adjust(
          { kind: "value", amount: firstAmt.amount / firstPop },
          first.fiscalYear,
        );
        if (then.kind === "value" && then.amount > 0) change = a.amount / pop / then.amount - 1;
      }
      const spark = sparkline(
        byYear.map((y) => {
          const v = y.map.get(e.key);
          const p = population(c.file, y.r.fiscalYear);
          if (v?.kind !== "value" || p === null || d === null) return null;
          const adj = d.adjust({ kind: "value", amount: v.amount / p }, y.r.fiscalYear);
          return adj.kind === "value" ? adj.amount : null;
        }),
      );
      const words = (disp: Display) =>
        disp.kind === "value"
          ? esc(disp.text)
          : `<span class="muted">${esc(surfaceText(disp))}</span>`;
      return {
        name: e.part.label,
        cells: [
          esc(e.part.label),
          figure({
            display: show(a),
            label: `${e.part.label}, ${c.fy}`,
            size: "small",
            receipt: e.part.receipt,
            whyHref: "/methods/#missing",
          }),
          words(perRes),
          share === null ? `<span class="muted">—</span>` : esc(percent(share)),
          change === null ? `<span class="muted">Not compared</span>` : esc(wholeChange(change)),
          spark === "" ? "" : spark,
        ],
        values: { amount: a.kind === "value" ? a.amount : null, change },
      };
    });
  const firstLabel = first === undefined ? "" : fyOf(c, first.fiscalYear);
  const table = sortTable({
    id: `every-${kind}`,
    caption: kind === "spending" ? `Every category, ${c.fy}` : `Every source, ${c.fy}`,
    columns: [
      { label: kind === "spending" ? "Category" : "Source" },
      { label: capital(c.fy), numeric: true },
      { label: "Per resident", numeric: true },
      { label: "Share", numeric: true },
      { label: `Since ${firstLabel}, per resident after inflation`, numeric: true },
      { label: "Trend" },
    ],
    rows,
    sorts: [
      { id: "amount", label: "Largest" },
      { id: "name", label: "Name" },
      { id: "change", label: "Change" },
    ],
  });
  const why = clean
    ? `The change compares per-resident amounts in ${d?.label ?? "each year's dollars"} between ${esc(firstLabel)} and ${esc(c.fy)}. The trend line shows that per-resident amount in every year.`
    : `No change is shown: ${esc(firstLabel)} or ${esc(c.fy)} is mostly Census's estimate or known to be understated, so a change would be the estimate's as much as the government's.`;
  return card({
    id: kind === "spending" ? "every-category" : "every-source",
    title: kind === "spending" ? "Every category" : "Every source",
    cap: why,
    body: `${table}${zeros.length === 0 ? "" : `<p class="cap">None recorded in ${esc(c.fy)}: ${esc(listWords(zeros))}.</p>`}`,
  });
}

function trendCard(c: Context, kind: "spending" | "revenue"): string {
  if (c.records.length < 2) return "";
  const chart = trendPair(c.data, {
    id: `trend-${kind}`,
    title: kind === "spending" ? "Spending" : "Revenue",
    description: "Total each fiscal year.",
    points: c.records.map((r) => ({
      year: r.fiscalYear,
      amount: kind === "spending" ? r.spending.total : r.revenue.total,
    })),
    valueLabel: kind === "spending" ? "Spending" : "Revenue",
    fy: c.file.place.fiscalYear,
    notes: yearNotes(c, kind),
  });
  return card({
    id: `how-${kind}-changed`,
    title: kind === "spending" ? "How spending has changed" : "How revenue has changed",
    cap: `Fiscal ${c.records[0]?.fiscalYear ?? ""} to ${c.latest.fiscalYear}. After inflation by default; each year's own dollars a tap away.`,
    body: chart,
  });
}

function renderCategoryTab(c: Context, kind: "spending" | "revenue"): string {
  const who = capitalFirst(possessive(c.who));
  const title = kind === "spending" ? `Where ${who} money goes` : `Where ${who} money comes from`;
  const head = pageHead({
    above: asof(c),
    title,
    sub:
      kind === "spending"
        ? `${esc(capital(c.fy))} spending by category, from Census. <a href="/${esc(scopeBase(c.file, c.scope))}/#where-it-goes">Your household's share →</a>`
        : `${esc(capital(c.fy))} revenue by source, from Census.`,
    control: switcher(c),
  });
  const parts = (
    kind === "spending" ? spendingEntries(c, c.latest) : revenueEntries(c, c.latest)
  ).map((e) => e.part);
  const hundred = parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0)
    ? card({
        id: "of-every-100",
        title:
          kind === "spending"
            ? `Of every $100 ${c.their === "its" ? "it" : "they"} spent`
            : `Of every $100 ${c.their === "its" ? "it" : "they"} took in`,
        className: "per100-card",
        body: perHundredBar({
          title:
            kind === "spending"
              ? `Of every $100 ${c.their === "its" ? "it" : "they"} spent`
              : `Of every $100 ${c.their === "its" ? "it" : "they"} took in`,
          parts: positive(parts),
          level: 3,
        }),
        foot: chips(
          chip(
            c.data,
            c.latest,
            `${kind}.total`,
            `${kind === "spending" ? "Spending" : "Revenue"}, ${c.fy}`,
            kind,
          ),
        ),
      })
    : "";
  // The year's breakdown beside its trend (two columns on wide screens, as the federal tabs),
  // so both sit in the first screen; then the groups and the full table.
  const body = `${head}${stack(
    grid(2, hundred, trendCard(c, kind)),
    kind === "revenue" ? revenueMix(c) : responsibilities(c),
    kind === "revenue" ? taxBreaksLine(c) : "",
    everyRow(c, kind),
    kind === "revenue" ? federalAidPointer(c) : "",
  )}`;
  return frame(
    c,
    kind,
    kind === "spending" ? "Where it goes" : "Where it comes from",
    `${title}: every ${kind === "spending" ? "category" : "source"} in ${c.fy}, per resident, its share and how it has changed, with each figure linked to Census.`,
    body,
  );
}

// ---------- Debt, Federal money, Cities, Sources ----------

function renderDebt(c: Context): string {
  const pensions = pensionsSection(c);
  const title = pensions === "" ? "Debt" : "Pensions and debt";
  const head = pageHead({
    above: asof(c),
    title,
    sub:
      pensions === ""
        ? `What ${esc(c.who)} owed at the end of each fiscal year, from Census.`
        : `What ${esc(c.who)} owed on bonds and other borrowing, from Census's finance survey, and its public pension systems, from Census's pension survey. Two surveys, each with its own year; pension figures are never added to debt.`,
    control: switcher(c),
  });
  return frame(
    c,
    "debt",
    pensions === "" ? "Debt" : "Pensions & debt",
    `Debt outstanding for ${c.who}, each year, from Census${pensions === "" ? "" : ", and its public pensions"}.`,
    `${head}${stack(
      debt(c),
      pensions === "" ? "" : section({ id: "pensions", title: "Pensions", body: pensions }),
    )}`,
  );
}

/** A tab built from a dataset beyond Census finances, in the place's frame. */
function renderExtra(
  c: Context,
  key: TabKey,
  title: string,
  body: string,
  description: string,
): string {
  return body === "" ? "" : frame(c, key, title, description, body);
}

function renderFederalMoney(c: Context): string {
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  if (flows === undefined) return "";
  // USAspending's federal fiscal year, not the Census year the other tabs' stamp names.
  const head = pageHead({
    above: dataStamp({
      through: `federal fiscal ${flows.fiscalYear}`,
      updated: c.data.updated,
      href: "/corrections/",
    }),
    title: "Federal money",
    sub: `Federal awards obligated for work in ${esc(c.inName)}, from USAspending. A different measure and year from the Census figures on the other tabs.`,
  });
  return frame(
    c,
    "federal-money",
    "Federal money",
    `Federal grants, contracts and other awards for work in ${c.inName}, by program and type, from USAspending.`,
    `${head}${flowsSection(c, flows)}`,
  );
}

function renderCities(c: Context): string {
  const list = cities(c.data).filter((p) => p.place.stateId === c.file.place.id);
  const rows = list.map((p) => {
    const h = headline(p, "city_government");
    const record =
      h === null
        ? undefined
        : p.records.find((r) => r.scope === "city_government" && r.fiscalYear === h.year);
    const pop = h === null ? null : population(p, h.year);
    const fy = h === null ? "" : fiscalYear(h.year, p.place.fiscalYear);
    const flag =
      h === null
        ? ""
        : h.estimated
          ? " (Census estimate)"
          : h.understated
            ? " (Census counts less than the city's audit)"
            : "";
    const missing = `<span class="muted">Not reported</span>`;
    return {
      name: p.place.name,
      cells: [
        `<a href="/${esc(p.place.slug)}/">${esc(p.place.name)}</a>`,
        pop === null || record === undefined
          ? missing
          : figure({
              display: show({ kind: "value", amount: pop }, "count"),
              label: `Population of ${p.place.name}, ${fy}`,
              size: "small",
              receipt: receiptRows(c.data, record, "population"),
            }),
        record === undefined || h?.perResident == null
          ? missing
          : `${figure({ display: showPerPerson(record.spending.total, pop), label: `${p.place.name}: spending per resident, ${fy}`, size: "small", receipt: receiptRows(c.data, record, "spending.total") })}${esc(flag)}`,
        esc(fy),
      ],
      values: { pop, per: h?.perResident ?? null },
    };
  });
  const table = sortTable({
    id: "cities-table",
    caption: `Cities in ${c.name}`,
    columns: [
      { label: "City" },
      { label: "Population", numeric: true },
      { label: "Spent per resident", numeric: true },
      { label: "Year" },
    ],
    rows,
    // Highest spending per resident first: the comparison the page is for.
    sorts: [
      { id: "per", label: "Per resident" },
      { id: "pop", label: "Population" },
      { id: "name", label: "Name" },
    ],
  });
  const head = pageHead({
    above: asof(c),
    title: `Cities in ${c.name}`,
    sub: "City governments only. Their budgets are part of the state-and-local figures, not the state government's.",
  });
  // Under the Local tab where the state has one (tabs.ts): the page stays, the tab is Local.
  const under = tabsFor(c.data, c.file, c.scope).some((t) => t.key === "local")
    ? "local"
    : "cities";
  return frame(
    c,
    under,
    "Cities",
    `The cities in ${c.name} on this site, with spending per resident.`,
    `${head}${stack(card({ id: "cities", title: "Every city", body: table }))}`,
  );
}

/**
 * The coverage list (§4.2 Sources): "Included" for what the tabs show, "Coming" when the file or
 * a pipeline for it is in the repository and its tab isn't built yet, "Not available" otherwise.
 */
function coverageOf(c: Context): GapItem[] {
  const x = extras(c.data, c.file);
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  const audits = c.data.findings.byPlace.get(c.file.place.id);
  const years = c.records.map((r) => r.fiscalYear);
  const span = `${Math.min(...years)} to ${Math.max(...years)}`;
  const avail = c.data.availability;
  const id = c.file.place.id;
  const stateSlug =
    c.file.place.kind === "state"
      ? c.file.place.slug
      : (c.data.places.find((p) => p.place.id === c.file.place.stateId)?.place.slug ?? "");
  const cityName = c.file.place.slug.split("/").at(-1) ?? "";
  const checkbookPipe =
    c.file.place.kind === "state"
      ? avail?.checkbookPipelines.has(stateSlug) === true
      : avail?.checkbookPipelines.has(cityName) === true;
  const budgetPipe =
    avail?.budgetPipelines.has(id) === true ||
    (c.file.place.kind === "state" && avail?.budgetPipelines.has(stateSlug) === true);
  const coming = (title: string, why: string): GapItem => ({
    status: "coming",
    title,
    body: `<p>${why}</p>`,
  });
  const items: GapItem[] = [
    {
      status: "included",
      title: "Census government finances",
      body: `<p>Revenue, spending and debt, fiscal ${esc(span)}.</p>${chips(chip(c.data, c.latest, "spending.total", `Spending, ${c.fy}`, "spending"))}`,
    },
    {
      status: "included",
      title: "Census population estimates",
      body: `<p>July 1 of each year, for every per-resident figure.</p>${chips(chip(c.data, c.latest, "population", `Population, ${c.fy}`, "population"))}`,
    },
    {
      status: c.data.cpi === null ? "not_available" : "included",
      title: "Consumer prices (BLS CPI-U)",
      body: `<p>Averaged over each fiscal year's months, to adjust for inflation.${
        c.data.cpi === null ? "" : ` ${esc(pricesUpdated(c.data) ?? "")}`
      }</p>`,
    },
    flows === undefined
      ? {
          status: "not_available",
          title: "Federal awards (USAspending)",
          body: "<p>No federal awards file for this place.</p>",
        }
      : {
          status: "included",
          title: "Federal awards (USAspending)",
          body: `<p>Federal fiscal ${flows.fiscalYear}. <a href="${tabHref(c, "federal-money")}">Federal money</a></p>`,
        },
    audits === undefined
      ? {
          status: "not_available",
          title: "Single audits (Federal Audit Clearinghouse)",
          body: "<p>No findings file for this place.</p>",
        }
      : {
          status: "included",
          title: "Single audits (Federal Audit Clearinghouse)",
          body: `<p><a href="/${esc(findingsPath(c.file.place.slug))}/">Audits</a></p>`,
        },
    x.checkbook !== null
      ? {
          status: "included",
          title: "Checkbook (payments)",
          body: `<p>${noteHtml(x.checkbook.basis)} <a href="${tabHref(c, "agencies")}">Payees</a></p>`,
        }
      : gapFor(c, "checkbook") === undefined &&
          (avail?.files.checkbooks.has(id) === true || checkbookPipe)
        ? coming(
            "Checkbook (payments)",
            `Payment records are being read and checked; until then, <a href="${tabHref(c, "agencies")}">Payees</a> says they haven't been added yet.`,
          )
        : {
            status: "not_available",
            title: "Checkbook (payments)",
            body: gapSentence(c, "checkbook", tabHref(c, "agencies")),
          },
    x.workforceFor(c.scope) !== null
      ? {
          status: "included",
          title: "Public employees (Census ASPEP)",
          body: `<p><a href="${tabHref(c, "workforce")}">Workforce</a></p>`,
        }
      : avail?.files.workforce.has(id) === true
        ? coming(
            "Public employees (Census ASPEP)",
            "Employees and March payroll by function; the Workforce tab appears when it is built.",
          )
        : {
            status: "not_available",
            title: "Public employees (Census ASPEP)",
            body: "<p>Census has no employment figures for this government.</p>",
          },
    // The government's own payroll file, in the scope it describes (pages/payroll.ts).
    ...(c.scope !== payrollScope(c.file)
      ? []
      : [
          x.payrollFor(c.scope) !== null
            ? ({
                status: "included",
                title: "Payroll (the government's own files)",
                body: `<p><a href="${tabHref(c, "workforce")}">Workforce</a>: employees, salaries and overtime by agency and job title. People are never named.</p>`,
              } as const)
            : ({
                status: "not_available",
                title: "Payroll (the government's own files)",
                body:
                  x.workforceFor(c.scope) === null
                    ? gapFor(c, "payroll") === undefined
                      ? "<p>Not added yet.</p>"
                      : `<p>${esc(gapFor(c, "payroll")?.text ?? "")}</p>`
                    : gapSentence(c, "payroll", `${tabHref(c, "workforce")}#why-payroll`),
              } as const),
        ]),
    x.pensionsFor(c.scope) !== null
      ? {
          status: "included",
          title: "Public pensions (Census ASPP)",
          body: `<p><a href="${tabHref(c, "debt")}">Pensions &amp; debt</a></p>`,
        }
      : avail?.files.pensions.has(id) === true
        ? coming(
            "Public pensions (Census ASPP)",
            "Pension systems' assets, members and funded status; they join the Debt tab when it is built.",
          )
        : {
            status: "not_available",
            title: "Public pensions (Census ASPP)",
            body: "<p>No pension file for this place.</p>",
          },
    x.budgets.length > 0
      ? {
          status: "included",
          title: "Budget books",
          body: `<p><a href="${tabHref(c, "budget")}">Budget</a></p>`,
        }
      : gapFor(c, "budget") === undefined && (avail?.files.budgets.has(id) === true || budgetPipe)
        ? coming(
            "Budget books",
            `What was proposed and adopted, read from the government's own books; until then, <a href="${tabHref(c, "budget")}">Budget</a> says they haven't been added yet.`,
          )
        : {
            status: "not_available",
            title: "Budget books",
            body: gapSentence(c, "budget", tabHref(c, "budget")),
          },
  ];
  if (c.file.place.kind === "state")
    items.push(
      x.transparency
        ? {
            status: "included",
            title: "Transparency evidence",
            body: `<p><a href="${tabHref(c, "transparency")}">Transparency</a></p>`,
          }
        : {
            status: "included",
            title: "Transparency evidence",
            body: `<p><a href="/transparency/${esc(c.file.place.slug)}/">What ${esc(c.name)} publishes</a></p>`,
          },
    );
  // No national source of General Fund and rainy-day fund balances can be used (gap 5,
  // docs/fiscal-method.md): the Sources tab says why, with the state's own report to look at.
  const fiscal = c.file.place.kind === "state" ? gapFor(c, "fiscal") : undefined;
  if (fiscal !== undefined)
    items.push({
      status: "not_available",
      title: "General Fund and rainy-day fund balances",
      body: `<p>${esc(fiscal.text)}</p>${seeIt(fiscal)}`,
    });
  return items;
}

function renderSources(c: Context): string {
  const scopes = placeScopes(c.file);
  const all = scopes.flatMap((s) => series(c.file, s).map((r) => ({ s, r })));
  const years = [...new Set(all.map((x) => x.r.fiscalYear))].sort((a, b) => b - a);
  const notesOf = (x: (typeof all)[number]) =>
    readerNotes(x.r.notes).filter(
      (n) => !(soleGovernment(c.file) && /^State and local governments combined\b/.test(n)),
    );
  // A note every year of a scope carries is said once, above the years, instead of in each.
  const every = new Map(
    scopes.map((s) => {
      const records = all.filter((x) => x.s === s);
      const counts = new Map<string, number>();
      for (const x of records)
        for (const n of new Set(notesOf(x))) counts.set(n, (counts.get(n) ?? 0) + 1);
      const shared =
        records.length < 2
          ? []
          : [...counts].filter(([, k]) => k === records.length).map(([n]) => n);
      return [s, new Set(shared)] as const;
    }),
  );
  const scopeHead = (s: Scope) =>
    scopes.length > 1 ? `<h4 class="notes-scope">${esc(SCOPE_LABELS[s].short)}</h4>` : "";
  const common = scopes
    .map((s) => {
      const list = [...(every.get(s) ?? [])].map((n) => `<li>${noteHtml(n)}</li>`).join("");
      return list === "" ? "" : `${scopeHead(s)}<ul class="notes">${list}</ul>`;
    })
    .join("");
  const notes = years
    .map((y, i) => {
      let count = 0;
      const blocks = all
        .filter((x) => x.r.fiscalYear === y)
        .map((x) => {
          const own = notesOf(x).filter((n) => !(every.get(x.s)?.has(n) ?? false));
          count += own.length;
          const list = own.map((n) => `<li>${noteHtml(n)}</li>`).join("");
          return list === "" ? "" : `${scopeHead(x.s)}<ul class="notes">${list}</ul>`;
        })
        .join("");
      if (blocks === "") return "";
      // Each year folds; the newest is open. Links to a year (#fy2021) open it (interactions.ts).
      return `<details class="notes-year" id="fy${y}"${i === 0 ? " open" : ""}><summary><h3>${esc(capital(fiscalYear(y, c.file.place.fiscalYear)))}</h3><span class="notes-count">${count} ${count === 1 ? "note" : "notes"}</span></summary>${blocks}</details>`;
    })
    .join("");
  const everyYear =
    common === ""
      ? ""
      : `<section class="notes-year notes-every" aria-labelledby="fy-every-h"><h3 id="fy-every-h">Every year</h3>${common}</section>`;
  const head = pageHead({
    above: asof(c),
    title: "Sources",
    sub: `Every dataset behind ${esc(possessiveName(c.name))} pages, what each covers, and every note on the figures.`,
  });
  const links = `<ul class="notes"><li><a href="/methods/">How we count</a></li><li><a href="/corrections/">Corrections</a></li><li><a href="/glossary/">Glossary</a></li><li><a href="/data/places/${esc(c.file.place.id)}.json">Download this place's Census data (JSON)</a></li></ul>`;
  const body = `${head}${stack(
    card({ id: "coverage", title: "What's here", body: gapList(coverageOf(c)) }),
    card({
      id: "about",
      title: "About these numbers",
      cap: "Census's notes and ours, by year, newest first. Charts ring the years these notes explain.",
      body:
        notes === "" && everyYear === ""
          ? "<p>No notes on these records.</p>"
          : `<div>${everyYear}${notes}</div>`,
    }),
    card({ id: "links", title: "Methods and downloads", body: links }),
    compareChips(c),
  )}`;
  return frame(
    c,
    "sources",
    "Sources",
    `Where every figure for ${placeLabel(c.data, c.file)} comes from, with notes on each year.`,
    body,
  );
}

// ---------- Every page of a place ----------

/** Every page for one place: its Overview and tabs, per scope where a tab has one. */
export function renderPlace(data: SiteData, file: PlaceFile): RenderedPage[] {
  const scopes = placeScopes(file);
  const pages: RenderedPage[] = [];
  scopes.forEach((scope, i) => {
    const c = makeContext(data, file, scope);
    for (const tab of tabsFor(data, file, scope)) {
      if (!tab.scoped && i > 0) continue;
      const html =
        tab.key === "overview"
          ? renderOverview(c)
          : tab.key === "revenue"
            ? renderCategoryTab(c, "revenue")
            : tab.key === "spending"
              ? renderCategoryTab(c, "spending")
              : tab.key === "debt"
                ? renderDebt(c)
                : tab.key === "federal-money"
                  ? renderFederalMoney(c)
                  : tab.key === "cities"
                    ? renderCities(c)
                    : tab.key === "sources"
                      ? renderSources(c)
                      : tab.key === "agencies"
                        ? renderExtra(
                            c,
                            "agencies",
                            "Agencies & payees",
                            agenciesTab(c),
                            `Who ${c.name}'s government paid, by agency, category and payee, from its checkbook. People are never named.`,
                          ) ||
                          renderExtra(
                            c,
                            "agencies",
                            "Agencies & payees",
                            agenciesGapTab(c),
                            `Why there's no checkbook for ${c.inName} on this site, where to look for it, and what the site shows instead.`,
                          )
                        : tab.key === "workforce"
                          ? renderExtra(
                              c,
                              "workforce",
                              "Workforce",
                              workforceTab(c),
                              `Employees and March payroll of ${c.who}, by function, from Census.`,
                            )
                          : tab.key === "budget"
                            ? renderExtra(
                                c,
                                "budget",
                                "Budget",
                                budgetTab(c),
                                `What ${c.name}'s government proposed and adopted, with the timeline, departments and revenue, from its budget books.`,
                              ) ||
                              renderExtra(
                                c,
                                "budget",
                                "Budget",
                                budgetGapTab(c),
                                `Why there's no budget for ${c.inName} on this site, where to look for it, and what the site shows instead.`,
                              )
                            : tab.key === "local"
                              ? renderExtra(
                                  c,
                                  "local",
                                  "Local governments",
                                  localTab(c),
                                  `Every county, city, township, special district and school district in ${c.name}: spending, revenue, debt and employees by year, from Census.`,
                                ) ||
                                renderExtra(
                                  c,
                                  "local",
                                  "Local governments",
                                  localGapTab(c),
                                  `Why ${c.name}'s local governments aren't on this site yet, and what it shows instead.`,
                                )
                              : "";
      if (html !== "") pages.push({ path: tab.path, html });
      // The payroll layer's own pages under the Workforce tab: agencies, divisions, job titles.
      const payroll = tab.key === "workforce" ? extras(data, file).payrollFor(scope) : null;
      if (payroll !== null && html !== "")
        for (const p of payrollPages(c, payroll))
          pages.push({ path: p.path, html: frame(c, "workforce", p.title, p.description, p.body) });
      // The Local tab's pages: the largest local governments, and the state's cities on this site.
      if (tab.key === "local" && html !== "") {
        for (const p of localPages(c))
          pages.push({ path: p.path, html: frame(c, "local", p.title, p.description, p.body) });
        if (cities(data).some((x) => x.place.stateId === file.place.id))
          pages.push({ path: `${file.place.slug}/cities`, html: renderCities(c) });
      }
      // Grants to organizations, under the Payees tab: every state and city (pages/grants.ts).
      const grants = tab.key === "agencies" && html !== "" ? grantsPage(c) : null;
      if (grants !== null)
        pages.push({
          path: grants.path,
          html: frame(c, "agencies", grants.title, grants.description, grants.body),
        });
      // Contracts and purchasing, under the Payees tab: places with their own data (pages/contracts.ts).
      const contracts = tab.key === "agencies" && html !== "" ? contractsPage(c) : null;
      if (contracts !== null)
        pages.push({
          path: contracts.path,
          html: frame(c, "agencies", contracts.title, contracts.description, contracts.body),
        });
      // Tax breaks, under the Revenue tab: a state's tax expenditure report (pages/tax-breaks.ts).
      const taxBreaks =
        tab.key === "revenue" && c.scope === "state_government" && html !== ""
          ? taxBreaksPage(c)
          : null;
      if (taxBreaks !== null)
        pages.push({
          path: taxBreaks.path,
          html: frame(c, "revenue", taxBreaks.title, taxBreaks.description, taxBreaks.body),
        });
      // Capital budgets, plans and projects, under the Budget tab (pages/capital.ts).
      const capital = tab.key === "budget" && html !== "" ? capitalPage(c) : null;
      if (capital !== null)
        pages.push({
          path: capital.path,
          html: frame(c, "budget", capital.title, capital.description, capital.body),
        });
      // The payee ledger's pages under the Payees tab: every payee, and the largest payees.
      const checkbook = tab.key === "agencies" ? extras(data, file).checkbook : null;
      if (checkbook !== null && html !== "")
        for (const p of payeePages(c, checkbook))
          pages.push({ path: p.path, html: frame(c, "agencies", p.title, p.description, p.body) });
      // One page per agency the crosswalk joins (pages/agencies.ts), checkbook or not.
      if (tab.key === "agencies" && html !== "")
        for (const p of agencyPages(c))
          pages.push({ path: p.path, html: frame(c, "agencies", p.title, p.description, p.body) });
    }
  });
  return pages;
}

/** One scope's Overview, for a place file built in a test. */
export function renderScope(data: SiteData, file: PlaceFile, scope: Scope): string {
  return renderOverview(makeContext(data, file, scope));
}
