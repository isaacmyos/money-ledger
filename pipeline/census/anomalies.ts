// The anomaly scan: every large year-over-year change in a place's Census figures, and every year
// whose revenue is far from its spending. Trend charts show these as jumps, so each one must be
// explained or flagged (docs/data-anomalies.md). The explained cases, with the reason for each,
// are in tests/anomalies/allowlist.json; tests/anomalies/anomalies.test.ts fails when the scan
// finds a case that isn't there, so a data refresh can't add an unexplained jump to the site.
//
// What counts (the lead's thresholds, December 2026):
// - a change from one record to the next of the same place and scope in the revenue total, the
//   spending total, debt outstanding, or any revenue source or spending function, that is more
//   than 25% of the earlier value and more than $50 million (states) or $10 million (cities);
// - a record whose revenue total divided by its spending total is below 0.75 or above 1.35.
// Only values are compared: a field that is not reported, not applicable or outside the basis in
// either year is skipped (the missing-value rule, shared/missing.ts, covers those).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
  type PlaceFile,
  type Scope,
} from "../../schema/types.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import { entryOf, firstOf, itemAt } from "../../shared/must.ts";

export const THRESHOLDS = {
  /** A change must exceed this share of the earlier year's value... */
  share: 0.25,
  /** ...and this many dollars. */
  dollars: { state: 50_000_000, city: 10_000_000 },
  /** Revenue divided by spending outside this range is flagged. */
  ratio: { low: 0.75, high: 1.35 },
} as const;

/** "revenue.total", "spending.total", "debtOutstanding", "revenue.bySource.<source>",
 *  "spending.byFunction.<function>", or "revenue/spending" for a ratio flag. */
export type AnomalyField = string;
export const RATIO_FIELD = "revenue/spending";

interface Base {
  placeId: string;
  placeName: string;
  placeKind: "state" | "city";
  /** Two-letter state abbreviation for cities, from the slug; "" for states. */
  state: string;
  scope: Scope;
  fiscalYear: number;
  field: AnomalyField;
}

export interface Swing extends Base {
  kind: "change";
  previousYear: number;
  before: number;
  after: number;
  /** after - before, whole dollars. */
  change: number;
}

export interface RatioFlag extends Base {
  kind: "ratio";
  revenue: number;
  spending: number;
  ratio: number;
}

export type Anomaly = Swing | RatioFlag;

export const anomalyKey = (a: Pick<Base, "placeId" | "scope" | "fiscalYear" | "field">): string =>
  `${a.placeId}|${a.scope}|${a.fiscalYear}|${a.field}`;

/** Size for sorting: the dollar change, or the gap between revenue and spending. */
export const anomalySize = (a: Anomaly): number =>
  a.kind === "change" ? Math.abs(a.change) : Math.abs(a.revenue - a.spending);

const valueOf = (a: Amount): number | null => (a.kind === "value" ? a.amount : null);

function fieldsOf(r: FinanceRecord): [AnomalyField, Amount][] {
  return [
    ["revenue.total", r.revenue.total],
    ["spending.total", r.spending.total],
    ["debtOutstanding", r.debtOutstanding],
    ...REVENUE_SOURCES.map((k): [string, Amount] => [
      `revenue.bySource.${k}`,
      r.revenue.bySource[k],
    ]),
    ...SPENDING_FUNCTIONS.map((k): [string, Amount] => [
      `spending.byFunction.${k}`,
      r.spending.byFunction[k],
    ]),
  ];
}

/** A field's value in a record (whole dollars), or null when it isn't a value. */
export function fieldValue(r: FinanceRecord, field: AnomalyField): number | null {
  const found = fieldsOf(r).find(([f]) => f === field);
  return found === undefined ? null : valueOf(found[1]);
}

/** Whether a change from `before` to `after` is large enough to flag. */
export function isLargeChange(before: number, after: number, kind: "state" | "city"): boolean {
  const change = Math.abs(after - before);
  if (change <= THRESHOLDS.dollars[kind]) return false;
  return before === 0 || change > THRESHOLDS.share * Math.abs(before);
}

