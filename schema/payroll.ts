// Shape of the payroll files in data/payroll/: a place's own payroll records (one row per employee
// position), summed into aggregates. Where a state or city publishes its payroll, this layer sits
// on the Workforce tab above Census's survey (schema/workforce.ts), which stays as the comparable
// layer across places. The pipeline (pipeline/payroll/) writes only data that validates here; see
// docs/agents/payroll-place.md for how a place is added.
//
// Privacy: aggregates only. No employee name or ID is ever stored. Any job title, division or
// agency with fewer than MIN_GROUP people is folded into an "Other" line (folded), never listed.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const PAYROLL_SCHEMA_VERSION = 1;

/** Groups smaller than this are never listed by name; they are folded into "Other". */
export const MIN_GROUP = 3;

/**
 * Divisions (departments, bureaus, cost centers) are listed from this size up. Smaller ones are
 * folded too: a readability rule, not a privacy one, since some publishers' divisions are cost
 * centers of a few people each.
 */
export const MIN_DIVISION = 10;

/**
 * Salary bins shared by every place, so histograms compare: lower edges in dollars of annual pay
 * rate, $10,000 wide, the last open-ended ($250,000 or more).
 */
export const SALARY_BINS: readonly number[] = Object.freeze(
  Array.from({ length: 26 }, (_, i) => i * 10_000),
);
/** Tenure bins shared by every place: lower edges in whole years since hire; the last is 30+. */
export const TENURE_BINS: readonly number[] = Object.freeze([0, 1, 5, 10, 15, 20, 25, 30]);

/** Reader labels for the bins. */
export const SALARY_BIN_LABELS: readonly string[] = SALARY_BINS.map((lo, i) =>
  i === SALARY_BINS.length - 1 ? "$250K+" : `$${lo / 1000}K`,
);
export const TENURE_BIN_LABELS: readonly string[] = [
  "Under 1",
  "1–4",
  "5–9",
  "10–14",
  "15–19",
  "20–24",
  "25–29",
  "30+",
];

/** The bin a value falls in (lower edges ascending; below the first counts in the first). */
export function binIndex(edges: readonly number[], value: number): number {
  let i = 0;
  while (i + 1 < edges.length && value >= edges[i + 1]!) i++;
  return i;
}

/** What a place's payroll file can't tell, for the gap notes. */
export const PAYROLL_GAP_TOPICS = [
  "age", // birth dates or ages
  "benefits", // health insurance, pensions and other employer costs
  "hours", // hours actually worked
  "demographics", // sex, race or ethnicity
  "contractors", // people paid through contracts, not payroll
  "other",
] as const;
export type PayrollGapTopic = (typeof PAYROLL_GAP_TOPICS)[number];

export const PAYROLL_CHECKS = [
  "wage_split", // regular + overtime + other equal total wages
  "source_total", // our total wages equal the sum of the file's own total-wages column
  "tree_sum", // agencies (and Other) add up to the headcount and their wages
  "aspep_headcount", // payroll headcount against Census ASPEP's employees for the same government
  "aspep_payroll", // annual wages against Census ASPEP's one-month March payroll
  "published_crosscheck", // a figure published elsewhere for the same year (e.g. the MN site)
] as const;
export type PayrollCheck = (typeof PAYROLL_CHECKS)[number];

const whole = z.number().int().nonnegative().refine(Number.isSafeInteger, "out of range");
const dollars = z.number().int().refine(Number.isSafeInteger, "out of range");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
/** Reader text: dates in words, never ISO. */
const words = z
  .string()
  .min(1)
  .refine((s) => !/\d{4}-\d{2}-\d{2}/.test(s), { message: "write dates in words" });

/** Full-time annual pay rates of a group's active full-time positions. */
const salaryStats = z.strictObject({
  /** Active full-time positions with a pay rate. */
  count: whole,
  average: whole,
  median: whole,
});
export type SalaryStats = z.infer<typeof salaryStats>;

