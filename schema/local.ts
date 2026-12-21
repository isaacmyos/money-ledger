// Shape of a state's local-government layer, data/local/<state fips>.json: every county, city,
// township, special district and school district Census lists in the state, with its revenue,
// spending, debt and employees by year, and the checks that tie the units back to Census's own
// state totals for local governments. The pipeline (pipeline/local/) writes only data that
// validates here; docs/agents/local-place.md says how a state is added.
//
// One basis for every state, so units compare across states:
// - Finances: Census's Individual Unit Files (Annual Survey of State and Local Government
//   Finances). Census of Governments years (ending in 2 and 7) list every government; the years
//   between list a sample (the largest governments, and every school district).
// - Schools: Census's Annual Survey of School System Finances (F-33), every district every year.
// - Employees: Census's Annual Survey of Public Employment & Payroll (ASPEP) unit files, March.
//
// Amounts in finance and school rows are in thousands of dollars, as Census publishes them; the
// pages multiply by 1,000. Categories are the site's own (schema/types.ts), mapped from Census
// item codes by the same table the city pages use (pipeline/cities/mapping.ts).
import { z } from "zod";
import { REVENUE_SOURCES, SPENDING_FUNCTIONS } from "./types.ts";
import { ValidationError } from "./validate.ts";
import { addAt, firstOf, itemAt } from "../shared/must.ts";

export const LOCAL_SCHEMA_VERSION = 1;

export const LOCAL_TYPES = [
  "county",
  "municipality",
  "township",
  "special_district",
  "school_district",
] as const;
export type LocalType = (typeof LOCAL_TYPES)[number];

/** Census's type digit (third character of a unit ID) for each type. */
export const CENSUS_TYPE_CODE: Readonly<Record<LocalType, string>> = {
  county: "1",
  municipality: "2",
  township: "3",
  special_district: "4",
  school_district: "5",
};

/**
 * Revenue sources and spending functions a local unit's row carries, in row order: the site's
 * categories inside Census general revenue and spending. Utility and insurance-trust revenue,
 * transit and utility spending are outside that basis, as on the city pages, so they have no
 * column.
 */
export const LOCAL_REVENUE_KEYS = REVENUE_SOURCES.filter(
  (k) => k !== "utility_revenue" && k !== "insurance_trust_revenue",
);
export const LOCAL_SPENDING_KEYS = SPENDING_FUNCTIONS.filter(
  (k) => k !== "transit" && k !== "utilities",
);

/** Positions in a finance row. */
export const F = {
  year: 0,
  /** Residents, as Census lists them for the government in that year's file; 0 when none. */
  population: 1,
  /** Share of the row's general revenue and spending dollars that Census estimated (flag I), 0-100. */
  estimated: 2,
  revenue: 3,
  spending: 4,
  debt: 5,
  /** Revenue from other local governments (Census D items). */
  fromLocal: 6,
  /** Spending paid to other local governments (Census M and Q items). */
  toLocal: 7,
  sources: 8,
} as const;
export const FINANCE_ROW_LENGTH =
  F.sources + LOCAL_REVENUE_KEYS.length + LOCAL_SPENDING_KEYS.length;
export const functionsAt = F.sources + LOCAL_REVENUE_KEYS.length;

/** Positions in an employee row (ASPEP, the pay period that includes March 12). */
export const E = { year: 0, fullTime: 1, partTime: 2, marchPayroll: 3 } as const;

/**
 * Positions in a school row (F-33). Amounts in thousands of dollars except enrollment and the
 * per-pupil figure, which are whole students and whole dollars.
 */
export const S = {
  year: 0,
  enrollment: 1,
  revenue: 2,
  federal: 3,
  state: 4,
  local: 5,
  spending: 6,
  current: 7,
  salaries: 8,
  benefits: 9,
  capital: 10,
  debt: 11,
  /** Census's current spending per pupil (PPCSTOT), whole dollars. */
  perPupil: 12,
} as const;
export const SCHOOL_ROW_LENGTH = 13;

/** Totals by type in a year: [units, revenue, spending, debt, fromLocal, toLocal]. */
export const T = { units: 0, revenue: 1, spending: 2, debt: 3, fromLocal: 4, toLocal: 5 } as const;

/**
 * Size budget for the layer in dist/, per state: files and bytes under /<st>/local/ (every deploy
 * stores a full copy of dist/, under the host's storage cap). The table holds every unit; pages go
 * only to the largest (LOCAL_PAGES in site/pages/local.ts). Aim for `targetBytes`; `bytes` is the
 * limit the tests enforce. Minnesota: 55 files, 1.4 MB; Texas, with 5,594 governments, 1.8 MB.
 */
