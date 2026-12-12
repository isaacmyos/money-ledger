// Plain words for what auditors found: an audit's period, the one-sentence summary, the labels on
// each finding and how findings group by program. Pure functions, so the wording is tested once
// and every findings page says the same thing the same way. Findings are the auditor's statements,
// so the words report what the audit says and never judge it.
import type { Audit, AuditCounts, Finding, PlaceFindings } from "../../schema/findings.ts";
import { NBSP, MONTHS } from "../ui/format.ts";
import { governmentNoun } from "./names.ts";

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
  return file.placeKind === "city"
    ? `the ${governmentNoun(file.placeId)}'s`
    : "the state government's";
}

/** True when a state's audit is one department's, not the whole government's. */
export function partOfGovernment(
  file: Pick<PlaceFindings, "placeKind">,
  audit: Pick<Audit, "auditee">,
): boolean {
  return file.placeKind === "state" && /,\s*(Department|Division|Office)\b/i.test(audit.auditee);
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
  // One department's audit (Hawaii's departments file their own) isn't the state government's:
  // it is "this single audit", and the file's note says whose (review states-a, Hawaii).
  const opening = partOfGovernment(file, audit)
    ? `In this ${t("single-audit", "single audit")}, of federal programs for ${period.short}${both}`
    : `In ${whose(file)} ${t("single-audit", "single audit")} of its federal programs for ${period.short}${both}`;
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
  // Every finding is accounted for: the ones neither a material weakness nor a significant
  // deficiency are named too (review states-a, Iowa).
  const others = Math.max(0, c.findings - c.materialWeaknesses - sd);
  const rest =
    others === 0
      ? ""
      : ` and ${others.toLocaleString("en-US")} ${others === 1 ? "was another finding" : "were other findings"}`;
  return `Of the ${c.findings.toLocaleString("en-US")}, ${sd.toLocaleString("en-US")} ${sd === 1 ? "was a" : "were"} ${sdWords}${rest}${tail}`;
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
    tags.push({ label: "Other finding", kind: "type" });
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
 * Federal program clusters (2 CFR 200 and the Compliance Supplement), by Assistance Listing number,
 * each with a plain gloss. A finding filed under a cluster, or under a program in a cluster the
 * same audit also names, is grouped with the cluster, so one program never splits into groups by
 * how the auditor happened to list it (review states-b pattern 7).
 */
const CLUSTERS: readonly { name: RegExp; title: string; gloss: string; alns: readonly string[] }[] =
  [
    {
      name: /^Medicaid Cluster$/i,
      title: "Medicaid Cluster",
      gloss: "Medicaid and its fraud control and survey programs",
      alns: ["93.775", "93.777", "93.778"],
    },
    {
      name: /^Aging Cluster$/i,
      title: "Aging Cluster",
      gloss: "services and meals for older adults under the Older Americans Act",
      alns: ["93.044", "93.045", "93.053"],
    },
    {
      name: /^CCDF Cluster$/i,
      title: "CCDF Cluster",
      gloss: "child care assistance from the Child Care and Development Fund",
      alns: ["93.575", "93.596"],
    },
    {
      name: /^SNAP Cluster$/i,
      title: "SNAP Cluster",
      gloss: "food assistance under the Supplemental Nutrition Assistance Program",
      alns: ["10.551", "10.561"],
    },
    {
      name: /^WIOA Cluster$/i,
      title: "WIOA Cluster",
      gloss: "job training under the Workforce Innovation and Opportunity Act",
      alns: ["17.258", "17.259", "17.278"],
    },
    {
      name: /^Child Nutrition Cluster$/i,
      title: "Child Nutrition Cluster",
      gloss: "school breakfasts, lunches and milk",
      alns: ["10.553", "10.555", "10.556", "10.559"],
    },
    {
      name: /^Special Education Cluster/i,
      title: "Special Education Cluster (IDEA)",
      gloss: "special education grants under the Individuals with Disabilities Education Act",
      alns: ["84.027", "84.173"],
    },
    {
      name: /^Student Financial Assistance/i,
      title: "Student Financial Assistance",
      gloss: "federal student grants, loans and work-study",
      alns: [
        "84.007",
        "84.033",
        "84.038",
        "84.063",
        "84.268",
        "84.379",
        "93.264",
        "93.342",
        "93.364",
        "93.925",
      ],
    },
    {
      name: /^Highway Planning and Construction Cluster$/i,
      title: "Highway Planning and Construction Cluster",
      gloss: "federal highway aid",
      alns: ["20.205", "20.219", "20.224"],
    },
    {
      name: /^Federal Transit Cluster$/i,
      title: "Federal Transit Cluster",
      gloss: "transit capital and formula grants",
      alns: ["20.500", "20.507", "20.525", "20.526"],
    },
    {
      name: /^Transit Services Programs Cluster$/i,
      title: "Transit Services Programs Cluster",
      gloss: "transit for older adults and people with disabilities",
      alns: ["20.513", "20.516", "20.521"],
    },
    {
      name: /^CDBG.*Entitlement.*Cluster$/i,
      title: "CDBG Entitlement Grants Cluster",
      gloss: "Community Development Block Grants to cities and counties",
      alns: ["14.218", "14.225"],
    },
    {
      name: /^Housing Voucher Cluster$/i,
      title: "Housing Voucher Cluster",
      gloss: "housing choice vouchers",
      alns: ["14.871", "14.879"],
    },
    {
      name: /^Disability Insurance\/SSI Cluster$/i,
      title: "Disability Insurance/SSI Cluster",
      gloss: "disability determinations for Social Security",
      alns: ["96.001", "96.006"],
    },
    {
      name: /^Economic Development Cluster$/i,
      title: "Economic Development Cluster",
      gloss: "public works and economic adjustment grants",
      alns: ["11.300", "11.307"],
    },
    {
      name: /^Fish and Wildlife Cluster$/i,
      title: "Fish and Wildlife Cluster",
      gloss: "sport fish and wildlife restoration",
      alns: ["15.605", "15.611"],
    },
    {
      name: /^Head Start Cluster$/i,
      title: "Head Start Cluster",
      gloss: "early education for children from low-income families",
      alns: ["93.356", "93.600"],
    },
  ];

/** "WIOA Cluster (job training under the Workforce Innovation and Opportunity Act)". */
export function clusterTitle(name: string): string | undefined {
  const c = CLUSTERS.find((x) => x.name.test(name.trim()));
  return c === undefined ? undefined : `${c.title} (${c.gloss})`;
}

const clusterOfAln = (aln: string) => CLUSTERS.find((c) => c.alns.includes(aln));

/** A program name without a leading "COVID-19 - ", so one program has one name (review P11). */
export function cleanProgram(name: string): string {
  return name
    .replace(/^COVID-?19\s*[-–:]?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Foster Care Title IV-E and 1 other program" → "Foster Care Title IV-E". */
const leadName = (label: string): string => label.replace(/ and \d+ other programs?$/, "");

/**
 * The name each program goes by across a place's audits: the name in its newest single-program
 * finding, so "Grants to States for Medicaid" (2025) and "Medical Assistance Program" (2024), both
 * Assistance Listing 93.778, read as one program in both years.
 */
export function programNames(
  audits: readonly { findings: readonly Finding[] }[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const a of audits)
    for (const f of a.findings) {
      const aln = f.programs[0]?.aln;
      if (aln === undefined || f.programCount !== 1 || names.has(aln)) continue;
      if (clusterTitle(f.program) !== undefined || /\bCluster\b/i.test(f.program)) continue;
      names.set(aln, cleanProgram(f.program));
    }
  return names;
}

/**
 * Findings grouped by program, most findings first; findings keep the auditor's order within a
 * group. A finding goes under its cluster when it names one, or when its lead program belongs to a
 * cluster the same audit names; otherwise under its lead program, by Assistance Listing number.
 */
export function byProgram(
  findings: readonly Finding[],
  names: ReadonlyMap<string, string> = programNames([{ findings }]),
): ProgramGroup[] {
  const clusterOf = (f: Finding) => CLUSTERS.find((x) => x.name.test(f.program.trim()));
  const isCluster = (f: Finding) => clusterOf(f) !== undefined || /\bCluster\b/i.test(f.program);
  const clustersHere = new Set(
    findings.flatMap((f) => {
      const c = clusterOf(f);
      return c === undefined ? [] : [c.title];
    }),
  );
  const groups = new Map<string, ProgramGroup & { agencies: Set<string> }>();
  for (const f of findings) {
    const lead = f.programs[0]?.aln ?? "";
    const member = clusterOfAln(lead);
    // A program in a cluster the same audit names goes with the cluster (Rhode Island's Medicaid).
    const known =
      clusterOf(f) ?? (member !== undefined && clustersHere.has(member.title) ? member : undefined);
    const key =
      known !== undefined
        ? `cluster:${known.title}`
        : isCluster(f)
          ? `cluster:${f.program}`
          : `aln:${lead}`;
    const program =
      known !== undefined
        ? `${known.title} (${known.gloss})`
        : isCluster(f)
          ? cleanProgram(f.program)
          : (names.get(lead) ?? cleanProgram(leadName(f.program)));
    const group = groups.get(key) ?? {
      program,
      agency: f.agency,
      findings: [],
      agencies: new Set<string>(),
    };
    group.findings.push(f);
    group.agencies.add(f.agency);
    groups.set(key, group);
  }
  const first = (g: ProgramGroup): string => g.findings[0]?.referenceNumber ?? "";
  return [...groups.values()]
    .map(({ program, agencies, findings: list }) => ({
      program,
      agency: agencies.size === 1 ? ([...agencies][0] ?? "") : "Several federal agencies",
      findings: list,
    }))
    .sort(
      (a, b) =>
        b.findings.length - a.findings.length ||
        (first(a) < first(b) ? -1 : first(a) > first(b) ? 1 : 0),
    );
}

/** The address of a place's findings page, under its main page. */
export const findingsPath = (slug: string): string => `${slug}/audit-findings`;
