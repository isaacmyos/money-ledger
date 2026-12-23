// Put a place's years together into the file schema/payroll.ts describes, check it, and write
// data/payroll/<placeId>.json and data/sources/payroll/<placeId>.json. Nothing is written unless the
// file validates, so a failed check never lands in data/.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_LABELS,
  MIN_GROUP,
  PAYROLL_SCHEMA_VERSION,
  SALARY_BINS,
  TENURE_BINS,
  validatePayrollFile,
  BREAKDOWN_KINDS,
  type BreakdownKind,
  type PayrollBreakdown,
  type PayrollFields,
  type PayrollFile,
  type PayrollScheduleField,
  type PayrollGapTopic,
  type PayrollReconciliation,
  type PayrollYear,
  type PayrollReceipt,
} from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import { validateSources } from "../../../schema/validate.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { parseJsonText } from "../../../shared/read-json.ts";
import { uniqueIds, type YearDetail, type YearResult } from "./aggregate.ts";
import type { YearBasis } from "./types.ts";
import type { PayrollPlace } from "./fetch.ts";
import { firstOf, itemAt, lastOf } from "../../../shared/must.ts";
import { stampReceipts } from "../../lib/receipt-stamp.ts";

/** The suppression rule in words, naming the file's own levels ("Job categories, divisions..."). */
export function suppressionNote(
  labels: PayrollFile["labels"] = DEFAULT_LABELS,
  /** Whether the file has a division level at all; the note names only levels it has. */
  divisions = true,
  /** Whether the file has a job level at all. */
  hasJobs = true,
): string {
  const levels = [
    ...(hasJobs ? [labels.job.many] : []),
    ...(divisions ? [labels.division.many] : []),
    "agencies",
  ];
  const named =
    levels.length === 1
      ? firstOf(levels)
      : `${levels.slice(0, -1).join(", ")} and ${lastOf(levels)}`;
  // A file that counts positions, not people (labels.headcount), says so.
  const unit = labels.headcount?.many ?? "people";
  return `${named.charAt(0).toUpperCase()}${named.slice(1)} with fewer than ${MIN_GROUP} ${unit} are never listed by name: they are counted together as "Other". No employee's name or ID is stored or shown; every figure is a total, an average or a count${unit === "people" ? " of people" : ""}.`;
}

export interface PlaceMeta {
  placeId: string;
  name: string;
  kind: "state" | "city";
  publisher: string;
  yearBasis: YearBasis;
  definitions: PayrollFile["definitions"];
  coverage: PayrollFile["coverage"];
  gaps: { topic: PayrollGapTopic; text: string }[];
  aspepBand: PayrollFile["aspepBand"];
  notes: string[];
  /**
   * What the file publishes, where it can't be read off the rows (docs/agents/payroll-place.md,
   * "Fields and labels"). Pay rates and hire dates are worked out from the rows. Defaults: a
   * full- or part-time field is published, and so is an appointment type.
   */
  fields?: {
    schedule?: PayrollScheduleField;
    temporary?: boolean;
    /** Default "date": the people holding a position on the headcount date. */
    headcount?: PayrollFields["headcount"];
    /** The file publishes pay rates, but no full- or part-time field to read salaries by. */
    ratesWithoutSchedule?: true;
    /** Wages are pay so far in the year, through the headcount date (a roster's pay to date). */
    payToDate?: true;
    /** false: no job level; every job list is left empty (Kansas City's count by department). */
    jobs?: false;
  };
  /** The job and division levels' names, when they aren't job titles and divisions. */
  labels?: Partial<PayrollFile["labels"]>;
  /** The publisher's own groupings among the agencies (agency ids), each with a note. */
  groupings?: PayrollFile["groupings"];
  /**
   * The breakdowns the rows carry facets for (PositionRow.facets): what each value is called, the
   * column read, and any note. A kind here needs facets on the rows, and the other way round.
   */
  breakdowns?: Partial<Record<BreakdownKind, Omit<PayrollBreakdown, "rows" | "other" | "unknown">>>;
}

