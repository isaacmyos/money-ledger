// Shape of a state's checkbook file, data/checkbooks/<state fips>.json: payments from the state's
// open checkbook, summed by fiscal year into totals, agencies, spending categories ("what they
// bought"), payees and months. Zod schemas plus inferred types; the method is in
// docs/checkbooks-method.md and the per-state recipe in docs/checkbooks-adding-a-state.md.
//
// Privacy is part of the contract: payee rows can only be organizations, people are only ever
// counted in `payees.individuals`, and every file carries the redaction log of what was withheld.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const CHECKBOOK_SCHEMA_VERSION = 1;

/** Widest allowed `coverage.censusRatioBand` (max minus min): a wider band says nothing. */
export const CENSUS_BAND_MAX_WIDTH = 0.5;
/** Most years a place may list in `censusRatioBand.exceptions`, and the shortest accepted reason. */
export const CENSUS_EXCEPTIONS_MAX = 2;
export const CENSUS_EXCEPTION_MIN_REASON = 40;

/**
 * The shared "what they bought" categories, modeled on the Minnesota site's spending categories.
 * Every state maps its own object or expense codes onto these, and keeps its own category beside.
 */
export const CHECKBOOK_CATEGORIES = [
  "medical_care", // health care paid for people: Medicaid and other public health coverage
  "aid_to_schools", // aid to school districts and other K-12 schools
  "aid_to_local_governments", // aid to counties, cities, towns and special districts
  "pensions", // pension and retirement benefits paid to retirees
  "aid_to_individuals", // other aid paid to or for people: cash, food, rent, child care, scholarships
  "insurance_and_claims", // insurance premiums and claims: employee and retiree health plans, workers' compensation
  "contractors_and_it", // professional, technical and IT services, consultants, contractors
  "grants_to_organizations", // grants to nonprofits and other non-government organizations
  "construction", // roads, bridges, buildings and other capital construction and equipment
  "higher_education", // colleges and universities
  "debt_payments", // principal and interest on bonds, loans made and repaid
  "agency_operations", // running agencies: rent, utilities, supplies, travel, fees
  "transfers_within_government", // money moved between state agencies and funds (not a final purchase)
  "other", // codes that fit none of the above, or that the state left unclassified
] as const;
export type CheckbookCategory = (typeof CHECKBOOK_CATEGORIES)[number];

export const CHECKBOOK_CATEGORY_LABELS: Readonly<Record<CheckbookCategory, string>> = {
  medical_care: "People's medical care",
  aid_to_schools: "Aid to schools",
  aid_to_local_governments: "Aid to local governments",
  pensions: "Pensions",
  aid_to_individuals: "Aid to individuals",
  insurance_and_claims: "Insurance and medical claims",
  contractors_and_it: "Contractors and IT",
  grants_to_organizations: "Grants to organizations",
  construction: "Roads, bridges and buildings",
  higher_education: "Colleges and universities",
  debt_payments: "Debt payments and loans",
  agency_operations: "Running agencies",
  transfers_within_government: "Transfers between state accounts",
  other: "Other",
};

/** The only label under which payments to people appear. */
export const INDIVIDUALS_LABEL = "Payments to individuals (names not shown)";

/** Why a payee's name was withheld; the redaction log counts payees and dollars by reason. */
export const REDACTION_REASONS = [
  "state_flag_individual", // the state's own data marks the payee as a person (vendor type, flag)
  "state_redacted", // the state withheld the name ("Undisclosed", "Masked to protect Not Public Data")
  "person_like_name", // our detector reads the name as a person's (pipeline/checkbooks/lib/person.ts)
  "unverified_name_held", // ranked among the top payees but not confirmed to be an organization
] as const;
export type RedactionReason = (typeof REDACTION_REASONS)[number];

