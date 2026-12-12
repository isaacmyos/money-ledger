// A documented alternative to the pdfplumber second reading, for figures pdfplumber cannot read
// cleanly: it spaces the digits of some small figures ("6 90" for 690, "2 6" for 26) where a column
// follows, and nothing may join those without guessing.
//
// A place declares, per table, that the figures pdfplumber leaves unconfirmed are confirmed by an
// exact re-read of the same row with `pdftotext -raw` (the page's text in content-stream order, not
// laid out in columns, so the row's figures come out whole). The re-read is exact: the row's label
// must open a line (or the lines it wraps over) and the printed figure must be one of the numbers
// printed after that label on those lines, equal to the amount (or the amount in thousands or
// millions, as the second reading allows). Nothing is guessed or joined.
//
// It never replaces the second reading silently: a figure is confirmed this way only when pdfplumber
// fails it AND the place declared its table; a declared figure the re-read cannot confirm is a
// failed check like any other; and every cycle that used it carries the check
// "second-reading-alternate", which says how many figures and why (assemble.ts).
import { execFileSync } from "node:child_process";

/** A table whose figures may be confirmed by the pdftotext -raw re-read, with the reason why. */
export interface SecondReadingAlternate {
  /** The document id the figures are printed in. */
  doc: string;
  /** The receipt's table title, exactly. */
  table: string;
  method: "pdftotext-raw";
  /** Why pdfplumber cannot confirm this table; shown on the cycle's check. */
  reason: string;
}

const norm = (s: string) =>
  s
    .replace(/\.{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** The numbers in text, "$", "," and "%" dropped, "(1,234)" negative. */
function numbersIn(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/(\(?)\s?(-?)\$?\s?(\d[\d,]*(?:\.\d+)?|\.\d+)(\)?)/g)) {
    const value = Number((m[3] ?? "").replace(/,/g, ""));
    if (Number.isNaN(value)) continue;
    out.push(m[1] === "(" || m[2] === "-" ? -value : value);
  }
  return out;
}

/** The page's `pdftotext -raw` lines, memoized by file and page. */
const rawCache = new Map<string, string[]>();
function rawLines(path: string, page: number): string[] {
  const key = `${path}|${page}`;
  let lines = rawCache.get(key);
  if (!lines) {
    lines = execFileSync("pdftotext", ["-raw", "-f", String(page), "-l", String(page), path, "-"], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }).split("\n");
    rawCache.set(key, lines);
  }
  return lines;
}

/**
 * Whether the page's raw text prints `amount` after the row's label. The region is the line the
 * label opens (and the next one or two when the label wraps), plus a following line that starts
 * with "$" (a first row's figure is printed on its own line in the raw order).
 */
export function rawConfirms(path: string, page: number, label: string, amount: number): boolean {
  const lines = rawLines(path, page);
  const want = norm(label);
  if (want === "") return false;
  const printed = [1, 1e3, 1e6].map((unit) => Math.abs(amount) / unit);
  for (let i = 0; i < lines.length; i++) {
    let region = "";
    let matched = false;
    let end = i;
    for (let k = 0; k < 3 && i + k < lines.length; k++) {
      region = norm(`${region} ${lines[i + k] ?? ""}`);
      end = i + k;
      if (region.startsWith(want)) {
        matched = true;
        break;
      }
      if (!want.startsWith(region)) break;
    }
    if (!matched) continue;
    const next = (lines[end + 1] ?? "").trim();
    const text = (next.startsWith("$") ? `${region} ${norm(next)}` : region).slice(want.length);
    if (numbersIn(text).some((n) => printed.some((p) => Math.abs(Math.abs(n) - p) < 1e-6)))
      return true;
  }
  return false;
}
