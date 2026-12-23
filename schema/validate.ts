// Runtime validation mirroring schema/types.ts. Keep the two in step.
import { z } from "zod";
import {
  FEDERAL_FUNCTIONS,
  REVENUE_SOURCES,
  SCHEMA_VERSION,
  SERVICES,
  SPENDING_FUNCTIONS,
  type IndexEntry,
  type PlaceFile,
  type Source,
  type StampedSource,
} from "./types.ts";

const amount = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("value"), amount: z.number() }).strict(),
  z.object({ kind: z.literal("not_reported") }).strict(),
  z.object({ kind: z.literal("not_applicable") }).strict(),
  z.object({ kind: z.literal("outside_basis") }).strict(),
]);

// Every key is required: a missing key is a missing record, never a zero.
const keyedBy = <const K extends readonly [string, ...string[]], V extends z.ZodType>(
  keys: K,
  value: V,
) => z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K[number], V>);

const placeKind = z.enum(["federal", "state", "city"]);

const place = z.strictObject({
  id: z.string().min(1),
  kind: placeKind,
  name: z.string().min(1),
  stateId: z.string().min(1).nullable(),
  slug: z.string().regex(/^[a-z0-9]+(\/[a-z0-9-]+)*$/, "slug must be lowercase path segments"),
  population: z.record(z.string().regex(/^\d{4}$/), z.number().nonnegative()),
  fiscalYear: z.strictObject({
    startMonth: z.number().int().min(1).max(12),
    endMonth: z.number().int().min(1).max(12),
  }),
});

const sourceRef = z
  .strictObject({
    sourceId: z.string().min(1),
    items: z.array(z.string()),
    mapping: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .optional(),
    note: z.string().optional(),
  })
  .refine((r) => r.items.length > 0 || r.mapping !== undefined, {
    error: "a receipt needs items or a mapping",
  });

const financeRecord = z.strictObject({
  placeId: z.string().min(1),
  scope: z.enum(["federal", "state_government", "state_and_local", "city_government"]),
  fiscalYear: z.number().int(),
  basis: z.enum(["census_general", "acfr_government_wide", "treasury_mts"]),
  revenue: z.strictObject({ total: amount, bySource: keyedBy(REVENUE_SOURCES, amount) }),
  spending: z.strictObject({
    total: amount,
    byFunction: keyedBy(SPENDING_FUNCTIONS, amount),
    byFederalFunction: keyedBy(FEDERAL_FUNCTIONS, amount).optional(),
  }),
  debtOutstanding: amount,
  debtKind: z.enum(["held_by_public", "gross_outstanding"]).optional(),
  receipts: z.record(z.string(), sourceRef),
  notes: z.array(z.string()),
  imputedShare: z
    .strictObject({
      imputedItems: z.number().int().nonnegative(),
      totalItems: z.number().int().positive(),
      itemShare: z.number().min(0).max(1),
      dollarShare: z.number().min(0).max(1),
      mostlyEstimated: z.boolean(),
    })
    .refine((e) => e.imputedItems <= e.totalItems, { error: "more imputed items than items" })
    .refine((e) => e.mostlyEstimated === (e.itemShare >= 0.5 || e.dollarShare >= 0.5), {
      error: "mostlyEstimated must follow the shares",
    })
    .optional(),
  understates: z
    .array(
      z.strictObject({
        field: z
          .string()
          .regex(/^(?:(revenue|spending)\.(total|bySource\.\w+|byFunction\.\w+)|debtOutstanding)$/),
        note: z.string().min(1),
      }),
    )
    .min(1)
    .optional(),
  estimated: z.array(z.literal("debtOutstanding")).min(1).optional(),
});

const serviceStatus = z.enum(["direct", "separate_body", "not_provided", "unknown"]);

const responsibilities = z.strictObject({
  placeId: z.string().min(1),
  services: keyedBy(SERVICES, serviceStatus),
  receipts: keyedBy(SERVICES, sourceRef.nullable()),
});

const placeFile = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  place,
  records: z.array(financeRecord),
  responsibilities: responsibilities.nullable(),
});

const indexEntry = z.strictObject({
  id: z.string().min(1),
  kind: placeKind,
  name: z.string().min(1),
  slug: z.string().min(1),
  latestYear: z.number().int().nullable(),
  spendingPerResident: z.number().nullable(),
});

const indexFile = z.array(indexEntry);

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** ISO date, or year and month, or year: as precise as the source says, never more. */
const sourceDate = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/);
const sourceUpdated = z.discriminatedUnion("basis", [
  z.strictObject({
    date: sourceDate,
    basis: z.enum(["portal-metadata", "http-last-modified", "document-date", "release"]),
    detail: z.string().min(1).exactOptional(),
    checked: isoDay.exactOptional(),
  }),
  z.strictObject({
    date: z.null(),
    basis: z.literal("not-stated"),
    detail: z.string().min(1),
    checked: isoDay.exactOptional(),
  }),
]);

const sourceObject = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  dataset: z.string().min(1),
  url: z.url().startsWith("https://"),
  coversYear: z.number().int(),
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .nullable(),
  terms: z.string().min(1),
  page: z.url().startsWith("https://").nullable(),
  pageWhy: z.string().min(1).exactOptional(),
  sourceUpdated: sourceUpdated,
});
const source = sourceObject.refine((s) => (s.page === null) === (s.pageWhy !== undefined), {
  error: "a receipt without a page says why (pageWhy), and only then",
  path: ["pageWhy"],
});
const sourcesFile = z.array(source);
/** A receipt as a pipeline assembles it, or as written before pages and dates were required. */
const sourceDraftsFile = z.array(
  sourceObject.extend({
    page: sourceObject.shape.page.exactOptional(),
    sourceUpdated: sourceUpdated.exactOptional(),
  }),
);

export class ValidationError extends Error {
  constructor(what: string, issues: z.ZodError) {
    const lines = issues.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`);
    super(`${what} is invalid:\n${lines.join("\n")}`);
    this.name = "ValidationError";
  }
}

export function validatePlaceFile(input: unknown, label = "place file"): PlaceFile {
  const result = placeFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data as PlaceFile;
}

export function validateIndex(input: unknown, label = "index"): IndexEntry[] {
  const result = indexFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}

/**
 * Receipts whose page and publisher's date may still be missing: what stamping and the dates check
 * (pipeline/lib/receipt-stamp.ts, pipeline/refresh/dates.ts) read before filling them in.
 */
export function validateSourceDrafts(input: unknown, label = "sources"): Source[] {
  const result = sourceDraftsFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}

export function validateSources(input: unknown, label = "sources"): StampedSource[] {
  const result = sourcesFile.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  const seen = new Set<string>();
  for (const s of result.data) {
    if (seen.has(s.id)) throw new Error(`${label}: duplicate source id ${s.id}`);
    seen.add(s.id);
  }
  return result.data;
}
