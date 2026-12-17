// The Federal Audit Clearinghouse file that fac.ts writes (data/transparency/fac-single-audit.json):
// its schema, and the one reading of it every consumer shares. An audit counts as on time only when
// the latest filed audit met its deadline and the next one isn't already overdue and unfiled.
import { z } from "zod";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const entrySchema = z.object({
  placeKind: z.enum(["state", "city"]),
  fips: z.string().optional(),
  cityName: z.string().optional(),
  state: z.string().optional(),
  auditeeName: z.string(),
  /** The auditee's Unique Entity ID, which flows/recipients.ts matches award recipients by. */
  uei: z.string().min(1),
  auditYear: z.number().int(),
  latest: z.boolean(),
  fyEnd: z.string().regex(DATE),
  accepted: z.string().regex(DATE),
  days: z.number().int().nonnegative(),
  deadline: z.string().regex(DATE),
  onTime: z.boolean(),
  url: z.string().startsWith("https://"),
  nextAuditOverdueNotFiled: z.boolean(),
  /** FAC serves only this later version of the audit, so its first filing date isn't known. */
  resubmissionVersion: z.number().int().min(2).optional(),
});

export const facFileSchema = z.object({
  note: z.string(),
  source: z.string(),
  retrieved: z.string().regex(DATE),
  entries: z.array(entrySchema),
  unresolved: z.array(z.string()),
});

export type FacFile = z.infer<typeof facFileSchema>;
export type FacEntry = z.infer<typeof entrySchema>;

export function validateFacFile(json: unknown, label: string): FacFile {
  const parsed = facFileSchema.safeParse(json);
  if (!parsed.success) throw new Error(`${label}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** The latest filed audit of a state's primary government, by FIPS code. */
export const latestStateAudit = (fac: FacFile, fips: string): FacEntry | undefined =>
  fac.entries.find((e) => e.placeKind === "state" && e.latest && e.fips === fips);

/** On time means the latest audit met its deadline and no later audit is overdue. */
export const auditOnTime = (e: FacEntry): boolean => e.onTime && !e.nextAuditOverdueNotFiled;

/** FAC names New York City "New York"; our place files say "New York City". */
const CITY_ALIASES: Readonly<Record<string, string>> = { "New York City": "New York" };

/** The latest filed audit for a city, by its name and two-letter state code. */
export function latestCityAudit(
  fac: FacFile,
  name: string,
  stateCode: string,
): FacEntry | undefined {
  const facName = CITY_ALIASES[name] ?? name;
  return fac.entries.find(
    (e) =>
      e.placeKind === "city" &&
      e.latest &&
      e.cityName === facName &&
      e.state === stateCode.toUpperCase(),
  );
}
