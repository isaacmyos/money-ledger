// Shape of a place's grant payments, data/checkbooks/grants/<place id>.json: the checkbook rows
// its run mapped to "Grants to organizations", by the source's own code, the paying agency and the
// payee, for every year the run assembled. Written by the checkbook run beside the payee ledger
// (pipeline/checkbooks/lib/grant-rows.ts) and read by the grants pipeline (pipeline/grants/), which
// keeps only the codes the source itself names as grants (docs/grants-method.md).
//
// Privacy is the payee ledger's: a payee is named only when the place's payee ledger
// (data/checkbooks/payees/<id>.json) lists it, which is only ever an organization confirmed by
// evidence. Every other payee, people among them, is one line per row: payee index -1.
import { z } from "zod";
import { ValidationError } from "./validate.ts";

export const CHECKBOOK_GRANTS_SCHEMA_VERSION = 1;

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const index = z.number().int().nonnegative();

const grantYear = z.strictObject({
  fiscalYear: z.number().int().min(1990).max(2100),
  /** "City fiscal year 2025 (July 2024 to June 2025)", as in the checkbook file. */
  label: z.string().min(1),
  complete: z.boolean(),
  /** The year's "Grants to organizations" amount in the checkbook file: the rows add up to it. */
  total: dollars,
  /** [code, the source's name for it, the id of the rule that mapped it]. */
  codes: z.array(z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)])),
  /** Readable agency names, as the checkbook file's agency rows give them. */
  agencies: z.array(z.string().min(1)),
  /** [code index, agency index, payee index or -1 when not named, dollars]. */
  rows: z.array(z.tuple([index, index, z.number().int().min(-1), dollars])),
});

export const checkbookGrantsSchema = z
  .strictObject({
    schemaVersion: z.literal(CHECKBOOK_GRANTS_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    state: z.string().regex(/^[A-Z]{2}$/),
    name: z.string().min(1),
    /** [name as the payee ledger shows it, "o" organization | "g" government]. */
    payees: z.array(z.tuple([z.string().min(1), z.enum(["o", "g"])])),
    years: z.array(grantYear).min(1),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (f.years.some((y, i) => i > 0 && y.fiscalYear <= f.years[i - 1]!.fiscalYear))
      issue("years must be ascending and unique");
    for (const y of f.years) {
      let sum = 0;
      for (const [c, a, p, amount] of y.rows) {
        if (c >= y.codes.length) issue(`FY${y.fiscalYear}: code ${c}`);
        if (a >= y.agencies.length) issue(`FY${y.fiscalYear}: agency ${a}`);
        if (p >= f.payees.length) issue(`FY${y.fiscalYear}: payee ${p}`);
        sum += amount;
      }
      if (sum !== y.total) issue(`FY${y.fiscalYear}: rows sum to ${sum}, not ${y.total}`);
    }
  });

export type CheckbookGrantsFile = z.infer<typeof checkbookGrantsSchema>;
export type CheckbookGrantsYear = z.infer<typeof grantYear>;

export function validateCheckbookGrants(
  input: unknown,
  label = "checkbook grants",
): CheckbookGrantsFile {
  const result = checkbookGrantsSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
