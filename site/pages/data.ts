// What the pages read: every validated data file, gathered once by the build, plus small helpers
// for finding a record, a population and a receipt. Pages never read files themselves.
import type { ExtraData } from "./extras-data.ts";
import type { Gap } from "../../schema/gaps.ts";
import type { FunctionsFile, SummaryFile, YtdFile } from "../../schema/federal.ts";
import type { FindingsSummary, PlaceFindings } from "../../schema/findings.ts";
import type { FlowsNationalFile, FlowsPlaceFile, FlowsTrendFile } from "../../schema/flows.ts";
import type { MappingFile } from "../../schema/mappings.ts";
import type { CpiFile } from "../../pipeline/prices/schema.ts";
import type {
  Amount,
  FinanceRecord,
  PlaceFile,
  Scope,
  Source,
  SourceRef,
} from "../../schema/types.ts";

export interface SiteData {
  places: readonly PlaceFile[];
  sources: ReadonlyMap<string, Source>;
  mappings: ReadonlyMap<string, MappingFile>;
  federal: {
    summary: SummaryFile | null;
    ytd: YtdFile | null;
    functions: ReadonlyMap<number, FunctionsFile>;
  };
  flows: {
    byPlace: ReadonlyMap<string, FlowsPlaceFile>;
    national: FlowsNationalFile | null;
    /** Every place's awards by federal fiscal year (data/flows/trend.json). */
    trend?: FlowsTrendFile | null;
  };
  /** What auditors found: each place's two latest single audits, and the national roll-up. */
  findings: {
    byPlace: ReadonlyMap<string, PlaceFindings>;
    summary: FindingsSummary | null;
  };
  /** Consumer prices for inflation adjustment; null until the prices pipeline has run. */
  cpi: CpiFile | null;
  /** The newest retrieval date of any source: when the data was last refreshed. */
  updated: string;
  /** Checkbooks, workforce, pensions and budgets, by place id (site/load.ts, extras-data.ts). */
  extras?: ExtraData & {
    /** Licenses some checkbook publishers attach (data/checkbooks/LICENSES.md), by place id. */
    licenses: ReadonlyMap<string, { name: string; url: string; attribution: string }>;
  };
  /**
   * Why a place has no checkbook or no budget, in words for readers (data/gaps.json), keyed
   * "<place id> <dataset>": "48 checkbook".
   */
  gaps?: ReadonlyMap<string, Gap>;
  /** Files and pipelines beyond what the pages read yet (site/load.ts), for the Sources tab. */
  availability?: {
    files: Record<"checkbooks" | "workforce" | "pensions" | "budgets", ReadonlySet<string>>;
    /** Folder names under pipeline/checkbooks: state codes ("mn") or city names ("chicago"). */
    checkbookPipelines: ReadonlySet<string>;
    /** State codes or place ids under pipeline/budgets. */
    budgetPipelines: ReadonlySet<string>;
  };
}

export const states = (data: SiteData): PlaceFile[] =>
  data.places
    .filter((f) => f.place.kind === "state")
    .sort((a, b) => a.place.name.localeCompare(b.place.name));

export const cities = (data: SiteData): PlaceFile[] =>
  data.places
    .filter((f) => f.place.kind === "city")
    .sort((a, b) => a.place.name.localeCompare(b.place.name));

export const federalFile = (data: SiteData): PlaceFile | undefined =>
  data.places.find((f) => f.place.kind === "federal");

/** Records of one scope, oldest first. */
export function series(file: PlaceFile, scope: Scope): FinanceRecord[] {
  return file.records.filter((r) => r.scope === scope).sort((a, b) => a.fiscalYear - b.fiscalYear);
}

/** True when a scope holds at least one figure (DC's state-government records hold none). */
export function hasFigures(file: PlaceFile, scope: Scope): boolean {
  return series(file, scope).some(
    (r) => r.spending.total.kind === "value" || r.revenue.total.kind === "value",
  );
}

/** The population for a fiscal year, or null when Census has not published that year's estimate. */
export function population(file: PlaceFile, year: number): number | null {
  return file.place.population[String(year)] ?? null;
}

/**
 * A place's name as a stranger needs it: a city with its state ("Anchorage, Alaska"), since many
 * cities share a name (two Charlestons, two Portlands); a state or the nation as it is.
 */
export function placeLabel(data: Pick<SiteData, "places">, file: PlaceFile): string {
  if (file.place.kind !== "city") return file.place.name;
  const state = data.places.find((p) => p.place.id === file.place.stateId);
  return state === undefined ? file.place.name : `${file.place.name}, ${state.place.name}`;
}

export const value = (amount: Amount): number | null =>
  amount.kind === "value" ? amount.amount : null;

/** Dollars per resident for an Amount in a given year, or the Amount itself when it isn't a value. */
export function perResident(file: PlaceFile, year: number, amount: Amount): Amount {
  if (amount.kind !== "value") return amount;
  const people = population(file, year);
  return people === null
    ? { kind: "not_reported" }
    : { kind: "value", amount: amount.amount / people };
}

export interface Receipt {
  source: Source;
  ref: SourceRef;
}

/**
 * A receipt with its items and note filled in. Receipts that point to a mapping table take the
 * table's items for their field path, and the table's note followed by the record's own note
 * (a record's note, such as a revision, adds to the general one).
 */
export function resolveReceipt(data: SiteData, field: string, ref: SourceRef): Receipt | null {
  const source = data.sources.get(ref.sourceId);
  if (source === undefined) return null;
  if (ref.mapping === undefined) return { source, ref };
  const entry = data.mappings.get(ref.mapping)?.[field];
  if (entry === undefined) return { source, ref };
  const items = ref.items.length > 0 ? ref.items : entry.items;
  const notes = [entry.note, ref.note].filter((n): n is string => n !== undefined);
  const resolved: SourceRef = { sourceId: ref.sourceId, items };
  if (notes.length > 0) resolved.note = notes.join(" ");
  return { source, ref: resolved };
}

/** A record's receipt for a field path ("spending.byFunction.police"), resolved. */
export function receiptOf(data: SiteData, record: FinanceRecord, field: string): Receipt | null {
  const ref = record.receipts[field];
  return ref === undefined ? null : resolveReceipt(data, field, ref);
}

/** Short words for a receipt chip: "Census 2024", "Treasury 2026", "USAspending 2025". */
export function shortSource(source: Source): string {
  const who = source.name.startsWith("USAspending")
    ? "USAspending"
    : source.name.startsWith("US Treasury")
      ? "Treasury"
      : source.name.startsWith("US Census")
        ? "Census"
        : source.name.startsWith("US Bureau of Labor Statistics")
          ? "BLS"
          : source.name.split(",")[0];
  return `${who} ${source.coversYear}`;
}

/**
 * A record's notes for readers: notes written for developers (naming fields like
 * spending.byFederalFunction or files under data/) stay in the data and off the page.
 */
export function readerNotes(notes: readonly string[]): string[] {
  return notes.filter((n) => !/\b[a-z]+\.[a-z]+[A-Z]\w*|\bdata\/|<year>|'not reported'/.test(n));
}
