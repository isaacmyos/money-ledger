// The transparency evidence files: data/transparency/<fips>.json, one per state and DC, each an
// array of 16 entries { criterion, value, url, checked, note, flags? }. This module holds their
// schema, the criteria list and the small helpers the normalizer, the scorer and the site share.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const CRITERION_COUNT = 16;

export type CategoryId = "money" | "budgets" | "audits" | "debt" | "open";

/**
 * The four plain-English categories shown as bars, plus "Open data" for criterion 12, which fits
 * none of them. It counts in the overall score like every other criterion.
 */
export const CATEGORIES: readonly {
  id: CategoryId;
  name: string;
  criteria: readonly number[];
  /** Shown as a bar in the ranked list. */
  bar: boolean;
}[] = [
  { id: "money", name: "Where the money goes", criteria: [1, 2, 3, 4, 5, 10], bar: true },
  { id: "budgets", name: "Budgets", criteria: [6, 7, 13, 16], bar: true },
  { id: "audits", name: "Audits", criteria: [8, 9, 11], bar: true },
  { id: "debt", name: "Debt and long-term costs", criteria: [14, 15], bar: true },
  { id: "open", name: "Open data", criteria: [12], bar: false },
];

/** How a criterion is recorded: yes/partial/no, yes/no only, or a measured number. */
export type CriterionKind = "graded" | "binary" | "days" | "years";

export interface Criterion {
  id: number;
  /** Plain words for the page: what a "yes" means. */
  name: string;
  kind: CriterionKind;
  category: CategoryId;
}

const RAW: readonly [number, string, CriterionKind][] = [
  [1, "Payment-level spending is searchable online", "graded"],
  [2, "Payment data can be downloaded in bulk", "graded"],
  [3, "How current the payment data is", "days"],
  [4, "Years of payment history online", "years"],
  [5, "Contracts are posted online", "graded"],
  [6, "Enacted budget is online in a searchable form", "graded"],
  [7, "Proposed budget is online while it is debated", "graded"],
  [8, "Days from year end to the audited annual financial report", "days"],
  [9, "Clean (unmodified) audit opinion on the annual financial report", "binary"],
  [10, "Public employee pay by job title", "graded"],
  [11, "Federal single audit filed on time", "binary"],
  [12, "General open data portal or open data law", "graded"],
  [13, "One website for budget documents", "binary"],
  [14, "Debt and debt-service tables", "binary"],
  [15, "Deferred infrastructure maintenance cost", "binary"],
  [16, "Tax expenditure report with cost estimates", "binary"],
];

export const CRITERIA: readonly Criterion[] = RAW.map(([id, name, kind]) => {
  const category = CATEGORIES.find((c) => c.criteria.includes(id));
  if (category === undefined) throw new Error(`Criterion ${id} has no category`);
  return { id, name, kind, category: category.id };
});

export function criterion(id: number): Criterion {
  const c = CRITERIA[id - 1];
  if (c === undefined) throw new RangeError(`No criterion ${id}`);
  return c;
}

export const FLAGS = ["updated-stamp"] as const;
export type Flag = (typeof FLAGS)[number];

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const word = z.enum(["yes", "partial", "no", "unknown"]);

export const evidenceSchema = z.strictObject({
  criterion: z.number().int().min(1).max(CRITERION_COUNT),
  value: z.union([word, z.number().int().nonnegative()]),
  url: z.string(),
  checked: z.string().regex(DATE),
  note: z.string().min(1),
  /** For a Volcker Alliance value: what our own later look at the state's pages found. */
  ownCheck: z.string().min(1).optional(),
  flags: z.array(z.enum(FLAGS)).min(1).optional(),
});

export type Evidence = z.infer<typeof evidenceSchema>;
export type Value = Evidence["value"];

/** Checks one entry's value against its criterion's kind, and that known values have a receipt. */
function entryProblems(e: Evidence): string[] {
  const kind = criterion(e.criterion).kind;
  const problems: string[] = [];
  const numeric = kind === "days" || kind === "years";
  if (numeric && typeof e.value !== "number" && e.value !== "unknown")
    problems.push(`criterion ${e.criterion} needs a number or "unknown", got "${e.value}"`);
  if (!numeric && typeof e.value === "number")
    problems.push(`criterion ${e.criterion} needs yes/no, got the number ${e.value}`);
  if (kind === "binary" && e.value === "partial")
    problems.push(`criterion ${e.criterion} is yes or no, never partial`);
  if (e.value !== "unknown" && !e.url.startsWith("https://") && !e.url.startsWith("http://"))
    problems.push(`criterion ${e.criterion} has a value but no evidence URL`);
  if (e.flags !== undefined && e.criterion !== 3)
    problems.push(`criterion ${e.criterion}: only criterion 3 carries flags`);
  return problems;
}

/** Validates one state's file: exactly one entry per criterion, in order. Throws on any problem. */
export function validateEvidenceFile(json: unknown, label: string): Evidence[] {
  const parsed = z.array(evidenceSchema).safeParse(json);
  if (!parsed.success) throw new Error(`${label}: ${z.prettifyError(parsed.error)}`);
  const entries = parsed.data;
  const problems = entries.flatMap(entryProblems);
  entries.forEach((e, i) => {
    if (e.criterion !== i + 1) problems.push(`entry ${i + 1} is criterion ${e.criterion}`);
  });
  if (entries.length !== CRITERION_COUNT)
    problems.push(`has ${entries.length} entries, expected ${CRITERION_COUNT}`);
  if (problems.length > 0) throw new Error(`${label}:\n  ${problems.join("\n  ")}`);
  return entries;
}

/** Evidence from the Volcker Alliance's FY2019 assessment: stale, so it counts at half weight. */
export const isVolcker = (e: Pick<Evidence, "url">): boolean =>
  /^https:\/\/www\.volckeralliance\.org\//.test(e.url);

/** Whole days from an ISO date to a later one. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const EVIDENCE_FILE = /^(\d{2})\.json$/;

/** Every <fips>.json in a folder, read and validated, keyed by FIPS code. */
export function readEvidenceDir(dir: string): Map<string, Evidence[]> {
  const out = new Map<string, Evidence[]>();
  for (const name of readdirSync(dir).sort()) {
    const fips = EVIDENCE_FILE.exec(name)?.[1];
    if (fips === undefined) continue;
    const json: unknown = JSON.parse(readFileSync(join(dir, name), "utf8"));
    out.set(fips, validateEvidenceFile(json, `data/transparency/${name}`));
  }
  return out;
}