/** The latest year's breakdowns with their labels; undefined when the place has none. */
function breakdownsOf(
  meta: PlaceMeta,
  d: YearDetail,
): NonNullable<PayrollFile["latest"]["breakdowns"]> | undefined {
  const out: NonNullable<PayrollFile["latest"]["breakdowns"]> = {};
  for (const kind of BREAKDOWN_KINDS) {
    const m = meta.breakdowns?.[kind];
    const agg = d.breakdowns[kind];
    if ((m === undefined) !== (agg === undefined))
      throw new Error(
        `breakdown ${kind}: ${m === undefined ? "the rows carry it but the place doesn't label it" : "labelled, but no row carries it"}`,
      );
    if (m === undefined || agg === undefined) continue;
    if (agg.rows.length === 0)
      throw new Error(`breakdown ${kind}: no value has ${MIN_GROUP} people`);
    out[kind] = { ...m, ...agg };
  }
  return Object.keys(out).length === 0 ? undefined : out;
}

/** Every `temporary` count in a year or tree set to 0: for a file with no appointment type. */
function withoutTemporary<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutTemporary) as T;
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, k === "temporary" ? 0 : withoutTemporary(v)]),
  ) as T;
}

/** A year's summary in the file's shape; agency ids follow the latest year's where codes match. */
export function yearRecord(
  y: YearResult,
  idForKey: ReadonlyMap<string, string>,
  receipts: { headcount: PayrollReceipt; wages: PayrollReceipt },
): PayrollYear {
  // Agencies that still exist keep the latest year's id; others get their own, unique in the year.
  const taken = new Set(y.agencies.map((a) => idForKey.get(a.key)).filter((x) => x !== undefined));
  const own = uniqueIds(y.agencies.map((a) => a.name));
  const ids = y.agencies.map((a, i) => {
    const latest = idForKey.get(a.key);
    if (latest !== undefined) return latest;
    let id = itemAt(own, i);
    for (let k = 2; taken.has(id); k++) id = `${own[i]}-${k}`;
    taken.add(id);
    return id;
  });
  return {
    year: y.period.year,
    label: y.period.label,
    periodStart: y.period.periodStart,
    periodEnd: y.period.periodEnd,
    headcountDate: y.headcountDate,
    headcount: y.headcount,
    fte: y.fte,
    peoplePaid: y.peoplePaid,
    wages: y.wages,
    fullTimeSalary: y.fullTimeSalary,
    medianWagesPaid: y.medianWagesPaid,
    paid100k: y.paid100k,
    paid150k: y.paid150k,
    schedule: y.schedule,
    temporary: y.temporary,
    agencies: y.agencies.map((a, i) => ({
      id: itemAt(ids, i),
      name: a.name,
      n: a.n,
      wages: a.wages,
      overtime: a.overtime,
      medianSalary: a.medianSalary,
    })),
    otherAgencies: y.otherAgencies,
    receipts,
  };
}

