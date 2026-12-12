// The page for one state (or city), in one scope. The first screen answers three questions in
// plain words: where the money comes from, where it goes and how it has changed. Below: every
// category, the trend, debt and federal money, each figure with its source one tap away.
import { isMissingNote } from "../../pipeline/lib/missing.ts";
import type { FlowsPlaceFile } from "../../schema/flows.ts";
import {
  FUNCTION_SERVICE,
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
  type PlaceFile,
  type RevenueSource,
  type Scope,
  type Service,
  type SpendingFunction,
} from "../../schema/types.ts";
import type { Part } from "../ui/categories.ts";
import { categoryList } from "../ui/components/category-list.ts";
import { answerHeader } from "../ui/components/answer-header.ts";
import { drawer, drawerLink } from "../ui/components/drawer.ts";
import { page } from "../ui/components/frame.ts";
import { glossaryTerm } from "../ui/components/glossary.ts";
import { goDeeper } from "../ui/components/go-deeper.ts";
import { columns, linkList, scopeSwitch, section } from "../ui/components/layout.ts";
import { notApplicable } from "../ui/components/notices.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { statCard } from "../ui/components/stat-card.ts";
import { perHundredBar } from "../ui/components/per-hundred.ts";
import {
  fiscalYear,
  money,
  show,
  showPerPerson,
  type Comparison,
  type Display,
} from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { noteHtml } from "../ui/words.ts";
import {
  cities,
  hasFigures,
  placeLabel,
  population,
  perResident,
  series,
  states,
  value,
  readerNotes,
  type SiteData,
} from "./data.ts";
import {
  CATCH_ALL,
  GLOSSARY,
  revenueLabel,
  SCOPE_LABELS,
  SERVICE_LABELS,
  SPENDING_LABELS,
} from "./labels.ts";
import { realChange, trendPair } from "./inflation.ts";
import { deepLinkFor } from "./deep-links.ts";
import { comparePath, neighbors } from "./neighbors.ts";
import { chip, chips, receiptRows, sourceChip, sourceRows } from "./receipts.ts";
import { findingsSection } from "./findings-card.ts";
import { transparencyBlock } from "./transparency-card.ts";

const FEDERAL_FY = { startMonth: 10, endMonth: 9 };

/** The by-recipient split in city flows files (schema/flows.ts), read structurally. */
interface CityFlows {
  byRecipient?: {
    rows: Record<string, number>;
    total: number;
    cityGovernmentRecipients?: readonly unknown[];
  };
  headline?: number;
}

/**
 * An amount in the awards detail. A negative total is a net figure (cancellations and returns
 * larger than new awards), and says so; the city government's row with no award matched says
 * that instead of "$0", which would read as a counted zero (review I5).
 */
function awardAmount(amount: number, noneFound: boolean): string {
  if (amount < 0) return `${money(amount, { style: "exact" })} (net)`;
  if (amount === 0 && noneFound) return "No awards found";
  return money(amount, { style: "exact" });
}

export interface RenderedPage {
  /** URL path without slashes at either end: "mn", "mn/state-and-local". */
  path: string;
  html: string;
}

/** The scopes a place's page offers, main one first. */
export function scopesOf(file: PlaceFile): Scope[] {
  const order: Scope[] =
    file.place.kind === "city" ? ["city_government"] : ["state_government", "state_and_local"];
  return order.filter((s) => hasFigures(file, s));
}

export function scopePath(file: PlaceFile, scope: Scope): string {
  const [main] = scopesOf(file);
  return scope === main ? file.place.slug : `${file.place.slug}/state-and-local`;
}

export function term(key: keyof typeof GLOSSARY, words?: string): string {
  const entry = GLOSSARY[key];
  if (entry === undefined) return esc(words ?? key);
  return glossaryTerm({
    term: words ?? entry.term,
    definition: entry.definition,
    href: `/glossary/#${key}`,
  });
}

interface Context {
  data: SiteData;
  file: PlaceFile;
  scope: Scope;
  name: string;
  records: FinanceRecord[];
  latest: FinanceRecord;
  previous: FinanceRecord | undefined;
  fy: string;
  /** "Minnesota's state government" */
  who: string;
  their: "its" | "their";
}

function fyOf(c: Pick<Context, "file">, year: number, form: "short" | "long" = "short"): string {
  return fiscalYear(year, c.file.place.fiscalYear, form);
}

function spendingParts(c: Context, record: FinanceRecord): Part[] {
  return SPENDING_FUNCTIONS.map((f) => ({
    label: SPENDING_LABELS[f].list,
    amount: record.spending.byFunction[f],
    catchAll: CATCH_ALL.has(f),
    receipt: receiptRows(c.data, record, `spending.byFunction.${f}`),
  }));
}

/**
 * Aid between levels that can't exist in a scope (aid from the state, for the state itself; any
 * transfer inside state and local, which Census nets out) is left out of lists rather than shown
 * as "not counted", which would suggest something is missing. Real figures always show.
 */
function relevant(scope: Scope, source: RevenueSource, amount: Amount): boolean {
  if (amount.kind === "value") return true;
  if (scope === "state_government") return source !== "state_aid";
  if (scope === "state_and_local") return source !== "state_aid" && source !== "local_aid";
  return true;
}

