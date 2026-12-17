// Ask AI's tools. The model only picks a tool and its inputs; the code here finds the place, reads
// its figures (facts.ts) and computes every number an answer may use: totals, per-resident
// figures, changes, shares, rankings and comparisons. Each result carries `summary` sentences
// written by code (the fallback answer quotes them when the model's text fails the number check)
// and `sources`, the site's own pages the figures are on.
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "../../schema/types.ts";
import { money } from "../ui/format.ts";
import type {
  AskFederalTrend,
  AskCheckbookYear,
  AskIndexEntry,
  AskLink,
  AskPayees,
  AskPlace,
  AskScope,
  AskYear,
  Fig,
} from "./facts.ts";
import { getLocal, LOCAL_TOOL } from "./local.ts";
import { grantsResult } from "./grants-tool.ts";
import { contractsResult } from "./contracts-tool.ts";
import { taxBreaksResult } from "./tax-breaks-tool.ts";
import { auditsResult } from "./audits-tool.ts";
import { AGENCY_TOOL, getAgency } from "./agency.ts";
import type { AskAgencies } from "./agency-facts.ts";
import type { AskLocal } from "./local-facts.ts";
import type { AskExecution } from "./execution-facts.ts";

/** Where the tools read places from: the build's files on the server, memory in tests. */
export interface Facts {
  index: readonly AskIndexEntry[];
  place(id: string): AskPlace | null;
  /** The place's payee ledger (every payee), when the site has one. */
  payees?(id: string): AskPayees | null;
  /** A state's local governments (get_local), when the site has them. */
  local?(id: string): AskLocal | null;
  /** A place's agencies joined across its records (get_agency), when the site has them. */
  agencies?(id: string): AskAgencies | null;
  /** When the data was last refreshed, in words. */
  updated: string;
}

export interface ToolResult {
  summary: string[];
  sources: AskLink[];
  [key: string]: unknown;
}

export interface ToolError {
  error: string;
  [key: string]: unknown;
}

export type ToolOutput = ToolResult | ToolError;

export const isError = (r: ToolOutput): r is ToolError => "error" in r;

// ---------- formatting, in the pages' words ----------

const plain = (s: string): string => s.replace(/[\u00a0\u202f]/g, " ").replace(/\u2212/g, "-");
/** "$82.2 billion". */
export const dollars = (n: number): string => plain(money(n, { words: true }));
/** Whole dollars for per-resident figures: "$14,177". */
const perResidentText = (n: number): string => plain(money(Math.round(n), { style: "exact" }));
/** One decimal: 4.25 -> 4.3. */
export const round1 = (n: number): number => Math.round(n * 10) / 10;
const pctText = (n: number): string => `${round1(n)}%`;
const fy = (y: number): string => `fiscal ${y}`;
const num = (f: Fig | undefined): number | null => (typeof f === "number" ? f : null);
const figText = (f: Fig | undefined): string =>
  typeof f === "number" ? dollars(f) : (f ?? "not reported");

const clampInt = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;
};
const str = (v: unknown, max = 120): string => (typeof v === "string" ? v.slice(0, max) : "");

// ---------- finding a place ----------

const STATE_HINT = /\b(state|state government|commonwealth)\b/;

function norm(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bsaint\b/g, "st")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FEDERAL_WORDS = new Set([
  "us",
  "usa",
  "united states",
  "federal",
  "federal government",
  "the federal government",
  "national",
  "the us",
  "us government",
  "united states government",
]);

/** A place by name, "Name, ST", "Name, State", slug or id: one match, or the candidates. */
export function resolvePlace(
  facts: Facts,
  query: string,
): { place: AskIndexEntry } | { error: string; candidates: string[] } {
  const raw = norm(query.replace(/^(the )?(city|state|commonwealth) of /i, ""));
  if (raw === "") return { error: "Name a place.", candidates: [] };
  const all = facts.index;
  const byId = all.find((p) => p.id === query.trim() || p.slug === query.trim().toLowerCase());
  if (byId !== undefined) return { place: byId };
  if (FEDERAL_WORDS.has(raw)) {
    const us = all.find((p) => p.kind === "federal");
    if (us !== undefined) return { place: us };
  }
  if (/^(washington )?d ?c$|^washington d c$|^district of columbia$/.test(raw)) {
    const dc = all.find((p) => p.id === "11");
    if (dc !== undefined) return { place: dc };
  }
  // A trailing state, by code or name: "Portland, OR", "Charleston West Virginia".
  const exact = all.filter((p) => norm(p.name) === raw);
  if (exact.length === 1 && exact[0] !== undefined) return { place: exact[0] };
  // The longest tail wins, so "West Virginia" isn't read as "Virginia".
  let name = raw;
  let state: string | null = null;
  let longest = 0;
  for (const s of all.filter((p) => p.kind === "state"))
    for (const tail of [norm(s.name), (s.code ?? "").toLowerCase()])
      if (tail.length > longest && raw.endsWith(` ${tail}`) && raw.length > tail.length + 1) {
        longest = tail.length;
        name = raw.slice(0, -tail.length - 1).trim();
        state = s.name;
      }
  const wantsState = STATE_HINT.test(norm(query));
  let hits = all.filter(
    (p) => norm(p.name) === name && (state === null || p.state === state || p.name === state),
  );
  if (hits.length === 0 && name.endsWith(" city"))
    hits = all.filter((p) => p.kind === "city" && norm(p.name) === name.slice(0, -5));
  if (hits.length === 0 && name.length === 2 && state === null)
    hits = all.filter((p) => p.kind === "state" && (p.code ?? "").toLowerCase() === name);
  if (hits.length === 0)
    hits = all.filter(
      (p) =>
        norm(p.name).startsWith(name) && name.length >= 3 && (state === null || p.state === state),
    );
  if (hits.length > 1 && wantsState) hits = hits.filter((p) => p.kind === "state");
  if (hits.length > 1) {
    const states = hits.filter((p) => p.kind === "state");
    // "New York" is the state; the city is "New York City".
    if (states.length === 1 && norm(states[0]?.name ?? "") === name) hits = states;
  }
  const only = hits[0];
  if (hits.length === 1 && only !== undefined) return { place: only };
  if (hits.length > 1)
    return {
      error: `More than one place matches "${query}". Ask again with the state.`,
      candidates: hits.map(label),
    };
  return {
    error: `This site has no place called "${query}". It covers the federal government, every state and DC, and about 65 large cities.`,
    candidates: [],
  };
}

const label = (p: AskIndexEntry): string =>
  p.kind === "city" ? `${p.name}, ${p.code ?? ""}` : p.name;

function load(facts: Facts, query: unknown): AskPlace | ToolError {
  const found = resolvePlace(facts, str(query));
  if ("error" in found) return { error: found.error, candidates: found.candidates };
  const place = facts.place(found.place.id);
  return place ?? { error: `No data file for ${found.place.name}.` };
}

function scopeOf(place: AskPlace, wanted: unknown): AskScope | ToolError {
  const scope =
    (typeof wanted === "string" && place.scopes.find((s) => s.scope === wanted)) || place.scopes[0];
  if (scope === undefined) return { error: `${place.name} has no Census or Treasury figures.` };
  return scope;
}

const who = (place: AskPlace, scope: AskScope): string =>
  place.kind === "federal"
    ? "The federal government"
    : scope.scope === "state_and_local"
      ? `${place.name}'s state and local governments together`
      : scope.scope === "state_government"
        ? `${place.name}'s state government`
        : `${place.name}'s ${scope.label.toLowerCase()}`;

// ---------- finances ----------

function perResident(f: Fig, population: number | null): number | null {
  const v = num(f);
  return v === null || population === null || population <= 0 ? null : Math.round(v / population);
}

/** Change from an earlier year to a later one; after inflation in the later year's dollars. */
function changeOf(
  place: AskPlace,
  from: AskYear,
  to: AskYear,
  measure: "spending" | "revenue" | "debt",
): Record<string, unknown> | null {
  const a = num(from[measure]);
  const b = num(to[measure]);
  if (a === null || b === null || a === 0) return null;
  const out: Record<string, unknown> = {
    measure,
    from_year: from.year,
    to_year: to.year,
    from: a,
    to: b,
    difference: b - a,
    change_percent: round1((b / a - 1) * 100),
  };
  const fa = place.prices?.[String(from.year)];
  const fb = place.prices?.[String(to.year)];
  if (fa !== undefined && fb !== undefined && fb > 0) {
    const before = (a * fa) / fb; // the earlier amount in the later year's dollars
    out["from_in_" + to.year + "_dollars"] = Math.round(before);
    out["change_percent_after_inflation"] = round1((b / before - 1) * 100);
  }
  return out;
}

function breakdown(
  scope: AskScope,
  y: AskYear,
  which: "spending" | "revenue",
  limit: number,
): { name: string; amount: number; share_percent: number | null }[] {
  const total = num(y[which]);
  const parts = which === "spending" ? y.byFunction : y.bySource;
  return Object.entries(parts)
    .flatMap(([k, f]) => (typeof f === "number" && f !== 0 ? [{ k, f }] : []))
    .sort((a, b) => b.f - a.f)
    .slice(0, limit)
    .map(({ k, f }) => ({
      name: scope.labels[k] ?? k.replace(/_/g, " "),
      amount: f,
      share_percent: total === null || total <= 0 ? null : round1((f / total) * 100),
    }));
}

