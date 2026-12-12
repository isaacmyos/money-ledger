// Turn one city government's Census items into a FinanceRecord.
//
// Every number is a sum of the city's own items, so the parts add up to the totals exactly: no
// remainder is needed. Census lists only non-zero items, so a field with no items is a real zero,
// except where the city doesn't provide the service at all (not_applicable), the field is outside
// Census general revenue and expenditure (outside_basis), or the city plainly didn't report it
// (not_reported, by the shared rule in pipeline/lib/missing.ts).
import {
  FUNCTION_SERVICE,
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
  type Responsibilities,
  type RevenueSource,
  type SourceRef,
  type SpendingFunction,
} from "../../schema/types.ts";
import { missingNote, type AdjacentYear } from "../lib/missing.ts";
import { thousandsToDollars } from "../lib/money.ts";
import {
  DEBT_ITEMS,
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
  KNOWN_ITEMS,
  REVENUE_FIELDS,
  SPENDING_FIELDS,
  type CityField,
} from "./mapping.ts";
import type { UnitItem } from "./units.ts";

export interface RecordInputs {
  placeId: string;
  surveyYear: number;
  fiscalYear: number;
  items: Map<string, UnitItem>;
  responsibilities: Responsibilities;
  unitsSourceId: string;
  mappingId: string;
  population: { sourceId: string; column: string; area: string; count: number | null };
  /** The same government's items in the survey year before, where Census has them. */
  adjacent: readonly AdjacentItems[];
  notes: string[];
}

export interface AdjacentItems {
  /** "Census survey 2023 (fiscal 2022)" */
  label: string;
  items: Map<string, UnitItem>;
}

const value = (thousands: number): Amount => ({
  kind: "value",
  amount: thousandsToDollars(thousands),
});

const sum = (items: Map<string, UnitItem>, codes: Iterable<string>) => {
  let total = 0;
  for (const code of codes) total += items.get(code)?.amount ?? 0;
  return total;
};

export const BASIS_NOTE =
  "Census general revenue and general expenditure of the city government. Utility (water, electric, gas, transit), liquor store and insurance trust (pension and similar) funds are outside these totals and marked as not counted in this measure.";

const DEBT_NOTE = "Long-term and short-term debt outstanding at the end of the fiscal year.";

const totalOf = (items: Map<string, UnitItem>, keep: (code: string) => boolean) =>
  sum(
    items,
    [...items.keys()].filter((c) => keep(c)),
  );

/** The same field in the year before, in dollars, against the total it belongs to. */
function adjacentYears(
  input: RecordInputs,
  codes: readonly string[],
  base: (code: string) => boolean,
): AdjacentYear[] {
  return input.adjacent.map((a) => ({
    label: a.label,
    amount: thousandsToDollars(sum(a.items, codes)),
    base: thousandsToDollars(totalOf(a.items, base)),
  }));
}

export function buildCityRecord(input: RecordInputs): FinanceRecord {
  const { items } = input;
  const unknown = [...items.keys()].filter((c) => !KNOWN_ITEMS.has(c)).sort();
  if (unknown.length > 0) {
    throw new Error(
      `${input.surveyYear} ${input.placeId}: unmapped Census items ${unknown.join(", ")}`,
    );
  }
  const present = (codes: Iterable<string>) => [...codes].filter((c) => items.has(c)).sort();
  const receipts: Record<string, SourceRef> = {};
  const fieldRef = (field: CityField, extra?: string, lead?: string): SourceRef => {
    // The shared table doesn't list the city-only codes, so a record holding one lists them all.
    const extras = field.extraItems.filter((c) => items.has(c));
    const ownList = extras.length > 0;
    const listed = ownList
      ? `Includes the city's payments to other governments for this function (${extras.join(", ")}), which Census listed by function before 2022.`
      : undefined;
    const note = [lead, field.note, extra, listed].filter(Boolean).join(" ");
    return {
      sourceId: input.unitsSourceId,
      items: ownList ? [...field.items] : [],
      mapping: input.mappingId,
      ...(note ? { note } : {}),
    };
  };

  const fill = <K extends RevenueSource | SpendingFunction>(
    keys: readonly K[],
    fields: Record<K, CityField>,
    prefix: string,
    base: (code: string) => boolean,
    words: (key: K) => string,
  ): Record<K, Amount> => {
    const out = {} as Record<K, Amount>;
    for (const key of keys) {
      const field = fields[key];
      const path = `${prefix}.${key}`;
      const found = present(field.items);
      if (field.outsideBasis) {
        out[key] = { kind: "outside_basis" };
        receipts[path] = fieldRef(field);
        continue;
      }
      // Checked before "doesn't provide it": a city that spent on a service last year and has no
      // items for it now most likely didn't report, rather than stopped.
      const missing = missingNote({
        what: words(key),
        hasItems: found.length > 0,
        isDebt: false,
        population: input.population.count,
        adjacent: adjacentYears(input, field.items, base),
      });
      if (missing !== null) {
        out[key] = { kind: "not_reported" };
        receipts[path] = fieldRef(field, undefined, missing);
        continue;
      }
      const service = FUNCTION_SERVICE[key as SpendingFunction];
      if (found.length === 0 && service && input.responsibilities.services[service] !== "direct") {
        out[key] = { kind: "not_applicable" };
        receipts[path] = fieldRef(
          field,
          "Census records no spending by the city government in this category, so the city does not provide this service itself (see who runs what).",
        );
        continue;
      }
      out[key] = value(sum(items, found));
      receipts[path] = fieldRef(
        field,
        found.length === 0
          ? "None of this field's items appear in the city's Census record, which Census counts as zero."
          : undefined,
      );
    }
    return out;
  };

  const bySource = fill(
    REVENUE_SOURCES,
    REVENUE_FIELDS,
    "revenue.bySource",
    isGeneralRevenueItem,
    (k) => k.replace(/_/g, " "),
  );
  const byFunction = fill(
    SPENDING_FUNCTIONS,
    SPENDING_FIELDS,
    "spending.byFunction",
    isGeneralExpenditureItem,
    (k) => `${k.replace(/_/g, " ")} spending`,
  );

  const revenueItems = present([...items.keys()].filter(isGeneralRevenueItem));
  const spendingItems = present([...items.keys()].filter(isGeneralExpenditureItem));
  const debtItems = present(DEBT_ITEMS);
  const debtMissing = missingNote({
    what: "debt outstanding",
    hasItems: debtItems.length > 0,
    isDebt: true,
    population: input.population.count,
    adjacent: adjacentYears(input, DEBT_ITEMS, isGeneralRevenueItem),
  });
  receipts["revenue.total"] = {
    sourceId: input.unitsSourceId,
    items: revenueItems,
    note: "General revenue: taxes, aid from other governments, current charges and miscellaneous general revenue.",
  };
  receipts["spending.total"] = {
    sourceId: input.unitsSourceId,
    items: spendingItems,
    note: "General expenditure: direct general spending (operations, capital outlay, interest on general debt, assistance and subsidies) plus payments to other governments.",
  };
  receipts.debtOutstanding = {
    sourceId: input.unitsSourceId,
    items: debtItems.length > 0 ? debtItems : [...DEBT_ITEMS],
    note:
      debtItems.length > 0
        ? DEBT_NOTE
        : (debtMissing ??
          "No debt items appear in the city's Census record, which Census counts as zero."),
  };
  receipts.population = {
    sourceId: input.population.sourceId,
    items: [input.population.column],
    note: `Resident population of ${input.population.area} on July 1, ${input.fiscalYear}.`,
  };

  return {
    placeId: input.placeId,
    scope: "city_government",
    fiscalYear: input.fiscalYear,
    basis: "census_general",
    revenue: { total: value(sum(items, revenueItems)), bySource },
    spending: { total: value(sum(items, spendingItems)), byFunction },
    debtOutstanding: debtMissing === null ? value(sum(items, debtItems)) : { kind: "not_reported" },
    debtKind: "gross_outstanding",
    receipts,
    notes: [BASIS_NOTE, ...input.notes],
  };
}