export const LOCAL_BUDGET = { files: 60, bytes: 2_000_000, targetBytes: 1_500_000 } as const;

/**
 * How close the units must come to Census's published local totals in a complete year: a quarter
 * of a percent. Census revised a few items in the 2022 unit file (posted July 15, 2026) after it
 * made the state-by-level file; Minnesota's largest gap is its cities' special assessments (U20),
 * $12.6 million of $8.6 billion of revenue (0.16%). 2012 and 2017 match to the thousand dollars.
 */
export const RECONCILE_TOLERANCE = 0.0025;

const year = z.number().int().min(2000).max(2100);
const whole = z.number().int().nonnegative().refine(Number.isSafeInteger, "out of range");
const thousands = z.number().int().refine(Number.isSafeInteger, "out of range");
/** Reader text: dates in words, never ISO. */
const words = z
  .string()
  .min(1)
  .refine((s) => !/\d{4}-\d{2}-\d{2}/.test(s), { error: "write dates in words" });

const financeRow = z.array(thousands).length(FINANCE_ROW_LENGTH);
const employeeRow = z.array(whole).length(4);
const schoolRow = z.array(thousands).length(SCHOOL_ROW_LENGTH);

const unit = z.strictObject({
  /** Census's 12-digit ID (2017 on), or the 14-digit ID of a government last listed before 2017. */
  id: z.string().regex(/^(\d{12}|\d{14})$/),
  name: z.string().min(1),
  type: z.enum(LOCAL_TYPES),
  /** The county area Census files the government under. */
  county: z.string(),
  /** Month the government's fiscal year ends, as Census lists it; null when blank. */
  fyEnd: z.number().int().min(1).max(12).nullable(),
  /** A special district's function, from Census's 2024 list of governments. */
  function: z.string().min(1).optional(),
  /** The site's own page for this government (one of the site's cities). */
  placeId: z
    .string()
    .regex(/^\d{7}$/)
    .optional(),
  /** NCES district ID, for school districts. */
  ncesId: z
    .string()
    .regex(/^\d{7}$/)
    .optional(),
  /** Finance rows, oldest first. */
  f: z.array(financeRow),
  /** Employee rows, oldest first. */
  e: z.array(employeeRow),
  /** School rows, oldest first. */
  s: z.array(schoolRow),
});

const typeTotals = z.array(thousands).length(6);
const yearTotals = z.strictObject({
  year,
  /** A Census of Governments year: every government is listed. */
  complete: z.boolean(),
  byType: z.record(z.enum(LOCAL_TYPES), typeTotals),
  /** Census's published local-government total for the state (statetypepu level 3). */
  published: z.strictObject({ revenue: thousands, spending: thousands, debt: thousands }),
});

const check = z.strictObject({
  kind: z.enum(["type_total", "local_total", "coverage", "employees"]),
  year,
  /** The type checked, or "all". */
  what: z.string().min(1),
  ours: thousands,
  theirs: thousands,
  /** ours / theirs, to four places. */
  ratio: z.number(),
  ok: z.boolean(),
  note: words,
});

