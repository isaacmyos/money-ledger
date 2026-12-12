// Pulls the parts of an official finding a plain-English summary is written from: its title (when
// the auditor gave one) and the start of its "Condition" section, which states what was found.
// Also the excerpt the dataset keeps: 300 characters from the condition heading, cut before any
// contact details, with private people and firms taken out.
import { conditionHeadingAt } from "./condition.ts";
import { redact, type Hit } from "./redact.ts";

interface Redacted {
  text: string;
  hits: Hit[];
}

const squash = (s: string): string => s.replace(/\s+/g, " ").trim();

/**
 * 300 characters of the finding as the auditor wrote it, whitespace collapsed, from the condition
 * heading where there is one (the header fields before it say nothing about what was found;
 * review round 2, R2-M8), otherwise from the start. It stops before any contact details, and
 * private people and firms are taken out (redact.ts) before it is cut, so no name is half kept.
 */
export function redactedExcerpt(text: string, names: readonly string[] = []): Redacted {
  let s = squash(text);
  const at = conditionHeadingAt(s);
  if (at > 0) s = s.slice(at);
  // Some findings name a contact person near the top; the excerpt stops before that.
  const contact = s.search(/\b(contact( person)?|responsible (official|person))s?\s*:/i);
  if (contact >= 0) s = s.slice(0, contact).trim();
  const r = redact(s, names);
  s = r.text;
  if (s.length <= 300) return { text: s, hits: r.hits };
  const cut = s.slice(0, 300);
  const space = cut.lastIndexOf(" ");
  const kept = (space > 200 ? cut.slice(0, space) : cut).trim();
  // Only the redactions that fall inside what is shown.
  const shown = r.hits.filter((h) => h.at + h.replacement.length <= kept.length);
  return { text: `${kept}…`, hits: shown };
}

export const excerpt = (text: string): string => redactedExcerpt(text).text;

const CONDITION_LINE =
  /^[ \t]*(?:statement of )?condition(?:s)?(?: and context| found| observed)?[ \t]*(?:[:.\u2013\u2014-][ \t]*|$)/im;
const CONDITION_INLINE = /\bcondition(?: and context| found)?\s*:\s*/i;
// Tabular layouts (Florida, others) put the statement after a "Finding" or "Condition" cell.
const STATEMENT_CELL = /^[ \t]*(?:finding|condition|observation)\t+(?=\S)/im;
const HEADER =
  /^(assistance listing|aln|cfda|federal|award|grant|program|pass[- ]through|compliance|questioned|criteria|condition|type of finding|prior year|repeat|state number|finding (type|number))/i;
const REF =
  /^\(?\s*(finding\s*(no\.?|number|#)?\s*)?\d{2,4}[-–]\s*[\w.-]+\)?\s*[:.\u2013\u2014-]?\s*/i;

/** The start of the Condition section, or "" when the text has none. */
export function condition(text: string, max = 300): string {
  const m = STATEMENT_CELL.exec(text) ?? CONDITION_LINE.exec(text) ?? CONDITION_INLINE.exec(text);
  if (!m) return "";
  return squash(text.slice(m.index + m[0].length)).slice(0, max);
}

/** The opening title the auditor gave the finding, without its reference number. */
export function title(text: string, max = 220): string {
  const lines = text
    .split(/\r?\n/)
    .map(squash)
    .filter((l) => l.length > 0);
  const parts: string[] = [];
  for (const [i, line] of lines.entries()) {
    const l = i === 0 ? line.replace(REF, "") : line;
    if (HEADER.test(l) || i > 5) break;
    parts.push(l);
    if (parts.join(" ").length >= max) break;
  }
  return parts.join(" ").slice(0, max);
}

const LABEL = /^[A-Z][\w\s/()&,.'’-]{0,70}(:|\t)/;

/** The first paragraph of prose: skips header lines such as "Program Name:\tMedicaid". */
export function prose(text: string, max = 300): string {
  const lines = text.split(/\r?\n/).map(squash);
  const start = lines.findIndex(
    (l, i) => i > 0 && l.length > 70 && !LABEL.test(l) && !HEADER.test(l) && /[a-z]/.test(l),
  );
  return start < 0 ? "" : squash(lines.slice(start).join(" ")).slice(0, max);
}

const OBSERVED =
  /\b(we (tested|noted|found|identified|reviewed|observed|selected|determined)|did not|was not|were not|had not|has not|have not|could not|no (documentation|evidence|support)|lack(ed)?|instances?|exceptions?|unallowable|incorrect(ly)?|untimely|late|exceed(ed)?|errors?|missing|not (been )?(performed|completed|submitted|reported|reviewed|obtained|retained|documented|reconciled))\b/i;
const RULE =
  /\b(C\.?F\.?R|U\.S\.C|Uniform Guidance|requires?|required|stipulates?|should|must|shall|recommend\w*|compliance supplement|criteria|according to|in accordance)\b/i;

const sentences = (s: string): string[] =>
  s.split(/(?<=[.;!?])\s+(?=[A-Z(“"])/).filter((x) => x.length > 25);

/** The auditor's statement of what was found: the first sentence that reads as an observation. */
export function gist(text: string, max = 230): string {
  const m = STATEMENT_CELL.exec(text) ?? CONDITION_LINE.exec(text) ?? CONDITION_INLINE.exec(text);
  const from = m ? squash(text.slice(m.index + m[0].length)) : squash(text);
  const list = sentences(from);
  const pick =
    list.findIndex((x) => OBSERVED.test(x) && !RULE.test(x)) >= 0
      ? list.findIndex((x) => OBSERVED.test(x) && !RULE.test(x))
      : list.findIndex((x) => OBSERVED.test(x));
  if (pick < 0) return (list[0] ?? from).slice(0, max);
  let out = list[pick]!;
  const next = list[pick + 1];
  if (next && out.length < 120) out = `${out} ${next}`;
  return out.slice(0, max);
}

/** What a summary is written from: the title, unless it only cites a rule, and the gist. */
export function summarySource(text: string): { title: string; body: string } {
  const t = title(text, 160);
  const ruleTitle = RULE.test(t.slice(0, 120)) || t.length < 40;
  return { title: ruleTitle ? "" : t, body: gist(text, ruleTitle ? 230 : 150) };
}