function financePages(place: AskPlace, scope: AskScope): AskLink[] {
  const p = scope.pages;
  const name = place.kind === "federal" ? "Federal government" : place.name;
  const links: AskLink[] = [];
  const add = (key: string, what: string) => {
    const href = p[key];
    if (href !== undefined) links.push({ label: `${name}: ${what}`, href });
  };
  add("overview", "overview");
  add("spending", "where it goes");
  add("revenue", "where it comes from");
  add("debt", place.kind === "federal" ? "deficit and debt" : "debt");
  return links;
}

export function getFinances(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  const scope = scopeOf(place, input["scope"]);
  if ("error" in scope) return scope;
  const first = clampInt(input["first_year"], 1900, 2100, 0);
  const last = clampInt(input["last_year"], 1900, 2100, 9999);
  const years = scope.years.filter((y) => y.year >= first && y.year <= last).slice(-15);
  const latest = years.at(-1);
  const earliest = years[0];
  if (latest === undefined || earliest === undefined)
    return {
      error: `No figures for ${place.name} in those years. The site has ${fy(scope.years[0]?.year ?? 0)} to ${fy(scope.years.at(-1)?.year ?? 0)}.`,
    };
  const federal = place.kind === "federal";
  const rows = years.map((y) => {
    const row: Record<string, unknown> = {
      fiscal_year: y.year,
      spending: y.spending,
      revenue: y.revenue,
      debt: y.debt,
      population: y.population,
      spending_per_resident: perResident(y.spending, y.population),
      revenue_per_resident: perResident(y.revenue, y.population),
      debt_per_resident: perResident(y.debt, y.population),
    };
    const s = num(y.spending);
    const r = num(y.revenue);
    if (federal && s !== null && r !== null) row[s >= r ? "deficit" : "surplus"] = Math.abs(s - r);
    if (y.mostlyEstimated) row["mostly_census_estimate"] = true;
    if (y.understates) row["census_understates"] = y.understates;
    return row;
  });
  const changes = (["spending", "revenue", "debt"] as const).flatMap((m) => {
    const withValue = years.filter((y) => num(y[m]) !== null);
    const a = withValue[0];
    const b = withValue.at(-1);
    if (a === undefined || b === undefined || a === b) return [];
    const c = changeOf(place, a, b, m);
    return c === null ? [] : [c];
  });
  const byYear = clampInt(input["breakdown_year"], 1900, 2100, latest.year);
  const by = years.find((y) => y.year === byYear) ?? scope.years.find((y) => y.year === byYear);
  const limit = clampInt(input["breakdown_limit"], 3, 20, 8);

  const w = who(place, scope);
  const summary: string[] = [];
  const pr = perResident(latest.spending, latest.population);
  summary.push(
    `${w}, ${fy(latest.year)}: spending ${figText(latest.spending)}${pr === null ? "" : ` (${perResidentText(pr)} per resident)`}, revenue ${figText(latest.revenue)}, debt ${figText(latest.debt)} (${scope.debtKind}).`,
  );
  if (federal) {
    const s = num(latest.spending);
    const r = num(latest.revenue);
    if (s !== null && r !== null)
      summary.push(
        `The ${s >= r ? "deficit" : "surplus"} in ${fy(latest.year)} was ${dollars(Math.abs(s - r))}.`,
      );
  }
  for (const c of changes) {
    const after = c["change_percent_after_inflation"];
    summary.push(
      `${String(c["measure"]).replace(/^./, (x) => x.toUpperCase())} went from ${dollars(c["from"] as number)} in ${fy(c["from_year"] as number)} to ${dollars(c["to"] as number)} in ${fy(c["to_year"] as number)}: ${pctText(c["change_percent"] as number)} before inflation${typeof after === "number" ? `, ${pctText(after)} after inflation` : ""}.`,
    );
  }
  if (latest.mostlyEstimated)
    summary.push(`Census estimated most of ${fy(latest.year)}'s figures for ${place.name}.`);
  for (const u of latest.understates ?? []) summary.push(u);

  return {
    place: place.name,
    level_of_government: scope.label,
    other_levels: place.scopes.filter((s) => s !== scope).map((s) => s.scope),
    basis:
      scope.basis === "treasury_mts"
        ? "Treasury's Monthly Treasury Statement, federal fiscal years (October to September)"
        : "Census general revenue and general spending (utilities, liquor stores and insurance trusts such as pensions are outside these totals)",
    debt_kind: scope.debtKind,
    unit: "dollars",
    years: rows,
    changes,
    breakdown_year: by?.year ?? null,
    spending_by_function: by === undefined ? [] : breakdown(scope, by, "spending", limit),
    revenue_by_source: by === undefined ? [] : breakdown(scope, by, "revenue", limit),
    years_available: `${fy(scope.years[0]?.year ?? 0)} to ${fy(scope.years.at(-1)?.year ?? 0)}`,
    notes: scope.notes.slice(0, 3),
    summary,
    sources: financePages(place, scope),
  };
}

// ---------- gaps ----------

function gapResult(place: AskPlace, dataset: "checkbook" | "budget"): ToolResult {
  const gap = place.gaps.find((g) => g.dataset === dataset);
  const what = dataset === "checkbook" ? "payment records (checkbook)" : "budget";
  const page =
    place.gapPages === null
      ? place.href
      : dataset === "checkbook"
        ? place.gapPages.checkbook
        : place.gapPages.budget;
  const summary =
    gap === undefined
      ? [
          `The site doesn't have ${place.name}'s ${what} yet: it hasn't been read and checked so far.`,
        ]
      : [
          `The site has no ${what} for ${place.name}. ${gap.reason}: ${gap.text} Checked ${gap.checked}.`,
        ];
  return {
    place: place.name,
    dataset,
    available: false,
    reason: gap?.reason ?? "Not added to this site yet",
    explanation: gap?.text ?? null,
    official_pages: gap?.links ?? [],
    checked: gap?.checked ?? null,
    summary,
    sources: [
      { label: `${place.name}: ${dataset === "checkbook" ? "payees" : "budget"}`, href: page },
    ],
  };
}

export function whyMissing(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return { error: "The federal government has no checkbook or budget tab on this site." };
  const wanted = str(input["dataset"]);
  const datasets = (["checkbook", "budget"] as const).filter(
    (d) => wanted === "" || wanted === "any" || wanted === d,
  );
  const have = {
    checkbook: place.checkbook !== null,
    budget: place.budget !== null,
    federal_money: place.federalMoney !== null,
    census_finances: place.scopes.length > 0,
  };
  const results = datasets.map((d) => (have[d] ? null : gapResult(place, d)));
  const missing = results.filter((r): r is ToolResult => r !== null);
  // General Fund and rainy-day fund balances: no usable national source (docs/fiscal-method.md).
  const fiscal = place.gaps.find((g) => g.dataset === "fiscal");
  if (fiscal !== undefined && (wanted === "" || wanted === "any" || wanted === "fiscal_condition"))
    missing.push({
      place: place.name,
      dataset: "fiscal_condition",
      available: false,
      reason: fiscal.reason,
      explanation: fiscal.text,
      official_pages: fiscal.links,
      checked: fiscal.checked,
      summary: [
        `The site has no General Fund or rainy-day fund balances for ${place.name}. ${fiscal.reason}: ${fiscal.text} Checked ${fiscal.checked}.`,
      ],
      sources: [{ label: `${place.name}: sources`, href: place.sourcesPage }],
    });
  const present = datasets.filter((d) => have[d]);
  return {
    place: place.name,
    has: have,
    missing: missing.map(({ summary: _s, sources: _l, ...rest }) => rest),
    summary: [
      ...present.map(
        (d) =>
          `The site does have ${place.name}'s ${d === "checkbook" ? "payment records" : "budget"}.`,
      ),
      ...missing.flatMap((m) => m.summary),
    ],
    sources: [
      ...missing.flatMap((m) => m.sources),
      { label: `${place.name}: sources`, href: place.sourcesPage },
    ],
  };
}

// ---------- budget ----------

export function getBudget(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return {
      error: "This site has no federal budget books; use get_finances for the federal government.",
    };
  if (place.budget === null) return gapResult(place, "budget");
  const year = clampInt(input["fiscal_year"], 1900, 2100, 0);
  const cycles = place.budget.cycles
    .filter((c) => year === 0 || c.snapshots.some((s) => s.fiscalYear === year))
    .slice(-2);
  if (cycles.length === 0)
    return {
      error: `No budget for ${fy(year)} in ${place.name}'s budget books on this site.`,
      years_available: [
        ...new Set(place.budget.cycles.flatMap((c) => c.snapshots.map((s) => s.fiscalYear))),
      ].filter((y) => y !== null),
    };
  const out = cycles.map((c) => ({
    cycle: c.label,
    cadence: c.cadence,
    snapshots: c.snapshots
      .filter((s) => year === 0 || s.fiscalYear === year || s.fiscalYear === null)
      .map((s) => ({
        fiscal_year: s.fiscalYear,
        stage: s.stageLabel,
        totals: s.totals,
        largest_departments: s.departments.slice(0, 8),
        departments_fund_scope: s.departmentsScope,
      })),
  }));
  const summary: string[] = [];
  for (const c of cycles) {
    for (const s of c.snapshots.filter((x) => year === 0 || x.fiscalYear === year)) {
      const spend = s.totals.filter((t) => t.measure === "Spending");
      if (spend.length === 0) continue;
      summary.push(
        `${place.name}, ${s.fiscalYear === null ? c.label : fy(s.fiscalYear)}, ${s.stageLabel.toLowerCase()}: ${spend.map((t) => `${t.scope} ${dollars(t.amount)}`).join("; ")}.`,
      );
    }
  }
  const execution = executionOutput(place.budget.execution ?? null, year);
  return {
    place: place.name,
    unit: "dollars (positions are full-time equivalents)",
    note: "Budget figures are the government's own plan, on its own basis: they differ from the Census figures used elsewhere on the site.",
    cycles: out,
    summary: summary.slice(-6),
    ...execution,
    sources: [
      { label: `${place.name}: budget`, href: place.budget.href },
      ...(execution.spending_so_far === undefined
        ? []
        : [
            {
              label: `${place.name}: budget and spending so far`,
              href: `${place.budget.href}#spending-so-far`,
            },
          ]),
    ],
  };
}