function revenueParts(c: Context, record: FinanceRecord): Part[] {
  return REVENUE_SOURCES.filter((s) => relevant(c.scope, s, record.revenue.bySource[s])).map(
    (s) => ({
      label: revenueLabel(s, c.file.place.kind).list,
      amount: record.revenue.bySource[s],
      ...(s === "federal_aid" ? { definition: FEDERAL_AID_DEFINITION } : {}),
      catchAll: CATCH_ALL.has(s),
      receipt: receiptRows(c.data, record, `revenue.bySource.${s}`),
    }),
  );
}

/** The two largest named categories, largest first, with their share of the reported total. */
function topTwo<K extends string>(
  keys: readonly K[],
  amounts: Record<K, Amount>,
): { keys: K[]; share: number } {
  const named = keys.filter((k) => !CATCH_ALL.has(k));
  const values = named.flatMap((k) => {
    const a = amounts[k];
    return a.kind === "value" ? [{ k, v: a.amount }] : [];
  });
  const total = keys.reduce((sum, k) => sum + (value(amounts[k]) ?? 0), 0);
  const top = values.sort((a, b) => b.v - a.v).slice(0, 2);
  return {
    keys: top.map((t) => t.k),
    share: total > 0 ? top.reduce((s, t) => s + t.v, 0) / total : 0,
  };
}

/** "mostly from A and B" when the two make up at least half, otherwise "the most from A and B". */
function largest(share: number, words: string[], preposition: string): string {
  const [a, b] = words;
  if (a === undefined || b === undefined) return "";
  const join = a.includes(" and ") ? ` and ${preposition} ` : " and ";
  return `, ${share >= 0.5 ? "mostly" : "the most"} ${preposition} ${a}${join}${b}`;
}

/** Half or more of the record's items or dollars are Census's estimate (schema ImputedShare). */
const estimated = (r: FinanceRecord | undefined): boolean =>
  r?.imputedShare?.mostlyEstimated === true;

/**
 * Census is known to understate part of the record's spending or revenue (schema Understatement),
 * from a check against the government's audited report. With no kind: either.
 */
const understated = (r: FinanceRecord | undefined, kind?: "spending" | "revenue"): boolean =>
  r?.understates?.some((u) => kind === undefined || u.field.startsWith(`${kind}.`)) === true;

/** The headline: "Minnesota's state government spent $60.7 billion in fiscal 2024." */
function sentence(c: Context): string {
  const spent = c.latest.spending.total;
  if (spent.kind !== "value") return `${c.who} hasn't reported its ${c.fy} spending.`;
  // A figure Census estimated is said to be its estimate in the headline itself (review B2).
  if (estimated(c.latest))
    return `Census estimates ${c.who} spent ${money(spent.amount, { words: true })} in ${c.fy}.`;
  // And a total known to be short is said to be Census's count (review I1).
  if (understated(c.latest, "spending"))
    return `Census counts ${money(spent.amount, { words: true })} of spending by ${c.who} in ${c.fy}.`;
  return `${c.who} spent ${money(spent.amount, { words: true })} in ${c.fy}.`;
}

/**
 * Next to the headline when the record is mostly Census's estimate: a parent who reads only the
 * first screen must not take an estimate, or a change made by one, for what the city reported.
 */
function estimateNotice(c: Context): string | undefined {
  const share = c.latest.imputedShare;
  if (share === undefined || !share.mostlyEstimated) return undefined;
  const items =
    share.imputedItems === share.totalItems
      ? `all ${share.totalItems} items`
      : `${share.imputedItems} of the ${share.totalItems} items`;
  return `${icon("info", "icon")}<p>Census estimated most of these figures, because it had no survey response from the city: ${esc(items)} in this record. An estimate isn't the city's own report and can miss large spending. <a href="/glossary/#census-estimate">What a Census estimate is</a> · <a href="#about">Notes on ${esc(c.fy)}</a></p>`;
}

/**
 * Next to the headline when Census is known to leave out part of the record (review I1): the same
 * place and weight as the estimate notice, with what Census counts and what the audit shows.
 */
function understatementNotice(c: Context): string | undefined {
  const found = c.latest.understates;
  if (found === undefined || found.length === 0) return undefined;
  const says = found.map((u) => esc(u.note)).join(" ");
  return `${icon("info", "icon")}<p>Census's figures for ${esc(c.fy)} leave out part of what the city's own audited report shows. ${says} <a href="/methods/#understated">Why Census's figures can fall short</a> · <a href="#about">Notes on ${esc(c.fy)}</a></p>`;
}

/**
 * The one sentence under it, for where the money comes from and goes: "It took in $63 billion,
 * mostly from federal aid and income taxes, and spent the most on Medicaid and welfare and on
 * K–12 schools."
 */
function lede(c: Context): string | undefined {
  const raised = c.latest.revenue.total;
  if (c.latest.spending.total.kind !== "value") return undefined;
  // What an estimate, or a count known to be short, "spent the most on" is Census's shape, not
  // the city's.
  if (estimated(c.latest) || understated(c.latest)) return undefined;
  const out = topTwo(SPENDING_FUNCTIONS, c.latest.spending.byFunction);
  const where = largest(
    out.share,
    out.keys.map((k: SpendingFunction) => SPENDING_LABELS[k].phrase),
    "on",
  );
  const subject = c.their === "its" ? "It" : "They";
  if (raised.kind !== "value")
    return where === "" ? undefined : `${subject} spent${where.slice(1)}.`;
  const inn = topTwo(REVENUE_SOURCES, c.latest.revenue.bySource);
  const from = largest(
    inn.share,
    inn.keys.map((k: RevenueSource) => revenueLabel(k, c.file.place.kind).phrase),
    "from",
  );
  return `${subject} took in ${money(raised.amount, { words: true })}${from}${where === "" ? "" : `, and spent${where.slice(1)}`}.`;
}

