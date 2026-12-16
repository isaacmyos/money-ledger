// Shape of a place's agency crosswalk, data/agencies/<place id>.json: which names in its checkbook
// (data/checkbooks/), budget (data/budgets/), payroll (data/payroll/) and audit findings
// (data/findings/) are one agency, under one stable slug. Built by pipeline/agencies/ from those
// files and a hand-reviewed alias file per place (pipeline/agencies/aliases/<place id>.json); the
// method is docs/agencies-method.md.
//
// Every match is exact after the shared normalization (pipeline/agencies/normalize.ts) or listed
// in the alias file: `how` says which. Nothing is fuzzy-matched. A name found in one layer only is
// listed under `unmatched`, never dropped silently.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const AGENCIES_SCHEMA_VERSION = 1;

/** The layers a crosswalk joins; findings attach to agencies but don't make one. */
export const AGENCY_LAYERS = ["checkbook", "budget", "payroll"] as const;
export type AgencyLayer = (typeof AGENCY_LAYERS)[number];

/** An agency needs a name in this many of AGENCY_LAYERS to be listed (and to get a page). */
export const MIN_LAYERS = 2;

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const how = z.enum(["normalized", "alias"]);
const fiscalYear = z.number().int().min(1990).max(2100);

/** The checkbook rows (byAgency ids, across years) that are this agency. */
const checkbookRef = z.strictObject({
  ids: z.array(slug).min(1),
  names: z.array(z.string().min(1)).min(1),
  how,
});

/** The budget lines (BudgetLine.key, department tables of the latest cycle) that are this agency. */
const budgetRef = z.strictObject({
  keys: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/)).min(1),
  names: z.array(z.string().min(1)).min(1),
  how,
});

/** The payroll file's agency (latest.agencies id) that is this agency. */
const payrollRef = z.strictObject({
  ids: z.array(slug).min(1),
  names: z.array(z.string().min(1)).min(1),
  how,
});

/** A single-audit finding whose auditor's text names the agency, with the words that name it. */
const findingRef = z.strictObject({
  reportId: z.string().regex(/^\d{4}-\d{2}-[A-Z]+-\d{10}$/),
  referenceNumber: z.string().min(1),
  /** The phrase in the finding's text, as written, that equals one of the agency's names. */
  phrase: z.string().min(3),
  how,
});

const agency = z
  .strictObject({
    /** Stable: kept from the previous file while any of its layer names still match. */
    slug,
    /** The name pages show: the alias file's, or the clearest of the layers' own spellings. */
    name: z.string().min(1),
    checkbook: checkbookRef.nullable(),
    budget: budgetRef.nullable(),
    payroll: payrollRef.nullable(),
    findings: z.array(findingRef),
  })
  .superRefine((a, ctx) => {
    const n = AGENCY_LAYERS.filter((l) => a[l] !== null).length;
    if (n < MIN_LAYERS)
      ctx.addIssue({ code: "custom", message: `${a.slug}: in ${n} layer(s), needs ${MIN_LAYERS}` });
  });

/** A name the normalization can't place on its own: two names of one layer with the same key. */
const ambiguous = z.strictObject({
  layer: z.enum(AGENCY_LAYERS),
  key: z.string(),
  names: z.array(z.string().min(1)).min(2),
});