/** People by their (primary) position's schedule on the headcount date. */
const schedule = z.strictObject({
  fullTime: whole,
  partTime: whole,
  /** Intermittent, seasonal or on-call: whatever the place calls the third kind. */
  other: whole,
});
export type PayrollSchedule = z.infer<typeof schedule>;

/** Groups folded together because each had fewer than `under` people. */
const folded = z.strictObject({
  /** How many groups were folded. */
  groups: z.number().int().positive(),
  n: whole,
  wages: dollars,
  /** The size below which a group is folded: MIN_GROUP, or MIN_DIVISION for divisions. */
  under: z.number().int().min(MIN_GROUP),
});
export type PayrollFolded = z.infer<typeof folded>;

/** One group of people: the place, an agency, a division or a job title. */
const groupShape = {
  /** Slug, unique among its siblings. */
  id: slug,
  /** The publisher's own name, as written. */
  name: z.string().min(1),
  /** People on the headcount date, each counted once (in their primary position's group). */
  n: z.number().int().min(MIN_GROUP),
  /** Wages paid in the year to these people, all positions: regular + overtime + other. */
  wages: dollars,
  overtime: dollars,
  /** Full-time annual pay rates (null when the group has no full-time position with a rate). */
  salary: salaryStats.nullable(),
  /** Full-time positions per SALARY_BINS. */
  salaryHist: z.array(whole).length(SALARY_BINS.length),
  /** People per TENURE_BINS (years since hire on the headcount date). */
  tenureHist: z.array(whole).length(TENURE_BINS.length),
  /** Average years since hire, one decimal; null when no hire dates. */
  averageTenure: z.number().nonnegative().nullable(),
  schedule,
  /** People in temporary, seasonal, limited or emergency appointments. */
  temporary: whole,
};
const group = z.strictObject(groupShape);
export type PayrollGroup = z.infer<typeof group>;

/** A job title inside one agency or division: the figures without the histograms. */
const { salaryHist: _s, tenureHist: _t, ...leafShape } = groupShape;
const leaf = z.strictObject(leafShape);
export type PayrollLeaf = z.infer<typeof leaf>;

const division = z.strictObject({
  ...groupShape,
  n: z.number().int().min(MIN_DIVISION),
  jobs: z.array(leaf),
  otherJobs: folded.nullable(),
});
export type PayrollDivision = z.infer<typeof division>;

const agency = z.strictObject({
  ...groupShape,
  /** The publisher's agency code, when it has one. */
  code: z.string().min(1).nullable(),
  /** The agency's divisions, or null when it has no level between agency and job. */
  divisions: z.array(division).nullable(),
  otherDivisions: folded.nullable(),
  /** Job titles across the whole agency. */
  jobs: z.array(leaf),
  otherJobs: folded.nullable(),
});
export type PayrollAgency = z.infer<typeof agency>;

/** A job title across the place, with the agencies that employ the most people in it. */
const jobTitle = z.strictObject({
  ...groupShape,
  agencies: z.array(z.strictObject({ id: slug, name: z.string().min(1), n: whole })).max(8),
  /** How many agencies employ anyone in this title (small ones included, never named). */
  agencyCount: z.number().int().positive(),
  /** People in this title in agencies not listed above (each agency under MIN_GROUP or past 8). */
  otherAgencies: whole,
});
export type PayrollJobTitle = z.infer<typeof jobTitle>;

/**
 * Breakdowns of the latest year's people by a field the file has beside the org tree: the county
 * they work in, their bargaining unit, and a tier above the agency (Minnesota's branch of
 * government, San Francisco's organization group). Each person counts once, in their primary
 * position's value; groups under MIN_GROUP are folded into `other`, and a remainder of fewer than
 * MIN_GROUP people (folded or with no value) shows no wages.
 */
export const BREAKDOWN_KINDS = ["county", "union", "tier"] as const;
export type BreakdownKind = (typeof BREAKDOWN_KINDS)[number];