/** get_budget's execution part: spending so far and programs, for one year or every year. */
function executionOutput(
  e: AskExecution | null,
  year: number,
): { spending_so_far?: Record<string, unknown>; programs?: Record<string, unknown> } {
  if (e === null) return {};
  const tables = e.tables.filter((t) => year === 0 || t.fiscalYear === year);
  const shown = year === 0 ? tables.slice(0, 4) : tables;
  const missing = e.missing.filter((m) => year === 0 || m.startsWith(`Fiscal ${year},`));
  const out: { spending_so_far?: Record<string, unknown>; programs?: Record<string, unknown> } = {};
  if (e.tables.length > 0)
    out.spending_so_far = {
      source: e.source,
      budget_figure: e.budgetFigure,
      spent_figure: e.spentFigure,
      note: "Spending against the source's own budget figure, from the same dataset. A year 'in progress' counts spending so far, as of the date given, not the year's total. A year or agency not listed is not in the data: never treat it as zero.",
      years:
        shown.length === 0
          ? `No figures for ${fy(year)}; years on file: ${[...new Set(e.tables.map((t) => t.fiscalYear))].join(", ")}.`
          : shown.map((t) => ({
              fiscal_year: t.fiscalYear,
              funds: t.scope,
              status: t.status,
              data_as_of: t.asOf,
              budget: t.budget,
              spent: t.spent,
              encumbered: t.encumbered,
              share_spent: t.shareSpent,
              largest: t.lines,
              lines_in_table: t.lineCount,
            })),
      checked_against: e.comparisons,
      not_in_the_data: missing,
      notes: e.notes,
    };
  if (e.programs !== null && (year === 0 || e.programs.fiscalYear === year))
    out.programs = {
      fiscal_year: e.programs.fiscalYear,
      funds: e.programs.scope,
      status: e.programs.status,
      data_as_of: e.programs.asOf,
      budget: e.programs.budget,
      spent: e.programs.spent,
      largest_programs: e.programs.lines,
      programs_in_table: e.programs.lineCount,
    };
  return out;
}

// ---------- checkbook ----------

function checkbookYear(place: AskPlace, year: number): AskCheckbookYear | undefined {
  const years = place.checkbook?.years ?? [];
  if (year !== 0) return years.find((y) => y.fiscalYear === year);
  return [...years].reverse().find((y) => y.complete) ?? years.at(-1);
}

export function getCheckbook(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return {
      error:
        "This site has no federal checkbook; federal awards are in get_federal_money for a state or city.",
    };
  if (place.checkbook === null) return gapResult(place, "checkbook");
  const y = checkbookYear(place, clampInt(input["fiscal_year"], 1900, 2100, 0));
  if (y === undefined)
    return {
      error: `No checkbook year ${String(input["fiscal_year"])} for ${place.name}.`,
      years_available: place.checkbook.years.map((x) => x.fiscalYear),
    };
  const limit = clampInt(input["payees_limit"], 1, 25, 10);
  const share = (n: number) => (y.total > 0 ? round1((n / y.total) * 100) : null);
  const top10 =
    y.payees === null ? null : y.payees.rows.slice(0, 10).reduce((s, r) => s + r.amount, 0);
  // The payers in the place's own word, as the pages have them: Kansas City's are cost centers.
  const { one, many, why } = place.checkbook.payers;
  const summary = [
    `${place.name}'s checkbook, ${y.label}: ${dollars(y.total)} paid${y.complete ? "" : " so far (the year is still in progress)"}, by ${y.agencyCount} ${many}.`,
  ];
  const a0 = y.agencies[0];
  if (a0 !== undefined)
    summary.push(`The ${one} that paid the most was ${a0.name}: ${dollars(a0.amount)}.`);
  const p0 = y.payees?.rows[0];
  if (p0 !== undefined) summary.push(`The largest payee was ${p0.name}: ${dollars(p0.amount)}.`);
  if (top10 !== null && share(top10) !== null)
    summary.push(`The 10 largest payees received ${pctText(share(top10) as number)} of payments.`);
  if (y.payees !== null)
    summary.push(`${y.payees.individuals.label}: ${dollars(y.payees.individuals.amount)} in all.`);
  return {
    place: place.name,
    fiscal_year: y.fiscalYear,
    year_label: y.label,
    complete_year: y.complete,
    unit: "dollars",
    total_paid: y.total,
    payment_count: y.paymentCount,
    payers_are: many,
    ...(why === null ? {} : { payers_note: why }),
    agency_count: y.agencyCount,
    largest_agencies: y.agencies
      .slice(0, 10)
      .map((a) => ({ ...a, share_percent: share(a.amount) })),
    what_was_bought:
      y.categories === null
        ? "not reported"
        : y.categories.map((c) => ({ ...c, share_percent: share(c.amount) })),
    largest_payees:
      y.payees === null
        ? "not reported"
        : y.payees.rows.slice(0, limit).map((r) => ({ ...r, share_percent: share(r.amount) })),
    organizations_listed: y.payees?.listed ?? null,
    payments_to_individuals: y.payees?.individuals ?? null,
    top_10_payees_share_percent: top10 === null ? null : share(top10),
    privacy: "People are never named: every payment to a person is in the one total above.",
    years_available: place.checkbook.years.map((x) => ({
      fiscal_year: x.fiscalYear,
      total_paid: x.total,
      complete: x.complete,
    })),
    measure_note:
      "Payments in the government's own accounting system: a different measure from the Census figures, so they won't match.",
    summary,
    sources: [{ label: `${place.name}: payees`, href: place.checkbook.href }],
  };
}

// ---------- grants to organizations ----------

export function getGrants(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal" || place.grants === undefined || place.grants === null)
    return { error: `The site has no grants file for ${place.name}.` };
  const fy = clampInt(input["fiscal_year"], 1900, 2100, 0);
  return grantsResult(place.name, place.grants, fy === 0 ? null : fy, dollars);
}

// ---------- contracts and purchasing ----------

export function getContracts(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal" || place.contracts === undefined || place.contracts === null)
    return {
      error: `The site has no contract data for ${place.name}, and no recorded reason; it may not have been looked at yet.`,
    };
  const year = clampInt(input["year"], 1900, 2100, 0);
  return contractsResult(place.name, place.contracts, year === 0 ? null : year, dollars);
}

// ---------- tax breaks ----------

export function getTaxBreaks(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind !== "state")
    return { error: `Tax expenditure reports are a state's; ${place.name} is not a state.` };
  if (place.taxBreaks === undefined || place.taxBreaks === null)
    return {
      error: `The site has no tax expenditure report for ${place.name}, and no recorded reason; it may not have been read yet.`,
    };
  return taxBreaksResult(
    place.name,
    place.taxBreaks,
    str(input["search"], 60),
    str(input["tax"], 60),
    dollars,
  );
}

// ---------- what auditors found ----------

export function getAudits(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal" || place.audits === undefined || place.audits === null)
    return { error: `The site has no audit records for ${place.name}.` };
  return auditsResult(place.name, place.audits, dollars);
}

// ---------- every payee (the payee ledger) ----------

const PEOPLE_NOTE =
  "People are never named: every payment to a person is one total, Payments to individuals (names not shown).";

/** The place and its payee ledger, or why there is none. */
function ledgerOf(
  facts: Facts,
  input: Record<string, unknown>,
): { ok: true; place: AskPlace; l: AskPayees } | { ok: false; out: ToolOutput } {
  const place = load(facts, input["place"]);
  if ("error" in place) return { ok: false, out: place };
  if (place.kind === "federal")
    return { ok: false, out: { error: "This site has no federal checkbook or payees." } };
  if (place.checkbook === null) return { ok: false, out: gapResult(place, "checkbook") };
  const l = facts.payees?.(place.id) ?? null;
  if (l === null)
    return {
      ok: false,
      out: {
        error: `The site lists only ${place.name}'s largest payees; call get_checkbook for them.`,
      },
    };
  return { ok: true, place, l };
}

