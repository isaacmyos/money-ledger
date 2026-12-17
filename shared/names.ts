// Keys for names that are spelled several ways: a payee's or an agency's name in one file and the
// next ("THE BOEING CO." and "Boeing Co"), and the readable slug made from it for a page's address.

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