function perResidentDisplay(
  c: Context,
  record: FinanceRecord | undefined,
  amount: Amount | undefined,
): Display {
  if (record === undefined || amount === undefined) return { kind: "not_reported" };
  return showPerPerson(amount, population(c.file, record.fiscalYear));
}

function perResidentValue(
  c: Context,
  record: FinanceRecord | undefined,
  pick: (r: FinanceRecord) => Amount,
): number | null {
  if (record === undefined) return null;
  return value(perResident(c.file, record.fiscalYear, pick(record)));
}

/** The change from the year before, after inflation, as the charts show it (inflation.ts). */
function changeFrom(
  c: Context,
  current: number | null,
  previous: number | null,
  label: string,
): Comparison | null {
  if (current === null || previous === null || c.previous === undefined) return null;
  // A change to or from a year Census mostly estimated is the estimate's doing as much as the
  // city's, so no page leads with one (review B2); the same for a year Census is known to
  // understate (review I1).
  if (estimated(c.latest) || estimated(c.previous)) return null;
  if (understated(c.latest) || understated(c.previous)) return null;
  return realChange(
    c.data,
    c.file.place.fiscalYear,
    { year: c.latest.fiscalYear, amount: current },
    { year: c.previous.fiscalYear, amount: previous },
    label,
  );
}

function scopeNote(c: Context): string {
  const name = esc(c.name);
  switch (c.scope) {
    case "state_government":
      return `The state's own budget, including the aid it sends to cities, counties and school districts. Figures are Census ${term("general-spending")}.`;
    case "state_and_local":
      if (soleGovernment(c.file))
        return `${esc(theName(c.name))} has one government and no separate state government. Census counts it as a local government, so its figures sit with state and local ones. Figures are Census ${term("general-spending")}.`;
      return `${name}'s state government plus every city, county, school district and special district in it, with money passed between them counted once. Figures are Census ${term("general-spending")}.`;
    case "city_government":
      return `The city government itself. Schools, transit or other services run by separate governments aren't included. Figures are Census ${term("general-spending")}.`;
    case "federal":
      return "";
  }
}

function switcher(c: Context): string {
  const scopes = scopesOf(c.file);
  if (scopes.length < 2) {
    return `<div class="switch"><p class="switch-note">${scopeNote(c)}</p></div>`;
  }
  return scopeSwitch({
    label: "Which governments",
    options: scopes.map((s) => ({
      label: SCOPE_LABELS[s].short,
      href: `/${scopePath(c.file, s)}/`,
      current: s === c.scope,
    })),
    note: scopeNote(c),
  });
}

/** "Of every $100" for where the money comes from and where it goes, beside the answer. */
function hundreds(c: Context): string {
  const has = (parts: Part[]) =>
    parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0);
  // A share of $100 can't be negative; a rare negative line stays in the full lists below.
  const positive = (parts: Part[]) =>
    parts.filter((p) => p.amount.kind !== "value" || p.amount.amount >= 0);
  const inn = positive(revenueParts(c, c.latest));
  const out = positive(spendingParts(c, c.latest));
  const subject = c.their === "its" ? "it" : "they";
  const as = (kind: "spending" | "revenue") =>
    estimated(c.latest)
      ? ", as Census estimated it"
      : understated(c.latest, kind)
        ? ", as Census counts it"
        : "";
  return [
    has(inn)
      ? perHundredBar({
          title: `Of every $100 ${subject} took in${as("revenue")}`,
          parts: inn,
          level: 2,
        })
      : "",
    has(out)
      ? perHundredBar({
          title: `Of every $100 ${subject} spent${as("spending")}`,
          parts: out,
          level: 2,
        })
      : "",
  ].join("");
}

