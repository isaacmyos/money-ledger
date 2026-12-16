// Normalized names for departments, funds and revenue sources, so one place's lines line up across
// tables and years. The printed label is always kept next to the normalized one (`original`).
// Normalizing only tidies spelling: case, "&", spacing. Renames that need judgment (an agency that
// a book prints two ways) go in the place's alias table, never here.

/** Runs of whitespace (spaces, tabs, line breaks) as one space, and no space at either end. */
export const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

const SMALL_WORDS = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "the", "to"]);

/** Abbreviations that stay in capitals when an all-caps label is title-cased. */
const ACRONYMS = new Set(["CDBG", "CIP", "FTE", "HOT", "HUD", "IT", "SIF", "TIRZ", "TRZ", "US"]);

function titleCaseWord(word: string, first: boolean): string {
  if (ACRONYMS.has(word.replace(/[^A-Z]/g, "")) && /^[A-Z().]+$/.test(word)) return word;
  const lower = word.toLowerCase();
  if (!first && SMALL_WORDS.has(lower)) return lower;
  return lower.replace(/(^|[-/(])([a-z])/g, (_, lead: string, c: string) => lead + c.toUpperCase());
}

/** "PARKS & RECREATION" -> "Parks and Recreation"; mixed-case labels keep their case. */
export function tidyName(original: string): string {
  const spaced = original
    .replace(/\s+/g, " ")
    .replace(/\s*&\s*/g, " and ")
    .replace(/[’‘]/g, "'")
    .trim();
  // Whether the book printed the label in capitals is decided before "&" becomes "and".
  if (/[a-z]/.test(original)) return spaced;
  return spaced
    .split(" ")
    .map((w, i) => (w === "and" ? w : titleCaseWord(w, i === 0)))
    .join(" ");
}

/** "Mayor's Office" -> "mayors-office". */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** The normalized name and key for a printed label, after the place's aliases. */
export function normalizeLabel(
  original: string,
  aliases: Readonly<Record<string, string>> = {},
): { name: string; key: string } {
  const tidy = tidyName(original);
  const name = aliases[tidy] ?? tidy;
  return { name, key: nameKey(name) };
}