const breakdownRow = z.strictObject({
  /** The publisher's own value, as written. */
  name: z.string().min(1),
  n: z.number().int().min(MIN_GROUP),
  /** Wages paid in the year to these people (0 when the file has no wages). */
  wages: dollars,
  /** Median full-time salary of the positions with this value; null without one. */
  medianSalary: whole.nullable(),
});
export type PayrollBreakdownRow = z.infer<typeof breakdownRow>;

/** People counted together: values with fewer than MIN_GROUP people, or with no value at all. */
const breakdownRest = z.strictObject({
  /** How many values were folded (0 for the people with no value). */
  groups: whole,
  n: z.number().int().positive(),
  /** null when fewer than MIN_GROUP people: a sum over one or two people would be theirs. */
  wages: dollars.nullable(),
});
export type PayrollBreakdownRest = z.infer<typeof breakdownRest>;

const breakdown = z.strictObject({
  /** What a value is, singular and plural: "work-location county", "bargaining unit". */
  label: z.strictObject({ one: z.string().min(1), many: z.string().min(1) }),
  /** The file's own column, for the receipt: "LOCATION_COUNTY_NAME". */
  field: z.string().min(1),
  /** What a reader needs to read the values (codes that aren't unions, and so on). */
  note: words.optional(),
  rows: z.array(breakdownRow).min(1),
  other: breakdownRest.nullable(),
  /** People whose position has no value in the field. */
  unknown: breakdownRest.nullable(),
});
export type PayrollBreakdown = z.infer<typeof breakdown>;

const receipt = z.strictObject({
  sourceId: z.string().regex(/^[a-z0-9-]+$/),
  /** The file and sheet or column read, precisely enough to reproduce the figure. */
  query: z.string().min(1),
});
export type PayrollReceipt = z.infer<typeof receipt>;

const yearAgency = z.strictObject({
  id: slug,
  name: z.string().min(1),
  n: z.number().int().min(MIN_GROUP),
  wages: dollars,
  overtime: dollars,
  medianSalary: whole.nullable(),
});
export type PayrollYearAgency = z.infer<typeof yearAgency>;

const payrollYear = z.strictObject({
  /** The year's number: the fiscal year it ends in, or the calendar year. */
  year: z.number().int().min(1990).max(2100),
  /** "fiscal 2026 (July 2025 to June 2026)" or "calendar 2025". */
  label: words,
  periodStart: isoDate,
  periodEnd: isoDate,
  /** The day the headcount is taken: who held a position then. */
  headcountDate: isoDate,
  headcount: whole,
  /** Sum of the positions' budgeted full-time equivalents, one decimal; null when not published. */
  fte: z.number().nonnegative().nullable(),
  /** People paid anything during the year, including those who left. */
  peoplePaid: whole,
  wages: z.strictObject({ total: dollars, regular: dollars, overtime: dollars, other: dollars }),
  fullTimeSalary: salaryStats.nullable(),
  /** Median wages paid in the year, over everyone paid. */
  medianWagesPaid: whole,
  paid100k: whole,
  paid150k: whole,
  schedule,
  temporary: whole,
  agencies: z.array(yearAgency),
  otherAgencies: folded.nullable(),
  receipts: z.strictObject({ headcount: receipt, wages: receipt }),
});
export type PayrollYear = z.infer<typeof payrollYear>;

/** How a file gives the full-time / part-time split. */
const scheduleField = z.discriminatedUnion("kind", [
  /** A full- or part-time field (intermittent or seasonal as the third kind). */
  z.strictObject({ kind: z.literal("published") }),
  /**
   * No such field: another one stands in (a pay basis, an employment type), and the pages label
   * the three groups by the file's own terms. A null label is a group the stand-in never fills.
   */
  z.strictObject({
    kind: z.literal("proxy"),
    /** What stands in, in a phrase: "the pay basis (per annum, prorated, hourly or daily)". */
    from: words,
    labels: z.strictObject({
      fullTime: z.string().min(1).nullable(),
      partTime: z.string().min(1).nullable(),
      other: z.string().min(1).nullable(),
    }),
  }),
  /** Nothing to go on: the pages leave the schedule out. */
  z.strictObject({ kind: z.literal("none") }),
]);
export type PayrollScheduleField = z.infer<typeof scheduleField>;

