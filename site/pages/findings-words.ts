// Plain words for what auditors found: an audit's period, the one-sentence summary, the labels on
// each finding and how findings group by program. Pure functions, so the wording is tested once
// and every findings page says the same thing the same way. Findings are the auditor's statements,
// so the words report what the audit says and never judge it.
import type { Audit, AuditCounts, Finding, PlaceFindings } from "../../schema/findings.ts";
import { NBSP, MONTHS } from "../ui/format.ts";

/** The finding types a reader can filter by, in the order they are listed. */
export const FILTERS = [
  {
    id: "material-weakness",
    cls: "mw",
    has: (f: Finding) => f.types.materialWeakness,
    count: (c: AuditCounts) => c.materialWeaknesses,
    one: "material weakness",
    many: "material weaknesses",
  },
  {
    id: "significant-deficiency",
    cls: "sd",
    has: (f: Finding) => f.types.significantDeficiency,
    count: (c: AuditCounts) => c.significantDeficiencies,
    one: "significant deficiency",
    many: "significant deficiencies",
  },
  {
    id: "repeat",
    cls: "rp",
    has: (f: Finding) => f.types.repeatFinding,
    count: (c: AuditCounts) => c.repeatFindings,
    one: "repeat finding",
    many: "repeat findings",
  },
  {
    id: "questioned-costs",
    cls: "qc",
    has: (f: Finding) => f.types.questionedCosts,
    count: (c: AuditCounts) => c.findingsWithQuestionedCosts,
    one: "finding with questioned costs",
    many: "findings with questioned costs",
  },
] as const;

export type Filter = (typeof FILTERS)[number];

/** "1 finding", "12 findings". */
export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

function parts(iso: string): { year: number; month: number } {
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
}

/** Whole months an audit covers: 12 for one fiscal year, 24 for Montana's two-year audits. */
export function auditMonths(a: Pick<Audit, "fiscalYearStart" | "fiscalYearEnd">): number {
  const s = parts(a.fiscalYearStart);
  const e = parts(a.fiscalYearEnd);
  return (e.year - s.year) * 12 + (e.month - s.month) + 1;
}

export interface Period {
  /** "fiscal 2025", or "fiscal 2024 and 2025" for an audit of two years. */
  short: string;
  /** "July 2024 to June 2025", "January to December 2025". */
  months: string;
  /** True when one audit covers two fiscal years. */
  twoYears: boolean;
}

/** An audit's fiscal years, named for the year they end, as the rest of the site names them. */
export function auditPeriod(a: Pick<Audit, "fiscalYearStart" | "fiscalYearEnd">): Period {
  const s = parts(a.fiscalYearStart);
  const e = parts(a.fiscalYearEnd);
  const twoYears = auditMonths(a) > 13;
  const from = MONTHS[s.month - 1] ?? "";
  const to = MONTHS[e.month - 1] ?? "";
  return {
    short: twoYears ? `fiscal${NBSP}${e.year - 1} and ${e.year}` : `fiscal${NBSP}${e.year}`,
    months:
      s.year === e.year
        ? `${from} to ${to}${NBSP}${e.year}`
        : `${from}${NBSP}${s.year} to ${to}${NBSP}${e.year}`,
    twoYears,
  };
}

/** Whose audit it is, in a sentence: "the state government's", "the city government's". */
export function whose(file: Pick<PlaceFindings, "placeKind" | "placeId">): string {
  if (file.placeId === "11") return "the District government's";
  return file.placeKind === "city" ? "the city government's" : "the state government's";
}

/**
 * Writes a glossary term in a sentence. Pages pass one that renders a tappable definition; tests
 * and plain-text uses pass one that returns the words.
 */
export type TermWriter = (key: string, words: string) => string;

export const plainTerms: TermWriter = (_key, words) => words;

/**
 * The one sentence for an audit: "In the state government's single audit of its federal programs
 * for fiscal 2025, the auditor reported 12 findings, including 3 material weaknesses; 5 repeat
 * earlier findings."
 */
export function auditSentence(
  file: Pick<PlaceFindings, "placeKind" | "placeId">,
  audit: Audit,
  t: TermWriter = plainTerms,
): string {
  const period = auditPeriod(audit);
  const c = audit.counts;
  const both = period.twoYears ? ", one audit covering both years," : ",";
  const opening = `In ${whose(file)} ${t("single-audit", "single audit")} of its federal programs for ${period.short}${both}`;
  if (c.findings === 0) return `${opening} the auditor reported no ${t("finding", "findings")}.`;
  const reported = `${opening} the auditor reported ${c.findings.toLocaleString("en-US")} ${t("finding", c.findings === 1 ? "finding" : "findings")}`;
  return `${reported}${weaknessClause(c, t)}${repeatClause(c)}.`;
}

