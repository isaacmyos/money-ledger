// Building a fact row: the core columns from a few named parts, checked as they are set (a usd
// figure in whole dollars, a missing figure with its reason, a source the receipts hold).
import { fiscalYearEnd } from "../../schema/budgets.ts";
import type { Amount } from "../../schema/types.ts";
import { MONTHS } from "../../shared/months.ts";
import { firstItems, firstOf } from "../../shared/must.ts";
import { fiscalYear as fiscalYearWords } from "../../site/ui/format.ts";
import type { Missing, Row, Status, TableDef, Unit } from "./columns.ts";
import type { Context, PlaceInfo } from "./context.ts";
import { fileLicense, stricter } from "./license.ts";

export interface Fact {
  place: PlaceInfo;
  scope: string | null;
  measure: string;
  label?: string | null | undefined;
  year?: number | null | undefined;
  yearLabel?: string | null | undefined;
  start?: string | null | undefined;
  end?: string | null | undefined;
  asOf?: string | null | undefined;
  value: number | null;
  unit: Unit;
  missing?: Missing | null | undefined;
  status: Status;
  precision?: number | null | undefined;
  /** The receipt behind this figure; the file's first when left out. */
  sourceId?: string | undefined;
  /** Other files the row is built from, whose licenses it carries too (a crosswalk's layers). */
  derivedFrom?: readonly string[] | undefined;
  /** The receipts of the record the row belongs to, when not the file's. */
  sourceIds?: readonly string[] | undefined;
  extra?: Row | undefined;
}

/** An extractor: a table's definition and the rows it reads from data/. */
export interface Extractor {
  def: TableDef;
  rows(ctx: Context): Iterable<Row>;
  /** The sentence facts.jsonl gives a headline row, or null for a row that isn't one. */
  fact?(row: Row): string | null;
}

/** Reader text uses non-breaking spaces and a true minus; plain text files use plain ones. */
export function plain(s: string): string {
  return s.replace(/\u00A0/g, " ").replace(/\u2212/g, "-");
}

/** Past this many receipts, a file's rows list only their own. */
const MANY = 6;

/** Rows from one data file: the parts every row of the file shares. */
export class FileRows {
  readonly sourceIds: string;
  constructor(
    readonly ctx: Context,
    readonly dataset: string,
    readonly dataFile: string,
    readonly ids: readonly string[],
    /** The file whose license the rows carry, when it isn't the one they are read from. */
    readonly licenseFrom: string = dataFile,
  ) {
    if (ids.length === 0) throw new Error(`export: ${dataFile} has no receipts`);
    for (const id of ids)
      if (!ctx.sources.has(id)) throw new Error(`export: ${dataFile} cites unknown source ${id}`);
    this.sourceIds = [...new Set(ids)].join(";");
    this.many = new Set(ids).size > MANY;
  }
  private readonly many: boolean;

  /** The first of the file's receipts whose id matches, else the first. */
  pick(pattern: RegExp): string {
    return this.ids.find((id) => pattern.test(id)) ?? firstOf(this.ids);
  }

  row(f: Fact): Row {
    const sourceId = f.sourceId ?? firstOf(this.ids);
    if (!this.ctx.sources.has(sourceId))
      throw new Error(`export: ${this.dataFile} cites unknown source ${sourceId}`);
    // A descriptive row (unit text: a gap note, an inventory item) holds its facts in its own
    // columns and no value; any other row without a value says why.
    if (f.unit === "text" && f.value !== null)
      throw new Error(`export: ${this.dataFile} ${f.measure}: a text row has no value`);
    if (f.unit !== "text" && f.value === null && (f.missing ?? null) === null)
      throw new Error(`export: ${this.dataFile} ${f.measure}: a null value needs a reason`);
    if (f.value !== null && !Number.isFinite(f.value))
      throw new Error(`export: ${this.dataFile} ${f.measure}: ${f.value}`);
    let amountUsd: number | null = null;
    if (f.unit === "usd" && f.value !== null) {
      if (!Number.isInteger(f.value))
        throw new Error(`export: ${this.dataFile} ${f.measure}: ${f.value} is not whole dollars`);
      amountUsd = f.value;
    }
    const license = (f.derivedFrom ?? []).reduce(
      (l, file) => {
        const own = fileLicense(file);
        return own === null ? l : stricter(l, own);
      },
      this.ctx.license(sourceId, this.licenseFrom),
    );
    // A file with many receipts (one per year) lists only the row's own; a file with a few lists
    // them all, since its figures are read across them.
    const own = f.sourceIds === undefined ? null : [...new Set(f.sourceIds)].join(";");
    const sources =
      own ??
      (this.many
        ? sourceId
        : this.sourceIds.split(";").includes(sourceId)
          ? this.sourceIds
          : `${sourceId};${this.sourceIds}`);
    return {
      dataset: this.dataset,
      place_id: f.place.id,
      place_name: f.place.name,
      place_kind: f.place.kind,
      state_id: f.place.stateId,
      scope: f.scope,
      measure: f.measure,
      measure_label: f.label === undefined || f.label === null ? null : plain(f.label),
      fiscal_year: f.year ?? null,
      year_label: f.yearLabel === undefined || f.yearLabel === null ? null : plain(f.yearLabel),
      period_start: f.start ?? null,
      period_end: f.end ?? null,
      as_of: f.asOf ?? null,
      value: f.value,
      unit: f.unit,
      amount_usd: amountUsd,
      missing: f.value === null ? (f.missing ?? null) : null,
      status: f.status,
      precision: f.precision ?? null,
      source_id: sourceId,
      source_ids: sources,
      license: license.name,
      license_class: license.class,
      data_file: this.dataFile,
      ...f.extra,
    };
  }
}

/** An Amount as a value and, when there is none, the reason. */
export function amount(a: Amount): { value: number | null; missing: Missing | null } {
  switch (a.kind) {
    case "value":
      return { value: a.amount, missing: null };
    case "not_reported":
      return { value: null, missing: "not_reported" };
    case "not_applicable":
      return { value: null, missing: "not_applicable" };
    case "outside_basis":
      return { value: null, missing: "outside_basis" };
  }
}

/** First and last day of a fiscal year named for the year it ends in. */
export function fiscalPeriod(year: number, startMonth: number): { start: string; end: string } {
  const startYear = startMonth === 1 ? year : year - 1;
  return {
    start: `${startYear}-${String(startMonth).padStart(2, "0")}-01`,
    end: fiscalYearEnd(year, startMonth),
  };
}

/** "fiscal 2024, July 2023 to June 2024", the site's words. */
export function fiscalLabel(year: number, startMonth: number): string {
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  return plain(fiscalYearWords(year, { startMonth, endMonth }, "long"));
}

/** The last day of a month given as "2026-11". */
export function monthEnd(ym: string): string {
  const [y, m] = firstItems(ym.split("-").map(Number), 2);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(last).padStart(2, "0")}`;
}

/** "November 2026". */
export function monthWords(ym: string): string {
  const [y, m] = firstItems(ym.split("-").map(Number), 2);
  return `${MONTHS[m - 1] ?? ym} ${y}`;
}
