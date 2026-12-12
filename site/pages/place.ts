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
import { PROGRAMS, splitTop, type Part } from "../ui/categories.ts";
import { categoryList } from "../ui/components/category-list.ts";
import { hero } from "../ui/components/hero.ts";
import { changeInline } from "../ui/components/kit.ts";
import { figure } from "../ui/figure.ts";
import { drawer, drawerLink } from "../ui/components/drawer.ts";
import { page } from "../ui/components/frame.ts";
import { glossaryTerm } from "../ui/components/glossary.ts";
import { goDeeper } from "../ui/components/go-deeper.ts";
import { columns, linkList, scopeSwitch, section } from "../ui/components/layout.ts";
import { included, notApplicable } from "../ui/components/notices.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { statCard } from "../ui/components/stat-card.ts";
import { perHundredBar } from "../ui/components/per-hundred.ts";
import {
  fiscalYear,
  money,
  NBSP,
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
import { GLOSSARY, revenueLabel, SCOPE_LABELS, SERVICE_LABELS, spendingLabel } from "./labels.ts";
import { capitalFirst, cityGovernment, inSentence, possessive, possessiveName } from "./names.ts";
import { deflator, realChange, trendPair } from "./inflation.ts";
import { heroViews } from "./hero-views.ts";
import type { ChartNote } from "../ui/components/trend-chart.ts";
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
    /** True for a state capital, whose state agencies' awards are counted here. */
    stateCapital?: boolean;
    /** State agencies' share of the city's total. */
    stateGovernmentShare?: number;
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
  if (amount === 0) return noneFound ? "No awards found" : "None";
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
  /** "Minnesota's state government", "the City and County of Denver": in a sentence. */
  who: string;
  their: "its" | "their";
  /** The place's name inside a sentence: "the District of Columbia", "Minnesota". */
  inName: string;
  /** For a city: "city government", or its own kind ("metro government"). */
  govNoun: string;
}

function fyOf(c: Pick<Context, "file">, year: number, form: "short" | "long" = "short"): string {
  return fiscalYear(year, c.file.place.fiscalYear, form);
}

function spendingEntries(
  c: Context,
  record: FinanceRecord,
): { key: SpendingFunction; part: Part }[] {
  return SPENDING_FUNCTIONS.map((f) => ({
    key: f,
    part: {
      label: spendingLabel(f, c.file.place.kind).list,
      amount: record.spending.byFunction[f],
      receipt: receiptRows(c.data, record, `spending.byFunction.${f}`),
    },
  }));
}