export interface MissingRecordInputs {
  placeId: string;
  surveyYear: number;
  fiscalYear: number;
  unitsSourceId: string;
  mappingId: string;
  population: RecordInputs["population"];
  notes: string[];
}

/**
 * A survey year whose Individual Unit File has no record for the city's government. Outside the
 * Census of Governments years Census surveys a sample of local governments, so a city can be
 * absent: every figure is then not reported, never zero.
 */
export function buildMissingRecord(input: MissingRecordInputs): FinanceRecord {
  const why = `Not reported: Census's survey ${input.surveyYear} Individual Unit File has no record for this city government. Outside the Census of Governments years (2012, 2017, 2022) Census surveys a sample of local governments, so a year can be missing; it is shown as not reported rather than zero.`;
  const receipts: Record<string, SourceRef> = {};
  const fill = <K extends RevenueSource | SpendingFunction>(
    keys: readonly K[],
    fields: Record<K, CityField>,
    prefix: string,
  ): Record<K, Amount> => {
    const out = {} as Record<K, Amount>;
    for (const key of keys) {
      const field = fields[key];
      out[key] = field.outsideBasis ? { kind: "outside_basis" } : { kind: "not_reported" };
      const note = field.outsideBasis ? field.note : why;
      receipts[`${prefix}.${key}`] = {
        sourceId: input.unitsSourceId,
        items: [],
        mapping: input.mappingId,
        ...(note ? { note } : {}),
      };
    }
    return out;
  };
  const bySource = fill(REVENUE_SOURCES, REVENUE_FIELDS, "revenue.bySource");
  const byFunction = fill(SPENDING_FUNCTIONS, SPENDING_FIELDS, "spending.byFunction");
  // The items that would have been summed, none of which Census has for the city this year.
  const looked: [string, readonly string[]][] = [
    ["revenue.total", [...KNOWN_ITEMS].filter(isGeneralRevenueItem).sort()],
    ["spending.total", [...KNOWN_ITEMS].filter(isGeneralExpenditureItem).sort()],
    ["debtOutstanding", DEBT_ITEMS],
  ];
  for (const [path, codes] of looked) {
    receipts[path] = { sourceId: input.unitsSourceId, items: [...codes], note: why };
  }
  receipts.population = {
    sourceId: input.population.sourceId,
    items: [input.population.column],
    note: `Resident population of ${input.population.area} on July 1, ${input.fiscalYear}.`,
  };
  return {
    placeId: input.placeId,
    scope: "city_government",
    fiscalYear: input.fiscalYear,
    basis: "census_general",
    revenue: { total: { kind: "not_reported" }, bySource },
    spending: { total: { kind: "not_reported" }, byFunction },
    debtOutstanding: { kind: "not_reported" },
    debtKind: "gross_outstanding",
    receipts,
    notes: [BASIS_NOTE, ...input.notes],
  };
}
