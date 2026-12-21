// Turn one state's Census items and published lines for one year and scope into a FinanceRecord.
//
// Totals are Census's own published lines, converted from thousands to dollars. Categories are
// sums of item codes (mapping.ts). Census rounds every item and every published line to the
// thousand separately, so the items can miss the published total by a few thousand dollars; that
// remainder goes to other/other_revenue, and `checks` reports each comparison so the run can fail
// if a gap is larger than rounding can explain.
import {
  REVENUE_SOURCES,
  SPENDING_FUNCTIONS,
  type Amount,
  type FinanceRecord,
  type RevenueSource,
  type SourceRef,
  type SpendingFunction,
} from "../../schema/types.ts";
import { thousandsToDollars } from "../lib/money.ts";
import {
  CROSS_CHECKS,
  DEBT_ITEMS,
  INSURANCE_TRUST_SPENDING_ITEMS,
  LINES,
  LIQUOR_STORE_ITEMS,
  NON_FLOW_ITEMS,
  REVENUE_MAPPING,
  REVENUE_REMAINDER,
  SPENDING_MAPPING,
  SPENDING_REMAINDER,
  type CensusScope,
  type FieldMapping,
  fieldTreatment,
  MAPPING_ID,
  type PublishedLine,
} from "./mapping.ts";
import { DC_FIPS } from "./states.ts";
import { itemKey, type ItemTable } from "./statetype.ts";
import { publishedKey, type LineValue, type PublishedTable } from "./summary.ts";
import type { CensusYear } from "./years.ts";
import { revisionNote, type OtherRelease } from "./revisions.ts";
import { must } from "../../shared/must.ts";

export interface YearData {
  year: CensusYear;
  items: ItemTable;
  published: PublishedTable;
  /** Source ids for receipts. */
  unitsSourceId: string;
  summarySourceId: (fips: string) => string;
  populationSourceId: string;
  /** Another Census release of this year's totals, to note revisions (revisions.ts). */
  otherRelease: OtherRelease | null;
}

/** One comparison of our item sum with a published line, in thousands of dollars. */
export interface Check {
  fips: string;
  scope: CensusScope;
  year: number;
  label: string;
  ours: number;
  published: number;
  /** Largest gap rounding can explain: half a thousand per rounded item, plus the line's own. */
  bound: number;
}

export interface BuiltRecord {
  record: FinanceRecord;
  checks: Check[];
  /** Published totals used, in thousands (null when not reported). */
  totals: { generalRevenue: number | null; generalExpenditure: number | null; debt: number | null };
  /** Receipt paths of in-basis fields with none of their items, for the missing-value rule. */
  itemless: string[];
}

const value = (thousands: number): Amount => ({
  kind: "value",
  amount: thousandsToDollars(thousands),
});
const NOT_APPLICABLE: Amount = { kind: "not_applicable" };
const OUTSIDE_BASIS: Amount = { kind: "outside_basis" };
const NOT_REPORTED: Amount = { kind: "not_reported" };

/** Every code a level-1 or level-2 file may contain, so a new or renamed code stops the build. */
export const KNOWN_ITEMS: ReadonlySet<string> = new Set([
  ...Object.values(REVENUE_MAPPING).flatMap((m) => m.items),
  ...Object.values(SPENDING_MAPPING).flatMap((m) => m.items),
  ...LIQUOR_STORE_ITEMS,
  ...INSURANCE_TRUST_SPENDING_ITEMS,
  ...NON_FLOW_ITEMS,
]);

function sumItems(items: Map<string, number>, codes: readonly string[]) {
  let total = 0;
  let count = 0;
  for (const code of codes) {
    const amount = items.get(code);
    if (amount !== undefined) {
      total += amount;
      count++;
    }
  }
  return { total, count };
}

const roundingBound = (itemCount: number) => 0.5 * itemCount + 0.5;

function lineCode(data: YearData, line: PublishedLine): string {
  return data.year.summary.kind === "gs00" ? line.gs00 : String(line.table);
}

/** A published amount; GS00 omits zero rows, so an absent GS00 line is 0. */
function published(
  data: YearData,
  lines: Map<string, LineValue>,
  line: PublishedLine,
): number | null {
  const v = lines.get(lineCode(data, line));
  if (v === undefined) return data.year.summary.kind === "gs00" ? 0 : null;
  return v === "missing" ? null : v;
}