export const RECONCILIATION_CHECKS = [
  "category_sum", // categories add up to the year's total
  "agency_sum", // agencies add up to the year's total
  "payee_sum", // payee rows plus individuals, not itemized and other add up to the total
  "monthly_sum", // months add up to the total
  "source_total", // our total equals the source's own total for the year (independent query)
  "census_ratio", // checkbook total against Census general expenditure: state (or city) government; state and local for DC
  "state_ledger_ratio", // checkbook total against the state's own expense ledger or ACFR
  "published_crosscheck", // our figure against a published figure for the same year (e.g. the MN site)
] as const;
export type ReconciliationCheck = (typeof RECONCILIATION_CHECKS)[number];

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const fiscalYear = z.number().int().min(1990).max(2100);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** Where a figure came from: a source in data/sources/checkbooks/<id>.json and the exact query or
 *  file selection that reproduces it. */
const receipt = z.strictObject({
  sourceId: z.string().regex(/^[a-z0-9-]+$/),
  /** An https API query (e.g. a Socrata SoQL URL) or a precise file selector. */
  query: z.string().min(1),
  note: z.string().min(1).optional(),
});
export type CheckbookReceipt = z.infer<typeof receipt>;

const agencyRow = z.strictObject({
  /** Stable slug of the normalized name. */
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  /** The state's own spellings that were combined into this row. */
  originalNames: z.array(z.string().min(1)).min(1),
  amount: dollars,
  paymentCount: z.number().int().nonnegative().nullable(),
});

const stateCategory = z.strictObject({
  /** The state's own code (account, object or expense type code), or its label when it has none. */
  code: z.string().min(1),
  name: z.string().min(1),
  amount: dollars,
  /** Id of the mapping rule that put this code in the shared category (pipeline/checkbooks/<st>/). */
  rule: z.string().min(1),
});

const categoryRow = z.strictObject({
  category: z.enum(CHECKBOOK_CATEGORIES),
  amount: dollars,
  stateCategories: z.array(stateCategory),
});

const payeeRow = z.strictObject({
  rank: z.number().int().positive(),
  name: z.string().min(1),
  originalNames: z.array(z.string().min(1)).min(1),
  kind: z.enum(["organization", "government"]),
  amount: dollars,
});

const payees = z.strictObject({
  /** Organizations only, largest first. People never appear here. */
  rows: z.array(payeeRow),
  /** All payments to people, and to payees the state withheld: shown as INDIVIDUALS_LABEL. */
  individuals: z.strictObject({
    label: z.literal(INDIVIDUALS_LABEL),
    amount: dollars,
    payees: z.number().int().nonnegative().nullable(),
  }),
  /** Bulk lines the state records without a payee (e.g. "Payments from Agency Sub-systems"). */
  notItemized: z.strictObject({ amount: dollars, labels: z.array(z.string().min(1)) }),
  /** Every other payee, organizations below the listed rows and names not confirmed. */
  other: dollars,
  total: dollars,
});

/** A section the source does not publish for a year: never shown as zero. */
const notReported = z.strictObject({ kind: z.literal("not_reported"), note: z.string().min(1) });

const monthly = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("value"),
    months: z.array(
      z.strictObject({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), amount: dollars }),
    ),
  }),
  notReported,
]);

const yearReceipts = z.strictObject({
  total: receipt,
  byAgency: receipt,
  byCategory: receipt.optional(),
  payees: receipt.optional(),
  monthly: receipt.optional(),
});

/** Largest rounding gap allowed between a sum of rows and the total: none for exact data, and half
 *  the published rounding step per row for data the source only published rounded. */
