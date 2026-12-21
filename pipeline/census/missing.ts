// The missing-value rule (shared/missing.ts) for Census state records. A record is built one
// year at a time, so the rule runs afterwards, over each place's series in one scope: a field with
// none of its items this year, and a zero amount, is not_reported when the year before held a
// material amount, or (for debt) when the government is too large to have no debt.
import type { Amount, FinanceRecord } from "../../schema/types.ts";
import { missingNote, type AdjacentYear } from "../../shared/missing.ts";
import { entryOf } from "../../shared/must.ts";

export interface Built {
  record: FinanceRecord;
  /** Receipt paths of in-basis fields with none of their items (BuiltRecord.itemless). */
  itemless: readonly string[];
}

/** One field of a record by its receipt path: "revenue.bySource.federal_aid", "debtOutstanding". */
function field(record: FinanceRecord, path: string): Amount | undefined {
  if (path === "debtOutstanding") return record.debtOutstanding;
  const [group, by, key] = path.split(".");
  if (group === "revenue" && by === "bySource")
    return record.revenue.bySource[key as keyof FinanceRecord["revenue"]["bySource"]];
  if (group === "spending" && by === "byFunction")
    return record.spending.byFunction[key as keyof FinanceRecord["spending"]["byFunction"]];
  return undefined;
}

function setNotReported(record: FinanceRecord, path: string): void {
  const nr: Amount = { kind: "not_reported" };
  if (path === "debtOutstanding") record.debtOutstanding = nr;
  const [group, , key] = path.split(".");
  if (group === "revenue")
    record.revenue.bySource[key as keyof FinanceRecord["revenue"]["bySource"]] = nr;
  if (group === "spending")
    record.spending.byFunction[key as keyof FinanceRecord["spending"]["byFunction"]] = nr;
}

/** The total a field is a share of: spending for spending fields, revenue otherwise. */
const baseOf = (record: FinanceRecord, path: string): Amount =>
  path.startsWith("spending.") ? record.spending.total : record.revenue.total;

const words = (path: string): string => {
  if (path === "debtOutstanding") return "debt outstanding";
  const key = (path.split(".")[2] ?? path).replace(/_/g, " ");
  return path.startsWith("spending.") ? `${key} spending` : key;
};

export interface MissingChange {
  placeId: string;
  scope: FinanceRecord["scope"];
  year: number;
  path: string;
  note: string;
}

/**
 * Applies the rule to one place's records in one scope (any order), in place. Returns every
 * field it changed, so the run can list them.
 */
export function applyMissingRule(
  series: readonly Built[],
  population: Readonly<Record<string, number>>,
  yearLabel: (year: number) => string,
): MissingChange[] {
  const byYear = new Map(series.map((b) => [b.record.fiscalYear, b.record]));
  const changes: MissingChange[] = [];
  for (const { record, itemless } of series) {
    for (const path of itemless) {
      const now = field(record, path);
      if (now?.kind !== "value" || now.amount !== 0) continue;
      const adjacent: AdjacentYear[] = [];
      const y = record.fiscalYear - 1;
      const before = byYear.get(y);
      const amount = before && field(before, path);
      const base = before && baseOf(before, path);
      if (amount?.kind === "value" && base?.kind === "value")
        adjacent.push({ label: yearLabel(y), amount: amount.amount, base: base.amount });
      const note = missingNote({
        what: words(path),
        hasItems: false,
        isDebt: path === "debtOutstanding",
        population: population[String(record.fiscalYear)] ?? null,
        adjacent,
      });
      if (note === null) continue;
      changes.push({
        placeId: record.placeId,
        scope: record.scope,
        year: record.fiscalYear,
        path,
        note,
      });
    }
  }
  // Change only after every field was judged, so a new not_reported never hides the next year's
  // evidence.
  for (const c of changes) {
    const record = entryOf(byYear, c.year);
    setNotReported(record, c.path);
    const ref = record.receipts[c.path];
    if (ref === undefined) throw new Error(`${c.placeId} ${c.year}: no receipt for ${c.path}`);
    record.receipts[c.path] = { ...ref, note: c.note };
  }
  return changes;
}