function firstScreen(c: Context): string {
  const total = c.latest.spending.total;
  const perNow = perResidentValue(c, c.latest, (r) => r.spending.total);
  const perBefore = perResidentValue(c, c.previous, (r) => r.spending.total);
  const prevLabel = c.previous === undefined ? "" : fyOf(c, c.previous.fiscalYear);
  const stamp = `${chips(
    chip(c.data, c.latest, "spending.total", `Spending, ${c.fy}`, "spending"),
    chip(c.data, c.latest, "population", `Population, ${c.fy}`, "population"),
  )}${dataStamp({ through: c.fy, updated: c.data.updated, href: "/corrections/" })}`;
  const header = answerHeader({
    context: `${c.file.place.kind === "city" ? cityContext(c) : c.name} · ${soleGovernment(c.file) ? "District government" : SCOPE_LABELS[c.scope].short} · ${capital(fyOf(c, c.latest.fiscalYear, "long"))}`,
    sentence: sentence(c),
    caveat: estimateNotice(c) ?? understatementNotice(c),
    lede: lede(c),
    display: showPerPerson(total, population(c.file, c.latest.fiscalYear)),
    label: `Spending per resident, ${c.fy}`,
    unit: "spent per resident",
    comparison: changeFrom(c, perNow, perBefore, prevLabel),
    stamp,
    whyHref: "/methods/#missing",
  });
  const first = c.records[0]?.fiscalYear ?? c.latest.fiscalYear;
  const chart =
    c.records.length > 1 && c.records.some((r) => r.spending.total.kind === "value")
      ? trendPair(c.data, {
          id: "trend-per-resident",
          title: `Spending per resident, ${first} to ${c.latest.fiscalYear}`,
          description: "Each fiscal year's spending divided by that year's population.",
          points: c.records.map((r) => ({
            year: r.fiscalYear,
            amount: perResident(c.file, r.fiscalYear, r.spending.total),
          })),
          valueLabel: "Spending per resident",
          fy: c.file.place.fiscalYear,
          level: 2,
        })
      : "";
  // A sister site with more on this place, right after the answer: found by anyone who wants
  // more, and out of the way of anyone who doesn't.
  const deep = deepLinkFor(c.file.place.id);
  const deeper = deep === undefined ? "" : goDeeper({ ...deep, level: 2 });
  return `<div class="first"><div class="first-main">${header}${switcher(c)}</div><div class="first-aside">${hundreds(c)}</div></div>${chart}${deeper}`;
}

function categories(c: Context): string {
  const spend = categoryList({
    title: "Where the money goes",
    description: `${capital(c.fy)} spending by category.`,
    parts: spendingParts(c, c.latest),
    drawerId: "spending-rest",
    context: `, ${c.fy}`,
  });
  const raise = `${categoryList({
    title: "Where the money comes from",
    description: `${capital(c.fy)} revenue by source.`,
    parts: revenueParts(c, c.latest),
    drawerId: "revenue-rest",
    context: `, ${c.fy}`,
  })}${federalAidPointer(c)}`;
  return section({
    id: "categories",
    title: "By category",
    intro:
      "The six biggest categories, then everything else. Tap a number for its exact value and source.",
    body: columns(spend, raise),
  });
}

const FEDERAL_AID_DEFINITION = {
  text: GLOSSARY["federal-aid-paid-directly"]!.definition,
  href: "/glossary/#federal-aid-paid-directly",
};

/**
 * Census's direct federal aid is a real zero for some cities that still get federal awards: money
 * routed through the state counts as state aid. Point to the awards rather than leave "none".
 */