export const agencyCrosswalkSchema = z
  .strictObject({
    schemaVersion: z.literal(AGENCIES_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    name: z.string().min(1),
    kind: z.enum(["state", "city"]),
    /** What the place calls its agencies: "agency", "department"; the checkbook's own unit aside. */
    unit: z.strictObject({ one: z.string().min(1), many: z.string().min(1) }),
    /** What each layer was read from, or null where the place has no such file. */
    layers: z.strictObject({
      checkbook: z
        .strictObject({ firstYear: fiscalYear, lastYear: fiscalYear, names: z.number().int() })
        .nullable(),
      budget: z.strictObject({ cycle: z.string().min(1), names: z.number().int() }).nullable(),
      payroll: z.strictObject({ year: fiscalYear, names: z.number().int() }).nullable(),
      findings: z.strictObject({ reportIds: z.array(z.string()), findings: z.number().int() }),
    }),
    /** The hand-reviewed alias file, when the place has one. */
    aliasFile: z
      .string()
      .regex(/^pipeline\/agencies\/aliases\/(\d{2}|\d{7})\.json$/)
      .nullable(),
    agencies: z.array(agency),
    /** Names in one layer only (checkbook: its latest two years), for review. */
    unmatched: z.strictObject({
      checkbook: z.array(z.string()),
      budget: z.array(z.string()),
      payroll: z.array(z.string()),
    }),
    ambiguous: z.array(ambiguous),
    /** Findings whose text names no listed agency. */
    findingsUnattributed: z.number().int().nonnegative(),
    /** Why a layer the place has isn't joined (a checkbook of cost centers), for readers. */
    notes: z.array(z.string().min(20)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const seen = new Set<string>();
    for (const a of f.agencies) {
      if (seen.has(a.slug)) issue(`slug ${a.slug} twice`);
      seen.add(a.slug);
    }
    // One layer name belongs to one agency at most.
    for (const layer of AGENCY_LAYERS) {
      const owner = new Map<string, string>();
      for (const a of f.agencies) {
        const ref = a[layer];
        if (ref === null) continue;
        for (const id of "ids" in ref ? ref.ids : ref.keys) {
          if (owner.has(id)) issue(`${layer} ${id} is in ${owner.get(id)} and ${a.slug}`);
          owner.set(id, a.slug);
        }
      }
    }
  });

export type AgencyCrosswalk = z.infer<typeof agencyCrosswalkSchema>;
export type AgencyEntry = AgencyCrosswalk["agencies"][number];
export type AgencyFindingRef = z.infer<typeof findingRef>;

export function validateAgencyCrosswalk(
  input: unknown,
  label = "agency crosswalk",
): AgencyCrosswalk {
  const result = agencyCrosswalkSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}

/**
 * A place's alias file, pipeline/agencies/aliases/<place id>.json: the hand-reviewed matches the
 * normalization doesn't make. Each group names one agency's spelling in each layer, exactly as the
 * layer's file has it; `name` sets the display name. `exclude` lists names that aren't agencies
 * (a budget's "Tax Aids, Credits and Refunds") so the report stops listing them.
 */
export const aliasFileSchema = z.strictObject({
  placeId: z.string().regex(/^(\d{2}|\d{7})$/),
  /** When a person last read the report's unmatched names against this file. */
  reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  groups: z.array(
    z
      .strictObject({
        name: z.string().min(1).optional(),
        checkbook: z.array(z.string().min(1)).optional(),
        budget: z.array(z.string().min(1)).optional(),
        payroll: z.array(z.string().min(1)).optional(),
        /** Why these are one agency, when the names alone don't say it. */
        note: z.string().min(1).optional(),
      })
      .refine((g) => AGENCY_LAYERS.some((l) => (g[l]?.length ?? 0) > 0), "an empty group"),
  ),
  /**
   * Text set aside from every name of one layer before it is keyed, where the publisher prefixes
   * its own codes ("PPD Police"): a regular expression, and why.
   */
  strip: z
    .array(
      z.strictObject({
        layer: z.enum(AGENCY_LAYERS),
        pattern: z.string().min(1),
        reason: z.string().min(10),
      }),
    )
    .default([]),
  /** A layer the place has whose rows aren't agencies (a budget by program area), and why. */
  skip: z
    .array(z.strictObject({ layer: z.enum(AGENCY_LAYERS), reason: z.string().min(20) }))
    .default([]),
  exclude: z
    .array(
      z.strictObject({
        layer: z.enum(AGENCY_LAYERS),
        name: z.string().min(1),
        reason: z.string().min(10),
      }),
    )
    .default([]),
});
export type AliasFile = z.infer<typeof aliasFileSchema>;
