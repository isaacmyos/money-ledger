// Which agency a single-audit finding is about, read from the auditor's own words: the finding's
// summary and excerpt (data/findings/) are searched for an agency's name ("the Minnesota
// Department of Human Services", "the Department of Finance"), and the phrase must have exactly
// the key of one of the crosswalk's agencies. A finding that names no listed agency is counted as
// unattributed; one that names two is listed under both.
//
// A name a federal department shares ("Department of Education", "Department of Labor") counts
// only with the place's name or "State"/"City" before it, since the text names the federal
// departments too.
import type { AgencyEntry, AgencyFindingRef } from "../../schema/agencies.ts";
import type { PlaceLayers } from "./layers.ts";
import { capture, itemAt, lastOf } from "../../shared/must.ts";

const HEAD = "(?:Department|Dept\\.?|Office|Board|Commission|Agency|Bureau|Authority|Council)";
const WORD = "[A-Z][A-Za-z’'&.-]*";
const JOIN = "(?:\\s+(?:and|of|for|on|the|&)\\s+|\\s+)";
/** "<prefix> Department of <Words>": the words after "of" (any run of them is tried). */
const OF_FORM = new RegExp(
  `((?:${WORD}\\s+){0,3})(${HEAD})\\s+(?:of|on|for)\\s+(?:the\\s+)?(${WORD}(?:${JOIN}${WORD})*)`,
  "g",
);
/** "<Words> Department": the words before the head (any run ending at it is tried). */
const BEFORE_FORM = new RegExp(`((?:${WORD}${JOIN}){1,7})(${HEAD})\\b`, "g");

/** The federal executive departments' keys: a state or city agency with one needs its place named. */
const FEDERAL_KEYS = new Set([
  "agriculture",
  "commerce",
  "defense",
  "education",
  "energy",
  "health human services",
  "homeland security",
  "housing urban development",
  "interior",
  "justice",
  "labor",
  "transportation",
  "treasury",
  "veterans affairs",
]);

/** Punctuation a phrase can carry from the text: "Services’", "Department.". */
const TRAIL = /[’'.,-]+$/;

const FEDERAL_PREFIX = /\b(U\.?\s?S\.?|United States|Federal|federal|US)\s*$/;

interface Candidate {
  phrase: string;
  key: string;
  prefix: string;
}

/** Every phrase in a text that could be an agency's name, with its key. */
function candidates(text: string, key: (name: string) => string): Candidate[] {
  const out: Candidate[] = [];
  const joiner = /^(and|of|for|on|the|&)$/i;
  for (const m of text.matchAll(OF_FORM)) {
    const prefix = text.slice(Math.max(0, m.index - 30), m.index) + (m[1] ?? "");
    const full = m[0].slice((m[1] ?? "").length).split(/\s+/);
    const tail = capture(m, 3).split(/\s+/).length;
    // Longest first: "Human Services Office of Inspector General" tries itself, then shorter runs.
    for (let cut = 0; cut < tail; cut++) {
      const words = full.slice(0, full.length - cut);
      if (joiner.test(lastOf(words))) continue;
      const phrase = words.join(" ").replace(TRAIL, "");
      out.push({ phrase, key: key(phrase), prefix });
    }
  }
  for (const m of text.matchAll(BEFORE_FORM)) {
    const words = capture(m, 1).trim().split(/\s+/);
    for (let s = 0; s < words.length; s++) {
      if (joiner.test(itemAt(words, s))) continue;
      const phrase = [...words.slice(s), capture(m, 2)].join(" ").replace(TRAIL, "");
      const prefix = `${text.slice(Math.max(0, m.index - 30), m.index)}${words.slice(0, s).join(" ")}`;
      out.push({ phrase, key: key(phrase), prefix });
    }
  }
  return out;
}

export function findingRefs(
  layers: PlaceLayers,
  agencies: readonly AgencyEntry[],
  key: (name: string) => string,
): { byAgency: Map<string, AgencyFindingRef[]>; unattributed: number } {
  // Each agency's keys: every layer's spellings and its display name.
  const owner = new Map<string, string>();
  const clash = new Set<string>();
  for (const a of agencies) {
    const names = [
      a.name,
      ...(a.checkbook?.names ?? []),
      ...(a.budget?.names ?? []),
      ...(a.payroll?.names ?? []),
    ];
    for (const k of new Set(names.map(key))) {
      if (k === "") continue;
      if (owner.has(k) && owner.get(k) !== a.slug) clash.add(k);
      owner.set(k, a.slug);
    }
  }
  for (const k of clash) owner.delete(k);
  const placeWords = new RegExp(
    `\\b(${[...layers.words, "State", "City", "state", "city", "State's", "City's"]
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|")})[’']?s?\\s*$`,
    "i",
  );
  const byAgency = new Map<string, AgencyFindingRef[]>();
  let unattributed = 0;
  for (const audit of layers.findings?.audits ?? [])
    for (const f of audit.findings) {
      const text = `${f.summary ?? ""} ${f.excerpt}`;
      const hits = new Map<string, string>();
      for (const c of candidates(text, key)) {
        const slug = owner.get(c.key);
        if (slug === undefined || hits.has(slug)) continue;
        if (FEDERAL_PREFIX.test(c.prefix.trimEnd())) continue;
        if (FEDERAL_KEYS.has(c.key) && !placeWords.test(c.prefix.trimEnd())) continue;
        hits.set(slug, c.phrase);
      }
      if (hits.size === 0) unattributed++;
      for (const [slug, phrase] of hits)
        byAgency.set(slug, [
          ...(byAgency.get(slug) ?? []),
          {
            reportId: audit.reportId,
            referenceNumber: f.referenceNumber,
            phrase,
            how: "normalized",
          },
        ]);
    }
  return { byAgency, unattributed };
}