function emptyRecord(fips: string, scope: CensusScope, year: number, fill: Amount): FinanceRecord {
  return {
    placeId: fips,
    scope,
    fiscalYear: year,
    basis: "census_general",
    revenue: {
      total: fill,
      bySource: Object.fromEntries(REVENUE_SOURCES.map((k) => [k, fill])) as Record<
        RevenueSource,
        Amount
      >,
    },
    spending: {
      total: fill,
      byFunction: Object.fromEntries(SPENDING_FUNCTIONS.map((k) => [k, fill])) as Record<
        SpendingFunction,
        Amount
      >,
    },
    debtOutstanding: fill,
    debtKind: "gross_outstanding",
    receipts: {},
    notes: [],
  };
}

const BASIS_NOTE =
  "Census general revenue and general expenditure: utility, liquor store and insurance trust (pension, unemployment, workers' compensation) revenue and spending are outside these totals and marked as not counted in this measure.";

function scopeNotes(data: YearData, fips: string, scope: CensusScope): string[] {
  const notes = [BASIS_NOTE];
  if (scope === "state_government") {
    notes.push(
      "Spending includes the state's aid to local governments, counted under the function it pays for (for example, school aid under K-12 education).",
    );
  } else {
    // The District is one government, so there is nothing to combine (QA states-a, DC row).
    if (fips !== DC_FIPS)
      notes.push(
        "State and local governments combined. Census removes payments between them, so aid is counted once, where it is spent.",
      );
    // Census's file has every one of the District's governments in every year, so its figures are
    // never sample estimates and the note would mislead (review round 2, R2-M5).
    if (fips !== DC_FIPS)
      notes.push(
        data.year.censusOfGovernments
          ? `${data.year.year} was a Census of Governments year: local figures cover every local government.`
          : `Local government figures for ${data.year.year} are Census estimates from a sample of local governments.`,
      );
    // DC is the one exception to the local rule: Census puts it on the state schedule, so its
    // year is the one shown (checked against DC's ACFR tax schedules, docs/census-mapping.md).
    notes.push(
      fips === DC_FIPS
        ? `Census reports the District's finances as local government but on the state schedule: this is the District's fiscal year ending September 30, ${data.year.year}.`
        : `For the state, this is its fiscal year ending in ${data.year.year}. For local governments, Census counts fiscal years that ended between July 1, ${data.year.year - 1} and June 30, ${data.year.year}.`,
    );
  }
  return notes;
}

function populationRef(data: YearData): SourceRef {
  const year = data.year.year;
  return {
    sourceId: data.populationSourceId,
    items: [`POPESTIMATE${year}`],
    note: `Resident population on July 1, ${year}`,
  };
}

