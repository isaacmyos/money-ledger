// Notes and receipt text written by pipelines and checkers, made to read like the rest of the site:
// one fiscal-year form, one date form, en dashes, no doubled "City City" from Census's names, and
// links in place of raw web addresses and repository paths (reviews I6, M7 and M8). Auditors'
// quoted words never pass through here: they are shown as written.
import { REPO_URL } from "../repo.ts";
import { date } from "./format.ts";
import { esc } from "./html.ts";

const pad = (n: string): string => n.padStart(2, "0");

const MONTH_ABBR: Readonly<Record<string, string>> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

/** "26" → "2026": two-digit fiscal years in notes are all this century. */
const century = (yy: string): string => `20${yy}`;

/** Plain words for one stretch of note text with no web address in it. */
export function plainWords(text: string): string {
  return (
    text
      // FAC's auditee names as filed: "State Of Texas C/O Comptroller Of Public Accounts".
      .replace(/ C\/O [A-Z][\w&,' ]*?(?= (?:S?FY ?\d|fiscal\b|single audit\b))/g, "")
      .replace(/(?<=\b[A-Z][a-z]+) Of (?=[A-Z])/g, " of ")
      // A fiscal year named by both calendar years is the year it ends: "FY26-27", "fiscal 2026-27".
      .replace(
        /\bS?FY ?(\d{2})\s*[-–]\s*(\d{2})\b/g,
        (_, a: string, b: string) => `fiscal ${century(b)}`,
      )
      .replace(
        /\bS?FY ?(\d{4})\s*[-–]\s*(\d{2})\b/g,
        (_, a: string, b: string) => `fiscal ${a.slice(0, 2)}${b}`,
      )
      .replace(
        /\bfiscal (\d{2})(\d{2})\s*[-–]\s*(\d{2})\b(?!\d)/g,
        (_, c: string, a: string, b: string) => `fiscal ${c}${b}`,
      )
      .replace(/\bS?FY ?(\d{4})\s*[-–]\s*S?FY ?(\d{4})\b/g, "fiscal $1 to $2")
      .replace(/\bS?FY ?(\d{4})\s*[-–]\s*(\d{4})\b/g, "fiscal $1 to $2")
      .replace(/\bS?FY ?(\d{4})\b/g, "fiscal $1")
      .replace(/\bS?FY ?(\d{2})\b/g, (_, yy: string) => `fiscal ${century(yy)}`)
      .replace(/\bFYE\b:? ?/g, "fiscal year ended ")
      .replace(/\bfiscal (\d{4}) P(\d{1,2})\b/g, "fiscal $1, period $2")
      .replace(
        /\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]* (\d{4})\b/g,
        (whole, d: string, m: string, y: string) => {
          const month = MONTH_ABBR[m.slice(0, 3).toLowerCase()];
          return month === undefined ? whole : `${y}-${month}-${pad(d)}`;
        },
      )
      .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y: string, m: string, d: string) =>
        date(`${y}-${m}-${d}`),
      )
      .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_, m: string, d: string, y: string) =>
        date(`${y}-${pad(m)}-${pad(d)}`),
      )
      .replace(/\bK-12\b/g, "K–12")
      .replace(/\bCity City\b/g, "City")
      .replace(/(^|[.!?]\s+|\(\s*)fiscal\b/g, (_, before: string) =>
        before.startsWith("(") ? `${before}fiscal` : `${before}Fiscal`,
      )
  );
}

// A web address ends before closing punctuation; a repository path is data/, docs/, pipeline/,
// schema/ or site/ followed by a file name.
const LINKABLE =
  /(https?:\/\/[^\s<>"]*[^\s<>".,;:)])|\b((?:data|docs|pipeline|schema|site)\/[\w./-]*\w\.(?:json|ts|md))\b/g;

/** "www.michigan.gov" for a link's words, so a long address never sets a line's width. */
function host(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "the page";
  }
}

/**
 * A note as HTML: escaped, in plain words, with addresses and repository paths as links. Receipts
 * pass urls: false, since theirs are API endpoints a reader can't open; the source's own page is
 * the receipt's link.
 */
// A note is written once and shown on many pages (every tab, both scopes): its HTML is kept.
const noteCache = new Map<string, string>();

export function noteHtml(text: string, options: { urls?: boolean } = {}): string {
  const key = `${options.urls === false ? "0" : "1"}${text}`;
  const hit = noteCache.get(key);
  if (hit !== undefined) return hit;
  const html = noteHtmlUncached(text, options);
  noteCache.set(key, html);
  return html;
}

function noteHtmlUncached(text: string, options: { urls?: boolean }): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(LINKABLE)) {
    const at = m.index;
    out += esc(plainWords(text.slice(last, at)));
    const [whole, url, path] = m;
    if (url !== undefined)
      out += options.urls === false ? esc(url) : `<a href="${esc(url)}">${esc(host(url))}</a>`;
    else if (path !== undefined)
      out += `<a href="${esc(`${REPO_URL}/blob/main/${path}`)}">${esc(path)}</a>`;
    last = at + whole.length;
  }
  return out + esc(plainWords(text.slice(last)));
}
