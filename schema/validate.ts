// Runtime validation mirroring schema/types.ts. Keep the two in step.
import { z } from "zod";
import {
  REVENUE_SOURCES,
  SCHEMA_VERSION,
  SERVICES,
  SPENDING_FUNCTIONS,
  type IndexEntry,
  type PlaceFile,
} from "./types.ts";

const amount = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("value"), amount: z.number().finite() }).strict(),
  z.object({ kind: z.literal("not_reported") }).strict(),
  z.object({ kind: z.literal("not_applicable") }).strict(),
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

const sourceRef = z.strictObject({
  sourceId: z.string().min(1),
  items: z.array(z.string()),
  note: z.string().optional(),
});

const financeRecord = z.strictObject({
  placeId: z.string().min(1),
  scope: z.enum(["federal", "state_government", "state_and_local", "city_government"]),
  fiscalYear: z.number().int(),
  basis: z.enum(["census_general", "acfr_government_wide", "treasury_mts"]),
  revenue: z.strictObject({ total: amount, bySource: keyedBy(REVENUE_SOURCES, amount) }),
  spending: z.strictObject({ total: amount, byFunction: keyedBy(SPENDING_FUNCTIONS, amount) }),
  debtOutstanding: amount,
  receipts: z.record(z.string(), sourceRef),
  notes: z.array(z.string()),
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