export const localFileSchema = z
  .strictObject({
    schemaVersion: z.literal(LOCAL_SCHEMA_VERSION),
    stateId: z.string().regex(/^\d{2}$/),
    state: z.string().regex(/^[A-Z]{2}$/),
    name: z.string().min(1),
    /** Finance survey years, ascending; `censusYears` are the complete ones. */
    financeYears: z.array(year).min(1),
    censusYears: z.array(year),
    schoolYears: z.array(year),
    employeeYears: z.array(year),
    revenueKeys: z.array(z.enum(REVENUE_SOURCES)),
    spendingKeys: z.array(z.enum(SPENDING_FUNCTIONS)),
    units: z.array(unit).min(1),
    totals: z.array(yearTotals),
    checks: z.array(check),
    sourceIds: z.array(z.string().min(1)).min(1),
    notes: z.array(words),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const asc = (xs: readonly number[]) => xs.every((y, i) => i === 0 || y > itemAt(xs, i - 1));
    for (const [k, xs] of [
      ["financeYears", f.financeYears],
      ["schoolYears", f.schoolYears],
      ["employeeYears", f.employeeYears],
    ] as const)
      if (!asc(xs)) issue(`${k} must be ascending and unique`);
    if (f.censusYears.some((y) => !f.financeYears.includes(y)))
      issue("censusYears must be finance years");
    if (f.revenueKeys.join() !== LOCAL_REVENUE_KEYS.join()) issue("revenueKeys out of order");
    if (f.spendingKeys.join() !== LOCAL_SPENDING_KEYS.join()) issue("spendingKeys out of order");
    const ids = new Set<string>();
    const fy = new Set(f.financeYears);
    const sy = new Set(f.schoolYears);
    const ey = new Set(f.employeeYears);
    for (const u of f.units) {
      if (ids.has(u.id)) issue(`unit ${u.id} twice`);
      ids.add(u.id);
      const rows: [string, readonly number[][], Set<number>][] = [
        ["finance", u.f, fy],
        ["employee", u.e, ey],
        ["school", u.s, sy],
      ];
      for (const [label, list, allowed] of rows) {
        if (!asc(list.map((r) => firstOf(r)))) issue(`${u.id}: ${label} rows out of order`);
        for (const r of list) if (!allowed.has(firstOf(r))) issue(`${u.id}: ${label} year ${r[0]}`);
      }
      if (u.s.length > 0 && u.type !== "school_district")
        issue(`${u.id}: school rows on a ${u.type}`);
      for (const r of u.f) {
        // Parts add up to the totals: sources to revenue, functions to spending.
        const src = r.slice(F.sources, functionsAt).reduce((a, b) => a + b, 0);
        const fn = r.slice(functionsAt).reduce((a, b) => a + b, 0);
        if (src !== r[F.revenue])
          issue(`${u.id} ${r[0]}: sources sum to ${src}, not ${r[F.revenue]}`);
        if (fn !== r[F.spending])
          issue(`${u.id} ${r[0]}: functions sum to ${fn}, not ${r[F.spending]}`);
        if (itemAt(r, F.estimated) < 0 || itemAt(r, F.estimated) > 100)
          issue(`${u.id} ${r[0]}: estimated share`);
        if (itemAt(r, F.population) < 0) issue(`${u.id} ${r[0]}: population`);
      }
    }
    // Totals are the units' own sums, year by year and type by type.
    for (const t of f.totals) {
      if (!fy.has(t.year)) issue(`totals for ${t.year}, not a finance year`);
      if (t.complete !== f.censusYears.includes(t.year)) issue(`${t.year}: complete flag`);
      for (const type of LOCAL_TYPES) {
        const want = [0, 0, 0, 0, 0, 0];
        for (const u of f.units) {
          if (u.type !== type) continue;
          const r = u.f.find((x) => x[0] === t.year);
          if (r === undefined) continue;
          addAt(want, T.units, 1);
          addAt(want, T.revenue, itemAt(r, F.revenue));
          addAt(want, T.spending, itemAt(r, F.spending));
          addAt(want, T.debt, itemAt(r, F.debt));
          addAt(want, T.fromLocal, itemAt(r, F.fromLocal));
          addAt(want, T.toLocal, itemAt(r, F.toLocal));
        }
        const got = t.byType[type] ?? [0, 0, 0, 0, 0, 0];
        if (got.join() !== want.join()) issue(`${t.year} ${type}: totals aren't the units' sums`);
      }
    }
    // A failed exact check never ships: the run stops instead (pipeline/local/reconcile.ts).
    for (const c of f.checks)
      if (!c.ok) issue(`check ${c.kind} ${c.what} ${c.year} failed: ${c.note}`);
    for (const y of f.censusYears)
      if (!f.checks.some((c) => c.kind === "local_total" && c.year === y))
        issue(`no local_total check for ${y}`);
  });

export type LocalFile = z.infer<typeof localFileSchema>;
export type LocalUnit = z.infer<typeof unit>;
export type LocalCheck = z.infer<typeof check>;
export type LocalYearTotals = z.infer<typeof yearTotals>;

export function validateLocalFile(input: unknown, label = "local file"): LocalFile {
  const result = localFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}

/** "Counties", "Cities and towns", …: reader words for each type. */
export const TYPE_WORDS: Readonly<Record<LocalType, { one: string; many: string }>> = {
  county: { one: "county", many: "counties" },
  municipality: { one: "city or town", many: "cities and towns" },
  township: { one: "township", many: "townships" },
  special_district: { one: "special district", many: "special districts" },
  school_district: { one: "school district", many: "school districts" },
};