export function scanPlace(file: PlaceFile): Anomaly[] {
  const kind = file.place.kind;
  if (kind !== "state" && kind !== "city") return [];
  const base = {
    placeId: file.place.id,
    placeName: file.place.name,
    placeKind: kind,
    state: kind === "city" ? firstOf(file.place.slug.split("/")).toUpperCase() : "",
  } as const;
  const out: Anomaly[] = [];
  const byScope = new Map<Scope, FinanceRecord[]>();
  for (const r of file.records) byScope.set(r.scope, [...(byScope.get(r.scope) ?? []), r]);
  for (const [scope, records] of byScope) {
    const sorted = [...records].sort((a, b) => a.fiscalYear - b.fiscalYear);
    for (const r of sorted) {
      const revenue = valueOf(r.revenue.total);
      const spending = valueOf(r.spending.total);
      if (revenue === null || spending === null || spending <= 0) continue;
      const ratio = revenue / spending;
      if (ratio < THRESHOLDS.ratio.low || ratio > THRESHOLDS.ratio.high) {
        out.push({
          ...base,
          kind: "ratio",
          scope,
          fiscalYear: r.fiscalYear,
          field: RATIO_FIELD,
          revenue,
          spending,
          ratio,
        });
      }
    }
    for (let i = 1; i < sorted.length; i++) {
      const prev = itemAt(sorted, i - 1);
      const cur = itemAt(sorted, i);
      const earlier = new Map(fieldsOf(prev));
      for (const [field, amount] of fieldsOf(cur)) {
        const before = valueOf(entryOf(earlier, field));
        const after = valueOf(amount);
        if (before === null || after === null || !isLargeChange(before, after, kind)) continue;
        out.push({
          ...base,
          kind: "change",
          scope,
          fiscalYear: cur.fiscalYear,
          previousYear: prev.fiscalYear,
          field,
          before,
          after,
          change: after - before,
        });
      }
    }
  }
  return out;
}

/** Every anomaly in every state and city file, largest first (ties broken by key). */
export function scanPlaces(files: readonly PlaceFile[]): Anomaly[] {
  return files
    .flatMap(scanPlace)
    .sort(
      (a, b) => anomalySize(b) - anomalySize(a) || anomalyKey(a).localeCompare(anomalyKey(b), "en"),
    );
}

export function readPlaceFiles(placesDir: string): PlaceFile[] {
  return readdirSync(placesDir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const path = join(placesDir, f);
      return validatePlaceFile(parseJsonText(readFileSync(path, "utf8"), path), path);
    });
}

// The allowlist: every known case, grouped by explanation.

export const CAUSES = {
  real_event:
    "A real change in the government's finances (federal relief, a tax swing, a construction program, new borrowing, a sale).",
  census_reclassification:
    "Census changed how it codes or collects an item between years, so the figures on either side of the change aren't measured the same way.",
  census_imputation:
    "Census estimated the figures because the government didn't report them, and the estimate moves differently from the reported years.",
  census_coding:
    "Census's figure for this government and year appears to be coded in the wrong category or year; the government's own audited report shows otherwise.",
  unit_change:
    "An agency, utility or school system moved into or out of the government that Census reports.",
  census_basis:
    "A result of Census's general revenue and general expenditure definitions, not of the government's finances (for example, a transit tax counted as general revenue while the transit system's spending is outside general expenditure).",
  mapping_error:
    "An error in our mapping of Census items to fields (fixed; listed for the record).",
  unexplained:
    "Not yet explained: the item-level change is listed, but no audited report or Census note has been checked.",
} as const;
export type Cause = keyof typeof CAUSES;

const allowlistGroup = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+(:[a-z0-9-]+)?$/),
  cause: z.enum(Object.keys(CAUSES) as [Cause, ...Cause[]]),
  /** true when the group was checked case by case (raw items and, where named, an audited
   *  report); false when cases were assigned by a rule over the raw item codes. */
  checked: z.boolean(),
  reason: z.string().min(1),
  /** anomaly key -> evidence for that case (the items that moved, in $ thousands or millions). */
  cases: z.record(z.string(), z.string()),
});
const allowlistFile = z.strictObject({
  about: z.string(),
  thresholds: z.strictObject({
    share: z.number(),
    dollars: z.strictObject({ state: z.number(), city: z.number() }),
    ratio: z.strictObject({ low: z.number(), high: z.number() }),
  }),
  groups: z.array(allowlistGroup),
});
export type AllowlistGroup = z.infer<typeof allowlistGroup>;
export type Allowlist = z.infer<typeof allowlistFile>;

export const ALLOWLIST_PATH = "tests/anomalies/allowlist.json";

export function parseAllowlist(input: unknown): Allowlist {
  return allowlistFile.parse(input);
}

/** Each listed key's group; throws if a key is listed twice. */
export function allowlistIndex(list: Allowlist): Map<string, AllowlistGroup> {
  const index = new Map<string, AllowlistGroup>();
  for (const g of list.groups) {
    for (const key of Object.keys(g.cases)) {
      const other = index.get(key);
      if (other) throw new Error(`${key} is listed in both ${other.id} and ${g.id}`);
      index.set(key, g);
    }
  }
  return index;
}

/** Scan results the allowlist doesn't explain, and allowlist keys the scan no longer finds. */
export function compareWithAllowlist(anomalies: readonly Anomaly[], list: Allowlist) {
  const index = allowlistIndex(list);
  const found = new Set(anomalies.map(anomalyKey));
  return {
    unexplained: anomalies.filter((a) => !index.has(anomalyKey(a))),
    stale: [...index.keys()].filter((k) => !found.has(k)),
  };
}