export function assemblePayroll(
  meta: PlaceMeta,
  years: readonly YearResult[],
  receipts: (y: YearResult) => { headcount: PayrollReceipt; wages: PayrollReceipt },
  reconciliation: PayrollReconciliation[],
): PayrollFile {
  const last = years.at(-1);
  if (last?.detail == null) throw new Error("The latest year must be built with detail");
  const d = last.detail;
  const idForKey = new Map(d.agencies.map((a) => [a.key, a.id]));
  const temporary = meta.fields?.temporary ?? true;
  const labels = {
    job: meta.labels?.job ?? DEFAULT_LABELS.job,
    division: meta.labels?.division ?? DEFAULT_LABELS.division,
    ...(meta.labels?.headcount === undefined ? {} : { headcount: meta.labels.headcount }),
  };
  const fields: PayrollFields = {
    payRates: d.place.salary !== null || years.some((y) => y.fullTimeSalary !== null),
    hireDates: d.place.averageTenure !== null,
    schedule: meta.fields?.schedule ?? { kind: "published" },
    temporary,
    // Wages are read off the rows: a file where nobody is paid anything in any year has none.
    wages: years.some((y) => y.wages.total !== 0 || y.peoplePaid > 0),
    // A split into regular, overtime and other pay, also read off the rows: a file of gross pay
    // alone puts everything in one kind.
    payTypes: years.some((y) => y.wages.overtime !== 0 || y.wages.other !== 0),
    headcount: meta.fields?.headcount ?? { kind: "date" },
    ...(meta.fields?.ratesWithoutSchedule === true ? { ratesWithoutSchedule: true as const } : {}),
    ...(meta.fields?.payToDate === true ? { payToDate: true as const } : {}),
    ...(meta.fields?.jobs === false ? { jobs: false as const } : {}),
  };
  // No job level: the aggregation's job lists (one stand-in row per group) are dropped.
  const noJobs = meta.fields?.jobs === false;
  const jobless = <T extends { jobs: unknown[]; otherJobs: unknown }>(g: T): T =>
    noJobs ? { ...g, jobs: [], otherJobs: null } : g;
  const file: PayrollFile = {
    schemaVersion: PAYROLL_SCHEMA_VERSION,
    placeId: meta.placeId,
    name: meta.name,
    kind: meta.kind,
    publisher: meta.publisher,
    yearBasis: meta.yearBasis,
    bins: { salary: [...SALARY_BINS], tenure: [...TENURE_BINS] },
    definitions: meta.definitions,
    coverage: meta.coverage,
    gaps: meta.gaps,
    suppression: {
      minimum: MIN_GROUP,
      note: suppressionNote(
        labels,
        d.agencies.some((a) => a.divisions !== null),
        meta.fields?.jobs !== false,
      ),
    },
    fields,
    labels,
    aspepBand: meta.aspepBand,
    years: years.map((y) => yearRecord(y, idForKey, receipts(y))),
    latest: {
      year: last.period.year,
      place: { ...d.place, name: meta.name },
      agencies: d.agencies.map(({ key: _key, ...a }) => ({
        ...jobless(a),
        divisions: a.divisions === null ? null : a.divisions.map(jobless),
      })),
      otherAgencies: d.otherAgencies,
      jobs: noJobs ? [] : d.jobs,
      otherJobs: noJobs ? null : d.otherJobs,
      ...((b) => (b === undefined ? {} : { breakdowns: b }))(breakdownsOf(meta, d)),
    },
    reconciliation,
    notes: meta.notes,
    ...(meta.groupings === undefined ? {} : { groupings: meta.groupings }),
  };
  if (temporary) return file;
  return { ...file, years: withoutTemporary(file.years), latest: withoutTemporary(file.latest) };
}

export async function writePayroll(
  repoRoot: string,
  place: PayrollPlace,
  file: PayrollFile,
  sources: Source[],
): Promise<void> {
  const { code } = place;
  for (const r of file.reconciliation.filter((c) => c.status === "fail"))
    console.error(`FAILED ${r.check} ${r.year}: ours ${r.ours}, theirs ${r.theirs}. ${r.note}`);
  const valid = validatePayrollFile(file, `payroll ${code}`);
  const sorted = stampReceipts(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    sourcesPath(repoRoot, place),
    repoRoot,
  );
  await writeJsonIfChanged(join(repoRoot, "data", "payroll", `${valid.placeId}.json`), valid);
  await writeJsonIfChanged(sourcesPath(repoRoot, place), sorted);
}

const sourcesPath = (repoRoot: string, place: PayrollPlace): string =>
  join(repoRoot, "data", "sources", "payroll", `${place.placeId}.json`);

/** The sources a place wrote last time (data/sources/payroll/<placeId>.json), checked; [] at first. */
export function knownSources(repoRoot: string, place: PayrollPlace): Source[] {
  const path = sourcesPath(repoRoot, place);
  if (!existsSync(path)) return [];
  return validateSources(parseJsonText(readFileSync(path, "utf8"), path), path);
}

/**
 * The page source (`sources[0]`) keeps its first retrieval date: a rerun puts back the one written
 * last time, so it doesn't rewrite the file.
 */
export function keepPageSource(
  repoRoot: string,
  place: PayrollPlace,
  pageSourceId: string,
  sources: Source[],
): void {
  const page = knownSources(repoRoot, place).find((s) => s.id === pageSourceId);
  if (page !== undefined) sources[0] = page;
}
