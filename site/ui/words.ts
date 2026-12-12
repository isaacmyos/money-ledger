// Notes and receipt text written by pipelines and checkers, made to read like the rest of the site:
// one fiscal-year form, one date form, en dashes, no doubled "City City" from Census's names, and
// links in place of raw web addresses and repository paths (reviews I6, M7 and M8). Auditors'
// quoted words never pass through here: they are shown as written.
import { REPO_URL } from "../repo.ts";
import { date } from "./format.ts";
import { esc } from "./html.ts";

const pad = (n: string): string => n.padStart(2, "0");

/** Plain words for one stretch of note text with no web address in it. */
export function plainWords(text: string): string {
  return text
    .replace(/\bFY ?(\d{4})\s*[-–]\s*FY ?(\d{4})\b/g, "fiscal $1 to $2")
    .replace(/\bFY ?(\d{4})\s*[-–]\s*(\d{4})\b/g, "fiscal $1 to $2")
    .replace(/\bFY ?(\d{4})\b/g, "fiscal $1")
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
export function noteHtml(text: string, options: { urls?: boolean } = {}): string {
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
