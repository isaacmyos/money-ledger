// Private people and private firms are never named in what the site shows from a finding (the
// summary and the excerpt). The auditor's full text stays one click away on the FAC report.
// Government bodies, federal programs and public corporations are kept. Every redaction is listed
// in pipeline/findings/redactions.json (by finding, rule and a hash of the words taken out, not
// the words themselves) so it can be checked against the FAC text.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { writeJsonIfChanged } from "../lib/json.ts";
import { z } from "zod";
import { readJsonKeepingKeys } from "../../shared/read-json.ts";
import { firstOf } from "../../shared/must.ts";

export const REDACTIONS_PATH = join(import.meta.dirname, "redactions.json");

export type RedactionRule =
  "firm-suffix" | "firm-word" | "firm-alias" | "title-name" | "contact-name";

export interface Hit {
  rule: RedactionRule;
  /** Where the placeholder starts in the redacted text. */
  at: number;
  /** Characters taken out, and the sha256 of them, so the log names no one. */
  length: number;
  sha256: string;
  replacement: string;
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A run of capitalized words: a proper name, possibly with "&" or a possessive. */
const NAME_RUN = String.raw`(?:[A-Z][\w’'.-]*\s+(?:&\s+)?){0,4}[A-Z][\w’'.-]*`;

/** Words that mark a government body or public corporation: never a private firm. */
const PUBLIC =
  /\b(?:Department|Division|Office|Agency|Authority|Commission|Board|Bureau|Council|State|County|City|Town|University|College|District|Administration|Federal|National|Public|Housing|Development|Program|Fund|Grant|Emergency)\b/;
/** Generic words that, alone before "Consulting", don't name a firm ("IT Consulting"). */
const GENERIC = /^(?:IT|Technology|Management|Financial|Professional|Engineering|The)$/;

interface Pattern {
  rule: RedactionRule;
  re: RegExp;
  noun: "vendor" | "person";
  keep?: (match: string) => boolean;
}

const PATTERNS: Pattern[] = [
  {
    // Legal-form suffixes only firms carry: "Kids Express LLC", "Deloitte & Touche LLP".
    rule: "firm-suffix",
    re: new RegExp(
      String.raw`${NAME_RUN},?\s+(?:LLC|L\.L\.C\.|Inc\.|Inc\b|Incorporated|LLP|PLLC|P\.C\.|Ltd\.|Ltd\b|Corp\.|&\s+Co\.)`,
      "g",
    ),
    noun: "vendor",
    keep: (m) => PUBLIC.test(m),
  },
  {
    // Consulting firms, often named after a person: "Jill Geiger Consulting".
    rule: "firm-word",
    re: new RegExp(String.raw`${NAME_RUN}\s+(?:Consulting|Consultants|Associates)\b`, "g"),
    noun: "vendor",
    keep: (m) =>
      PUBLIC.test(m) || (GENERIC.test(firstOf(m.split(/\s+/))) && m.split(/\s+/).length === 2),
  },
  {
    rule: "title-name",
    re: /\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+(?:[A-Z]\.\s+)?[A-Z][a-z’'-]+(?:\s+[A-Z][a-z’'-]+)?/g,
    noun: "person",
  },
];

/** A firm's short name in parentheses right after it: "(Gainwell)", "(the "Contractor")". */
const ALIAS = /^\.?\s*\((?:the\s+)?["“]?([A-Z][\w&’'-]+(?:\s+[A-Z][\w&’'-]+)?)["”]?\)/;
// Later mentions of an alias are found directly, so this pattern never matches by itself.
const ALIAS_PATTERN: Pattern = { rule: "firm-alias", re: /$^/g, noun: "vendor" };

