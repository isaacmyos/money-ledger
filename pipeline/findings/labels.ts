// Display labels for findings: program names in readable case, the program a finding concerns,
// and the compliance requirement letters FAC records (from the OMB Compliance Supplement).
import { alnDisplayTitle } from "../lib/aln.ts";
import { readAlnTitles } from "./aln-titles.ts";
import type { Program } from "./join.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

export const COMPLIANCE_REQUIREMENTS: Readonly<Record<string, string>> = {
  A: "Activities allowed or unallowed",
  B: "Allowable costs and cost principles",
  C: "Cash management",
  E: "Eligibility",
  F: "Equipment and real property management",
  G: "Matching, level of effort and earmarking",
  H: "Period of performance",
  I: "Procurement, suspension and debarment",
  J: "Program income",
  L: "Reporting",
  M: "Subrecipient monitoring",
  N: "Special tests and provisions",
  P: "Other",
};

export const requirementNames = (letters: string): string[] =>
  letters
    .split("")
    .map((l) => COMPLIANCE_REQUIREMENTS[l])
    .filter((x): x is string => x !== undefined);

/** Words kept in capitals when a program name filed in all capitals is put in readable case. */
const ACRONYMS = new Set(
  "SNAP TANF WIC HIV AIDS STD CDBG HOPWA WIOA IDEA CHIP FEMA ARP ARPA CARES EBT HUD STR ELC ESF EANS ESSER GEER HEERF SLFRF CSLFRF CCDF CCDBG LIHEAP SSBG MHBG SABG SUPTRS PHEP AMLR OSTEM STEM SSI US U.S. II III IV IV-E IV-B XIX XX XXI O&M R&D DC TSA FY STLT CDC NIH NSF COVID-19 COVID SAFER HOME FTA EPA DOJ ICAC VOCA JAG BJA OJP".split(
    " ",
  ),
);
const SMALL = new Set("a an and as at by for from in of on or the to with".split(" "));

/** Readable case for a name filed in all capitals; names already in mixed case are kept. */
export function readableName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (/[a-z]/.test(clean)) return clean;
  return clean
    .split(" ")
    .map((word, i) => {
      const bare = word.replace(/^[("]+|[),:;"]+$/g, "");
      if (ACRONYMS.has(bare) || /\d/.test(bare)) return word;
      // "HIV/AIDS", and an acronym the name spells out in parentheses: "(SAFER)".
      if (bare.split("/").every((part) => ACRONYMS.has(part))) return word;
      if (/^\([A-Z&]{2,8}\)[,:;]?$/.test(word)) return word;
      // "Parts A and B", "Title I Part A": a letter after these words names a part, not "a".
      if (/^[A-Z]$/.test(bare) && i > 0) {
        const before = itemAt(clean.split(" "), i - 1).toLowerCase();
        if (/^(?:part|parts|title|section|and|or)$/.test(before)) return word;
      }
      const lower = word.toLowerCase();
      // A small word stays capital after a colon: "Ending the HIV Epidemic: A Plan for America".
      if (i > 0 && SMALL.has(lower) && !itemAt(clean.split(" "), i - 1).endsWith(":")) return lower;
      return lower.replace(/(^|[-/("])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
    })
    .join(" ");
}

/**
 * A program name as filed, cleaned for display: readable case, without a COVID-19 tag, a fiscal
 * year in front or a grant number behind ("FY22-23 WIOA ADULT - AA-36324-21-55-A-24").
 */
/** Windows-1252 punctuation some filings carry as control characters (U+0091 to U+0097). */
const C1: Readonly<Record<string, string>> = {
  "\u0091": "‘",
  "\u0092": "’",
  "\u0093": "“",
  "\u0094": "”",
  "\u0096": "–",
  "\u0097": "—",
};

export function cleanProgramName(name: string): string {
  return (
    readableName(name.replace(/[\u0091-\u0097]/g, (c) => C1[c] ?? " "))
      // An internal grant number in parentheses: "Ending the HIV Epidemic (4380)".
      .replace(/\s*\(\d{3,}\)/g, "")
      .replace(/^COVID[\s-]?19\s*(?:[-–:]\s*)?/i, "")
      .replace(/^(?:FY\s?\d{2,4}(?:\s?-\s?\d{2,4})?\s+)+/i, "")
      .replace(/\s+[-–]\s+[A-Z]{1,4}[-\d][\w-]*\d[\w-]*$/, "")
      .replace(/\/[A-Z]{2}\d{2}[A-Z0-9]+$/, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * A name that names an agency or nothing in particular, not a program: Texas files agency names
 * ("U.S. Department of Health and Human Services (HHS)"), Utah "Various".
 */
export function isNotAProgramName(name: string, agency: string): boolean {
  const n = name.replace(/\s*\([A-Z&]{2,8}\)\s*$/, "").trim();
  return (
    /^(?:the )?(?:U\.?S\.? )?(?:Department|Dept\.?) of\b/i.test(n) ||
    /^(?:Various|Miscellaneous|Other|Multiple)\b/i.test(n) ||
    n.toLowerCase() === agency.toLowerCase() ||
    n.toLowerCase().replace(/^u\.?s\.? /, "") === agency.toLowerCase()
  );
}

const ALN_TITLES = readAlnTitles();

/** For a finding filed under "Various" with no Assistance Listing to name (Utah's 99.U01). */
export const UNNAMED = "Federal programs the filing doesn't name";

/**
 * One title per Assistance Listing: USAspending's title for the ALN; otherwise the name auditees
 * most often file for it, cleaned, leaving out agency names and "Various"; otherwise what this
 * auditee filed. `filed` lists every (ALN, filed name, agency) in the FAC cache.
 */
export function programTitles(
  filed: readonly { aln: string; name: string; agency: string }[],
): (aln: string, name: string, agency: string) => string {
  const counts = new Map<string, Map<string, number>>();
  for (const f of filed) {
    if (isNotAProgramName(f.name, f.agency)) continue;
    const clean = cleanProgramName(f.name);
    const byName = counts.get(f.aln) ?? new Map<string, number>();
    byName.set(clean, (byName.get(clean) ?? 0) + 1);
    counts.set(f.aln, byName);
  }
  const common = (aln: string): string | undefined =>
    [...(counts.get(aln) ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  return (aln, name, agency) => {
    const official = ALN_TITLES[aln];
    if (official !== undefined) return alnDisplayTitle(aln, official);
    // Without an official title, the name most filers use, so the program has one name.
    const usual = common(aln);
    if (usual !== undefined) return usual;
    // "84.425D" (a sub-listing) falls back to its listing's title when the filed name says nothing.
    const base = ALN_TITLES[aln.replace(/[A-Z]+$/, "")];
    if (isNotAProgramName(name, agency))
      return base === undefined ? UNNAMED : alnDisplayTitle(aln, base);
    return cleanProgramName(name);
  };
}

/**
 * The program a finding is filed under, so one program is one group (QA states-b P7): its cluster,
 * when the finding names exactly one, otherwise its first program. A finding about several
 * programs says so through `programCount`.
 */
export function programLabel(programs: Program[], clusters: string[]): string {
  const first = programs[0];
  if (!first) throw new Error("finding without a program");
  if (clusters.length === 1) return readableName(firstOf(clusters));
  return first.name;
}

/** The agency of the program a finding is filed under, the same for every finding in a group. */
export function agencyLabel(programs: Program[]): string {
  const first = programs[0];
  if (!first) throw new Error("finding without a program");
  return first.agency;
}
