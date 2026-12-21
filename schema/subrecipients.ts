// Single audits of the organizations a state or city government passed federal money to, its
// "subrecipients": data/subrecipients/<placeId>.json. Built by pipeline/findings/subrecipients/
// from the Federal Audit Clearinghouse (public domain), which records, for each federal award in a
// single audit, the pass-through entity it came through. Only subrecipients that spent enough
// federal money to need a single audit are here, and only federal pass-through money.
// Method: docs/findings-method.md, "Subrecipients".
import { z } from "zod";
import { itemAt } from "../shared/must.ts";

const REPORT_ID = /^\d{4}-\d{2}-[A-Z]+-\d{10}$/;
const FAC_SUMMARY = /^https:\/\/app\.fac\.gov\/dissemination\/summary\/\d{4}-\d{2}-[A-Z]+-\d{10}$/;
const count = z.number().int().nonnegative();

/** Findings on awards the place passed through, counted once per finding. */
export const subFindingCounts = z.strictObject({
  findings: count,
  materialWeaknesses: count,
  significantDeficiencies: count,
  questionedCosts: count, // findings that report questioned costs
  repeatFindings: count,
});

/** A subrecipient with findings: always an organization (FAC auditees are entities). */
export const subrecipient = z.strictObject({
  name: z.string().min(1), // as the auditee filed it
  state: z.string().length(2).nullable(),
  entityType: z.enum(["local", "non-profit", "higher-ed", "tribal", "state", "unknown"]),
  reportId: z.string().regex(REPORT_ID),
  reportUrl: z.string().regex(FAC_SUMMARY),
  totalFederalExpended: count, // whole dollars of federal awards its single audit covered
  counts: subFindingCounts,
});

/** One pass-through name the place's offices filed under, with what came through it. */
export const passThroughName = z.strictObject({
  name: z.string().min(1), // the spelling filed most often
  key: z.string().min(1), // its normalized form
  how: z.enum(["normalized", "alias"]),
  subrecipients: count,
  withFindings: count,
  counts: subFindingCounts,
});

export const subrecipientYear = z.strictObject({
  auditYear: z.number().int().min(2016),
  subrecipients: count, // auditees (by UEI) whose single audit lists an award the place passed through
  withFindings: count, // of those, how many reported findings on such awards
  counts: subFindingCounts,
  /** Up to ten subrecipients with findings, by federal spending, largest first. */
  largest: z.array(subrecipient).max(10),
  /**
   * Subrecipients with findings kept out of `largest`: state governments (one audit covers all
   * their federal spending), auditees whose data FAC doesn't publish (some tribal governments), and
   * names that read like a person's.
   */
  notListed: count,
  /** The pass-through names, most subrecipients first (at most 40; `otherNames` counts the rest). */
  byPassThrough: z.array(passThroughName).max(40),
  otherNames: count,
});

export const subrecipientsFile = z.strictObject({
  schemaVersion: z.literal(1),
  placeId: z.string().regex(/^\d{2}(\d{5})?$/),
  placeKind: z.enum(["state", "city"]),
  name: z.string().min(1),
  state: z.string().length(2).nullable(), // the city's state; null for states and DC
  sourceIds: z.array(z.string().min(1)).min(1), // ids in data/sources/findings-subrecipients.json
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // the latest FAC read the counts come from
  years: z.array(subrecipientYear).min(1), // newest audit year first
});

export type SubFindingCounts = z.infer<typeof subFindingCounts>;
export type Subrecipient = z.infer<typeof subrecipient>;
export type PassThroughName = z.infer<typeof passThroughName>;
export type SubrecipientYear = z.infer<typeof subrecipientYear>;
export type SubrecipientsFile = z.infer<typeof subrecipientsFile>;

export function validateSubrecipientsFile(
  input: unknown,
  label = "subrecipients file",
): SubrecipientsFile {
  const result = subrecipientsFile.safeParse(input);
  if (!result.success) throw new Error(`${label}: ${z.prettifyError(result.error)}`);
  const f = result.data;
  for (const y of f.years) {
    const c = y.counts;
    const bad = (why: string): never => {
      throw new Error(`${label}: audit year ${y.auditYear}: ${why}`);
    };
    if (y.withFindings > y.subrecipients)
      bad("more subrecipients with findings than subrecipients");
    if ((c.findings === 0) !== (y.withFindings === 0))
      bad("findings and subrecipients with findings disagree");
    for (const k of [
      "materialWeaknesses",
      "significantDeficiencies",
      "questionedCosts",
      "repeatFindings",
    ] as const)
      if (c[k] > c.findings) bad(`${k} exceeds findings`);
    if (y.largest.length + y.notListed > y.withFindings) bad("more listed than have findings");
    for (const s of y.largest) {
      if (s.counts.findings === 0) bad(`${s.name} is listed with no findings`);
      if (!s.reportUrl.endsWith(s.reportId)) bad(`${s.name}: link and report differ`);
    }
    for (let i = 1; i < y.largest.length; i++)
      if (itemAt(y.largest, i).totalFederalExpended > itemAt(y.largest, i - 1).totalFederalExpended)
        bad("largest is not in order");
  }
  for (let i = 1; i < f.years.length; i++)
    if (itemAt(f.years, i).auditYear >= itemAt(f.years, i - 1).auditYear)
      bad2(label, "years are not newest first");
  return f;
}

function bad2(label: string, why: string): never {
  throw new Error(`${label}: ${why}`);
}