function federalAidPointer(c: Context): string {
  const aid = c.latest.revenue.bySource.federal_aid;
  const flows = c.data.flows.byPlace.get(c.file.place.id) as (CityFlows & object) | undefined;
  if (aid.kind !== "value" || aid.amount !== 0 || (flows?.headline ?? 0) <= 0) return "";
  const year = (flows as FlowsPlaceFile).fiscalYear;
  return `<p class="block-note">${icon("info", "icon")}<span>Census records no ${term("federal-aid-paid-directly")} to ${esc(c.who)} in ${esc(c.fy)}, but USAspending shows federal awards to the city government in federal fiscal ${year}: see <a href="#federal-money">Federal money</a> below.</span></p>`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function totalsCard(c: Context, kind: "spending" | "revenue"): string {
  const pick = (r: FinanceRecord) => (kind === "spending" ? r.spending.total : r.revenue.total);
  const now = pick(c.latest);
  const before = c.previous === undefined ? null : value(pick(c.previous));
  const prevLabel = c.previous === undefined ? "" : fyOf(c, c.previous.fiscalYear);
  const title = kind === "spending" ? "Spending" : "Revenue";
  return statCard({
    title,
    level: 3,
    figures: [
      {
        label: `Total, ${c.fy}`,
        display: show(now),
        comparison: changeFrom(c, value(now), before, prevLabel),
        exactLabel: `${title}, ${c.fy}`,
      },
      {
        label: "Per resident",
        display: perResidentDisplay(c, c.latest, now),
        exactLabel: `${title} per resident, ${c.fy}`,
      },
    ],
    receipt: chip(c.data, c.latest, `${kind}.total`, `${title}, ${c.fy}`),
    whyHref: "/methods/#missing",
  });
}

function trend(c: Context): string {
  const first = c.records[0]?.fiscalYear;
  if (first === undefined || c.records.length < 2) return "";
  const chart = (kind: "spending" | "revenue") =>
    trendPair(c.data, {
      id: `trend-${kind}`,
      title: kind === "spending" ? "Spending" : "Revenue",
      description: "Total each fiscal year.",
      points: c.records.map((r) => ({
        year: r.fiscalYear,
        amount: kind === "spending" ? r.spending.total : r.revenue.total,
      })),
      valueLabel: kind === "spending" ? "Spending" : "Revenue",
      fy: c.file.place.fiscalYear,
    });
  return section({
    id: "trend",
    title: "How it has changed",
    intro: `Fiscal ${first} to ${c.latest.fiscalYear}. Charts and changes are adjusted for inflation; the cards' totals are each year's actual dollars, and the change in actual dollars is a tap away.`,
    // Each total sits over its own chart, so the two columns line up and read as two stories.
    body: columns(
      `${totalsCard(c, "spending")}${chart("spending")}`,
      `${totalsCard(c, "revenue")}${chart("revenue")}`,
    ),
  });
}

/**
 * Census debt covers every fund, utilities and transit included, while the spending figures leave
 * them out; Census doesn't split debt by purpose, so the note says so, and for a city names the
 * utilities Census shows it running.
 */
function utilityDebtNote(c: Context): string {
  const general =
    "Census doesn't split debt by purpose, so this can't be set against the spending figures above, which leave utilities and transit out.";
  if (c.file.place.kind !== "city")
    return `Includes debt of the utilities and transit systems ${c.their === "its" ? "it runs" : "they run"}. ${general}`;
  const services = c.file.responsibilities?.services;
  const runs = (
    [
      ["water_utility", "water utility"],
      ["electric_utility", "electric utility"],
      ["transit", "transit system"],
    ] as const
  )
    .filter(([s]) => services?.[s] === "direct")
    .map(([, words]) => words);
  const which =
    runs.length === 0
      ? "Census records no utility or transit spending by this city, so little or none of it is likely to be utility debt."
      : `Census shows the city running its own ${listWords(runs)}, so part of this is utility debt.`;
  return `Includes debt of any utilities and transit the city runs. ${which} ${general} Debt per resident isn't comparable between cities that run utilities and cities that don't.`;
}

function listWords(words: readonly string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")}${words.length > 2 ? "," : ""} and ${words.at(-1)}`;
}

/** Why a figure is not reported, in words, when the missing-value rule set it (lib/missing.ts). */
function missingNoteHtml(record: FinanceRecord, path: string, lead: string): string | undefined {
  const note = record.receipts[path]?.note;
  if (!isMissingNote(note) || note === undefined) return undefined;
  const why = note.replace(/^Not reported:\s*/, "");
  return `<p class="block-note">${icon("info", "icon")}<span>${esc(`${lead} ${why.charAt(0).toUpperCase()}${why.slice(1)}`)}</span></p>`;
}

function debt(c: Context): string {
  const now = c.latest.debtOutstanding;
  if (now.kind === "not_applicable") return "";
  const before = c.previous === undefined ? null : value(c.previous.debtOutstanding);
  const prevLabel = c.previous === undefined ? "" : fyOf(c, c.previous.fiscalYear);
  const card = statCard({
    title: "Debt outstanding",
    figures: [
      {
        label: `End of ${c.fy}`,
        display: show(now),
        comparison: changeFrom(c, value(now), before, `the end of ${prevLabel}`),
        exactLabel: `Debt outstanding, end of ${c.fy}`,
      },
      {
        label: "Per resident",
        display: perResidentDisplay(c, c.latest, now),
        exactLabel: `Debt per resident, end of ${c.fy}`,
      },
    ],
    receipt: chip(c.data, c.latest, "debtOutstanding", `Debt outstanding, end of ${c.fy}`),
    note: missingNoteHtml(c.latest, "debtOutstanding", "Census has no debt figure for this year."),
    whyHref: "/methods/#missing",
  });
  const chart =
    c.records.length > 1 && c.records.some((r) => r.debtOutstanding.kind === "value")
      ? trendPair(c.data, {
          id: "trend-debt",
          title: "Debt at the end of each fiscal year",
          points: c.records.map((r) => ({ year: r.fiscalYear, amount: r.debtOutstanding })),
          valueLabel: "Debt outstanding",
          fy: c.file.place.fiscalYear,
        })
      : "";
  return section({
    id: "debt",
    title: "Debt",
    body: `<p class="section-intro">Everything ${esc(c.who)} owed on bonds and other borrowing, the Census measure of ${term("debt-outstanding")}. It doesn't include future pension promises.</p>
<p class="block-note">${icon("info", "icon")}<span>${esc(utilityDebtNote(c))}</span></p>
<div class="columns"><div class="column">${card}</div><div class="column">${chart}</div></div>`,
  });
}

/**
 * Where contracts are most of the awards (a city with a large federal site), the per-resident
 * figure needs one more sentence: it is work paid for here, not money residents receive.
 */
export function contractsNote(byType: { contracts: number; total: number }): string {
  if (byType.total <= 0 || byType.contracts / byType.total < 0.5) return "";
  const share = byType.contracts / byType.total;
  const percent = share >= 0.995 && share < 1 ? "over 99%" : `${Math.round(share * 100)}%`;
  return ` Contracts, for work federal agencies pay for here, are ${percent} of this, so the amount per resident is not money residents receive.`;
}

function flowsSection(c: Context, flows: FlowsPlaceFile): string {
  const period = `federal fiscal ${flows.fiscalYear}, ${fiscalYear(flows.fiscalYear, FEDERAL_FY, "long").replace(/^fiscal\s\d{4}, /, "")}`;
  const geo = flows.sourceIds.find((id) => id.includes("geography")) ?? flows.sourceIds[0] ?? "";
  const category = flows.sourceIds.find((id) => id.includes("category")) ?? geo;
  const people = flows.population;
  const perPersonDisplay = (amount: number, each: number | null): Display =>
    each === null || people === null
      ? { kind: "not_reported" }
      : {
          kind: "value",
          text: money(each),
          exact: `${money(each, { style: "exact" })} per resident: ${money(amount, { style: "exact" })} ÷ ${people.value.toLocaleString("en-US")} residents`,
          spoken: `${money(each, { words: true })} per resident`,
        };
  // Direct payments (Social Security, Medicare) are left out of place totals: USAspending records
  // Medicare where claims are processed, not where beneficiaries live (review B1).
  const all = statCard({
    title: "Federal awards",
    note: `<p class="block-note">${icon("info", "icon")}<span>Grants, contracts, loans and other assistance. Direct payments such as Social Security and Medicare are left out, because they are recorded where they are processed, not where people live.${esc(contractsNote(flows.byType))}</span></p>`,
    figures: [
      {
        label: "Total obligated",
        display: show({ kind: "value", amount: flows.byType.total }),
        exactLabel: `Federal awards (excluding direct payments) for ${c.name}, ${period}`,
      },
      {
        label: "Per resident",
        display: perPersonDisplay(flows.byType.total, flows.perPerson.total),
        exactLabel: `Federal awards (excluding direct payments) per resident, ${period}`,
      },
    ],
    receipt: chips(
      sourceChip(
        c.data,
        geo,
        `Federal awards (excluding direct payments) for ${c.name}, ${period}`,
        [],
        undefined,
        "awards",
      ),
      people === null
        ? ""
        : sourceChip(
            c.data,
            flows.sourceIds.find((id) => id.includes("popest")) ?? "",
            `Population, July 1, ${people.year}`,
            [],
            undefined,
            "population",
          ),
    ),
  });
  const grants = flows.grants.byRecipientType;
  // City files split awards by recipient. Read through CityFlows so this type-checks whether or
  // not the schema in this checkout has the split yet.
  const city = flows as FlowsPlaceFile & CityFlows;
  const split = city.byRecipient;
  const headline = city.headline;
  const onlyCity =
    "The city and its departments only. Money to school districts, state agencies, universities and others located in the city isn't the city government's.";
  const cityCard =
    split === undefined || headline === undefined
      ? null
      : headline <= 0
        ? statCard({
            title: "To the city government",
            figures: [],
            note: `<p class="block-note">${icon("info", "icon")}<span>${
              headline < 0
                ? `In ${esc(period)}, more federal money to the city government was cancelled or returned than newly awarded: ${esc(money(headline, { style: "exact" }))} net, so it has no positive total to show.`
                : `USAspending shows no federal awards to the city government itself in ${esc(period)}, counting cancellations and returns, so there is no total to show.`
            } ${esc(onlyCity)}</span></p>`,
            receipt: sourceChip(
              c.data,
              geo,
              `Federal awards to ${c.name}'s city government, ${period}`,
            ),
          })
        : statCard({
            title: "To the city government",
            figures: [
              {
                label: "Total obligated",
                display: show({ kind: "value", amount: headline }),
                exactLabel: `Federal awards to ${c.name}'s city government, ${period}`,
              },
              {
                label: "Per resident",
                display: perPersonDisplay(
                  headline,
                  people === null ? null : headline / people.value,
                ),
                exactLabel: `Federal awards to the city government per resident, ${period}`,
              },
              ...(split.total > 0
                ? [
                    {
                      label: "Of all awards in the city",
                      display: show({ kind: "value", amount: headline / split.total }, "percent"),
                      exactLabel: `City government's share of federal awards for work in ${c.name}, ${period}`,
                    },
                  ]
                : []),
            ],
            note: `<p class="block-note">${icon("info", "icon")}<span>${esc(onlyCity)}</span></p>`,
            receipt: sourceChip(
              c.data,
              geo,
              `Federal awards to ${c.name}'s city government, ${period}`,
            ),
          });
  // DC has no state government: what USAspending files as "state government" is the District's.
  const stateWord = soleGovernment(c.file) ? "District" : "state";
  const grantCard = statCard({
    title: "Grants",
    figures: [
      {
        label: "Total obligated",
        display: show({ kind: "value", amount: flows.byType.grants }),
        exactLabel: `Federal grants for ${c.name}, ${period}`,
      },
      {
        label: "Per resident",
        display: perPersonDisplay(flows.byType.grants, flows.perPerson.grants),
        exactLabel: `Federal grants per resident, ${period}`,
      },
      ...(grants.stateGovernmentShare === null
        ? []
        : [
            {
              label: `To the ${stateWord} government`,
              display: show({ kind: "value", amount: grants.stateGovernmentShare }, "percent"),
              exactLabel: `Share of grants to the ${stateWord} government, ${period}`,
            },
          ]),
    ],
    receipt: sourceChip(c.data, geo, `Federal grants for ${c.name}, ${period}`),
  });
  const programs = categoryList({
    title: "Grants by program",
    description:
      c.file.place.kind === "city"
        ? `The largest federal grant programs for work in ${c.name}, to every recipient there, ${period}.`
        : `The largest federal grant programs, ${period}.`,
    parts: [
      ...flows.grants.byProgram.rows.map((r) => ({
        label: r.name,
        amount: { kind: "value" as const, amount: r.amount },
        receipt: sourceRows(
          c.data,
          category,
          [r.code],
          "Assistance listing (CFDA) number shown as the line.",
        ),
      })),
      ...(flows.grants.byProgram.other > 0
        ? [
            {
              label: "All other programs",
              amount: { kind: "value" as const, amount: flows.grants.byProgram.other },
              catchAll: true,
            },
          ]
        : []),
    ],
    drawerId: "grant-programs-rest",
    context: `, ${period}`,
  });
  const types: [string, number][] = [
    ["Grants", flows.byType.grants],
    ["Contracts", flows.byType.contracts],
    ["Loans (federal subsidy cost)", flows.byType.loans],
    ["Other financial assistance", flows.byType.other_financial_assistance],
  ];
  const recipientNames: Record<string, string> = {
    city_government: "The city government",
    other_local_public: "School districts, counties, housing and transit authorities",
    state_government: "State agencies located in the city",
    everyone_else: "Universities, nonprofits, businesses and people",
  };
  const recipientRows =
    split === undefined
      ? ""
      : `<h3 class="block-title">By recipient</h3><ol class="detail-list">${Object.entries(
          split.rows,
        )
          .map(
            ([key, amount]) =>
              `<li class="detail-row"><span>${esc(recipientNames[key] ?? key)}</span><span class="detail-figures"><span>${esc(awardAmount(amount, key === "city_government" && (split.cityGovernmentRecipients?.length ?? 1) === 0))}</span></span></li>`,
          )
          .join("")}</ol>`;
  const typeRows = types
    .map(
      ([label, amount]) =>
        `<li class="detail-row"><span>${esc(label)}</span><span class="detail-figures"><span>${esc(awardAmount(amount, false))}</span></span></li>`,
    )
    .join("");
  const notesList = flows.notes.map((n) => `<li>${noteHtml(n)}</li>`).join("");
  const detail = drawer({
    id: "flows-detail",
    title: "Federal awards in detail",
    description: `${c.name}, ${period}`,
    body: `${recipientRows}<h3 class="block-title">By type of award</h3><ol class="detail-list">${typeRows}</ol><h3 class="block-title">Notes from the data</h3><ul class="notes">${notesList}</ul>`,
  });
  const censusAid = c.latest.revenue.bySource.federal_aid;
  const sideBySide =
    censusAid.kind === "value"
      ? `<p class="block-note">${icon("info", "icon")}<span>For comparison, Census counts ${esc(money(censusAid.amount, { words: true }))} of ${term("federal-aid-paid-directly")} in the revenue of ${esc(c.who)} for ${esc(c.fy)}. That is a different year and a different measure, so the two are shown side by side and never added or divided.</span></p>`
      : "";
  const caveats = `<ul class="notes">
<li>These are ${term("obligation", "obligations")}: commitments recorded in the year, not cash paid out.</li>
<li>Place is where the work is done or the program runs, not where residents live.</li>
<li>${c.file.place.kind === "city" ? "Federal money that reaches the city through the state, such as highway or Medicaid aid, is counted where the state received it, not here." : "Money the state passes on to cities, schools and people shows up as going to the state; that pass-through isn't visible here."}</li>
</ul>`;
  return section({
    id: "federal-money",
    title: "Federal money",
    intro: `Federal awards obligated for work in ${c.name} in ${period}.`,
    body: `<div class="cards">${cityCard ?? ""}${all}${cityCard === null ? grantCard : ""}</div>
${caveats}
${columns(programs, `<div class="block">${sideBySide}<p>${drawerLink({ target: "flows-detail", content: `All award types and notes${icon("chevron", "icon cat-chevron")}`, className: "cat-link" })}</p><p class="block-note">${icon("info", "icon")}<span><a href="/federal/#states">Federal grants per resident in every state</a></span></p></div>`)}
${detail}`,
  });
}

function responsibilities(c: Context): string {
  const r = c.file.responsibilities;
  if (r === null) return "";
  const notRun = Object.entries(r.services).filter(
    ([, status]) => status === "not_provided" || status === "separate_body",
  );
  if (notRun.length === 0) return "";
  // What the city itself still spends in the service's category (schema FUNCTION_SERVICE), so a
  // figure there isn't read as the whole service: a city can fund housing programs while a
  // housing authority runs public housing.
  const ownSpending = (service: Service): string =>
    SPENDING_FUNCTIONS.filter((f) => FUNCTION_SERVICE[f] === service)
      .flatMap((f) => {
        const spent = c.latest.spending.byFunction[f];
        return spent.kind === "value" && spent.amount > 0
          ? [
              ` The city's own spending under “${SPENDING_LABELS[f].list}” in ${c.fy} was ${money(spent.amount)}.`,
            ]
          : [];
      })
      .join("");
  const notes = notRun
    .map(([service, status]) =>
      notApplicable({
        title: `${SERVICE_LABELS[service as Service]}: not run by the city`,
        body: `${
          status === "separate_body"
            ? "A separate government with its own budget runs this here, so its spending isn't in these figures."
            : "The city doesn't provide this service."
        }${ownSpending(service as Service)}`,
        level: 3,
      }),
    )
    .join("");
  return section({
    id: "who-runs-what",
    title: "Who runs what",
    intro: "Comparisons with other places only count services both run.",
    body: `<div class="cards">${notes}</div>`,
  });
}

function about(c: Context): string {
  const notes = readerNotes(c.latest.notes)
    .map((n) => `<li>${noteHtml(n)}</li>`)
    .join("");
  const near = neighbors(c.file.place.slug);
  const names = new Map(states(c.data).map((s) => [s.place.slug, s.place.name]));
  const compareLinks =
    c.file.place.kind === "state" && near.length > 0
      ? `<div class="block"><h3 class="block-title">Compare ${esc(c.name)} with</h3>${linkList({
          items: near
            .filter((n) => names.has(n))
            .map((n) => ({
              label: names.get(n) ?? n,
              href: comparePath(
                [c.file.place.slug, n],
                c.scope === "state_government" ? "state_government" : undefined,
              ),
            })),
          label: `Compare ${c.name} with a neighboring state`,
        })}</div>`
      : "";
  const notesBlock = `<div class="block"><h3 class="block-title">About these numbers</h3><ul class="notes">${notes}</ul><p class="block-note">${icon("info", "icon")}<span><a href="/methods/">How we count</a> · <a href="/corrections/">Corrections</a></span></p></div>`;
  return section({
    id: "about",
    title: "More",
    body: columns(
      notesBlock,
      `${compareLinks}${cityLinks(c)}${stateLink(c)}${transparencyBlock(c.data, c.file, c.scope === scopesOf(c.file)[0])}`,
    ),
  });
}

function cityContext(c: Context): string {
  return placeLabel(c.data, c.file);
}

function cityLinks(c: Context): string {
  if (c.file.place.kind !== "state") return "";
  const list = cities(c.data).filter((p) => p.place.stateId === c.file.place.id);
  if (list.length === 0) return "";
  return `<div class="block"><h3 class="block-title">Cities in ${esc(c.name)}</h3>${linkList({
    items: list.map((p) => ({ label: p.place.name, href: `/${p.place.slug}/` })),
    label: `Cities in ${c.name}`,
  })}<p class="block-note">${icon("info", "icon")}<span>City governments only. Their budgets are part of the state-and-local figures, not the state government's.</span></p></div>`;
}

function stateLink(c: Context): string {
  if (c.file.place.kind !== "city") return "";
  const state = c.data.places.find((p) => p.place.id === c.file.place.stateId);
  if (state === undefined) return "";
  return `<div class="block"><h3 class="block-title">${esc(state.place.name)}</h3>${linkList({
    items: [
      { label: `${state.place.name} state government`, href: `/${state.place.slug}/` },
      ...(hasFigures(state, "state_and_local")
        ? [
            {
              label: `${state.place.name} state and local governments`,
              href: `/${scopePath(state, "state_and_local")}/`,
            },
          ]
        : []),
    ],
  })}</div>`;
}

/** DC has no state government: Census counts all of it as local, in the state-and-local scope. */
function soleGovernment(file: PlaceFile): boolean {
  return file.place.kind === "state" && !hasFigures(file, "state_government");
}

/** "The District of Columbia", but "Minnesota". */
function theName(name: string): string {
  return /^District\b/.test(name) ? `The ${name}` : name;
}

export function renderScope(data: SiteData, file: PlaceFile, scope: Scope): string {
  const records = series(file, scope);
  const withFigures = records.filter((r) => r.spending.total.kind === "value");
  const latest = withFigures.at(-1) ?? records.at(-1);
  if (latest === undefined) throw new Error(`${file.place.id} has no ${scope} records`);
  const previous = records.find((r) => r.fiscalYear === latest.fiscalYear - 1);
  const name = file.place.name;
  const c: Context = {
    data,
    file,
    scope,
    name,
    records,
    latest,
    previous,
    fy: fiscalYear(latest.fiscalYear, file.place.fiscalYear),
    who: soleGovernment(file) ? `${theName(name)}'s government` : SCOPE_LABELS[scope].who(name),
    their: scope === "state_and_local" ? "their" : "its",
  };
  const flows = data.flows.byPlace.get(file.place.id);
  const body = [
    firstScreen(c),
    categories(c),
    trend(c),
    debt(c),
    flows === undefined ? "" : flowsSection(c, flows),
    findingsSection(data, file, scope),
    responsibilities(c),
    about(c),
  ].join("\n");
  const scopeWords = SCOPE_LABELS[scope].short.toLowerCase();
  // A city's title and description name its state: "Portland" alone could be Maine or Oregon.
  const label = placeLabel(data, file);
  return page({
    title: scopesOf(file).length > 1 ? `${name}, ${scopeWords}` : label,
    description:
      file.place.kind === "city"
        ? `Where public money in ${label} comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`
        : `Where ${name}'s public money comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`,
    body,
    current: "places",
    stamp: dataStamp({ through: c.fy, updated: data.updated, href: "/corrections/" }),
  });
}

/** Every page for one place: one per scope. */
export function renderPlace(data: SiteData, file: PlaceFile): RenderedPage[] {
  return scopesOf(file).map((scope) => ({
    path: scopePath(file, scope),
    html: renderScope(data, file, scope),
  }));
}

/** What a place's main page leads with, for lists: per-resident spending in its latest year. */
export function headline(
  file: PlaceFile,
  scope: Scope,
): {
  year: number;
  perResident: number | null;
  estimated: boolean;
  understated: boolean;
} | null {
  const latest = series(file, scope)
    .filter((r) => r.spending.total.kind === "value")
    .at(-1);
  if (latest === undefined) return null;
  return {
    year: latest.fiscalYear,
    perResident: value(perResident(file, latest.fiscalYear, latest.spending.total)),
    estimated: estimated(latest),
    understated: understated(latest, "spending"),
  };
}