/**
 * Which fields the file publishes. A field it doesn't publish is never shown as a measured zero:
 * the pages leave it out and say it isn't published.
 */
const fields = z.strictObject({
  /** Pay rates (made yearly): full-time salaries and their histograms. */
  payRates: z.boolean(),
  /**
   * Set when the file does publish pay rates but nothing tells full-time positions apart (no
   * full- or part-time field: Louisville's), so `payRates` is false yet the pages mustn't say the
   * file has no rates.
   */
  ratesWithoutSchedule: z.literal(true).optional(),
  /**
   * Wages are pay so far in the year, through the headcount date (Illinois's roster carries
   * year-to-date gross): never a whole year's pay. The pages say "so far in 2026, through
   * December 13, 2026" wherever they give pay.
   */
  payToDate: z.literal(true).optional(),
  /**
   * false: the file has no job level at all (Kansas City's count by department). Every job list
   * is then empty, and the pages show no job titles, job pages or job columns.
   */
  jobs: z.literal(false).optional(),
  /** Hire dates: years of service and their histograms. */
  hireDates: z.boolean(),
  schedule: scheduleField,
  /** An appointment type that tells temporary, seasonal or limited-term appointments apart. */
  temporary: z.boolean(),
  /**
   * Wages paid in the year (regular, overtime, other). A file of salaries alone (Oregon's) has
   * none: the pages then show no wage, overtime or people-paid figure.
   */
  wages: z.boolean(),
  /**
   * Wages split into regular, overtime and other pay. A file of gross pay alone (Baltimore's) has
   * no split: the pages then show no overtime or other-pay figure.
   */
  payTypes: z.boolean(),
  /**
   * Who the headcount is: the people holding a position on the headcount date, or everyone who
   * held one at any time in the year (a file of every position filled during the year).
   */
  headcount: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("date"),
      /**
       * false: one day's count, but the publisher doesn't say which day (Austin's yearly count).
       * The pages then never print `headcountDate`, which the file still needs internally.
       */
      stated: z.literal(false).optional(),
      /**
       * With `stated: false`, the publisher's own dated list the count is read from, when it keeps
       * one on a cadence and the site reads one a year (Charlotte's fourth-quarter snapshot, of
       * one each quarter). `name` reads after "the City's": "fourth-quarter snapshot".
       */
      snapshot: z
        .strictObject({
          name: z.string().min(1),
          cadence: z.enum(["weekly", "monthly", "quarterly", "irregular"]),
        })
        .optional(),
    }),
    z.strictObject({ kind: z.literal("year") }),
    /**
     * Each year's budgeted positions as the publisher's budget lists them, with no count day
     * (Maryland's full-time equivalents): `headcountDate` is the year's last day for filing only,
     * and the pages say "for fiscal 2025, as the State's budget lists them", never a day.
     */
    z.strictObject({ kind: z.literal("budget") }),
    /**
     * A yearly average with no count day (Texas's full-time equivalents, the average of each
     * fiscal year's four quarters, as the State Auditor reports them): `over` is what is averaged,
     * `by` who reports it ("the State Auditor"). The pages say "average over fiscal 2025, as the
     * State Auditor reports them", never a day or "counted once a year".
     */
    z.strictObject({
      kind: z.literal("average"),
      over: z.enum(["quarters", "months", "pay periods"]),
      by: z.string().min(1),
    }),
    /**
     * The publisher's current roster, which it replaces on a cadence and doesn't keep (Virginia
     * Beach's table, replaced monthly): one count of who is listed. `updated: "stated"` when
     * `headcountDate` is the publisher's own date for the roster (its last update), `"read"` when
     * it is only the day the roster was read. The pages say which, and how often it is replaced.
     */
    z.strictObject({
      kind: z.literal("roster"),
      cadence: z.enum([
        "daily",
        "weekly",
        "biweekly",
        "monthly",
        "quarterly",
        "semiannual",
        "annual",
        "irregular",
      ]),
      updated: z.enum(["stated", "read"]),
      /**
       * The month the publisher dates the roster by, when it gives a month but no day (Memphis:
       * "Data is as of January 2025"). The pages then date the roster by it ("as of January
       * 2025") and give `headcountDate` only as when it was published.
       */
      asOf: z
        .string()
        .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
        .optional(),
    }),
  ]),
});
export type PayrollFields = z.infer<typeof fields>;