export function buildRecord(data: YearData, fips: string, scope: CensusScope): BuiltRecord {
  const year = data.year.year;
  const none = { generalRevenue: null, generalExpenditure: null, debt: null };

  if (fips === DC_FIPS && scope === "state_government") {
    const record = emptyRecord(fips, scope, year, NOT_APPLICABLE);
    record.receipts.population = populationRef(data);
    record.notes.push(
      "The District of Columbia has no separate state government. Census reports all District finances as local government; see the state-and-local record.",
    );
    return { record, checks: [], totals: none, itemless: [] };
  }

  const items = data.items.get(itemKey(fips, scope));
  const lines = data.published.lines.get(publishedKey(fips, scope));
  if (!items || !lines) {
    const record = emptyRecord(fips, scope, year, NOT_REPORTED);
    record.receipts.population = populationRef(data);
    record.notes.push(
      `Census has no ${scope.replace(/_/g, " ")} figures for this place in ${year}.`,
    );
    return { record, checks: [], totals: none, itemless: [] };
  }

  const unknown = [...items.keys()].filter((code) => !KNOWN_ITEMS.has(code));
  if (unknown.length > 0) {
    throw new Error(`${year} ${fips} ${scope}: unmapped Census item codes ${unknown.join(", ")}`);
  }

  const record = emptyRecord(fips, scope, year, NOT_REPORTED);
  record.notes.push(...scopeNotes(data, fips, scope));
  const checks: Check[] = [];
  const itemless: string[] = [];
  // Receipts point to the shared mapping table (data/mappings/census-general.json) for the
  // field's item codes and explanation; a receipt's own note says only what is specific to this
  // record (a real zero, or a rounding remainder).
  const unitsRef = (codes: readonly string[], inBasis: boolean): SourceRef => {
    const none =
      inBasis && !codes.some((code) => items.has(code))
        ? "Census reports none of this field's items for this place and year, so the amount is 0."
        : undefined;
    return {
      sourceId: data.unitsSourceId,
      items: [],
      mapping: MAPPING_ID,
      ...(none ? { note: none } : {}),
    };
  };
  const summaryRef = (used: PublishedLine[], note?: string): SourceRef => ({
    sourceId: data.summarySourceId(fips),
    items: used.map((l) => (data.year.summary.kind === "gs00" ? l.gs00 : `Line ${l.table}`)),
    ...(note ? { note } : {}),
  });
  const check = (label: string, ours: number, pub: number, itemCount: number) =>
    checks.push({
      fips,
      scope,
      year,
      label,
      ours,
      published: pub,
      bound: roundingBound(itemCount),
    });

  // Totals, as published.
  const generalRevenue = published(data, lines, LINES.generalRevenue);
  const ig = published(data, lines, LINES.intergovernmentalExpenditure);
  const directGeneral = published(data, lines, LINES.directGeneralExpenditure);
  const generalExpenditure = ig === null || directGeneral === null ? null : ig + directGeneral;
  const debt = published(data, lines, LINES.debtOutstanding);

  record.receipts["revenue.total"] = summaryRef([LINES.generalRevenue], "General revenue");
  record.receipts["spending.total"] = summaryRef(
    [LINES.intergovernmentalExpenditure, LINES.directGeneralExpenditure],
    "General expenditure = intergovernmental expenditure + direct general expenditure",
  );
  record.receipts.debtOutstanding = summaryRef(
    [LINES.debtOutstanding],
    "Total debt outstanding at the end of the fiscal year",
  );
  record.receipts.population = populationRef(data);

  // Categories from items; the remainder field takes Census's rounding differences.
  const fill = <K extends string>(
    mapping: Record<K, FieldMapping>,
    target: Record<K, Amount>,
    pathPrefix: string,
    remainder: K,
    total: number | null,
    label: string,
  ) => {
    let sum = 0;
    let count = 0;
    const parts = new Map<K, number>();
    for (const key of Object.keys(mapping) as K[]) {
      const m = mapping[key];
      const path = `${pathPrefix}.${key}`;
      const treatment = fieldTreatment(m, scope);
      if (treatment !== "in_basis") {
        target[key] = treatment === "outside_basis" ? OUTSIDE_BASIS : NOT_APPLICABLE;
        record.receipts[path] = unitsRef(m.items, false);
        continue;
      }
      const s = sumItems(items, m.items);
      parts.set(key, s.total);
      sum += s.total;
      count += s.count;
      if (s.count === 0) itemless.push(path);
      record.receipts[path] = unitsRef(m.items, true);
    }
    if (total === null) {
      // Without a published total there is nothing to reconcile, so the parts stay unreported too.
      for (const key of parts.keys()) target[key] = NOT_REPORTED;
      return;
    }
    check(label, sum, total, count);
    const residual = total - sum;
    parts.set(remainder, (parts.get(remainder) ?? 0) + residual);
    for (const [key, thousands] of parts) target[key] = value(thousands);
    if (residual !== 0) {
      const path = `${pathPrefix}.${remainder}`;
      const base = must(record.receipts[path], `record.receipts[${path}]`);
      record.receipts[path] = {
        ...base,
        note: `${base.note ? `${base.note} ` : ""}Also holds $${Math.abs(residual)},000 ${residual > 0 ? "added" : "subtracted"} so the parts add up to Census's published total; Census rounds each item and each total to the thousand separately.`,
      };
    }
  };

  if (generalRevenue !== null) record.revenue.total = value(generalRevenue);
  fill(
    REVENUE_MAPPING,
    record.revenue.bySource,
    "revenue.bySource",
    REVENUE_REMAINDER,
    generalRevenue,
    "General revenue",
  );

  if (generalExpenditure !== null) record.spending.total = value(generalExpenditure);
  fill(
    SPENDING_MAPPING,
    record.spending.byFunction,
    "spending.byFunction",
    SPENDING_REMAINDER,
    generalExpenditure,
    "General expenditure",
  );

  if (debt !== null) {
    record.debtOutstanding = value(debt);
    const s = sumItems(items, DEBT_ITEMS);
    check("Debt outstanding", s.total, debt, s.count);
    if (s.count === 0) itemless.push("debtOutstanding");
  }

  for (const line of CROSS_CHECKS) {
    const pub = published(data, lines, line);
    if (pub === null) continue;
    const s = sumItems(items, line.items);
    check(line.label, s.total, pub, s.count);
  }

  const totals = { generalRevenue, generalExpenditure, debt };
  const revision = data.otherRelease && revisionNote(data.otherRelease, fips, scope, totals);
  if (revision) record.notes.push(revision);

  return { record, checks, totals, itemless };
}

/** Checks whose gap is larger than rounding can explain. */
export function failedChecks(checks: Check[]): Check[] {
  return checks.filter((c) => Math.abs(c.ours - c.published) > c.bound);
}