function spendingParts(c: Context, record: FinanceRecord): Part[] {
  return spendingEntries(c, record).map((e) => e.part);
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

/** The record's note on an elective pass-through entity tax counted as corporate income tax. */
const PASS_THROUGH =
  /^Corporate income tax from fiscal (\d{4}) likely includes .*pass-through entity tax/;

/** A short line for the corporate income tax row, pointing to the full note (QA states-b 1). */
function passThroughLine(record: FinanceRecord): string | undefined {
  const year = record.notes.map((n) => PASS_THROUGH.exec(n)?.[1]).find((y) => y !== undefined);
  return year === undefined
    ? undefined
    : `Likely includes the state's pass-through entity tax, from fiscal ${year}; see the notes below.`;
}

function revenueEntries(c: Context, record: FinanceRecord): { key: RevenueSource; part: Part }[] {
  return REVENUE_SOURCES.filter((s) => relevant(c.scope, s, record.revenue.bySource[s])).map(
    (s) => ({
      key: s,
      part: {
        label: revenueLabel(s, c.file.place.kind).list,
        amount: record.revenue.bySource[s],
        ...(s === "federal_aid" ? { definition: FEDERAL_AID_DEFINITION } : {}),
        ...(s === "corporate_income_tax" ? { note: passThroughLine(record) } : {}),
        receipt: receiptRows(c.data, record, `revenue.bySource.${s}`),
      },
    }),
  );
}

function revenueParts(c: Context, record: FinanceRecord): Part[] {
  return revenueEntries(c, record).map((e) => e.part);
}

/** A share of $100 can't be negative; a rare negative line stays in the full lists below. */
const positive = (parts: Part[]): Part[] =>
  parts.filter((p) => p.amount.kind !== "value" || p.amount.amount >= 0);

/**
 * The headline's two categories: the first two rows of the "Of every $100" bar, so the sentence
 * and the bar beside it always name the same largest categories (a source's own catch-all, such as
 * Alaska's investment earnings in "Other revenue", included). With their share of the total.
 */
export function topTwo<K extends string>(
  entries: readonly { key: K; part: Part }[],
): { keys: K[]; share: number } {
  const parts = positive(entries.map((e) => e.part));
  const split = splitTop(parts);
  const top = split.top.slice(0, 2);
  const byLabel = new Map(entries.map((e) => [e.part.label, e.key]));
  return {
    keys: top.map((t) => byLabel.get(t.label)).filter((k): k is K => k !== undefined),
    share: split.total > 0 ? top.reduce((sum, t) => sum + t.amount, 0) / split.total : 0,
  };
}

/**
 * "mostly from A and B" when the two make up at least half, otherwise "the most from A and B".
 * When either item has an "and" of its own, the preposition repeats, so two items never read as
 * three: "from federal aid and from charges and fees", "on K–12 schools and on Medicaid and
 * welfare".
 */
export function largest(share: number, words: string[], preposition: string): string {
  const [a, b] = words;
  if (a === undefined || b === undefined) return "";
  const join = a.includes(" and ") || b.includes(" and ") ? ` and ${preposition} ` : " and ";
  return `, ${share >= 0.5 ? "mostly" : "the most"} ${preposition} ${a}${join}${b}`;
}

/** Half or more of the record's items or dollars are Census's estimate (schema ImputedShare). */
const estimated = (r: FinanceRecord | undefined): boolean =>
  r?.imputedShare?.mostlyEstimated === true;

/**
 * Census is known to understate part of the record's spending or revenue (schema Understatement),
 * from a check against the government's audited report. With no kind: either.
 */
const understated = (
  r: FinanceRecord | undefined,
  kind?: "spending" | "revenue" | "debt",
): boolean =>
  r?.understates?.some((u) =>
    kind === undefined
      ? u.field !== "debtOutstanding"
      : kind === "debt"
        ? u.field === "debtOutstanding"
        : u.field.startsWith(`${kind}.`),
  ) === true;

/** The headline: "Minnesota's state government spent $60.7 billion in fiscal 2024." */
function sentence(c: Context): string {
  const spent = c.latest.spending.total;
  const who = capitalFirst(c.who);
  if (spent.kind !== "value") return `${who} hasn't reported its ${c.fy} spending.`;
  // A figure Census estimated is said to be its estimate in the headline itself (review B2).
  if (estimated(c.latest))
    return `Census estimates ${c.who} spent ${money(spent.amount, { words: true })} in ${c.fy}.`;
  // And a total known to be short is said to be Census's count (review I1).
  if (understated(c.latest, "spending"))
    return `Census counts ${money(spent.amount, { words: true })} of spending by ${c.who} in ${c.fy}.`;
  return `${who} spent ${money(spent.amount, { words: true })} in ${c.fy}.`;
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
/** A note on a large one-year change in one of Census's figures ("falls from $101.4 million"). */
const JUMP =
  /\b(?:rises|falls|rose|fell|drops|jumps)\b[^.]*?\bfrom \$[\d.,]+ (?:million|billion)\b/;

/**
 * Next to the headline when a note on the latest year explains a large one-year change in
 * spending or revenue (Bridgeport's police, Nashville's property tax): the change lines and the
 * lede rest on those figures, so the first screen points to the note (QA cities-a I5, cities-b).
 */
function jumpNotice(c: Context): string | undefined {
  const year = `fiscal ${c.latest.fiscalYear}`;
  const found = readerNotes(c.latest.notes).some(
    (n) =>
      JUMP.test(n) &&
      !PASS_THROUGH.test(n) &&
      n.includes(year) &&
      seriesOf(n).some((s) => s !== "debt"),
  );
  if (!found) return undefined;
  return `${icon("info", "icon")}<p>One of Census's figures changes sharply in ${esc(c.fy)}, and a note says what is known about why. <a href="#about">Notes on ${esc(c.fy)}</a></p>`;
}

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
  const out = topTwo(spendingEntries(c, c.latest));
  const where = largest(
    out.share,
    out.keys.map((k: SpendingFunction) => spendingLabel(k, c.file.place.kind).phrase),
    "on",
  );
  const subject = c.their === "its" ? "It" : "They";
  if (raised.kind !== "value")
    return where === "" ? undefined : `${subject} spent${where.slice(1)}.`;
  const inn = topTwo(revenueEntries(c, c.latest));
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

/** The parts of a total with no figure, by key: the total is short by their unknown amount. */
function gaps(record: FinanceRecord, kind: "spending" | "revenue"): string {
  const parts: Record<string, Amount> =
    kind === "spending" ? record.spending.byFunction : record.revenue.bySource;
  return Object.entries(parts)
    .filter(([, a]) => a.kind === "not_reported")
    .map(([k]) => k)
    .sort()
    .join(",");
}

/** Census estimated the debt itself: the record's `estimated` fields, or its note saying so. */
const debtEstimated = (r: FinanceRecord): boolean => {
  const fields = (r as { estimated?: unknown }).estimated;
  return (
    (Array.isArray(fields) && fields.includes("debtOutstanding")) ||
    r.notes.some((n) => /^Census estimated this year's debt\b/.test(n))
  );
};

/** The latest local figures are from Census's sample of local governments, not a full count. */
const sampleYear = (r: FinanceRecord): boolean =>
  r.notes.some((n) =>
    /^Local government figures for \d{4} are Census estimates from a sample\b/.test(n),
  );

/**
 * The change from the year before, after inflation, as the charts show it (inflation.ts). `kind`
 * says which total it is, so a change between totals that aren't alike is left out.
 */
function changeFrom(
  c: Context,
  current: number | null,
  previous: number | null,
  label: string,
  kind: "spending" | "revenue" | "debt",
  measure?: string,
): Comparison | null {
  if (current === null || previous === null || c.previous === undefined) return null;
  // A change to or from a year Census mostly estimated is the estimate's doing as much as the
  // city's, so no page leads with one (review B2); the same for a year Census is known to
  // understate (review I1).
  if (estimated(c.latest) || estimated(c.previous)) return null;
  // A total Census is known to understate changes by what it leaves out. Spending's and revenue's
  // understatements also mute each other (one measure's gap moves the other's balance), but a debt
  // understatement says nothing about spending.
  if (
    kind === "debt"
      ? understated(c.latest, "debt") || understated(c.previous, "debt")
      : understated(c.latest) || understated(c.previous)
  )
    return null;
  // A total missing a part in one year and not the other changes by that part's absence.
  if (kind !== "debt" && gaps(c.latest, kind) !== gaps(c.previous, kind)) return null;
  // A debt figure Census estimated changes with the estimate, not with borrowing.
  if (kind === "debt" && (debtEstimated(c.latest) || debtEstimated(c.previous))) return null;
  return realChange(
    c.data,
    c.file.place.fiscalYear,
    { year: c.latest.fiscalYear, amount: current },
    { year: c.previous.fiscalYear, amount: previous },
    label,
    measure,
  );
}

/** True when the city runs its own public schools (Boston, Baltimore, New York City). */
const runsSchools = (file: PlaceFile): boolean =>
  file.responsibilities?.services.k12_schools === "direct";

function scopeNote(c: Context): string {
  switch (c.scope) {
    case "state_government":
      return `The state's own budget, including the aid it sends to local governments. Figures are Census ${term("general-spending")}.`;
    case "state_and_local":
      if (soleGovernment(c.file))
        return `${esc(capitalFirst(c.inName))} has one government and no separate state government. Census counts it as a local government, so its figures sit with state and local ones. Figures are Census ${term("general-spending")}.`;
      return `${esc(possessive(c.name))} state government plus every local government in it (counties, cities, towns, school districts and special districts, where the state has them), with money passed between them counted once. Figures are Census ${term("general-spending")}.`;
    case "city_government":
      return runsSchools(c.file)
        ? `The ${esc(c.govNoun)} itself, including the public schools it runs. Transit or other services run by separate governments aren't included. Figures are Census ${term("general-spending")}.`
        : `The ${esc(c.govNoun)} itself. Schools, transit or other services run by separate governments aren't included. Figures are Census ${term("general-spending")}.`;
    case "federal":
      return "";
  }
}

/** A stretch of words that should never break across lines: "July 2023 to June 2024". */
const keep = (text: string): string => text.replace(/ /g, NBSP);

/**
 * The period in the line over the headline. State and local figures mix the state's fiscal year
 * with local governments' years, which Census takes when they end between July 1 of the year
 * before and June 30 (review states-b pattern 9).
 */
function periodWords(c: Context): string {
  const year = c.latest.fiscalYear;
  const long = fiscalYear(year, c.file.place.fiscalYear, "long");
  const [lead, months] = long.split(/, (.*)/s);
  if (c.scope !== "state_and_local" || soleGovernment(c.file) || months === undefined)
    return `${capitalFirst(lead ?? long)}, ${keep(months ?? "")}`.replace(/, $/, "");
  const end = fiscalYear(year, c.file.place.fiscalYear, "long").split(" to ").at(-1) ?? "";
  return `${capitalFirst(lead ?? long)}: ${keep(`the state's year to ${end}`)}, ${keep(`local years ending July ${year - 1} to June ${year}`)}`;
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

/** The eyebrow over the hero: "State government spending · Fiscal 2024, July 2023 to June 2024". */
function eyebrowWords(c: Context): string {
  const who = soleGovernment(c.file)
    ? "District government"
    : c.file.place.kind === "city"
      ? capitalFirst(c.govNoun)
      : c.scope === "state_and_local"
        ? "State and local governments'"
        : "State government";
  const where = c.file.place.kind === "city" ? `${cityContext(c)} · ` : `${c.name} · `;
  return `${where}${who} spending · ${periodWords(c)}`;
}

/**
 * The sentence under the headline (§5.1): the per-resident figure, the change from the year
 * before and since the first year, after inflation, each dropped when it can't be said honestly,
 * then the lede.
 */
function heroDetail(c: Context, longChange: number | null, firstYear: number): string {
  const total = c.latest.spending.total;
  const people = population(c.file, c.latest.fiscalYear);
  const parts: string[] = [];
  if (total.kind === "value" && people === null) {
    parts.push(`Per-resident figures wait for Census's population estimate for ${esc(c.fy)}.`);
  } else if (total.kind === "value" && people !== null) {
    const perNow = perResidentValue(c, c.latest, (r) => r.spending.total);
    const perBefore = perResidentValue(c, c.previous, (r) => r.spending.total);
    const prevLabel = c.previous === undefined ? "" : fyOf(c, c.previous.fiscalYear);
    const cmp = changeFrom(c, perNow, perBefore, prevLabel, "spending");
    const each = figure({
      display: showPerPerson(total, people),
      label: `Spending per resident, ${c.fy}`,
      size: "small",
      receipt: receiptRows(c.data, c.latest, "population"),
    });
    const after = cmp !== null && cmp.text.endsWith(", after inflation");
    // Mid-sentence, so a change that starts "About the same" is lowercased.
    const changeWords = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
    const yearChange =
      cmp === null
        ? ""
        : `, ${changeInline(cmp, changeWords(after ? cmp.text.slice(0, -", after inflation".length) : cmp.text))}`;
    // The long change, per resident after inflation, only beside a year-on-year change that is
    // after inflation too, and only when neither end is an estimate or understated (heroViews).
    let long = "";
    if (after && longChange !== null && firstYear < c.latest.fiscalYear) {
      const since = esc(fyOf(c, firstYear));
      long =
        longChange >= 1
          ? ` and more than double ${since}`
          : Math.abs(longChange) < 0.01
            ? ` and about the same as ${since}`
            : ` and ${Math.round(Math.abs(longChange) * 100)}% ${longChange > 0 ? "more" : "less"} than ${since}`;
    }
    parts.push(
      `That's ${each} per resident${yearChange}${long}${after ? ", after inflation" : ""}.`,
    );
  }
  const l = lede(c);
  if (l !== undefined) parts.push(esc(l));
  return parts.join(" ");
}

function firstScreen(c: Context): string {
  const total = c.latest.spending.total;
  const notes = yearNotes(c, "spending");
  const hv = heroViews(c.data, {
    id: "trend-hero",
    fy: c.file.place.fiscalYear,
    noun: "Spending",
    points: c.records.map((r) => ({
      year: r.fiscalYear,
      total: r.spending.total,
      population: population(c.file, r.fiscalYear),
      flagged: estimated(r) || understated(r, "spending"),
    })),
    notes,
  });
  const noteYears = [...new Set(notes.flatMap((n) => n.years))].sort((a, b) => a - b);
  const d = deflator(c.data, c.file.place.fiscalYear, c.latest.fiscalYear);
  const foot = `${chips(
    chip(c.data, c.latest, "spending.total", `Spending, ${c.fy}`, "spending"),
    chip(c.data, c.latest, "population", `Population, ${c.fy}`, "population"),
    d === null ? "" : d.chip(d.gapNote(c.records.map((r) => r.fiscalYear))),
  )}${
    noteYears.length === 0
      ? ""
      : `<p class="src"><a href="#trend-spending">Notes on ${esc(listWords(noteYears.map(String)))}</a></p>`
  }`;
  const caveat = [estimateNotice(c), understatementNotice(c), jumpNotice(c)]
    .filter((n): n is string => n !== undefined)
    .map((n) => `<div class="notice-caveat">${n}</div>`)
    .join("");
  const card = hero({
    eyebrow: eyebrowWords(c),
    display: show(total),
    label: `Spending, ${c.fy}`,
    receipt: receiptRows(c.data, c.latest, "spending.total"),
    whyHref: "/methods/#missing",
    title: sentence(c).replace(/\.$/, ""),
    caveat,
    detail: heroDetail(c, hv?.longChange ?? null, hv?.firstYear ?? c.latest.fiscalYear),
    views: hv?.views ?? {},
    initial: "per-person",
    initialLabel: hv?.initialLabel,
    foot,
  });
  // A sister site with more on this place, right after the answer: found by anyone who wants
  // more, and out of the way of anyone who doesn't.
  const deep = deepLinkFor(c.file.place.id);
  const deeper = deep === undefined ? "" : goDeeper({ ...deep, level: 2 });
  return `${card}<div class="first-after">${switcher(c)}<div class="first-aside">${hundreds(c)}</div></div>${deeper}`;
}

function categories(c: Context): string {
  const spend = categoryList({
    title: "Where the money goes",
    description: `${capital(c.fy)} spending by category.`,
    parts: spendingParts(c, c.latest),
    drawerId: "spending-rest",
    context: `, ${c.fy}`,
    period: c.fy,
  });
  const raise = `${categoryList({
    title: "Where the money comes from",
    description: `${capital(c.fy)} revenue by source.`,
    parts: revenueParts(c, c.latest),
    drawerId: "revenue-rest",
    context: `, ${c.fy}`,
    period: c.fy,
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
  return `<p class="block-note">${icon("info", "icon")}<span>Census records no ${term("federal-aid-paid-directly")} to ${esc(c.who)} in ${esc(c.fy)}, but USAspending shows federal awards to the ${esc(c.govNoun)} in federal fiscal ${year}: see <a href="#federal-money">Federal money</a> below.</span></p>`;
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
        comparison: changeFrom(c, value(now), before, prevLabel, kind),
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

type Series = "spending" | "revenue" | "debt";

/**
 * Notes every record carries about its own year, which explain no break in a line: they stay in
 * "About these numbers" and off the charts.
 */
const ROUTINE = [
  /^Census general revenue and general expenditure\b/,
  /^For the state, this is its fiscal year ending\b/,
  /^Census lists this government as\b/,
  /^Includes the city's public schools\b/,
  /^This government serves all of\b/,
  /^State and local governments combined\b/,
  /\bwas a Census of Governments year\b/,
  /^Local government figures for \d{4} are Census estimates from a sample\b/,
  /^Census labels this the fiscal year\b/,
  /^Fiscal year ending\b/,
  /^Census reports these figures for\b/,
  /^Census reports the District's finances\b/,
  /^Census estimated (\d+ of the \d+|all \d+) items\b/,
];

/** Which charts a note explains, from its words; a note that names none goes with spending. */
function seriesOf(note: string): Series[] {
  const found: Series[] = [];
  if (/\bdebt\b|\bconduit\b|\bborrow/i.test(note)) found.push("debt");
  if (
    /\brevenue\b|\btax(es)?\b|\baid\b|\bcharges\b|\binterest earnings\b|\bfees\b|\bassessments?\b/i.test(
      note,
    )
  )
    found.push("revenue");
  if (
    /\bspending\b|\bexpenditures?\b|\bspent\b|\binterest paid\b|\binterest on debt\b|\badministration\b/i.test(
      note,
    )
  )
    found.push("spending");
  return found.length === 0 ? ["spending"] : found;
}

/** A record's own year-attached notes, when the data gives them by series (pipeline/census). */
interface YearNote {
  series: Series | "all";
  note: string;
}

function yearNotesOf(r: FinanceRecord): YearNote[] | undefined {
  const own = (r as { yearNotes?: unknown }).yearNotes;
  return Array.isArray(own) ? (own as YearNote[]) : undefined;
}

/**
 * The notes on earlier years that explain a chart's line: conduit debt leaving Census's count in
 * 2022, COVID-19 relief, a figure Census revised or is known to understate. The latest year's
 * notes are in "About these numbers"; a note repeated over several years is listed once, with
 * all its years (review states-c P1, cities-a I9 and I10).
 */
function yearNotes(c: Context, series: Series): ChartNote[] {
  const latest = new Set(c.latest.notes);
  const byText = new Map<string, number[]>();
  const add = (text: string, year: number) => {
    const years = byText.get(text) ?? [];
    if (!years.includes(year)) years.push(year);
    byText.set(text, years);
  };
  for (const r of c.records) {
    if (r.fiscalYear > c.latest.fiscalYear) continue;
    const given = yearNotesOf(r);
    let explained = false;
    if (given !== undefined) {
      for (const n of given)
        if (n.series === series || n.series === "all") {
          add(n.note, r.fiscalYear);
          explained = true;
        }
    } else {
      for (const n of readerNotes(r.notes)) {
        if (ROUTINE.some((re) => re.test(n)) || !seriesOf(n).includes(series)) continue;
        add(n, r.fiscalYear);
        // COVID-19 relief is on every year it was paid; it explains no single year's figure.
        if (!/^Federal aid includes federal COVID-19/.test(n)) explained = true;
      }
    }
    // The first-screen sentence on what Census leaves out, for a year whose own notes don't
    // already explain this chart's line.
    if (r.fiscalYear < c.latest.fiscalYear && !explained)
      for (const u of r.understates ?? []) {
        const kind = u.field === "debtOutstanding" ? "debt" : u.field.split(".")[0];
        if (kind === series) add(u.note, r.fiscalYear);
      }
  }
  // A note on nearly every earlier year describes the place, not a break in the line (Nashville's
  // schools): it stays in the records and off the chart.
  const earlier = c.records.filter((r) => r.fiscalYear < c.latest.fiscalYear).length;
  // A note on the latest year alone is in "About these numbers"; one carried into the latest year
  // from an earlier one (conduit debt, COVID-19 relief) still marks the years it began.
  const breaks = [...byText].filter(
    ([text, years]) =>
      !(years.length === 1 && years[0] === c.latest.fiscalYear && latest.has(text)) &&
      (earlier < 5 || years.length < Math.max(5, earlier * 0.75)),
  );
  // A note carried through later records that names the year it explains ("in its 2022 survey",
  // "drops in fiscal 2022") rings that year alone.
  const onset = breaks.map(([text, years]): [string, number[]] => {
    // "in fiscal 2022 and 2023" spans years: it keeps every year it is on.
    const named =
      /\b(?:in|from) (?:fiscal |its )(\d{4})\b(?! (?:and|to|through) (?:fiscal )?\d{4})/i.exec(
        text,
      )?.[1];
    const year = named === undefined ? undefined : Number(named);
    return year !== undefined && years.includes(year) ? [text, [year]] : [text, years];
  });
  return mergeRevisions(onset, series)
    .map(([text, years]) => ({ years, html: noteHtml(text) }))
    .sort((a, b) => (a.years[0] ?? 0) - (b.years[0] ?? 0));
}

const REVISED =
  /^Census revised this figure in (?:the )?(.+?) \(retrieved [^)]*\) \(((?:(?:general (?:expenditure|revenue)|debt outstanding) \$[\d,]+(?:, )?)+)\)\./;
const MEASURE = /(general (?:expenditure|revenue)|debt outstanding) (\$[\d,]+)/g;

/**
 * Census's later revisions, one note a year with the same words, as one note: "Census later
 * revised these years' general expenditure in its GS00LOCALFIN time series: $107.5 billion
 * (2017), …". Each year's own figure stays in it.
 */
function mergeRevisions(notes: [string, number[]][], series: Series): [string, number[]][] {
  const measureOf: Record<Series, string> = {
    spending: "general expenditure",
    revenue: "general revenue",
    debt: "debt outstanding",
  };
  const revised = new Map<string, { source: string; items: { year: number; amount: string }[] }>();
  const rest: [string, number[]][] = [];
  for (const [text, years] of notes) {
    const m = REVISED.exec(text);
    const year = years[0];
    if (m === null || years.length !== 1 || year === undefined) {
      rest.push([text, years]);
      continue;
    }
    const [, named = "", figures = ""] = m;
    // "GS00LOCALFIN time series on data.census.gov": the table's code means nothing to a reader.
    const source = named.replace(/^[A-Z0-9]{6,} /, "");
    for (const [, measure = "", amount = ""] of figures.matchAll(MEASURE)) {
      // Each chart lists only its own measure's revision.
      if (measure !== measureOf[series]) continue;
      const entry = revised.get(measure) ?? { source, items: [] };
      entry.items.push({ year, amount });
      revised.set(measure, entry);
    }
  }
  const merged = [...revised].map(([measure, { source, items }]): [string, number[]] => {
    const sorted = items.sort((a, b) => a.year - b.year);
    const amounts = sorted.map(
      (i) => `${money(Number(i.amount.replace(/[$,]/g, "")), { words: true })} (${i.year})`,
    );
    const lead =
      sorted.length === 1
        ? `Census later revised this year's ${measure} in its ${source} to ${amounts[0] ?? ""}.`
        : `Census later revised these years' ${measure} in its ${source}: ${listWords(amounts)}.`;
    return [
      `${lead} We use the release that matches Census's item-level detail, so categories add up to the totals.`,
      sorted.map((i) => i.year),
    ];
  });
  return [...rest, ...merged];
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
      notes: yearNotes(c, kind),
    });
  return section({
    id: "trend",
    title: "How it has changed",
    intro: `Fiscal ${first} to ${c.latest.fiscalYear}. Charts and changes are adjusted for inflation; the cards' totals are each year's actual dollars, and the change in actual dollars is a tap away.`,
    // Each total sits over its own chart, so the two columns line up and read as two stories.
    body: `${sampleNote(c)}${columns(
      `${totalsCard(c, "spending")}${chart("spending")}`,
      `${totalsCard(c, "revenue")}${chart("revenue")}`,
    )}`,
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
  // A state's own report of its debt is usually general obligation debt only (QA states-b, MN).
  const borrowing =
    c.scope === "state_government"
      ? " Census counts all borrowing by state agencies and the state's universities, including revenue bonds such as housing finance bonds, so this is larger than the state's general obligation debt."
      : "";
  if (c.file.place.kind !== "city")
    return `Includes debt of any utilities or transit systems ${c.their === "its" ? "it runs" : "they run"}.${borrowing} ${general}`;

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
  // An estimate's missing items say nothing about what the city runs (review cities-b, Salt Lake
  // City): Census's estimate may simply have no utility items.
  const which =
    runs.length === 0 && estimated(c.latest)
      ? "Census estimated most of this year's figures, and its estimate has no utility or transit items, so it can't show how much of this is utility or transit debt."
      : runs.length === 0
        ? "Census records no utility or transit spending by this city, so little or none of it is likely to be utility or transit debt."
        : `Census shows the city running its own ${listWords(runs)}, so part of this is utility or transit debt.`;
  return `Includes debt of any utilities and transit the city runs. ${which} ${general} Debt per resident isn't comparable between cities that run utilities and cities that don't.`;
}

/**
 * Next to a change in state and local figures for a year Census took from a sample of local
 * governments: part of the change can be the sample's (review states-b, Kentucky and Maryland).
 */
function sampleNote(c: Context): string {
  if (c.scope !== "state_and_local" || !sampleYear(c.latest) || c.previous === undefined) return "";
  return `<p class="block-note">${icon("info", "icon")}<span>Local figures for ${esc(c.fy)} are Census estimates from a sample of local governments, so part of a change from ${esc(fyOf(c, c.previous.fiscalYear))} can come from the sample.</span></p>`;
}

function listWords(words: readonly string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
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
        comparison: changeFrom(c, value(now), before, `the end of ${prevLabel}`, "debt"),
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
          notes: yearNotes(c, "debt"),
        })
      : "";
  return section({
    id: "debt",
    title: "Debt",
    body: `<p class="section-intro">Everything ${esc(c.who)} owed on bonds and other borrowing, the Census measure of ${term("debt-outstanding")}. It doesn't include future pension promises.</p>
<p class="block-note">${icon("info", "icon")}<span>${esc(utilityDebtNote(c))}</span></p>${sampleNote(c)}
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
  return ` Contracts, which pay for work federal agencies buy here, are ${percent} of this, so the amount per resident isn't money residents receive.`;
}

/** A program's name as shown: its title (pipeline/flows names 14.228 plainly), trimmed. */
export function programName(name: string): string {
  return name.replace(/\s+/g, " ").replace(/ ,/g, ",").trim();
}

/** A flows note that says a capital's state agencies are counted here (pipeline/flows). */
const CAPITAL_NOTE = /\bis the state capital\b/;

/** Flows notes the page already says in its own words, left out of the drawer (review C36). */
const SAID_ON_PAGE = [
  /^Amounts are federal obligations\b/,
  /^Place is the primary place of performance\b/,
  /^Federal awards here are grants, contracts\b/,
  /^Grants to a state government that it passes on\b/,
  CAPITAL_NOTE,
  /\bnot comparable\b/,
];

/** A note about a place's own figures that belongs on the card, not in a drawer (DC's Amtrak). */
const ON_CARD = /\bnot comparable\b/;

/** "CITY OF MINNEAPOLIS" as "City of Minneapolis". */
function titleCase(name: string): string {
  const small = new Set(["of", "and", "the", "for", "in", "on", "at"]);
  return name
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("")
    .replace(/,\s*City Of$/i, ", City of");
}

/** A state capital, by the flows file's flag (or, in an older file, its note). */
function isCapital(flows: FlowsPlaceFile & CityFlows): boolean {
  return flows.byRecipient?.stateCapital ?? flows.notes.some((n) => CAPITAL_NOTE.test(n));
}

/**
 * Where state agencies based in a city hold a large part of its federal awards (every capital, and
 * San Francisco), the per-resident figure needs saying what it is: statewide money held here.
 * Reads the capital flag and the state agencies' share from the city's flows file.
 */
function stateAgenciesNote(c: Context, flows: FlowsPlaceFile & CityFlows): string {
  const split = flows.byRecipient;
  if (split === undefined || split.total <= 0) return "";
  const amount = split.rows.state_government ?? 0;
  const share = split.stateGovernmentShare ?? amount / split.total;
  const capital = isCapital(flows);
  if (!capital && share < 0.15) return "";
  if (amount <= 0) return "";
  const state = c.data.places.find((p) => p.place.id === c.file.place.stateId)?.place.name;
  const across = state === undefined ? "the state" : state;
  const percent = share < 0.01 ? "under 1%" : `${Math.round(share * 100)}%`;
  const lead = capital
    ? `${c.name} is ${possessive(across)} capital: ${money(amount, { words: true })} of this (${percent}) went to state agencies based here`
    : `${money(amount, { words: true })} of this (${percent}) went to ${across} state agencies based here`;
  const tail =
    share >= 0.5
      ? ", so the amount per resident isn't money residents receive"
      : share >= 0.15
        ? ", so part of the amount per resident isn't money residents receive"
        : "";
  return ` ${lead}, for programs across ${across}${tail}.`;
}

/**
 * Whose population the federal per-resident figures divide by, named as the record's own
 * population receipt names it ("Resident population of Raleigh (Raleigh city)"), for its year.
 */
function populationNote(c: Context, year: number): string | undefined {
  const note = c.latest.receipts["population"]?.note;
  return note?.replace(/ on July 1, \d{4}\.$/, ` on July 1, ${year}.`);
}

function flowsSection(c: Context, flows: FlowsPlaceFile): string {
  const period = `federal fiscal ${flows.fiscalYear}, ${fiscalYear(flows.fiscalYear, FEDERAL_FY, "long").replace(/^fiscal\s\d{4}, /, "")}`;
  const geo = flows.sourceIds.find((id) => id.includes("geography")) ?? flows.sourceIds[0] ?? "";
  const category = flows.sourceIds.find((id) => id.includes("category")) ?? geo;
  // A city's population comes from the city file, not the state totals (review I7).
  const popSource =
    flows.sourceIds.find((id) => id.includes("popest") && id.includes("sub-est")) ??
    flows.sourceIds.find((id) => id.includes("popest")) ??
    "";
  const people = flows.population;
  const city = flows as FlowsPlaceFile & CityFlows;
  const perPersonDisplay = (amount: number, each: number | null): Display =>
    each === null || people === null
      ? { kind: "not_reported" }
      : {
          kind: "value",
          text: money(each),
          exact: `${money(each, { style: "exact" })} per resident: ${money(amount, { style: "exact" })} ÷ ${people.value.toLocaleString("en-US")} residents`,
          spoken: `${money(each, { words: true })} per resident`,
        };
  const cardNotes = flows.notes.filter((n) => ON_CARD.test(n)).map((n) => ` ${n}`);
  // Direct payments (Social Security, Medicare) are left out of place totals: USAspending records
  // Medicare where claims are processed, not where beneficiaries live (review B1).
  const all = statCard({
    title: "Federal awards",
    note: `<p class="block-note">${icon("info", "icon")}<span>Grants, contracts, loans and other assistance. Direct payments such as Social Security and Medicare are left out, because they are recorded where they are processed, not where people live.${esc(contractsNote(flows.byType))}${esc(stateAgenciesNote(c, city))}${cardNotes.map((n) => noteHtml(n)).join("")}</span></p>`,
    figures: [
      {
        label: "Total obligated",
        display: show({ kind: "value", amount: flows.byType.total }),
        exactLabel: `Federal awards (excluding direct payments) for ${c.inName}, ${period}`,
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
        `Federal awards (excluding direct payments) for ${c.inName}, ${period}`,
        [],
        undefined,
        "awards",
      ),
      people === null
        ? ""
        : sourceChip(
            c.data,
            popSource,
            `Population, July 1, ${people.year}`,
            [`POPESTIMATE${people.year}`],
            populationNote(c, people.year),
            "population",
          ),
    ),
  });
  const grants = flows.grants.byRecipientType;
  const split = city.byRecipient;
  const headline = city.headline;
  const recipients = split?.cityGovernmentRecipients ?? [];
  const onlyCity = `The ${c.govNoun} and its departments only. Money to school districts, state agencies, universities and others located here isn't the ${c.govNoun}'s.`;
  // Census's direct federal aid to the same government, as a check on a total that looks small:
  // a match by name or federal ID can miss awards recorded under another (review cities-b).
  const censusAid = c.latest.revenue.bySource.federal_aid;
  const mayMiss =
    headline !== undefined && censusAid.kind === "value" && headline < censusAid.amount * 0.1
      ? ` This may miss awards recorded under other names, federal IDs or places: Census counts ${money(censusAid.amount, { words: true })} of federal aid paid directly to ${c.who} in ${c.fy}.`
      : "";
  const cityCard =
    split === undefined || headline === undefined
      ? null
      : headline <= 0
        ? statCard({
            title: `To the ${c.govNoun}`,
            figures: [],
            note: `<p class="block-note">${icon("info", "icon")}<span>${
              headline < 0
                ? `In ${esc(period)}, more federal money to ${esc(c.who)} was cancelled or returned than newly awarded: ${esc(money(headline, { style: "exact" }))} net, so it has no positive total to show.`
                : `We found no federal awards recorded to ${esc(c.who)} itself in USAspending for ${esc(period)}; awards recorded under another name or federal ID would be missed.`
            } ${esc(`${onlyCity}${mayMiss}`)}</span></p>`,
            receipt: sourceChip(
              c.data,
              geo,
              `Federal awards to ${possessive(c.name)} ${c.govNoun}, ${period}`,
            ),
          })
        : statCard({
            title: `To the ${c.govNoun}`,
            figures: [
              {
                label: "Total obligated",
                display: show({ kind: "value", amount: headline }),
                exactLabel: `Federal awards to ${possessive(c.name)} ${c.govNoun}, ${period}`,
              },
              {
                label: "Per resident",
                display: perPersonDisplay(
                  headline,
                  people === null ? null : headline / people.value,
                ),
                exactLabel: `Federal awards to the ${c.govNoun} per resident, ${period}`,
              },
              ...(split.total > 0
                ? [
                    {
                      label: "Of all awards in the city",
                      display: show({ kind: "value", amount: headline / split.total }, "percent"),
                      exactLabel: `${capitalFirst(c.govNoun)}'s share of federal awards for work in ${c.name}, ${period}`,
                    },
                  ]
                : []),
            ],
            note: `<p class="block-note">${icon("info", "icon")}<span>${esc(`${onlyCity}${mayMiss}`)}</span></p>`,
            receipt: sourceChip(
              c.data,
              geo,
              `Federal awards to ${possessive(c.name)} ${c.govNoun}, ${period}`,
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
        exactLabel: `Federal grants for ${c.inName}, ${period}`,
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
    receipt: sourceChip(c.data, geo, `Federal grants for ${c.inName}, ${period}`),
  });
  const programs = categoryList({
    title: "Grants by program",
    description:
      c.file.place.kind === "city"
        ? `The largest federal grant programs for work in ${c.name}, to every recipient there, ${period}.`
        : `The largest federal grant programs, ${period}.`,
    parts: [
      ...flows.grants.byProgram.rows.map((r) => ({
        label: programName(r.name),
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
    noun: PROGRAMS,
  });
  const types: [string, number][] = [
    ["Grants", flows.byType.grants],
    ["Contracts", flows.byType.contracts],
    ["Loans (federal subsidy cost)", flows.byType.loans],
    ["Other financial assistance", flows.byType.other_financial_assistance],
  ];
  const recipientNames: Record<string, string> = {
    city_government: `The ${c.govNoun}`,
    other_local_public: "School districts, counties, housing and transit authorities",
    state_government: "State agencies located in the city",
    everyone_else: "Universities, nonprofits, businesses and people",
  };
  const row = (label: string, amount: string) =>
    `<li class="detail-row"><span>${esc(label)}</span><span class="detail-figures"><span>${esc(amount)}</span></span></li>`;
  const recipientRows =
    split === undefined
      ? ""
      : `<h3 class="block-title">By recipient</h3><ol class="detail-list">${Object.entries(
          split.rows,
        )
          .map(([key, amount]) =>
            row(
              recipientNames[key] ?? key,
              awardAmount(amount, key === "city_government" && recipients.length === 0),
            ),
          )
          .join("")}</ol>`;
  // The recipients counted as the city government, each with how it was matched, as the notes
  // promise (review cities-b).
  const matched = recipients.flatMap((r) => {
    const x = r as { name?: unknown; amount?: unknown; matchedBy?: unknown };
    if (typeof x.name !== "string" || typeof x.amount !== "number") return [];
    const how = x.matchedBy === "uei" ? "matched by its federal ID" : "matched by name";
    return [row(`${titleCase(x.name)} (${how})`, awardAmount(x.amount, false))];
  });
  const matchedRows =
    matched.length === 0
      ? ""
      : `<h3 class="block-title">Counted as the ${esc(c.govNoun)}</h3><ol class="detail-list">${matched.join("")}</ol>`;
  const typeRows = types.map(([label, amount]) => row(label, awardAmount(amount, false))).join("");
  // A note on a program in the list goes beside the list (Virginia's territories program).
  const listed = new Set(flows.grants.byProgram.rows.map((r) => r.code));
  const onProgram = (n: string) => {
    const code = /\bAssistance Listing (\d{2}\.\d{3})\b/.exec(n)?.[1];
    return code !== undefined && listed.has(code);
  };
  const programNotes = flows.notes
    .filter(onProgram)
    .map((n) => `<p class="block-note">${icon("info", "icon")}<span>${noteHtml(n)}</span></p>`)
    .join("");
  const notesList = flows.notes
    .filter((n) => !SAID_ON_PAGE.some((re) => re.test(n)) && !onProgram(n))
    .map((n) => `<li>${noteHtml(n)}</li>`)
    .join("");
  const detail = drawer({
    id: "flows-detail",
    title: "Federal awards in detail",
    description: `${capitalFirst(c.inName)}, ${period}`,
    body: `${recipientRows}${matchedRows}<h3 class="block-title">By type of award</h3><ol class="detail-list">${typeRows}</ol>${notesList === "" ? "" : `<h3 class="block-title">Notes from the data</h3><ul class="notes">${notesList}</ul>`}`,
  });
  // Census's own figure beside it, when there is one to compare: a zero is already said under the
  // revenue list, and a missing figure is said here in words (reviews M1, P16).
  const sideBySide =
    censusAid.kind === "value" && censusAid.amount > 0
      ? `<p class="block-note">${icon("info", "icon")}<span>For comparison, Census counts ${esc(money(censusAid.amount, { words: true }))} of ${term("federal-aid-paid-directly")} in the revenue of ${esc(c.who)} for ${esc(c.fy)}. That is a different year and a different measure, so the two are shown side by side and never added or divided.</span></p>`
      : censusAid.kind === "not_reported"
        ? `<p class="block-note">${icon("info", "icon")}<span>Census has no figure for ${term("federal-aid-paid-directly")} to ${esc(c.who)} for ${esc(c.fy)}, so there is nothing to compare.</span></p>`
        : "";
  const passOn =
    c.file.place.kind === "city"
      ? isCapital(city)
        ? "Federal money that reaches the city through the state, such as highway or Medicaid aid, is counted where the state agency that received it is located, which in a state capital is here."
        : "Federal money that reaches the city through the state, such as highway or Medicaid aid, is counted where the state agency that received it is located, usually the state capital."
      : soleGovernment(c.file)
        ? "Money the District passes on to schools, nonprofits and people shows up as going to the District government; that pass-through isn't visible here."
        : "Money the state passes on to cities, schools and people shows up as going to the state; that pass-through isn't visible here.";
  const caveats = `<ul class="notes">
<li>These are ${term("obligation", "obligations")}: commitments recorded in the year, not cash paid out.</li>
<li>Place is where the work is done or the program runs, not where residents live.</li>
<li>${passOn}</li>
</ul>`;
  return section({
    id: "federal-money",
    title: "Federal money",
    intro: `Federal awards obligated for work in ${c.inName} in ${period}.`,
    body: `<div class="cards">${cityCard ?? ""}${all}${cityCard === null ? grantCard : ""}</div>
${caveats}
${columns(`${programs}${programNotes}`, `<div class="block">${sideBySide}<p>${drawerLink({ target: "flows-detail", content: `All award types and notes${icon("chevron", "icon cat-chevron")}`, className: "cat-link" })}</p><p class="block-note">${icon("info", "icon")}<span><a href="/federal/#states">Federal grants per resident in every state</a></span></p></div>`)}
${detail}`,
  });
}

function responsibilities(c: Context): string {
  const r = c.file.responsibilities;
  if (r === null) return "";
  const notRun = Object.entries(r.services).filter(
    ([, status]) => status === "not_provided" || status === "separate_body",
  );
  // A city that runs its own schools says so: its figures include them, which every comparison
  // needs to know (reviews M10 and cities-b).
  const schools =
    r.services.k12_schools === "direct"
      ? [
          included({
            title: `${SERVICE_LABELS.k12_schools}: run by the city`,
            body: `Census counts the public schools as part of the ${c.govNoun}, so their spending is in these figures.`,
            level: 3,
          }),
        ]
      : [];
  if (notRun.length === 0 && schools.length === 0) return "";
  // What the city itself still spends in the service's category (schema FUNCTION_SERVICE), so a
  // figure there isn't read as the whole service: a city can fund housing programs while a
  // housing authority runs public housing.
  const ownSpending = (service: Service): string =>
    SPENDING_FUNCTIONS.filter((f) => FUNCTION_SERVICE[f] === service)
      .flatMap((f) => {
        const spent = c.latest.spending.byFunction[f];
        return spent.kind === "value" && spent.amount > 0
          ? [
              ` The city's own spending under “${spendingLabel(f, c.file.place.kind).list}” in ${c.fy} was ${money(spent.amount, { words: true })}.`,
            ]
          : [];
      })
      .join("");
  const separately = (service: Service): string =>
    service === "k12_schools"
      ? "Separate school districts with their own budgets run the public schools here, so their spending isn't in these figures."
      : "A separate public body with its own budget runs this here, so its spending isn't in these figures.";
  const notes = notRun.map(([service, status]) =>
    notApplicable({
      title: `${SERVICE_LABELS[service as Service]}: not run by the city`,
      body: `${
        status === "separate_body"
          ? separately(service as Service)
          : "The city doesn't provide this service."
      }${ownSpending(service as Service)}`,
      level: 3,
    }),
  );
  return section({
    id: "who-runs-what",
    title: "Who runs what",
    intro: "Comparisons with other places only count services both run.",
    body: `<div class="cards">${[...schools, ...notes].join("")}</div>`,
  });
}

/** Notes that describe combining governments, which the District, one government, never does. */
const COMBINED = /^State and local governments combined\b/;

function about(c: Context): string {
  const notes = readerNotes(c.latest.notes)
    .filter((n) => !(soleGovernment(c.file) && COMBINED.test(n)))
    .map((n) => `<li>${noteHtml(n)}</li>`)
    .join("");
  const near = neighbors(c.file.place.slug);
  const names = new Map(states(c.data).map((s) => [s.place.slug, s.place.name]));
  const compareLinks =
    c.file.place.kind === "state" && near.length > 0
      ? `<div class="block"><h3 class="block-title">Compare ${esc(c.inName)} with</h3>${linkList({
          items: near
            .filter((n) => names.has(n))
            .sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b))
            .map((n) => ({
              label: names.get(n) ?? n,
              href: comparePath(
                [c.file.place.slug, n],
                c.scope === "state_government" ? "state_government" : undefined,
              ),
            })),
          label: `Compare ${c.inName} with a neighboring state`,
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
    // The District is one government: "it", and "the District of Columbia's government".
    who: soleGovernment(file)
      ? `${possessiveName(name)} government`
      : file.place.kind === "city"
        ? cityGovernment(file).who
        : SCOPE_LABELS[scope].who(name),
    their: scope === "state_and_local" && !soleGovernment(file) ? "their" : "its",
    inName: inSentence(name),
    govNoun: file.place.kind === "city" ? cityGovernment(file).noun : "government",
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
  const scopeWords =
    file.place.kind === "city" ? c.govNoun : SCOPE_LABELS[scope].short.toLowerCase();
  // A city's title and description name its state: "Portland" alone could be Maine or Oregon.
  const label = placeLabel(data, file);
  return page({
    title: scopesOf(file).length > 1 ? `${name}, ${scopeWords}` : label,
    description:
      file.place.kind === "city"
        ? `Where public money in ${label} comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`
        : `Where ${possessiveName(name)} public money comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`,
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
