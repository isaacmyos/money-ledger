// The compare tool's data: per state and scope, the last few years of spending by function,
// population and debt, in a compact form. The build pre-renders common pairs from it, and the
// browser renders any other pick from the same file (/compare/data.json), with the same code.
import {
  SPENDING_FUNCTIONS,
  type Amount,
  type DebtKind,
  type FinanceRecord,
  type StampedSource,
  type SpendingFunction,
} from "../../schema/types.ts";
import { fiscalYear } from "../ui/format.ts";
import { population, series, states, type SiteData } from "./data.ts";

/** A number, or why there isn't one: not reported, doesn't apply, not counted in this measure. */
export type Lite = number | "nr" | "na" | "ob";

export type CompareScope = "state_and_local" | "state_government";
export const COMPARE_SCOPES: readonly CompareScope[] = ["state_and_local", "state_government"];

export interface CompareYear {
  year: number;
  /** "fiscal 2024" */
  label: string;
  /** The months it covers: "July 2023 to June 2024". */
  period: string;
  population: number | null;
  total: Lite;
  /** General revenue, for the summary rows. */
  revenue: Lite;
  functions: Record<SpendingFunction, Lite>;
  debt: Lite;
  debtKind: DebtKind;
  /** Sources for the spending total, the function lines and the population. */
  totalSource: string | null;
  revenueSource: string | null;
  functionSource: string | null;
  populationSource: string | null;
}

export interface ComparePlace {
  slug: string;
  name: string;
  scopes: Partial<Record<CompareScope, CompareYear[]>>;
}

export interface CompareData {
  places: ComparePlace[];
  sources: Record<string, StampedSource>;
}

/** Years kept per scope: enough to find a year every pick shares, small enough to ship. */
const YEARS_KEPT = 3;

export function lite(amount: Amount): Lite {
  switch (amount.kind) {
    case "value":
      return amount.amount;
    case "not_reported":
      return "nr";
    case "not_applicable":
      return "na";
    case "outside_basis":
      return "ob";
  }
}

export function amountOf(l: Lite): Amount {
  if (typeof l === "number") return { kind: "value", amount: l };
  return l === "nr"
    ? { kind: "not_reported" }
    : l === "na"
      ? { kind: "not_applicable" }
      : { kind: "outside_basis" };
}

function year(
  record: FinanceRecord,
  people: number | null,
  label: string,
  period: string,
): CompareYear {
  const functions = Object.fromEntries(
    SPENDING_FUNCTIONS.map((f) => [f, lite(record.spending.byFunction[f])]),
  ) as Record<SpendingFunction, Lite>;
  return {
    year: record.fiscalYear,
    label,
    period,
    population: people,
    total: lite(record.spending.total),
    revenue: lite(record.revenue.total),
    functions,
    debt: lite(record.debtOutstanding),
    debtKind: record.debtKind ?? "gross_outstanding",
    totalSource: record.receipts["spending.total"]?.sourceId ?? null,
    revenueSource: record.receipts["revenue.total"]?.sourceId ?? null,
    functionSource: record.receipts["spending.byFunction.k12_education"]?.sourceId ?? null,
    populationSource: record.receipts.population?.sourceId ?? null,
  };
}

/** "fiscal 2024, July 2023 to June 2024" -> "July 2023 to June 2024". */
const months = (long: string): string => long.replace(/^fiscal\s\d{4}, /, "");

export function compareData(data: SiteData): CompareData {
  const used = new Set<string>();
  const places = states(data).map((file) => {
    const scopes: Partial<Record<CompareScope, CompareYear[]>> = {};
    for (const scope of COMPARE_SCOPES) {
      const kept = series(file, scope)
        .filter((r) => r.spending.total.kind === "value")
        .slice(-YEARS_KEPT)
        .map((r) =>
          year(
            r,
            population(file, r.fiscalYear),
            fiscalYear(r.fiscalYear, file.place.fiscalYear),
            months(fiscalYear(r.fiscalYear, file.place.fiscalYear, "long")),
          ),
        );
      if (kept.length === 0) continue;
      for (const y of kept)
        for (const id of [y.totalSource, y.revenueSource, y.functionSource, y.populationSource])
          if (id !== null) used.add(id);
      scopes[scope] = kept;
    }
    return { slug: file.place.slug, name: file.place.name, scopes };
  });
  const sources: Record<string, StampedSource> = {};
  for (const id of [...used].sort()) {
    const source = data.sources.get(id);
    if (source !== undefined) sources[id] = source;
  }
  return { places, sources };
}
