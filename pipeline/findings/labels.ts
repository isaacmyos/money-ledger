// Display labels for findings: program names in readable case, the program a finding concerns,
// and the compliance requirement letters FAC records (from the OMB Compliance Supplement).
import type { Program } from "./join.ts";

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
  "SNAP TANF WIC HIV AIDS STD CDBG HOPWA WIOA IDEA CHIP FEMA ARP ARPA CARES EBT HUD STR ELC ESF EANS ESSER GEER HEERF SLFRF CSLFRF CCDF CCDBG LIHEAP SSBG MHBG SABG SUPTRS PHEP AMLR OSTEM STEM SSI US U.S. II III IV IV-E IV-B XIX XX XXI O&M R&D DC TSA FY STLT CDC NIH NSF COVID-19 COVID".split(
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
      const lower = word.toLowerCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      return lower.replace(/(^|[-/("])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
    })
    .join(" ");
}

/** The program a finding concerns, as one label. */
export function programLabel(programs: Program[], clusters: string[]): string {
  const first = programs[0];
  if (!first) throw new Error("finding without a program");
  if (programs.length === 1) return readableName(first.name);
  if (clusters.length === 1) return readableName(clusters[0]!);
  const rest = programs.length - 1;
  return `${readableName(first.name)} and ${rest} other program${rest === 1 ? "" : "s"}`;
}

export function agencyLabel(programs: Program[]): string {
  const agencies = new Set(programs.map((p) => p.agency));
  return agencies.size === 1 ? [...agencies][0]! : "Several federal agencies";
}
