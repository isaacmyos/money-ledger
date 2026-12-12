// "What auditors found": the federal single audit findings for each state, DC and city
// (data/findings/<placeId>.json) and the national roll-up (data/findings/summary.json).
// Built by pipeline/findings/ from the Federal Audit Clearinghouse (public domain).
import { z } from "zod";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = z.string().regex(DATE);
const FAC_REPORT =
  /^https:\/\/app\.fac\.gov\/dissemination\/(summary|report\/pdf)\/\d{4}-\d{2}-[A-Z]+-\d{10}$/;

/** The finding types FAC records, one flag each; a finding can carry several. */
export const findingTypes = z.strictObject({
  materialWeakness: z.boolean(),
  significantDeficiency: z.boolean(),
  questionedCosts: z.boolean(),
  repeatFinding: z.boolean(),
  modifiedOpinion: z.boolean(),
  otherMatters: z.boolean(),
  otherFindings: z.boolean(),
});

const program = z.strictObject({
  aln: z.string().regex(/^\d{2}\.[\w.-]+$/), // Assistance Listing number, e.g. "93.778"
  name: z.string().min(1), // one title per Assistance Listing (pipeline/findings/labels.ts)
  agency: z.string().min(1),
  filedName: z.string().min(1).optional(), // the name the auditee filed, when it differs
});

export const finding = z
  .strictObject({
    referenceNumber: z.string().min(1), // as the auditor numbered it, e.g. "2025-001"
    program: z.string().min(1), // the group it is filed under: its one cluster, else its first program
    agency: z.string().min(1), // that program's federal awarding agency
    programs: z.array(program).min(1).max(10), // up to ten, by Assistance Listing number
    programCount: z.number().int().positive(),
    complianceRequirements: z.array(z.string().min(1)), // e.g. "Eligibility", "Reporting"
    types: findingTypes,
    priorReferenceNumbers: z.array(z.string()), // the earlier findings a repeat finding repeats
    // Cut from the auditor's own condition statement, at most 35 words, ending in "…" when shortened.
    // null when the statement could not be summarized reliably (summaryBy "none").
    summary: z.string().min(20).max(400).nullable(),
    summaryBy: z.enum(["excerpt", "none"]),
    excerpt: z.string().min(1).max(301), // 300 characters of the finding text from the condition heading, private people and firms redacted
  })
  .refine((f) => (f.summaryBy === "excerpt") === (f.summary !== null), {
    message: 'summaryBy "excerpt" needs a summary, and "none" needs summary null',
    path: ["summaryBy"],
  });

export const auditCounts = z.strictObject({
  findings: z.number().int().nonnegative(),
  materialWeaknesses: z.number().int().nonnegative(),
  significantDeficiencies: z.number().int().nonnegative(),
  repeatFindings: z.number().int().nonnegative(),
  questionedCosts: z.boolean(), // whether any finding reports questioned costs
  findingsWithQuestionedCosts: z.number().int().nonnegative(),
  modifiedOpinions: z.number().int().nonnegative(), // findings that led to a modified opinion on a program
});

export const audit = z.strictObject({
  reportId: z.string().regex(/^\d{4}-\d{2}-[A-Z]+-\d{10}$/),
  auditee: z.string().min(1),
  auditYear: z.number().int().min(2016),
  fiscalYearStart: date,
  fiscalYearEnd: date,
  auditorSigned: date.nullable(), // the date the auditor certified the submission
  accepted: date, // the date FAC accepted the report
  reportUrl: z.string().regex(FAC_REPORT), // FAC summary page, viewable in a browser
  pdfUrl: z.string().regex(FAC_REPORT), // the full audit report as filed
  totalFederalExpended: z.number().int().nonnegative(), // whole dollars of federal awards the audit covered
  counts: auditCounts,
  findings: z.array(finding),
});

export const placeFindings = z.strictObject({
  schemaVersion: z.literal(1),
  placeId: z.string().regex(/^\d{2}(\d{5})?$/),
  placeKind: z.enum(["state", "city"]),
  name: z.string().min(1),
  state: z.string().length(2).nullable(), // two-letter code for cities; null for states and DC
  sourceIds: z.array(z.string().min(1)).min(1), // ids in data/sources/findings.json
  note: z.string().nullable(), // why a place has no audit here, when it has none
  audits: z.array(audit).max(2), // newest audit year first
});

const summaryAudit = z.strictObject({
  reportId: z.string(),
  auditYear: z.number().int(),
  fiscalYearEnd: date,
  reportUrl: z.string().regex(FAC_REPORT),
  totalFederalExpended: z.number().int().nonnegative(),
  counts: auditCounts,
});

export const findingsSummary = z.strictObject({
  schemaVersion: z.literal(1),
  note: z.string(),
  sourceIds: z.array(z.string().min(1)).min(1),
  totals: z.strictObject({
    places: z.number().int(),
    placesWithAudits: z.number().int(),
    audits: z.number().int(),
    latestAudits: auditCounts.extend({ totalFederalExpended: z.number().int() }),
  }),
  places: z.array(
    z.strictObject({
      placeId: z.string(),
      placeKind: z.enum(["state", "city"]),
      name: z.string(),
      state: z.string().length(2).nullable(),
      latest: summaryAudit.nullable(),
      previous: summaryAudit.nullable(),
    }),
  ),
});

export type FindingTypes = z.infer<typeof findingTypes>;
export type Finding = z.infer<typeof finding>;
export type AuditCounts = z.infer<typeof auditCounts>;
export type Audit = z.infer<typeof audit>;
export type PlaceFindings = z.infer<typeof placeFindings>;
export type FindingsSummary = z.infer<typeof findingsSummary>;

export function validatePlaceFindings(input: unknown, label = "findings file"): PlaceFindings {
  const result = placeFindings.safeParse(input);
  if (!result.success) throw new Error(`${label}: ${z.prettifyError(result.error)}`);
  const p = result.data;
  for (const a of p.audits) {
    if (a.counts.findings !== a.findings.length) throw new Error(`${label}: ${a.reportId} count`);
    const n = (f: (x: Finding) => boolean): number => a.findings.filter(f).length;
    const c = a.counts;
    if (
      c.materialWeaknesses !== n((x) => x.types.materialWeakness) ||
      c.significantDeficiencies !== n((x) => x.types.significantDeficiency) ||
      c.repeatFindings !== n((x) => x.types.repeatFinding) ||
      c.findingsWithQuestionedCosts !== n((x) => x.types.questionedCosts) ||
      c.questionedCosts !== c.findingsWithQuestionedCosts > 0 ||
      c.modifiedOpinions !== n((x) => x.types.modifiedOpinion)
    )
      throw new Error(`${label}: ${a.reportId} counts do not match its findings`);
  }
  return p;
}

export function validateFindingsSummary(
  input: unknown,
  label = "findings summary",
): FindingsSummary {
  const result = findingsSummary.safeParse(input);
  if (!result.success) throw new Error(`${label}: ${z.prettifyError(result.error)}`);
  return result.data;
}