/** A level's name in words, singular and plural: "job title", "job titles". */
const levelName = z.strictObject({ one: z.string().min(1), many: z.string().min(1) });
export type PayrollLevelName = z.infer<typeof levelName>;
export const DEFAULT_LABELS = {
  job: { one: "job title", many: "job titles" },
  division: { one: "division", many: "divisions" },
} as const;

const reconciliation = z.strictObject({
  check: z.enum(PAYROLL_CHECKS),
  year: z.number().int(),
  ours: z.number(),
  theirs: z.number(),
  /** ours / theirs to 4 decimals for ratio checks; null for equality checks. */
  ratio: z.number().nullable(),
  status: z.enum(["pass", "explained", "fail"]),
  note: words,
  /** A source id, or the place's own payroll source for internal checks. */
  sourceId: z.string().regex(/^[a-z0-9-]+$/),
});
export type PayrollReconciliation = z.infer<typeof reconciliation>;

export const payrollFileSchema = z
  .strictObject({
    schemaVersion: z.literal(PAYROLL_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    name: z.string().min(1),
    kind: z.enum(["state", "city"]),
    /** Who publishes the payroll, as a reader would name them. */
    publisher: z.string().min(1),
    yearBasis: z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("fiscal"), startMonth: z.number().int().min(1).max(12) }),
      z.strictObject({ kind: z.literal("calendar") }),
    ]),
    /** The bins, copied so a reader of the file needn't read this schema; must equal the shared ones. */
    bins: z.strictObject({ salary: z.array(whole), tenure: z.array(whole) }),
    /** Plain definitions shown with the figures: headcount, salary, wages, tenure. */
    definitions: z.strictObject({
      headcount: words,
      salary: words,
      wages: words,
      tenure: words,
    }),
    coverage: z.strictObject({
      includes: z.array(words).min(1),
      excludes: z.array(words).min(1),
    }),
    gaps: z.array(z.strictObject({ topic: z.enum(PAYROLL_GAP_TOPICS), text: words })).min(1),
    suppression: z.strictObject({ minimum: z.literal(MIN_GROUP), note: words }),
    fields,
    /**
     * What the job level and the division level are called, when they aren't job titles and
     * divisions (Houston's job level is the federal EEO job category; San Francisco's division
     * level is the City's job family).
     */
    labels: z.strictObject({
      job: levelName,
      division: levelName,
      /**
       * What the headcount counts, when it isn't people: New York's listing counts filled
       * positions ({ one: "filled position", many: "filled positions" }). Default: employees.
       */
      headcount: levelName.optional(),
    }),
    /**
     * Agencies in the file that are the publisher's own grouping rather than an agency (New
     * York's "Multiple Agencies", titles used by more than one agency): the pages list them after
     * the agencies, with the note, and leave them out of the agency count.
     */
    groupings: z.array(z.strictObject({ agency: z.string().min(1), note: words })).optional(),
    /** The headcount / Census ratio this place expects, and why (as checkbooks' census band). */
    aspepBand: z.strictObject({
      min: z.number().positive(),
      max: z.number().positive(),
      justification: words,
    }),
    years: z.array(payrollYear).min(1),
    /** The latest year's detail: the org tree and every job title. */
    latest: z.strictObject({
      year: z.number().int(),
      place: group,
      agencies: z.array(agency).min(1),
      otherAgencies: folded.nullable(),
      jobs: z.array(jobTitle),
      otherJobs: folded.nullable(),
      /** Optional breakdowns (BREAKDOWN_KINDS), where the file has the field. */
      breakdowns: z
        .strictObject({
          county: breakdown.optional(),
          union: breakdown.optional(),
          tier: breakdown.optional(),
        })
        .optional(),
    }),
    reconciliation: z.array(reconciliation),
    notes: z.array(words),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (JSON.stringify(f.bins.salary) !== JSON.stringify(SALARY_BINS))
      issue("bins.salary must equal SALARY_BINS");
    if (JSON.stringify(f.bins.tenure) !== JSON.stringify(TENURE_BINS))
      issue("bins.tenure must equal TENURE_BINS");
    const ys = f.years.map((y) => y.year);
    if (ys.some((y, i) => i > 0 && y <= ys[i - 1]!)) issue("years must be ascending and unique");
    if (f.latest.year !== ys.at(-1)) issue("latest.year must be the last year");
    if (f.aspepBand.min >= f.aspepBand.max) issue("aspepBand: min must be below max");
    if (f.reconciliation.some((r) => r.status === "fail")) issue("a reconciliation check failed");
    // A field the file doesn't publish holds no figure that could pass for a measured one.
    const L = f.latest;
    const groups = [L.place, ...L.agencies, ...L.jobs];
    if (
      !f.fields.payRates &&
      (groups.some((g) => g.salary !== null) || f.years.some((y) => y.fullTimeSalary !== null))
    )
      issue("fields.payRates is false, but a salary is recorded");
    if (!f.fields.hireDates && groups.some((g) => g.averageTenure !== null))
      issue("fields.hireDates is false, but years since hire are recorded");
    if (
      !f.fields.wages &&
      f.years.some(
        (y) =>
          y.wages.total !== 0 || y.peoplePaid !== 0 || y.paid100k !== 0 || y.medianWagesPaid !== 0,
      )
    )
      issue("fields.wages is false, but wages paid are recorded");
    if (f.fields.payToDate && !f.fields.wages) issue("fields.payToDate needs wages");
    for (const g of f.groupings ?? [])
      if (!f.latest.agencies.some((a) => a.id === g.agency))
        issue(`groupings: ${g.agency} isn't a listed agency`);
    if (
      f.fields.headcount.kind === "date" &&
      f.fields.headcount.snapshot !== undefined &&
      f.fields.headcount.stated !== false
    )
      issue("fields.headcount.snapshot needs stated: false");
    if (f.fields.ratesWithoutSchedule && (f.fields.payRates || f.fields.schedule.kind !== "none"))
      issue("fields.ratesWithoutSchedule needs payRates false and no schedule");
    if (
      !f.fields.payTypes &&
      (f.years.some((y) => y.wages.overtime !== 0 || y.wages.other !== 0) ||
        groups.some((g) => g.overtime !== 0))
    )
      issue("fields.payTypes is false, but overtime or other pay is recorded");
    if (f.fields.payTypes && !f.fields.wages) issue("fields.payTypes needs fields.wages");
    if (
      !f.fields.temporary &&
      (groups.some((g) => g.temporary !== 0) || f.years.some((y) => y.temporary !== 0))
    )
      issue("fields.temporary is false, but temporary appointments are counted");
    const last = f.years.at(-1)!;
    const sumN = (gs: readonly { n: number }[], o: { n: number } | null) =>
      gs.reduce((s, g) => s + g.n, 0) + (o?.n ?? 0);
    if (f.latest.place.n !== last.headcount) issue("latest.place.n must equal the headcount");
    if (sumN(f.latest.agencies, f.latest.otherAgencies) !== last.headcount)
      issue("agencies and other agencies must add up to the headcount");
    // A file with no job level has no job lists anywhere; any other has them, adding up.
    const noJobs = f.fields.jobs === false;
    const jobLists = [
      { jobs: f.latest.jobs, other: f.latest.otherJobs, n: last.headcount, who: "the file" },
      ...f.latest.agencies.flatMap((a) => [
        { jobs: a.jobs, other: a.otherJobs, n: a.n, who: a.name },
        ...(a.divisions ?? []).map((d) => ({
          jobs: d.jobs,
          other: d.otherJobs,
          n: d.n,
          who: `${a.name} / ${d.name}`,
        })),
      ]),
    ];
    if (noJobs) {
      if (jobLists.some((l) => l.jobs.length > 0 || l.other !== null))
        issue("fields.jobs is false, but a job list is recorded");
    } else {
      if (f.latest.jobs.length === 0) issue("latest.jobs must list at least one job title");
      for (const l of jobLists)
        if (sumN(l.jobs, l.other) !== l.n) issue(`${l.who}: its job titles must add up`);
    }
    for (const a of f.latest.agencies)
      if (a.divisions !== null && sumN(a.divisions, a.otherDivisions) !== a.n)
        issue(`${a.name}: its divisions must add up`);
    for (const kind of BREAKDOWN_KINDS) {
      const b = f.latest.breakdowns?.[kind];
      if (b === undefined) continue;
      const rests = [b.other, b.unknown].filter((r) => r !== null);
      if (sumN(b.rows, null) + rests.reduce((s, r) => s + r.n, 0) !== last.headcount)
        issue(`breakdowns.${kind}: rows, other and unknown must add up to the headcount`);
      if (new Set(b.rows.map((r) => r.name)).size !== b.rows.length)
        issue(`breakdowns.${kind}: names must be unique`);
      if (b.rows.some((r, i) => i > 0 && r.n > b.rows[i - 1]!.n))
        issue(`breakdowns.${kind}: rows must be largest first`);
      if (rests.some((r) => r.n < MIN_GROUP !== (r.wages === null)))
        issue(
          `breakdowns.${kind}: a remainder shows wages exactly when it has ${MIN_GROUP} or more people`,
        );
      if (b.other !== null && b.other.groups === 0)
        issue(`breakdowns.${kind}: other must count the values folded into it`);
      if (b.unknown !== null && b.unknown.groups !== 0)
        issue(`breakdowns.${kind}: unknown has no values to count`);
      if (!f.fields.payRates && b.rows.some((r) => r.medianSalary !== null))
        issue(`breakdowns.${kind}: fields.payRates is false, but a salary is recorded`);
      if (!f.fields.wages && [...b.rows, ...rests].some((r) => (r.wages ?? 0) !== 0))
        issue(`breakdowns.${kind}: fields.wages is false, but wages are recorded`);
    }
    for (const y of f.years) {
      const w = y.wages;
      if (Math.abs(w.regular + w.overtime + w.other - w.total) > 3)
        issue(`${y.year}: regular + overtime + other must equal total wages`);
      if (sumN(y.agencies, y.otherAgencies) !== y.headcount)
        issue(`${y.year}: agencies must add up to the headcount`);
    }
    // Sibling ids unique.
    const unique = (ids: string[], where: string) => {
      if (new Set(ids).size !== ids.length) issue(`${where}: ids must be unique`);
    };
    unique(
      f.latest.agencies.map((a) => a.id),
      "agencies",
    );
    unique(
      f.latest.jobs.map((j) => j.id),
      "jobs",
    );
    for (const a of f.latest.agencies) {
      unique(
        a.jobs.map((j) => j.id),
        `${a.name} jobs`,
      );
      unique(
        (a.divisions ?? []).map((d) => d.id),
        `${a.name} divisions`,
      );
    }
  });

export type PayrollFile = z.infer<typeof payrollFileSchema>;

export function validatePayrollFile(input: unknown, label = "payroll file"): PayrollFile {
  const result = payrollFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