/** Take private people and firms out of a shown text; `names` are the report's contact names. */
export function redact(text: string, names: readonly string[] = []): { text: string; hits: Hit[] } {
  const patterns: Pattern[] = [
    ...PATTERNS,
    ...names
      .map((n) => n.replace(/\b[A-Z]\.\s*/g, "").trim())
      .filter((n) => n.split(/\s+/).length >= 2)
      .map((n): Pattern => ({
        rule: "contact-name",
        re: new RegExp(`\\b${n.split(/\s+/).map(esc).join("\\s+(?:[A-Z]\\.\\s*)?")}\\b`, "gi"),
        noun: "person",
      })),
  ];
  // Every match of every pattern, then the earliest (and longest) of any that overlap. A firm's
  // short name in parentheses goes with it ("Gainwell Technologies, LLC. (Gainwell)"), and
  // later mentions of that short name are taken out too.
  const found = patterns
    .flatMap((p) =>
      [...text.matchAll(p.re)]
        .filter((m) => !p.keep?.(m[0]))
        .map((m) => {
          const end = m.index + m[0].length;
          const alias = p.noun === "vendor" ? ALIAS.exec(text.slice(end)) : null;
          return { p, start: m.index, end: end + (alias?.[0].length ?? 0), alias: alias?.[1] };
        }),
    )
    .sort((a, b) => a.start - b.start || b.end - a.end);
  for (const alias of new Set(found.map((f) => f.alias).filter((a) => a !== undefined)))
    for (const m of text.matchAll(new RegExp(`\\b${esc(alias)}\\b`, "g")))
      found.push({
        p: ALIAS_PATTERN,
        start: m.index,
        end: m.index + m[0].length,
        alias: undefined,
      });
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const hits: Hit[] = [];
  let out = "";
  let from = 0;
  for (const f of found) {
    if (f.start < from) continue;
    out += text.slice(from, f.start);
    // "the Jill Geiger Consulting team" reads "the [vendor] team"; otherwise "[a vendor]".
    const article = /\b(?:the|a|an)\s+$/i.test(out);
    const replacement = article ? `[${f.p.noun}]` : `[a ${f.p.noun}]`;
    const words = text.slice(f.start, f.end);
    hits.push({
      rule: f.p.rule,
      at: out.length,
      length: words.length,
      sha256: createHash("sha256").update(words).digest("hex"),
      replacement,
    });
    out += replacement;
    from = f.end;
  }
  return { text: out + text.slice(from), hits };
}

export interface RedactionEntry extends Hit {
  /** "<reportId>#<referenceNumber>". */
  key: string;
}

const redactionEntry = z.object({
  key: z.string(),
  rule: z.enum(["firm-suffix", "firm-word", "firm-alias", "title-name", "contact-name"]),
  at: z.number(),
  length: z.number(),
  sha256: z.string(),
  replacement: z.string(),
});
const redactionLog = z.object({
  about: z.string(),
  summaries: z.array(redactionEntry),
  excerpts: z.array(redactionEntry),
});

export interface RedactionLog {
  about: string;
  summaries: RedactionEntry[];
  excerpts: RedactionEntry[];
}

export const REDACTIONS_ABOUT =
  "Private people and private firms taken out of finding summaries and excerpts (pipeline/findings/redact.ts). Each entry names the finding, the rule, the placeholder and the length and sha256 of the words removed; the words themselves are in the auditor's text on the FAC report. resummarize.ts writes `summaries`, run.ts writes `excerpts`.";

/** Replace one section of the redaction log, keeping the other. */
export async function writeRedactions(
  part: Partial<Pick<RedactionLog, "summaries" | "excerpts">>,
): Promise<void> {
  const old: Partial<RedactionLog> = existsSync(REDACTIONS_PATH)
    ? readJsonKeepingKeys(REDACTIONS_PATH, redactionLog)
    : {};
  const byKey = (a: RedactionEntry, b: RedactionEntry) => a.key.localeCompare(b.key) || a.at - b.at;
  const log: RedactionLog = {
    about: REDACTIONS_ABOUT,
    summaries: [...(part.summaries ?? old.summaries ?? [])].sort(byKey),
    excerpts: [...(part.excerpts ?? old.excerpts ?? [])].sort(byKey),
  };
  await writeJsonIfChanged(REDACTIONS_PATH, log);
}
