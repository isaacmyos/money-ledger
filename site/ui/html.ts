// Small helpers for writing HTML as strings. Every piece of data text goes through esc(),
// so a place or source name can never inject markup.
//
// The site's Content-Security-Policy forbids inline styles and scripts, so components never
// write style="" attributes or <script> tags. Geometry goes into SVG attributes instead.

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function esc(value: string | number): string {
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/** Sources pad names with runs of spaces; a browser shows one, and so does a title or a label. */
export function cleanText(text: string): string {
  return text.replace(/ {2,}/g, " ");
}

/** esc() for text read from a source file: its runs of spaces collapsed first. */
export function escText(text: string): string {
  return esc(cleanText(text));
}

/** Joins class names, skipping empty ones. */
export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter((n): n is string => typeof n === "string" && n !== "").join(" ");
}

/**
 * A short id that is the same on every build for the same inputs, so pages diff cleanly.
 * FNV-1a over the parts; collisions only matter within one page.
 */
export function stableId(prefix: string, ...parts: (string | number)[]): string {
  let hash = 0x811c9dc5;
  for (const char of parts.join("\u0000")) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${prefix}-${hash.toString(36)}`;
}

/** A number for an SVG attribute: at most 3 decimals, no trailing zeros, no "-0". */
export function num(n: number): string {
  const rounded = Math.round(n * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** A percentage for an SVG attribute, e.g. pct(0.375) -> "37.5%". */
export function pct(fraction: number): string {
  return `${num(fraction * 100)}%`;
}

export type HeadingLevel = 1 | 2 | 3 | 4;

export function heading(level: HeadingLevel, text: string, className: string, id?: string): string {
  const idAttr = id === undefined ? "" : ` id="${esc(id)}"`;
  return `<h${level} class="${className}"${idAttr}>${esc(text)}</h${level}>`;
}
