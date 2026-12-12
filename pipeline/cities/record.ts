// Turn one city government's Census items into a FinanceRecord.
//
// Every number is a sum of the city's own items, so the parts add up to the totals exactly: no
// remainder is needed. Census lists only non-zero items, so a field with no items is a real zero,
// except where the city doesn't provide the service at all (not_applicable) or the field is
// outside Census general revenue and expenditure (outside_basis).
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
  type Responsibilities,
  type RevenueSource,
  type SourceRef,
  type SpendingFunction,
} from "../../schema/types.ts";
import { thousandsToDollars } from "../lib/money.ts";
import {
  DEBT_ITEMS,
  FUNCTION_SERVICE,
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
  population: { sourceId: string; column: string; area: string };
  notes: string[];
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
  const fieldRef = (field: CityField, extra?: string): SourceRef => {
    const note = [field.note, extra].filter(Boolean).join(" ");
    return {
      sourceId: input.unitsSourceId,
      items: [],
      mapping: input.mappingId,
      ...(note ? { note } : {}),
    };
  };

  const fill = <K extends RevenueSource | SpendingFunction>(
    keys: readonly K[],
    fields: Record<K, CityField>,
    prefix: string,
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

  const bySource = fill(REVENUE_SOURCES, REVENUE_FIELDS, "revenue.bySource");
  const byFunction = fill(SPENDING_FUNCTIONS, SPENDING_FIELDS, "spending.byFunction");

  const revenueItems = present([...items.keys()].filter(isGeneralRevenueItem));
  const spendingItems = present([...items.keys()].filter(isGeneralExpenditureItem));
  const debtItems = present(DEBT_ITEMS);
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
        ? "Long-term and short-term debt outstanding at the end of the fiscal year."
        : "No debt items appear in the city's Census record, which Census counts as zero.",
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
    debtOutstanding: value(sum(items, debtItems)),
    debtKind: "gross_outstanding",
    receipts,
    notes: [BASIS_NOTE, ...input.notes],
  };
}
