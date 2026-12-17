// The measures compare_places and rank_places read: a place's figure for one measure by year,
// from Census or Treasury, or from USAspending for federal money.
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "../../../schema/types.ts";
import type { AskPlace, AskScope } from "../facts.ts";
import { num } from "./words.ts";

export const MEASURES = [
  "spending",
  "revenue",
  "debt",
  "federal_awards",
  "federal_grants",
  ...SPENDING_FUNCTIONS.map((f) => `spending.${f}`),
  ...REVENUE_SOURCES.map((s) => `revenue.${s}`),
] as const;

/** One place's figure for a measure in one year. */
export interface Pick {
  place: AskPlace;
  scope: AskScope | null;
  year: number;
  value: number;
  population: number | null;
}

/** "public welfare spending", "federal awards". */
export function measureLabel(m: string, scope: AskScope | null): string {
  if (m === "federal_awards") return "federal awards";
  if (m === "federal_grants") return "federal grants";
  const [, key] = m.split(".");
  if (key !== undefined)
    return `${(scope?.labels[key] ?? key.replace(/_/g, " ")).toLowerCase()} ${m.startsWith("spending") ? "spending" : "revenue"}`;
  return m;
}

/** Values of a measure for one place, by fiscal year. */
export function valuesOf(place: AskPlace, scope: AskScope | null, m: string): Map<number, Pick> {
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

/** The level of government compared: a city's own; a state's as asked. */
export function scopeFor(place: AskPlace, wanted: string): AskScope | null {
  if (place.kind === "city") return place.scopes[0] ?? null;
  return place.scopes.find((s) => s.scope === wanted) ?? place.scopes[0] ?? null;
}

/** The figure, or per resident with the same year's population. */
export const valueOf = (p: Pick, perRes: boolean): number | null =>
  perRes
    ? p.population === null || p.population <= 0
      ? null
      : Math.round(p.value / p.population)
    : p.value;