export function roundingTolerance(precision: number, rows: number): number {
  return precision === 1 ? 0 : Math.ceil((precision / 2) * rows);
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const checkbookYear = z
  .strictObject({
    fiscalYear,
    /** "State fiscal year 2025 (July 2024 to June 2025)". */
    label: z.string().min(1),
    /** False for a year still in progress; such a year is never compared with complete years. */
    complete: z.boolean(),
    /** 1 when figures are exact to the dollar; otherwise the rounding step the source published. */
    precision: z.number().int().positive(),
    total: dollars,
    paymentCount: z.number().int().nonnegative().nullable(),
    byAgency: z.array(agencyRow).min(1),
    byCategory: z.union([z.array(categoryRow).length(CHECKBOOK_CATEGORIES.length), notReported]),
    payees: z.union([payees, notReported]),
    monthly,
    receipts: yearReceipts,
    notes: z.array(z.string().min(1)),
  })
  .superRefine((y, ctx) => {
    const check = (path: string, rows: number[], count: number) => {
      const gap = Math.abs(sum(rows) - y.total);
      if (gap > roundingTolerance(y.precision, count))
        ctx.addIssue({ code: "custom", message: `${path} sums to ${sum(rows)}, total ${y.total}` });
    };
    if (Array.isArray(y.byCategory)) {
      const seen = new Set(y.byCategory.map((c) => c.category));
      if (seen.size !== CHECKBOOK_CATEGORIES.length)
        ctx.addIssue({ code: "custom", message: "every category appears exactly once" });
      check(
        "byCategory",
        y.byCategory.map((c) => c.amount),
        y.byCategory.length,
      );
      for (const c of y.byCategory) {
        const inner = sum(c.stateCategories.map((s) => s.amount));
        if (c.stateCategories.length > 0 && inner !== c.amount)
          ctx.addIssue({
            code: "custom",
            message: `${c.category}: state categories sum to ${inner}`,
          });
      }
      if (!y.receipts.byCategory)
        ctx.addIssue({ code: "custom", message: "byCategory needs a receipt" });
    }
    check(
      "byAgency",
      y.byAgency.map((a) => a.amount),
      y.byAgency.length,
    );
    if ("rows" in y.payees) {
      const p = y.payees;
      const payeeSum = sum(p.rows.map((r) => r.amount)) + p.individuals.amount;
      if (payeeSum + p.notItemized.amount + p.other !== p.total || p.total !== y.total)
        ctx.addIssue({
          code: "custom",
          message: "payee rows, individuals, other and total disagree",
        });
      p.rows.forEach((r, i) => {
        if (r.rank !== i + 1) ctx.addIssue({ code: "custom", message: "payee ranks must be 1..n" });
      });
      if (!y.receipts.payees) ctx.addIssue({ code: "custom", message: "payees need a receipt" });
    }
    if (y.monthly.kind === "value") {
      check(
        "monthly",
        y.monthly.months.map((m) => m.amount),
        y.monthly.months.length,
      );
      if (!y.receipts.monthly) ctx.addIssue({ code: "custom", message: "monthly needs a receipt" });
    }
  });

const redactionYear = z.strictObject({
  fiscalYear,
  byReason: z.array(
    z.strictObject({
      reason: z.enum(REDACTION_REASONS),
      payees: z.number().int().nonnegative(),
      amount: dollars,
      /** How often each detector rule fired (person_like_name only). */
      rules: z.record(z.string(), z.number().int().positive()).optional(),
    }),
  ),
  /** sha256 of the sorted, normalized withheld names, one per line: lets an auditor with the raw
   *  files confirm the same set was withheld without the names being published here. */
  namesDigest: sha256,
});

const reconciliation = z.strictObject({
  check: z.enum(RECONCILIATION_CHECKS),
  fiscalYear,
  ours: dollars,
  theirs: dollars,
  /** ours / theirs, to 4 decimal places (ratio checks), or null for equality checks. */
  ratio: z.number().nullable(),
  /** "pass": within tolerance; "explained": a known gap with its reason; "fail": unexplained. */
  status: z.enum(["pass", "explained", "fail"]),
  note: z.string().min(1),
  sourceId: z.string().regex(/^[a-z0-9-]+$/),
});

const missingYear = z.strictObject({ fiscalYear, reason: z.string().min(1) });

export const checkbookFileSchema = z
  .strictObject({
    schemaVersion: z.literal(CHECKBOOK_SCHEMA_VERSION),
    /** A state's two-digit FIPS code, or a city's seven-digit Census place id. */
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    state: z.string().regex(/^[A-Z]{2}$/),
    name: z.string().min(1),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    /** What was read, in one sentence, e.g. the dataset ids or the cached files. */
    basis: z.string().min(1),
    /** Only where the source's agency field holds something other than agencies or departments
     *  (Kansas City's cost centers): what to call its rows, and why, in words for readers (at least
     *  40 characters). The pages use these words in place of "agency" or "department". */
    agencyUnit: z
      .strictObject({
        one: z.string().min(1),
        many: z.string().min(1),
        why: z.string().min(40),
      })
      .optional(),
    coverage: z.strictObject({
      firstYear: fiscalYear,
      lastYear: fiscalYear,
      latestCompleteYear: fiscalYear,
      missingYears: z.array(missingYear),
      /** Only for a place whose source publishes no total that covers the same lines: the reason
       *  (at least 40 characters). The file then has no source_total checks, and the place's test
       *  file must hold yearly totals summed by hand. Omit it when source_total checks exist. */
      sourceTotal: z
        .strictObject({ kind: z.literal("none"), reason: z.string().min(40) })
        .optional(),
      /** What the checkbook includes and what it leaves out, in plain English: shown on the site
       *  beside the figures. Neutral words; every item comes from the state's own documentation. */
      scope: z.strictObject({
        includes: z.array(z.string().min(1)).min(1),
        excludes: z.array(z.string().min(1)).min(1),
      }),
      /** The checkbook-to-Census ratio this file expects every year, and why. The shared test checks
       *  every census_ratio year against it and refuses a band wider than CENSUS_BAND_MAX_WIDTH. */
      censusRatioBand: z.strictObject({
        min: z.number().positive(),
        max: z.number().positive(),
        /** Why the checkbook sits in this band (what Census counts that it does not, and the
         *  reverse); the same reasoning as the notes of the file's census_ratio checks. */
        justification: z.string().min(1),
        /** Years allowed outside the band, each with the cause (at least 40 characters; the site
         *  shows it as a note). The shared test checks the ratio against the computed one. */
        exceptions: z
          .array(
            z.strictObject({
              fiscalYear,
              ratio: z.number().positive(),
              reason: z.string().min(CENSUS_EXCEPTION_MIN_REASON),
            }),
          )
          .max(CENSUS_EXCEPTIONS_MAX)
          .optional(),
      }),
    }),
    years: z.array(checkbookYear).min(1),
    redactionLog: z.strictObject({
      rules: z.array(z.string().min(1)).min(1),
      years: z.array(redactionYear),
    }),
    reconciliation: z.array(reconciliation),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const years = f.years.map((y) => y.fiscalYear);
    if (years.some((y, i) => i > 0 && y <= years[i - 1]!))
      ctx.addIssue({ code: "custom", message: "years must be ascending and unique" });
    const logged = new Set(f.redactionLog.years.map((y) => y.fiscalYear));
    for (const y of years)
      if (!logged.has(y))
        ctx.addIssue({ code: "custom", message: `redaction log lacks fiscal year ${y}` });
    if (f.coverage.censusRatioBand.min >= f.coverage.censusRatioBand.max)
      ctx.addIssue({ code: "custom", message: "censusRatioBand: min must be below max" });
    if (f.coverage.sourceTotal && f.reconciliation.some((r) => r.check === "source_total"))
      ctx.addIssue({
        code: "custom",
        message: "coverage.sourceTotal is none, but the file has source_total checks",
      });
    if (f.reconciliation.some((r) => r.status === "fail"))
      ctx.addIssue({ code: "custom", message: "a reconciliation check failed" });
  });

export type CheckbookFile = z.infer<typeof checkbookFileSchema>;
export type CheckbookYear = z.infer<typeof checkbookYear>;
export type CheckbookPayees = z.infer<typeof payees>;
export type CheckbookReconciliation = z.infer<typeof reconciliation>;
export type CheckbookRedactionYear = z.infer<typeof redactionYear>;

export function validateCheckbookFile(input: unknown, label = "checkbook file"): CheckbookFile {
  const result = checkbookFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
