// Normalization shared by every state: money to whole cents, payee keys for grouping spellings,
// readable agency names, and slugs. States add their own overrides in pipeline/checkbooks/<st>/.
import { MONTHS } from "../../lib/months.ts";

/** Whole cents from a decimal amount ("1234.5", "-12", "1,234.56", "$1,234.56"). Throws on junk. */
export function parseCents(text: string): number {
  const cleaned = text.trim().replace(/[$,\s]/g, "");
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) throw new Error(`Not an amount: "${text}"`);
  const whole = m[2] === "" ? 0 : Number.parseInt(m[2]!, 10);
  const fraction = (m[3] ?? "").padEnd(3, "0");
  // Round half away from zero on the third decimal (Socrata sums can carry more than two).
  let cents = whole * 100 + Number.parseInt(fraction.slice(0, 2), 10);
  if (Number.parseInt(fraction[2]!, 10) >= 5) cents += 1;
  const signed = m[1] ? -cents : cents;
  if (!Number.isSafeInteger(signed)) throw new Error(`Amount out of range: "${text}"`);
  return signed;
}

/** Whole dollars from whole millions with one decimal, as some sites publish ("1234.5" → $1,234,500,000). */
export function millionsToDollars(millions: number): number {
  return Math.round(millions * 10) * 100_000;
}

/** Grouping key for a payee or agency name: case, punctuation and spacing differences ignored. */
export function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\b(THE)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lowercase hyphenated id. */
export function slug(name: string): string {
  return nameKey(name).toLowerCase().replace(/ /g, "-") || "unnamed";
}

/** Common abbreviations in state accounting system names, expanded for readers. */
const ABBREVIATIONS: Record<string, string> = {
  DEPT: "Department",
  DEP: "Department",
  OFF: "Office",
  OFFC: "Office",
  CMSN: "Commission",
  COMM: "Commission",
  BD: "Board",
  BRD: "Board",
  AUTH: "Authority",
  SVCS: "Services",
  SVC: "Services",
  SERV: "Services",
  SRVCS: "Services",
  ADMIN: "Administration",
  ADMN: "Administration",
  DEV: "Development",
  DEVELOPMNT: "Development",
  MGMT: "Management",
  MNGMT: "Management",
  ENVIRON: "Environmental",
  PROT: "Protection",
  EMRG: "Emergency",
  EMPLOY: "Employment",
  ECON: "Economic",
  GOVT: "Government",
  GOV: "Government",
  INTERGOVT: "Intergovernmental",
  UNIV: "University",
  UNIVS: "Universities",
  ST: "State",
  RETIRE: "Retirement",
  ASSOC: "Association",
  CTR: "Center",
  CNTR: "Center",
  EDUC: "Education",
  ED: "Education",
  HLTH: "Health",
  HSG: "Housing",
  FIN: "Finance",
  INFO: "Information",
  TECH: "Technology",
  SYS: "System",
  REHAB: "Rehabilitation",
  RESRCH: "Research",
  ACAD: "Academy",
  AGRIC: "Agriculture",
  CORR: "Correction",
  VET: "Veterans",
  DIV: "Division",
};

/** Words kept lowercase inside a title-cased name. */
const SMALL_WORDS = new Set(["of", "and", "the", "for", "on", "in", "to", "at", "by", "a"]);

/**
 * A readable agency name from an accounting-system label: expands common abbreviations and fixes
 * capitalization ("DEPT. OF ENERGY & ENVIRON PROT." → "Department of Energy and Environmental
 * Protection"). Acronyms the state uses (2-5 letters, given in `acronyms`) stay uppercase.
 */
export function readableAgencyName(raw: string, acronyms: ReadonlySet<string> = new Set()): string {
  const words = raw
    .replace(/&/g, " and ")
    .replace(/[.,]+(?=\s|$)/g, " ")
    .split(/\s+/)
    .filter((w) => w !== "");
  return words
    .map((word, i) => {
      const bare = word.toUpperCase().replace(/[^A-Z0-9_]/g, "");
      if (acronyms.has(bare)) return bare;
      const expanded = ABBREVIATIONS[bare];
      if (expanded) return expanded;
      const lower = word.toLowerCase();
      if (i > 0 && SMALL_WORDS.has(lower)) return lower;
      return lower.replace(/(^|[-/'(])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
    })
    .join(" ")
    .replace(/'S\b/g, "'s");
}

/**
 * "State fiscal year 2025 (July 2024 to June 2025)" for a fiscal year that starts in `startMonth`;
 * `kind` "City" says "City fiscal year" instead.
 */
export function fiscalYearLabel(
  year: number,
  startMonth: number,
  kind: "State" | "City" = "State",
): string {
  if (startMonth === 1) return `${kind} fiscal year ${year} (January to December ${year})`;
  const endMonth = MONTHS[(startMonth + 10) % 12]!;
  return `${kind} fiscal year ${year} (${MONTHS[startMonth - 1]} ${year - 1} to ${endMonth} ${year})`;
}

/** Calendar month ("2024-07") of period `period` (1 = first month) of fiscal year `year`. */
export function fiscalPeriodMonth(year: number, period: number, startMonth: number): string {
  if (!Number.isInteger(period) || period < 1 || period > 12)
    throw new Error(`Fiscal period out of range: ${period}`);
  const zeroBased = startMonth - 1 + period - 1;
  const calendarYear = startMonth === 1 ? year : year - 1 + Math.floor(zeroBased / 12);
  const month = (zeroBased % 12) + 1;
  return `${calendarYear}-${String(month).padStart(2, "0")}`;
}