/** Search every payee of a place by name: every word must appear. */
export function searchPayees(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const got = ledgerOf(facts, input);
  if (!got.ok) return got.out;
  const { place, l } = got;
  const q = str(input["query"], 80);
  const words = norm(q).split(" ").filter(Boolean);
  if (words.length === 0) return { error: "Give one or two words of the payee's name." };
  const limit = clampInt(input["limit"], 1, 20, 12);
  const pages = new Map(l.pages);
  const names = l.names.split("\n");
  const hits = names
    .map((name, i) => ({ r: [name, l.paid[i] ?? 0, l.total[i] ?? 0] as const, i }))
    .filter(({ r }) => {
      const n = norm(r[0]);
      return words.every((w) => n.includes(w));
    })
    .sort((a, b) => b.r[1] - a.r[1] || b.r[2] - a.r[2]);
  const find = `${l.href}?q=${encodeURIComponent(q)}`;
  const span = `fiscal ${l.first} to fiscal ${l.last}`;
  const matches = hits.slice(0, limit).map(({ r, i }) => ({
    payee: r[0],
    [`paid_fiscal_${l.year}`]: r[1],
    [`total_fiscal_${l.first}_to_${l.last}`]: r[2],
    page: pages.get(i) ?? `${l.href}?q=${encodeURIComponent(r[0])}`,
  }));
  const summary =
    hits.length === 0
      ? [`No payee of ${place.name} matches "${q}" in ${span}. ${PEOPLE_NOTE}`]
      : [
          `${hits.length} payee${hits.length === 1 ? "" : "s"} of ${place.name} match "${q}".`,
          ...hits
            .slice(0, 3)
            .map(
              ({ r }) => `${r[0]}: ${dollars(r[1])} in ${fy(l.year)}, ${dollars(r[2])} in ${span}.`,
            ),
        ];
  return {
    place: place.name,
    query: q,
    unit: "dollars",
    fiscal_year: l.year,
    years: span,
    match_count: hits.length,
    matches,
    payments_to_individuals: { fiscal_year: l.year, amount: l.individuals },
    list_threshold: l.threshold,
    privacy: PEOPLE_NOTE,
    summary,
    sources: [
      { label: `${place.name}: every payee`, href: find },
      ...matches.slice(0, 2).map((m) => ({ label: m.payee, href: m.page })),
    ],
  };
}