function weaknessClause(c: AuditCounts, t: TermWriter): string {
  const mw = c.materialWeaknesses;
  if (c.findings === 1) {
    if (mw === 1) return `, a ${t("material-weakness", "material weakness")}`;
    if (c.significantDeficiencies === 1)
      return `, a ${t("significant-deficiency", "significant deficiency")}`;
    return "";
  }
  if (mw === 0) return `, none of them ${t("material-weakness", "material weaknesses")}`;
  if (mw === c.findings) return `, all of them ${t("material-weakness", "material weaknesses")}`;
  return `, including ${mw.toLocaleString("en-US")} ${t("material-weakness", mw === 1 ? "material weakness" : "material weaknesses")}`;
}

function repeatClause(c: AuditCounts): string {
  const r = c.repeatFindings;
  if (r === 0) return "";
  if (c.findings === 1) return "; it repeats an earlier finding";
  if (r === c.findings) return "; all of them repeat earlier findings";
  return `; ${r.toLocaleString("en-US")} ${r === 1 ? "repeats an earlier finding" : "repeat earlier findings"}`;
}

/**
 * The second, smaller line: what the rest were and where costs were questioned. Empty when there
 * is nothing to add.
 */
export function auditDetail(audit: Audit, t: TermWriter = plainTerms): string {
  const c = audit.counts;
  if (c.findings < 2) {
    if (c.findings === 1 && c.findingsWithQuestionedCosts === 1)
      return `The auditor ${t("questioned-costs", "questioned costs")} in it.`;
    return "";
  }
  const sd = c.significantDeficiencies;
  const q = c.findingsWithQuestionedCosts;
  const sdWords = t(
    "significant-deficiency",
    sd === 1 ? "significant deficiency" : "significant deficiencies",
  );
  const costs =
    q === 0
      ? ""
      : `the auditor ${t("questioned-costs", "questioned costs")} in ${q === c.findings ? (q === 2 ? "both" : `all ${q}`) : plural(q, "finding", "findings")}`;
  const tail = costs === "" ? "." : `, and ${costs}.`;
  if (sd === 0) return costs === "" ? "" : `${capitalize(costs)}.`;
  if (sd === c.findings)
    return `${c.findings === 2 ? "Both" : `All ${sd.toLocaleString("en-US")}`} were ${sdWords}${tail}`;
  return `Of the ${c.findings.toLocaleString("en-US")}, ${sd.toLocaleString("en-US")} ${sd === 1 ? "was a" : "were"} ${sdWords}${tail}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface Tag {
  label: string;
  /** "type" for what kind of problem it is; "flag" for repeat and questioned costs. */
  kind: "type" | "flag";
  /** The glossary entry that explains it (review M7). */
  glossary?: string;
}

/** The labels on one finding: its types first, then the repeat and questioned-costs flags. */
export function findingTags(f: Finding): Tag[] {
  const t = f.types;
  const tags: Tag[] = [];
  if (t.materialWeakness)
    tags.push({ label: "Material weakness", kind: "type", glossary: "material-weakness" });
  if (t.significantDeficiency)
    tags.push({
      label: "Significant deficiency",
      kind: "type",
      glossary: "significant-deficiency",
    });
  if (t.modifiedOpinion)
    tags.push({ label: "Modified opinion", kind: "type", glossary: "modified-opinion" });
  if (tags.length === 0 && (t.otherMatters || t.otherFindings))
    tags.push({ label: "Other matter", kind: "type" });
  if (t.repeatFinding) {
    const prior = f.priorReferenceNumbers;
    tags.push({
      label: prior.length > 0 && prior.length <= 2 ? `Repeat of ${prior.join(", ")}` : "Repeat",
      kind: "flag",
      glossary: "repeat-finding",
    });
  }
  if (t.questionedCosts)
    tags.push({ label: "Questioned costs", kind: "flag", glossary: "questioned-costs" });
  return tags;
}

export interface ProgramGroup {
  program: string;
  agency: string;
  findings: Finding[];
}

/**
 * Findings grouped by the program the auditor named, most findings first; findings keep the
 * auditor's order within a group.
 */
export function byProgram(findings: readonly Finding[]): ProgramGroup[] {
  const groups = new Map<string, ProgramGroup>();
  for (const f of findings) {
    const key = `${f.program}\u0000${f.agency}`;
    const group = groups.get(key) ?? { program: f.program, agency: f.agency, findings: [] };
    group.findings.push(f);
    groups.set(key, group);
  }
  const first = (g: ProgramGroup): string => g.findings[0]?.referenceNumber ?? "";
  return [...groups.values()].sort(
    (a, b) =>
      b.findings.length - a.findings.length ||
      (first(a) < first(b) ? -1 : first(a) > first(b) ? 1 : 0),
  );
}

/** The address of a place's findings page, under its main page. */
export const findingsPath = (slug: string): string => `${slug}/audit-findings`;
