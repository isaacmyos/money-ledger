// Shape of a place's grants file, data/grants/<place id>.json: grants to organizations, from up to
// three feeders that each cover something different, so they are shown side by side and never
// added together (docs/grants-method.md):
//
// 1. checkbook: the place's own payments under the source's own grant codes (the account, object
//    or expense type its checkbook publishes), by year, with the largest recipient organizations
//    and the paying agencies. Only codes the source itself names as grants or aid count.
// 2. subawards: federal grant money the state or city government passed on, as prime recipients
//    report it to USAspending (FFATA subaward reports): by year, with the largest subrecipients.
//    Incomplete by design (reporting thresholds, prime self-reporting), and federal money only;
//    the same dollars can also be checkbook payments.
// 3. portals: a state's or city's own grant-award dataset, where one is published as a file the
//    rules let us read.
//
// Privacy: only organizations are named. Checkbook recipients are named only when the payee ledger
// lists them; subrecipients only when the name reads as an organization (the checkbook detector);
// everything else is one line, "not named".
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const GRANTS_SCHEMA_VERSION = 1;

/** Recipients listed by name per year and feeder. */
export const GRANT_RECIPIENT_ROWS = 25;
/** Agencies listed by name per year. */
export const GRANT_AGENCY_ROWS = 15;
/** Codes left out that are listed by name, the largest first. */
export const EXCLUDED_CODE_ROWS = 10;

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const year = z.number().int().min(1990).max(2100);
const sourceIds = z.array(z.string().min(1)).min(1);

const recipient = z.strictObject({
  name: z.string().min(1),
  amount: dollars,
  /** "o" organization, "g" government, as the source or the payee ledger records it. */
  kind: z.enum(["o", "g"]),
});

/** The largest recipients by name, then everyone else in two lines. */
const recipients = z.strictObject({
  rows: z.array(recipient).max(GRANT_RECIPIENT_ROWS),
  /** Organizations listed by the source but not among the rows. */
  otherNamed: dollars,
  /** Payees not named: people, names not confirmed as organizations, and payees the source
   *  records without a name. */
  notNamed: dollars,
});

const agencies = z.strictObject({
  rows: z
    .array(z.strictObject({ name: z.string().min(1), amount: dollars }))
    .max(GRANT_AGENCY_ROWS),
  other: dollars,
});

const checkbookCode = z.strictObject({
  code: z.string().min(1),
  /** The source's own name for the code. */
  name: z.string().min(1),
  /** Counted here: the source's own name says grant, aid or subsidy to others. */
  included: z.boolean(),
  /** Why a code the checkbook counts as grants to organizations is left out here. */
  reason: z.string().min(1).optional(),
});

const checkbookYear = z.strictObject({
  fiscalYear: year,
  label: z.string().min(1),
  complete: z.boolean(),
  /** The included codes. */
  total: dollars,
  /** The checkbook's whole "Grants to organizations" category (all its codes). */
  categoryTotal: dollars,
  /** Every payment in the checkbook that year. */
  checkbookTotal: dollars,
  /** Null when the source's rows for these codes carry no payees we could read. */
  recipients: recipients.nullable(),
  byAgency: agencies.nullable(),
});

const checkbookBuilt = z.strictObject({
  status: z.literal("built"),
  /** The source's field, in words: "Account (GL Account Number and Description)". */
  field: z.string().min(1),
  /** Every included code, then the largest codes left out (EXCLUDED_CODE_ROWS). */
  codes: z.array(checkbookCode).min(1),
  /** Codes left out beyond those listed. */
  otherExcludedCodes: z.number().int().nonnegative(),
  years: z.array(checkbookYear).min(1),
  sourceIds,
  notes: z.array(z.string().min(1)),
});

const checkbookNone = z.strictObject({
  status: z.literal("no_field"),
  /** Why the checkbook can't separate grants to organizations by its own codes. */
  reason: z.string().min(20),
  sourceIds,
});

const subawardYear = z.strictObject({
  /** Federal fiscal year of the subaward date. */
  fiscalYear: year,
  label: z.string().min(1),
  /** False for the latest year, which primes are still reporting. */
  settled: z.boolean(),
  total: dollars,
  /** Subaward reports counted, where the count was read. */
  count: z.number().int().nonnegative().nullable(),
  recipients,
});

