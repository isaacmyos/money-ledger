// get_finances: Census (states, cities) or Treasury (federal) revenue, spending and debt by fiscal
// year for one place, with per-resident figures, changes before and after inflation, and the
// largest spending functions and revenue sources for one year.
import { z } from "zod";
import type { AskLink, AskPlace, AskScope, AskYear, Fig } from "../facts.ts";
import { findPlace, scopeOf, who } from "../places.ts";
import {
  clip,
  defineTool,
  placeName,
  scopeName,
  whole,
  within,
  type Facts,
  type ToolOutput,
} from "./define.ts";
import {
  capitalized,
  dollars,
  figText,
  fy,
  num,
  pctText,
  perResidentText,
  round1,
} from "./words.ts";

const input = {
  place: placeName,
  scope: scopeName.optional(),
  first_year: whole().optional(),
  last_year: whole().optional(),
  breakdown_year: whole(
    "Year for the spending and revenue breakdown; defaults to the last year.",
  ).optional(),
  breakdown_limit: whole().optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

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

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  const scope = scopeOf(place, input.scope);
  if ("error" in scope) return scope;
  const first = within(input.first_year, 1900, 2100, 0);
  const last = within(input.last_year, 1900, 2100, 9999);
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
  const byYear = within(input.breakdown_year, 1900, 2100, latest.year);
  const by = years.find((y) => y.year === byYear) ?? scope.years.find((y) => y.year === byYear);
  const limit = within(input.breakdown_limit, 3, 20, 8);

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
      `${capitalized(String(c["measure"]))} went from ${dollars(c["from"] as number)} in ${fy(c["from_year"] as number)} to ${dollars(c["to"] as number)} in ${fy(c["to_year"] as number)}: ${pctText(c["change_percent"] as number)} before inflation${typeof after === "number" ? `, ${pctText(after)} after inflation` : ""}.`,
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

export const getFinances = defineTool({
  name: "get_finances",
  description:
    "Census (states, cities) or Treasury (federal) revenue, spending and debt by fiscal year for one place, with per-resident figures, changes before and after inflation, and the largest spending functions and revenue sources for one year. The federal result includes the deficit.",
  prompt:
    "For a place's revenue, spending or debt as Census or Treasury count them (by year, per resident, changes, the largest categories), call get_finances.",
  input,
  step: ({ place }) => `Looked up ${clip(place)}'s revenue, spending and debt`,
  run,
});