/** Who one agency or department paid, from the payee ledger's latest agency × payee year. */
export function agencyPayees(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const got = ledgerOf(facts, input);
  if (!got.ok) return got.out;
  const { place, l } = got;
  const { one, many, why } = place.checkbook!.payers;
  if (l.agencies.length === 0 || l.agencyYear === null)
    return {
      error: `${place.name}'s checkbook doesn't say which ${one} paid each payee in a form this site reads.`,
    };
  const want = tokens(str(input["agency"], 80));
  const scored = l.agencies
    .map((a) => {
      const t = tokens(a[0]);
      const hit = want.filter((w) => t.includes(w)).length;
      return { a, score: want.length === 0 ? 0 : hit / Math.max(want.length, t.length) + hit };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  const a = scored[0]?.a;
  if (a === undefined)
    return {
      error: `No ${one} of ${place.name} matches "${str(input["agency"], 60)}".`,
      payers_are: many,
      agencies: l.agencies.slice(0, 40).map((x) => x[0]),
    };
  const [name, href, total, listed, individuals, top] = a;
  const names = l.names.split("\n");
  const limit = clampInt(input["limit"], 1, 10, 10);
  const share = (n: number) => (total > 0 ? round1((n / total) * 100) : null);
  const largest = top.slice(0, limit).map(([i, amount]) => ({
    payee: names[i] ?? "",
    amount,
    share_percent: share(amount),
  }));
  const summary = [
    `${name} paid ${dollars(total)} in ${fy(l.agencyYear)}, to ${listed} organizations listed by name and the lines below.`,
  ];
  if (largest[0] !== undefined)
    summary.push(`Its largest payee was ${largest[0].payee}: ${dollars(largest[0].amount)}.`);
  return {
    place: place.name,
    agency: name,
    payer_is_a: one,
    ...(why === null ? {} : { payers_note: why }),
    fiscal_year: l.agencyYear,
    unit: "dollars",
    total_paid: total,
    payees_listed: listed,
    largest_payees: largest,
    payments_to_individuals: individuals,
    other_matches: scored.slice(1, 4).map((x) => x.a[0]),
    privacy: PEOPLE_NOTE,
    summary,
    sources: [{ label: `${name}: payees`, href }],
  };
}

// ---------- workforce (payroll files, and Census's count) ----------

const STOP = new Set(["the", "of", "and", "a", "an", "in", "for", "state", "dept", "department"]);
const tokens = (s: string): string[] =>
  norm(s)
    .split(" ")
    .filter((t) => t !== "" && !STOP.has(t));
/**
 * How well a name matches a query: publishers abbreviate titles ("Corr Officer 2", "Transp
 * Generalist"), so a word matches when either is a prefix of the other (3 letters or more).
 */
function matchScore(name: string, query: string): number {
  const q = tokens(query);
  if (q.length === 0) return 0;
  const n = tokens(name);
  let hit = 0;
  for (const w of q)
    if (
      n.some(
        (x) => x === w || (x.length >= 3 && w.length >= 3 && (x.startsWith(w) || w.startsWith(x))),
      )
    )
      hit++;
  return hit === q.length ? hit + (norm(name) === norm(query) ? 10 : 0) : 0;
}

function best<T extends { name: string; employees: number }>(rows: readonly T[], q: string): T[] {
  return rows
    .map((r) => ({ r, s: matchScore(r.name, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.r.employees - a.r.employees)
    .slice(0, 5)
    .map((x) => x.r);
}

const salaryText = (n: number | null): string =>
  n === null ? "not reported" : plain(money(n, { style: "exact" }));
const countText = (n: number): string => n.toLocaleString("en-US");
const pctChange = (a: number, b: number): number | null =>
  b > 0 ? round1(((a - b) / b) * 100) : null;

const WORKFORCE_BREAKDOWNS = ["county", "union", "tier"] as const;
/** What each breakdown is, for a file that doesn't have it. */
const BREAKDOWN_WORDS: Record<(typeof WORKFORCE_BREAKDOWNS)[number], string> = {
  county: "work-location county",
  union: "bargaining unit",
  tier: "branch of government or similar grouping of agencies",
};

const WORKFORCE_LISTS = [
  "agencies_by_employees",
  "agencies_by_overtime",
  "agencies_by_salary",
  "jobs_by_employees",
  "jobs_by_overtime",
  "jobs_by_salary",
] as const;

/**
 * Leaves out the figures a payroll file doesn't publish (they are zeros in the data, never
 * measurements): wages paid and people paid when it has none, overtime and other pay when it gives
 * gross pay only.
 */
function stripUnpublished(out: ToolResult, wages: boolean, summary: string[]): void {
  const drop = wages
    ? ["overtime", "other", "overtime_share_percent"]
    : [
        "wages",
        "overtime",
        "other",
        "regular",
        "overtime_share_percent",
        "people_paid_during_year",
        "people_paid_100k_or_more",
        "people_paid_150k_or_more",
      ];
  const clean = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(clean);
    if (v === null || typeof v !== "object") return v;
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => !drop.includes(k))
        .map(([k, x]) => [k, clean(x)]),
    );
  };
  for (const k of Object.keys(out)) if (k !== "summary" && k !== "sources") out[k] = clean(out[k]);
  // Sentences built from the dropped figures go too.
  for (let i = summary.length - 1; i >= 0; i--)
    if (
      /overtime \(|in overtime|\$0\b/.test(summary[i]!) ||
      (!wages && / in wages/.test(summary[i]!))
    )
      summary.splice(i, 1);
}

export function getWorkforce(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return { error: "The site has no federal workforce figures; ask about a state or city." };
  const wfPage = place.scopes[0]?.pages["workforce"] ?? place.sourcesPage;
  const census = place.censusWorkforce ?? null;
  const censusLine =
    census === null
      ? null
      : `Census's survey counted ${countText(census.employees)} employees of ${place.name}'s own government in ${census.payPeriod}${census.perThousand === null ? "" : ` (${census.perThousand} per 1,000 residents)`}.`;
  const p = place.payroll ?? null;
  if (p === null) {
    const gap = place.gaps.find((g) => g.dataset === "payroll");
    return {
      place: place.name,
      payroll_file: false,
      reason: gap?.text ?? "The place's own payroll file hasn't been added to this site yet.",
      official_pages: gap?.links ?? [],
      census,
      summary: [
        gap === undefined
          ? `The site doesn't have ${place.name}'s own payroll file yet, so it has no figures by agency, job title or salary.`
          : `The site has no payroll file for ${place.name}: ${gap.text} Checked ${gap.checked}.`,
        ...(censusLine === null ? [] : [censusLine]),
      ],
      sources: [{ label: `${place.name}: workforce`, href: wfPage }],
    };
  }
  const want = clampInt(input["fiscal_year"], 1900, 2100, 0);
  const y = p.years.find((x) => x.year === want) ?? p.years.at(-1)!;
  const prev = p.years.find((x) => x.year === y.year - 1);
  const latest = p.years.at(-1)!;
  const limit = clampInt(input["limit"], 1, 25, 10);
  const pub = p.published ?? { wages: true, payTypes: true, headcountDuringYear: false };
  const day = pub.day ?? { kind: "stated" };
  // What the count counts: employees, or a listing's filled positions.
  const unit = pub.unit ?? "employees";
  // A roster's pay to date is never a whole year's pay.
  const paid =
    pub.payThrough === undefined
      ? "wages paid during the year"
      : `pay so far in the year, through ${pub.payThrough} (year-to-date gross, not a whole year's pay)`;
  const who = pub.headcountDuringYear
    ? `${countText(y.headcount)} people held a position during the year`
    : day.kind === "average"
      ? `${countText(y.headcount)} ${unit}, ${day.words}`
      : day.kind === "budget"
        ? `${countText(y.headcount)} ${unit} in the year's budget, as the publisher's budget lists them (not a count of people on any day)`
        : day.kind === "roster"
          ? `${countText(y.headcount)} ${unit} on the roster ${day.asOf !== undefined ? `as of ${day.asOf} (published ${y.headcountDate})` : `${day.updated === "read" ? "as read on" : "last updated"} ${y.headcountDate}`}, which the publisher replaces ${day.cadence}`
          : day.kind === "unstated"
            ? day.snapshot !== undefined
              ? `${countText(y.headcount)} ${unit} in ${day.snapshot}`
              : `${countText(y.headcount)} ${unit} in the year's count (the publisher doesn't say which day it is taken)`
            : `${countText(y.headcount)} ${unit} on ${y.headcountDate}`;
  const summary = [
    !pub.wages
      ? `${place.name}'s payroll, ${y.label}: ${who}. ${pub.rates === false ? "The file publishes no pay figures." : "The file publishes salaries or pay rates, not wages paid."}`
      : !pub.payTypes
        ? `${place.name}'s payroll, ${y.label}: ${who}; ${dollars(y.wages)} in ${paid}. The file gives gross pay only, with no overtime figure.`
        : `${place.name}'s payroll, ${y.label}: ${who}; ${dollars(y.wages)} in ${paid}, ${dollars(y.overtime)} of it overtime (${pctText((y.overtime / y.wages) * 100)}).`,
  ];
  if (pub.jobs === false)
    summary.push("The file has no job titles: it counts employees by department only.");
  if (y.medianSalary !== null)
    summary.push(`The median full-time salary was ${salaryText(y.medianSalary)} a year.`);
  if (prev !== undefined)
    summary.push(
      `Compared with ${prev.label}: employees ${pctChange(y.headcount, prev.headcount)}%${pub.wages ? `, wages ${pctChange(y.wages, prev.wages)}%` : ""}${y.medianSalary !== null && prev.medianSalary !== null ? `, median full-time salary ${pctChange(y.medianSalary, prev.medianSalary)}%` : ""}.`,
    );
  const sources: AskLink[] = [{ label: `${place.name}: workforce`, href: p.href }];
  const out: ToolResult = {
    place: place.name,
    payroll_file: true,
    publisher: p.publisher,
    year: y.year,
    year_label: y.label,
    headcount_date: y.headcountDate,
    employees: y.headcount,
    ...(pub.unit === undefined ? {} : { employees_counts: `${pub.unit}, not people` }),
    full_time_equivalent: y.fte,
    people_paid_during_year: y.peoplePaid,
    wages: { total: y.wages, regular: y.regular, overtime: y.overtime, other: y.other },
    ...(pub.payThrough === undefined
      ? {}
      : {
          wages_are: `pay so far in ${y.year}, through ${pub.payThrough}: not a whole year's pay`,
        }),
    overtime_share_percent: round1((y.overtime / y.wages) * 100),
    median_full_time_salary: y.medianSalary,
    average_full_time_salary: y.averageSalary,
    people_paid_100k_or_more: y.paid100k,
    people_paid_150k_or_more: y.paid150k,
    change_from_previous_year_percent:
      prev === undefined
        ? null
        : {
            from_year: prev.year,
            employees: pctChange(y.headcount, prev.headcount),
            wages: pctChange(y.wages, prev.wages),
            overtime: pctChange(y.overtime, prev.overtime),
            median_full_time_salary:
              y.medianSalary === null || prev.medianSalary === null
                ? null
                : pctChange(y.medianSalary, prev.medianSalary),
          },
    years_available: p.years.map((x) => ({
      year: x.year,
      employees: x.headcount,
      wages: x.wages,
      overtime: x.overtime,
      median_full_time_salary: x.medianSalary,
    })),
    detail_year: latest.year,
    summary,
    sources,
  };
  // Agencies and job titles are for the latest year only.
  const agencyQ = str(input["agency"]);
  const jobQ = str(input["job_title"]);
  if (agencyQ !== "") {
    const found = best(p.agencies, agencyQ);
    out["agency_matches"] = found;
    if (found.length === 0)
      summary.push(
        `No agency on the payroll matches "${agencyQ}"; agency names are the state's own, often abbreviated ("Dept").`,
      );
    for (const a of found.slice(0, 2)) {
      summary.push(
        `${a.name}, ${latest.label}: ${countText(a.employees)} ${unit}, ${dollars(a.wages)} in ${pub.payThrough === undefined ? "wages" : "pay so far"}, ${dollars(a.overtime)} in overtime; median full-time salary ${salaryText(a.medianSalary)}.`,
      );
      sources.push({ label: a.name, href: a.href });
    }
  }
  if (jobQ !== "") {
    const found = best(p.jobs, jobQ);
    out["job_title_matches"] = found;
    if (found.length === 0)
      summary.push(
        `None of the ${p.jobs.length} largest job titles (by people, overtime or pay) matches "${jobQ}". Titles are the state's own and often shortened ("Corr Officer 2"): try one word. All ${countText(p.jobTitles)} titles with 3 or more people are on the list of every job title.`,
      );
    for (const j of found.slice(0, 3)) {
      summary.push(
        `${j.name}, ${latest.label}: ${countText(j.employees)} ${unit}; median full-time salary ${salaryText(j.medianSalary)}; ${dollars(j.overtime)} in overtime, about ${salaryText(Math.round(j.overtime / j.employees))} for each person.`,
      );
      sources.push({ label: j.name, href: j.href });
    }
    sources.push({ label: `${place.name}: every job title`, href: p.jobsHref });
  }
  const list = str(input["list"]);
  if ((WORKFORCE_LISTS as readonly string[]).includes(list)) {
    const rows = (list.startsWith("agencies") ? p.agencies : p.jobs) as readonly {
      name: string;
      href: string;
      employees: number;
      overtime: number;
      medianSalary: number | null;
    }[];
    const key = list.endsWith("overtime")
      ? (r: (typeof rows)[number]) => r.overtime
      : list.endsWith("salary")
        ? (r: (typeof rows)[number]) => (r.employees >= 5 ? (r.medianSalary ?? 0) : 0)
        : (r: (typeof rows)[number]) => r.employees;
    const ranked = [...rows].sort((a, b) => key(b) - key(a)).slice(0, limit);
    out["list"] = { kind: list, year: latest.year, rows: ranked };
    const first = ranked[0];
    if (first !== undefined)
      summary.push(
        `${list.startsWith("agencies") ? "Agency" : "Job title"} with the most ${list.endsWith("overtime") ? "overtime" : list.endsWith("salary") ? "pay (median full-time salary, 5 or more people)" : unit} in ${latest.label}: ${first.name} (${list.endsWith("overtime") ? dollars(first.overtime) : list.endsWith("salary") ? salaryText(first.medianSalary) : `${countText(first.employees)} ${unit}`}).`,
      );
  }
  const breakdowns = p.breakdowns ?? [];
  if (breakdowns.length > 0)
    out["breakdowns_available"] = breakdowns.map((b) => ({ breakdown: b.kind, is: b.label }));
  const kind = str(input["breakdown"]);
  if ((WORKFORCE_BREAKDOWNS as readonly string[]).includes(kind)) {
    const b = breakdowns.find((x) => x.kind === kind);
    if (b === undefined)
      summary.push(
        `${place.name}'s payroll file has no ${BREAKDOWN_WORDS[kind as (typeof WORKFORCE_BREAKDOWNS)[number]]} field, so the site can't break its ${unit} down that way.`,
      );
    else {
      // "Hennepin County" names the county Hennepin, as the file writes it.
      const raw = str(input["breakdown_value"]);
      const valueQ = (kind === "county" ? raw.replace(/\s+county$/i, "") : raw).trim();
      const found = valueQ === "" ? [] : best(b.rows, valueQ);
      const rows = valueQ === "" ? b.rows.slice(0, limit) : found;
      out["breakdown"] = {
        kind: b.kind,
        is: b.label,
        year: latest.year,
        column: b.field,
        values_listed: b.rows.length,
        rows,
        fewer_than_3_each: b.other,
        no_value_in_file: b.noValue,
        note: b.note,
      };
      const row = (r: (typeof b.rows)[number]) =>
        `${r.name}: ${countText(r.employees)} ${unit}${pub.wages ? `, ${dollars(r.wages)} in ${pub.payThrough === undefined ? "wages" : "pay so far"}` : ""}${r.medianSalary === null ? "" : `, median full-time salary ${salaryText(r.medianSalary)}`}`;
      if (valueQ !== "" && found.length === 0)
        summary.push(
          `No ${b.label} with 3 or more ${unit} matches "${valueQ}" in ${latest.label}; ${b.label}s with fewer are counted together and never named.`,
        );
      else
        summary.push(
          `By ${b.label}, ${latest.label} (each person once, in their main position's ${b.label}): ${rows.map(row).join("; ")}.`,
        );
      if (b.noValue !== null)
        summary.push(`${countText(b.noValue.employees)} ${unit} have no ${b.label} in the file.`);
      if (b.note !== null) summary.push(b.note);
    }
  }
  out["census_comparison"] =
    p.census === null
      ? null
      : {
          ...p.census,
          note: `The payroll file held ${pctText(p.census.ratio * 100)} of Census's count for ${p.census.year}: they count different things.`,
        };
  if (p.census !== null)
    summary.push(
      `In ${p.census.year} the payroll file counted ${countText(p.census.payroll)} people against Census's ${countText(p.census.census)} for the state government (${pctText(p.census.ratio * 100)}): ${p.excludes[0] ?? ""}`,
    );
  if (!pub.wages || !pub.payTypes) stripUnpublished(out, pub.wages, summary);
  out["covers"] = p.includes;
  out["leaves_out"] = p.excludes;
  out["cannot_show"] = p.gaps;
  out["definitions"] = p.definitions;
  out["privacy"] = p.privacy;
  out["measure_note"] =
    "Payroll figures are the place's own records for a fiscal year; Census's workforce survey counts one March. They are different measures: never add or divide them.";
  return out;
}

// ---------- federal money ----------

/**
 * Every federal fiscal year on the same basis, with the change between two settled years (by
 * default the first and the latest). A year agencies are still reporting is listed, marked, and
 * never used in a change.
 */
function federalTrend(
  name: string,
  t: AskFederalTrend | null,
  input: Record<string, unknown>,
): { out: Record<string, unknown>; summary: string[] } {
  if (t === null) return { out: {}, summary: [] };
  const settled = t.years.filter((y) => y.status === "complete");
  const pick = (v: unknown, fallback: AskFederalTrend["years"][number] | undefined) =>
    settled.find((y) => y.fiscalYear === clampInt(v, 0, 9999, -1)) ?? fallback;
  const from = pick(input["first_year"], settled[0]);
  const to = pick(input["last_year"], settled.at(-1));
  const summary: string[] = [];
  const out: Record<string, unknown> = {
    by_federal_fiscal_year: t.years.map((y) => ({
      federal_fiscal_year: y.fiscalYear,
      status: y.status === "complete" ? "complete" : `still being reported (as of ${y.asOf})`,
      total_awards: y.total,
      by_award_type: y.byType,
      ...(y.afterInflation === null || t.priceYear === null
        ? {}
        : { [`total_in_${t.priceYear}_dollars`]: y.afterInflation }),
    })),
    trend_basis:
      t.basis === "state"
        ? "Awards for work in the state, on the same basis every year."
        : "Every recipient's awards for work in the city (city government, school districts, state agencies, universities, nonprofits, businesses), not the city government's own.",
    trend_notes: t.notes,
  };
  if (from !== undefined && to !== undefined && from.fiscalYear < to.fiscalYear && from.total > 0) {
    const change: Record<string, unknown> = {
      from_year: from.fiscalYear,
      to_year: to.fiscalYear,
      from: from.total,
      to: to.total,
      difference: to.total - from.total,
      change_percent: round1((to.total / from.total - 1) * 100),
    };
    if (from.afterInflation !== null && to.afterInflation !== null && from.afterInflation > 0)
      change["change_percent_after_inflation"] = round1(
        (to.afterInflation / from.afterInflation - 1) * 100,
      );
    out["change"] = change;
    const after = change["change_percent_after_inflation"];
    summary.push(
      `Federal awards for work in ${name} went from ${dollars(from.total)} in federal ${fy(from.fiscalYear)} to ${dollars(to.total)} in federal ${fy(to.fiscalYear)}: ${pctText(change["change_percent"] as number)} before inflation${typeof after === "number" ? `, ${pctText(after)} after inflation` : ""}.`,
    );
  }
  const open = t.years.find((y) => y.status !== "complete");
  if (open !== undefined)
    summary.push(
      `Federal ${fy(open.fiscalYear)} is still being reported: ${dollars(open.total)} recorded as of ${open.asOf}, which will grow, so it isn't compared with other years.`,
    );
  return { out, summary };
}

export function getFederalMoney(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const place = load(facts, input["place"]);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return {
      error:
        "For the federal government's own revenue and spending use get_finances. Federal money to a place is per state or city.",
    };
  const f = place.federalMoney;
  if (f === null)
    return {
      error: `The site has no federal award figures for ${place.name}.`,
      sources: [{ label: `${place.name}: sources`, href: place.sourcesPage }],
    };
  const summary = [
    `Federal awards obligated for work in ${place.name}, federal ${fy(f.fiscalYear)} (${f.period}): ${dollars(f.total)}${f.perResident === null ? "" : `, ${perResidentText(f.perResident)} per resident`}. Grants were ${dollars(f.grants)}.`,
  ];
  if (f.cityGovernment !== null)
    summary.push(`Of that, the city government itself received ${dollars(f.cityGovernment)}.`);
  const p0 = f.programs[0];
  if (p0 !== undefined)
    summary.push(`The largest grant program was ${p0.name}: ${dollars(p0.amount)}.`);
  const trend = federalTrend(place.name, f.trend ?? null, input);
  summary.push(...trend.summary);
  return {
    place: place.name,
    federal_fiscal_year: f.fiscalYear,
    period: f.period,
    unit: "dollars",
    total_awards: f.total,
    by_award_type: f.byType,
    per_resident: f.perResident === null ? null : Math.round(f.perResident),
    grants_total: f.grants,
    largest_grant_programs: f.programs.slice(0, 8),
    largest_grant_agencies: f.agencies.slice(0, 8),
    city_government_received: f.cityGovernment,
    recipients: f.recipients,
    ...trend.out,
    caveats: [
      "These are awards obligated (promised), not cash paid.",
      "Counted where the work happens (place of performance).",
      "Direct payments such as Medicare and Social Security are left out of every state and city.",
    ],
    summary,
    sources: [{ label: `${place.name}: federal money`, href: f.href }],
  };
}

// ---------- comparisons ----------

export const MEASURES = [
  "spending",
  "revenue",
  "debt",
  "federal_awards",
  "federal_grants",
  ...SPENDING_FUNCTIONS.map((f) => `spending.${f}`),
  ...REVENUE_SOURCES.map((s) => `revenue.${s}`),
] as const;

interface Pick {
  place: AskPlace;
  scope: AskScope | null;
  year: number;
  value: number;
  population: number | null;
}

function measureLabel(m: string, scope: AskScope | null): string {
  if (m === "federal_awards") return "federal awards";
  if (m === "federal_grants") return "federal grants";
  const [, key] = m.split(".");
  if (key !== undefined)
    return `${(scope?.labels[key] ?? key.replace(/_/g, " ")).toLowerCase()} ${m.startsWith("spending") ? "spending" : "revenue"}`;
  return m;
}

/** Values of a measure for one place, by fiscal year. */
function valuesOf(place: AskPlace, scope: AskScope | null, m: string): Map<number, Pick> {
  const out = new Map<number, Pick>();
  if (m === "federal_awards" || m === "federal_grants") {
    const f = place.federalMoney;
    if (f !== null) {
      const v = m === "federal_awards" ? f.total : f.grants;
      out.set(f.fiscalYear, {
        place,
        scope,
        year: f.fiscalYear,
        value: v,
        population: f.population,
      });
    }
    return out;
  }
  if (scope === null) return out;
  const [head, key] = m.split(".");
  for (const y of scope.years) {
    const f =
      key === undefined
        ? y[head as "spending" | "revenue" | "debt"]
        : head === "spending"
          ? y.byFunction[key]
          : y.bySource[key];
    const v = num(f);
    if (v !== null)
      out.set(y.year, { place, scope, year: y.year, value: v, population: y.population });
  }
  return out;
}

function scopeFor(place: AskPlace, wanted: string): AskScope | null {
  if (place.kind === "city") return place.scopes[0] ?? null;
  return place.scopes.find((s) => s.scope === wanted) ?? place.scopes[0] ?? null;
}

const valueOf = (p: Pick, perRes: boolean): number | null =>
  perRes
    ? p.population === null || p.population <= 0
      ? null
      : Math.round(p.value / p.population)
    : p.value;

export function comparePlaces(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const names = Array.isArray(input["places"])
    ? input["places"].slice(0, 6).map((x) => str(x))
    : [];
  if (names.length < 2) return { error: "Give two to six places to compare." };
  const m = str(input["measure"]) || "spending";
  if (!(MEASURES as readonly string[]).includes(m))
    return { error: `Unknown measure "${m}".`, measures: MEASURES };
  const perRes = input["per_resident"] === true;
  const wantScope = str(input["scope"]) || "state_government";
  const places: AskPlace[] = [];
  for (const n of names) {
    const p = load(facts, n);
    if ("error" in p) return p;
    places.push(p);
  }
  const series = places.map((p) => valuesOf(p, scopeFor(p, wantScope), m));
  const asked = clampInt(input["fiscal_year"], 1900, 2100, 0);
  const common = [...(series[0]?.keys() ?? [])]
    .filter((y) => series.every((s) => s.has(y)))
    .sort((a, b) => a - b);
  const year = asked !== 0 ? (common.includes(asked) ? asked : null) : (common.at(-1) ?? null);
  const label = measureLabel(m, places[0]?.scopes[0] ?? null) + (perRes ? " per resident" : "");
  const levels = places.map((p) => scopeFor(p, wantScope)?.label ?? "");
  const mixed = new Set(levels).size > 1;
  const sources = places.flatMap((p) => {
    const s = scopeFor(p, wantScope);
    const href = m.startsWith("federal")
      ? p.federalMoney?.href
      : m.startsWith("revenue")
        ? s?.pages["revenue"]
        : m === "debt"
          ? s?.pages["debt"]
          : s?.pages["spending"];
    return href === undefined ? [] : [{ label: `${p.name}: ${label}`, href }];
  });

  if (year === null) {
    // No year that every place has: each one's latest, side by side, never subtracted or divided.
    const rows = series.map((s, i) => {
      const latest = [...s.values()].sort((a, b) => a.year - b.year).at(-1);
      return {
        place: places[i]?.name,
        fiscal_year: latest?.year ?? null,
        value: latest === undefined ? null : valueOf(latest, perRes),
      };
    });
    return {
      measure: label,
      same_year: false,
      note:
        asked !== 0
          ? `Not every place has ${fy(asked)}. Figures from different years are shown side by side and never compared.`
          : "These places have no year in common. Figures from different years are shown side by side and never compared.",
      rows,
      summary: rows.map((r) =>
        r.value === null
          ? `${r.place}: not reported.`
          : `${r.place}, ${fy(r.fiscal_year ?? 0)}: ${perRes ? perResidentText(r.value) : dollars(r.value)}.`,
      ),
      sources,
    };
  }

  const picks = series.map((s) => s.get(year) as Pick);
  const rows = picks.map((p, i) => ({
    place: p.place.name,
    level_of_government: levels[i],
    fiscal_year: year,
    value: valueOf(p, perRes),
    population: p.population,
  }));
  const base = rows[0];
  const comparisons = rows.slice(1).flatMap((r) => {
    if (base === undefined || base.value === null || r.value === null || base.value === 0)
      return [];
    return [
      {
        place: r.place,
        compared_with: base.place,
        difference: r.value - base.value,
        ratio: Math.round((r.value / base.value) * 100) / 100,
        percent_more_or_less: round1((r.value / base.value - 1) * 100),
      },
    ];
  });
  const ranked = [...rows]
    .filter((r) => r.value !== null)
    .sort((a, b) => (b.value as number) - (a.value as number))
    .map((r, i) => ({ rank: i + 1, place: r.place, value: r.value }));
  const fmt = (v: number) => (perRes ? perResidentText(v) : dollars(v));
  return {
    measure: label,
    fiscal_year: year,
    same_year: true,
    unit: perRes ? "dollars per resident (same year's population)" : "dollars",
    mixed_levels_of_government: mixed,
    rows,
    comparisons,
    ranked,
    summary: [
      `${label.replace(/^./, (x) => x.toUpperCase())}, ${m.startsWith("federal") ? "federal " : ""}${fy(year)}: ${rows.map((r) => `${r.place} ${r.value === null ? "not reported" : fmt(r.value)}`).join("; ")}.`,
      ...comparisons.map(
        (c) =>
          `${c.place} is ${pctText(Math.abs(c.percent_more_or_less))} ${c.percent_more_or_less >= 0 ? "more" : "less"} than ${c.compared_with}.`,
      ),
      ...(mixed ? ["These are different levels of government, so they do different things."] : []),
    ],
    sources,
  };
}

export function rankPlaces(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const kind = str(input["kind"]) === "city" ? "city" : "state";
  const m = str(input["measure"]) || "spending";
  if (!(MEASURES as readonly string[]).includes(m))
    return { error: `Unknown measure "${m}".`, measures: MEASURES };
  const perRes = input["per_resident"] === true;
  const wantScope = str(input["scope"]) || "state_government";
  const order = str(input["order"]) === "asc" ? "asc" : "desc";
  const limit = clampInt(input["limit"], 1, 15, 10);
  const all = facts.index
    .filter((e) => e.kind === kind)
    .map((e) => facts.place(e.id))
    .filter((p): p is AskPlace => p !== null);
  // Only one level of government in a ranking: DC has no state government apart from its local one.
  const federal = m.startsWith("federal");
  const places = all.filter(
    (p) => federal || kind === "city" || p.scopes.some((s) => s.scope === wantScope),
  );
  const leftOut = all.filter((p) => !places.includes(p)).map((p) => p.name);
  const series = places.map((p) => valuesOf(p, scopeFor(p, wantScope), m));
  // The year most places have as their latest, unless one is asked for.
  const latestYears = series.map((s) => Math.max(0, ...s.keys())).filter((y) => y > 0);
  const counts = new Map<number, number>();
  for (const y of latestYears) counts.set(y, (counts.get(y) ?? 0) + 1);
  const common = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  const year = clampInt(input["fiscal_year"], 1900, 2100, common ?? 0);
  const rows = series
    .map((s) => s.get(year))
    .filter((p): p is Pick => p !== undefined)
    .map((p) => ({
      place: p.place.kind === "city" ? `${p.place.name}, ${p.place.code ?? ""}` : p.place.name,
      value: valueOf(p, perRes),
      href: p.place.href,
    }))
    .filter((r): r is { place: string; value: number; href: string } => r.value !== null)
    .sort((a, b) => (order === "desc" ? b.value - a.value : a.value - b.value));
  const missing = places.length - rows.length;
  const top = rows.slice(0, limit).map((r, i) => ({ rank: i + 1, place: r.place, value: r.value }));
  const label = measureLabel(m, places[0]?.scopes[0] ?? null) + (perRes ? " per resident" : "");
  const levelWord =
    kind === "city"
      ? "city governments"
      : wantScope === "state_and_local"
        ? "states, state and local governments together"
        : "state governments";
  const fmt = (v: number) => (perRes ? perResidentText(v) : dollars(v));
  return {
    measure: label,
    compared: levelWord,
    fiscal_year: year,
    order: order === "desc" ? "largest first" : "smallest first",
    places_ranked: rows.length,
    places_without_a_figure_that_year: missing,
    left_out_other_level_of_government: leftOut,
    unit: perRes ? "dollars per resident (same year's population)" : "dollars",
    rows: top,
    summary: [
      `${label.replace(/^./, (x) => x.toUpperCase())} among ${rows.length} ${levelWord}, ${fy(year)}, ${order === "desc" ? "largest" : "smallest"} first: ${top.map((r) => `${r.rank}. ${r.place} ${fmt(r.value)}`).join("; ")}.`,
    ],
    sources: [
      { label: "Compare places", href: "/compare/" },
      ...rows.slice(0, Math.min(3, limit)).map((r) => ({ label: r.place, href: r.href })),
    ],
  };
}

export function findPlaces(facts: Facts, input: Record<string, unknown>): ToolOutput {
  const q = str(input["query"]);
  const found = resolvePlace(facts, q);
  const n = norm(q);
  const matches =
    "place" in found
      ? [found.place]
      : facts.index.filter(
          (p) => n.length >= 2 && (norm(p.name).includes(n) || norm(p.state ?? "") === n),
        );
  const list = matches.slice(0, 12).map((p) => ({
    name: label(p),
    kind: p.kind,
    state: p.state,
    page: `/${p.slug}/`,
  }));
  return {
    matches: list,
    coverage: "The federal government, all 50 states and DC, and about 65 large cities.",
    summary:
      list.length === 0
        ? [`No place on this site matches "${q}".`]
        : [`Places matching "${q}": ${list.map((p) => p.name).join(", ")}.`],
    sources: list.slice(0, 3).map((p) => ({ label: p.name, href: p.page })),
  };
}

// ---------- the tool list the model sees ----------

const place = {
  type: "string",
  description: 'A place name: "Minnesota", "Minneapolis", "Portland, OR", "federal government".',
};
const scope = {
  type: "string",
  enum: ["state_government", "state_and_local", "city_government", "federal"],
  description:
    "Level of government. States default to the state government alone; state_and_local adds every local government in the state.",
};

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
}

export const TOOL_DEFS: readonly ToolDef[] = [
  {
    name: "get_finances",
    description:
      "Census (states, cities) or Treasury (federal) revenue, spending and debt by fiscal year for one place, with per-resident figures, changes before and after inflation, and the largest spending functions and revenue sources for one year. The federal result includes the deficit.",
    input_schema: {
      type: "object",
      properties: {
        place,
        scope,
        first_year: { type: "integer" },
        last_year: { type: "integer" },
        breakdown_year: {
          type: "integer",
          description: "Year for the spending and revenue breakdown; defaults to the last year.",
        },
        breakdown_limit: { type: "integer" },
      },
      required: ["place"],
    },
  },
  {
    name: "get_budget",
    description:
      "A state's or city's own budget books: proposed and adopted totals (all funds, general fund), and the largest departments, by fiscal year. Where the government publishes them, also how much of each year's budget has been spent (budget against actual, by year and agency, with the date the data runs to and whether the year is still in progress) and its budget by program. Says why when the site has no budget.",
    input_schema: {
      type: "object",
      properties: { place, fiscal_year: { type: "integer" } },
      required: ["place"],
    },
  },
  {
    name: "get_checkbook",
    description:
      "A state's or city's checkbook (payment records) for one fiscal year: total paid, the agencies (or departments, or the unit the place's file names instead, given as payers_are) that paid the most, what was bought, and the organizations paid the most. People are never named. Says why when the site has no checkbook.",
    input_schema: {
      type: "object",
      properties: { place, fiscal_year: { type: "integer" }, payees_limit: { type: "integer" } },
      required: ["place"],
    },
  },
  {
    name: "search_payees",
    description:
      "Search every payee in a state's or city's checkbook by name (companies, nonprofits, counties, school districts, vendors): for each match, what it was paid in the latest complete year and over every year, and a page link. Use for any named organization, including ones too small for get_checkbook's top payees. People are never listed.",
    input_schema: {
      type: "object",
      properties: {
        place,
        query: {
          type: "string",
          description: 'One or two distinctive words of the name: "Medica", "Hennepin County".',
        },
        limit: { type: "integer" },
      },
      required: ["place", "query"],
    },
  },
  {
    name: "agency_payees",
    description:
      "Who one agency, department or cost center of a state or city paid, from its checkbook: the largest payees with amounts and shares, and its total. Give it as named on the site (get_checkbook lists the largest, and says what the place's payers are called in payers_are).",
    input_schema: {
      type: "object",
      properties: { place, agency: { type: "string" }, limit: { type: "integer" } },
      required: ["place", "agency"],
    },
  },
  {
    name: "get_workforce",
    description:
      "Who works for a state or city and what they're paid, from its own payroll file where the site has one: employees, wages (regular, overtime, other), median full-time salary and changes by year; one agency or job title by name (titles are the publisher's own, often abbreviated); a ranked list of agencies or job titles by employees, overtime or salary; or, where the file has the field, employees and pay by work-location county, bargaining unit (union) or tier (Minnesota's branch of government, San Francisco's organization group), with breakdown_value for one county or unit. No person is ever named. Without a payroll file it says why and gives Census's count.",
    input_schema: {
      type: "object",
      properties: {
        place,
        fiscal_year: { type: "integer" },
        agency: { type: "string", description: 'Agency name or words from it: "corrections".' },
        job_title: {
          type: "string",
          description: 'Job title words: "corrections officer", "nurse".',
        },
        list: { type: "string", enum: [...WORKFORCE_LISTS] },
        breakdown: {
          type: "string",
          enum: [...WORKFORCE_BREAKDOWNS],
          description:
            "county: work-location county; union: bargaining unit; tier: branch of government or the publisher's grouping of agencies.",
        },
        breakdown_value: {
          type: "string",
          description: 'One county or unit by name: "Hennepin", "nurses".',
        },
        limit: { type: "integer" },
      },
      required: ["place"],
    },
  },
  LOCAL_TOOL,
  AGENCY_TOOL,
  {
    name: "get_grants",
    description:
      "Grants to organizations (nonprofits, businesses and others) a state or city government made, from each record that shows them, kept apart: its checkbook under the source's own grant codes, federal grant money it passed on (subawards reported to USAspending, incomplete), and its own grant dataset where one is published. By year, with the largest recipients and, for the checkbook, the paying agencies. People are never named. The records overlap: never add them together.",
    input_schema: {
      type: "object",
      properties: { place, fiscal_year: { type: "integer" } },
      required: ["place"],
    },
  },
  {
    name: "get_contracts",
    description:
      "A state's or city's contracts or purchasing, from its own published data where the site has it: by year (each dataset's own definition: the year awarded, the year the term starts, the year purchasing was committed, or one list of open contracts), with the count, the total value, the largest vendors, the agencies and the procurement method or type. Values are what contracts allow or award (often a ceiling over the whole term), not money paid: never add them to checkbook payments. Where the site has none, says why. People are never named.",
    input_schema: {
      type: "object",
      properties: { place, year: { type: "integer" } },
      required: ["place"],
    },
  },
  {
    name: "get_tax_breaks",
    description:
      "A state's tax breaks (exemptions, exclusions, deductions, credits and special rates), from its own tax expenditure report where the site has it: the report, its definitions in its own words, its words on adding estimates, and the tax breaks asked about (by a word in their names, or by tax), or each tax's largest, with the revenue each is estimated to forgo by year. Estimates are never added up: a total only where the report prints one, with its caveat. Never add or compare two states' reports. Where the site has none, says why.",
    input_schema: {
      type: "object",
      properties: {
        place,
        search: {
          type: "string",
          description: 'Words in the tax break\'s name, such as "film" or "social security".',
        },
        tax: { type: "string", description: 'A tax, such as "sales" or "income".' },
      },
      required: ["place"],
    },
  },
  {
    name: "get_audits",
    description:
      "What auditors found for a state or city, from three records kept apart: its own federal single audits (findings, material weaknesses, repeat findings, questioned costs), the single audits of the nonprofits, local governments and other organizations it passed federal money to (by audit year, with the largest that reported findings; only those big enough to need a single audit, and federal money only), and, for a state, its own auditor's latest reports where the site lists them. Records, not scores; never add the three together.",
    input_schema: {
      type: "object",
      properties: { place },
      required: ["place"],
    },
  },
  {
    name: "get_federal_money",
    description:
      "Federal awards (grants, contracts, loans) obligated for work in a state or city, with per-resident figures, the largest grant programs and agencies, and for a city how much went to the city government itself. Also every federal fiscal year since 2019 by type of award, with the change between two years before and after inflation.",
    input_schema: {
      type: "object",
      properties: {
        place,
        first_year: { type: "integer", description: "Federal fiscal year to measure change from." },
        last_year: { type: "integer", description: "Federal fiscal year to measure change to." },
      },
      required: ["place"],
    },
  },
  {
    name: "compare_places",
    description:
      "Compare two to six places on one measure in the same fiscal year, in dollars or per resident. Code computes the differences and percentages; figures from different years are never compared.",
    input_schema: {
      type: "object",
      properties: {
        places: { type: "array", items: { type: "string" } },
        measure: { type: "string", enum: MEASURES },
        per_resident: { type: "boolean" },
        fiscal_year: { type: "integer" },
        scope: { type: "string", enum: ["state_government", "state_and_local"] },
      },
      required: ["places", "measure"],
    },
  },
  {
    name: "rank_places",
    description:
      "Rank every state, or every city on the site, by one measure in one fiscal year, in dollars or per resident.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["state", "city"] },
        measure: { type: "string", enum: MEASURES },
        per_resident: { type: "boolean" },
        fiscal_year: { type: "integer" },
        scope: { type: "string", enum: ["state_government", "state_and_local"] },
        order: { type: "string", enum: ["desc", "asc"] },
        limit: { type: "integer" },
      },
      required: ["kind", "measure"],
    },
  },
  {
    name: "why_missing",
    description:
      "Why the site has no checkbook, no budget, or (for a state) no General Fund and rainy-day fund balances for a place: the reason in plain words, the official pages to look at, and when it was checked.",
    input_schema: {
      type: "object",
      properties: {
        place,
        dataset: { type: "string", enum: ["checkbook", "budget", "fiscal_condition", "any"] },
      },
      required: ["place"],
    },
  },
  {
    name: "find_places",
    description: "Find which places the site covers by name, or list a state's cities.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
];

const RUN: Record<string, (facts: Facts, input: Record<string, unknown>) => ToolOutput> = {
  get_finances: getFinances,
  get_budget: getBudget,
  get_checkbook: getCheckbook,
  search_payees: searchPayees,
  agency_payees: agencyPayees,
  get_workforce: getWorkforce,
  get_federal_money: getFederalMoney,
  get_grants: getGrants,
  get_audits: getAudits,
  get_contracts: getContracts,
  get_tax_breaks: getTaxBreaks,
  compare_places: comparePlaces,
  rank_places: rankPlaces,
  why_missing: whyMissing,
  find_places: findPlaces,
  get_local: (facts, input) => getLocal(facts, input, resolvePlace),
  get_agency: (facts, input) => getAgency(facts, input, resolvePlace, dollars),
};

/** A short label for the reader while a tool runs: "Looked up Minnesota's finances". */
export function stepLabel(name: string, input: Record<string, unknown>): string {
  const p = str(input["place"], 40);
  switch (name) {
    case "get_finances":
      return `Looked up ${p}'s revenue, spending and debt`;
    case "get_budget":
      return `Read ${p}'s budget`;
    case "get_checkbook":
      return `Read ${p}'s payments`;
    case "search_payees":
      return `Searched ${p}'s payees for “${str(input["query"], 30)}”`;
    case "agency_payees":
      return `Listed who ${str(input["agency"], 30)} paid`;
    case "get_agency":
      return `Looked up ${str(input["agency"], 30)} in ${p}'s records`;
    case "get_workforce":
      return `Looked up ${p}'s workforce`;
    case "get_grants":
      return `Looked up grants ${p} made to organizations`;
    case "get_contracts":
      return `Looked up ${p}'s contracts`;
    case "get_tax_breaks":
      return `Read ${p}'s tax expenditure report`;
    case "get_audits":
      return `Looked up what auditors found for ${p}`;
    case "get_federal_money":
      return `Looked up federal money for ${p}`;
    case "compare_places":
      return "Compared places";
    case "rank_places":
      return `Ranked ${str(input["kind"]) === "city" ? "cities" : "states"}`;
    case "why_missing":
      return `Checked what's missing for ${p}`;
    case "get_local":
      return str(input["query"]) !== ""
        ? `Looked up “${str(input["query"], 30)}” among ${p}'s local governments`
        : `Looked up ${p}'s local governments`;
    case "find_places":
      return `Searched places for “${str(input["query"], 30)}”`;
    default:
      return "Looked something up";
  }
}

/** Runs one tool. Never throws: a bad input becomes an error the model can read. */
export function runTool(facts: Facts, name: string, input: unknown): ToolOutput {
  const fn = RUN[name];
  if (fn === undefined) return { error: `Unknown tool "${name}".` };
  const args =
    input !== null && typeof input === "object" ? (input as Record<string, unknown>) : {};
  try {
    return fn(facts, args);
  } catch (e) {
    return { error: `The lookup failed: ${e instanceof Error ? e.message : "unknown error"}.` };
  }
}