const subawards = z.strictObject({
  /** Whose subawards: the state government's agencies, or the city government. */
  prime: z.enum(["state_government", "city_government"]),
  /** How the prime was identified and the subawards selected, in words. */
  method: z.string().min(40),
  years: z.array(subawardYear).min(1),
  sourceIds,
  notes: z.array(z.string().min(1)),
});

const portalYear = z.strictObject({
  /** The portal's own year label: "State fiscal year 2025-26". */
  label: z.string().min(1),
  sortKey: year,
  total: dollars,
  count: z.number().int().nonnegative(),
  recipients,
});

const portal = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  publisher: z.string().min(1),
  url: z.string().url(),
  /** What the dataset covers and leaves out, in words. */
  coverage: z.string().min(40),
  years: z.array(portalYear).min(1),
  sourceIds,
  notes: z.array(z.string().min(1)),
});

export const grantsFileSchema = z
  .strictObject({
    schemaVersion: z.literal(GRANTS_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    name: z.string().min(1),
    kind: z.enum(["state", "city"]),
    /** Null when the place has no checkbook on the site. */
    checkbook: z.discriminatedUnion("status", [checkbookBuilt, checkbookNone]).nullable(),
    /** Null when the prime could not be identified (a city with no government UEI). */
    subawards: subawards.nullable(),
    portals: z.array(portal),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const sum = (xs: readonly { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
    const ascending = (ys: readonly number[], what: string) => {
      if (ys.some((y, i) => i > 0 && y <= ys[i - 1]!)) issue(`${what}: years must ascend`);
    };
    if (f.checkbook?.status === "built") {
      const c = f.checkbook;
      ascending(
        c.years.map((y) => y.fiscalYear),
        "checkbook",
      );
      for (const y of c.years) {
        if (y.recipients !== null) {
          const all = sum(y.recipients.rows) + y.recipients.otherNamed + y.recipients.notNamed;
          if (all !== y.total)
            issue(`checkbook FY${y.fiscalYear}: recipients sum to ${all}, not ${y.total}`);
        }
        if (y.byAgency !== null) {
          const all = sum(y.byAgency.rows) + y.byAgency.other;
          if (all !== y.total)
            issue(`checkbook FY${y.fiscalYear}: agencies sum to ${all}, not ${y.total}`);
        }
        if (Math.abs(y.total) > Math.abs(y.categoryTotal) + Math.abs(y.checkbookTotal))
          issue(`checkbook FY${y.fiscalYear}: total beyond the checkbook's`);
      }
      if (!c.codes.some((x) => x.included)) issue("checkbook: no code included");
      for (const x of c.codes)
        if (!x.included && x.reason === undefined)
          issue(`checkbook: ${x.code} left out without a reason`);
    }
    if (f.subawards !== null) {
      ascending(
        f.subawards.years.map((y) => y.fiscalYear),
        "subawards",
      );
      for (const y of f.subawards.years) {
        const r = y.recipients;
        const all = sum(r.rows) + r.otherNamed + r.notNamed;
        if (all !== y.total)
          issue(`subawards FY${y.fiscalYear}: recipients sum to ${all}, not ${y.total}`);
      }
    }
    for (const p of f.portals) {
      ascending(
        p.years.map((y) => y.sortKey),
        p.id,
      );
      for (const y of p.years) {
        const all = sum(y.recipients.rows) + y.recipients.otherNamed + y.recipients.notNamed;
        if (all !== y.total) issue(`${p.id} ${y.label}: recipients sum to ${all}, not ${y.total}`);
      }
    }
  });

export type GrantsFile = z.infer<typeof grantsFileSchema>;
export type GrantRecipients = z.infer<typeof recipients>;
export type CheckbookGrants = z.infer<typeof checkbookBuilt>;
export type CheckbookGrantYear = z.infer<typeof checkbookYear>;
export type SubawardFeeder = z.infer<typeof subawards>;
export type SubawardYear = z.infer<typeof subawardYear>;
export type GrantPortal = z.infer<typeof portal>;

export function validateGrantsFile(input: unknown, label = "grants file"): GrantsFile {
  const result = grantsFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
