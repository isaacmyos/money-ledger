// Which covered government a pass-through name is: exact after one normalization, or listed in the
// reviewed alias file (aliases.json). Nothing is scored or guessed; a name that starts like a
// covered government's but isn't accepted is listed in docs/findings-subrecipients-report.md.
//
// The normalization (docs/findings-method.md, "Subrecipients"):
// 1. Accents, case, apostrophes and punctuation go; "&" is "and"; spaces collapse.
// 2. Spelled-out forms of a few abbreviations: "dept" is "department", "div" "division", ...
// 3. A leading "the" goes, and the place's own forms are rewritten at the start of the name:
//    "state of X", "commonwealth of X" and "X state of" are "X"; "X city of", "city and county of
//    X" and the consolidated governments' names are "city of X"; "government of the district of
//    columbia", "washington dc" and a leading "dc" are "district of columbia"; "nys" is "new york
//    state".
// 4. A leading two-letter postal code is the state's name, and the match then counts only for a
//    subrecipient in that state ("LA Department of ..." is Louisiana's only for a Louisiana
//    auditee).
// 5. "state" right after a state's name is dropped when an office word follows ("Illinois State
//    Board of Education" is "illinois board of education").
//
// The rules, on the normalized name N:
// - a state: N is X, or N is X followed by an office word (OFFICE_WORDS), or the name was filed as
//   "State of X ..." (or "Commonwealth of X ...", "X, State of, ...") whatever follows;
// - a city: N is "city of C" or starts with "city of C ", or N is C, or N is C followed by an
//   office word, and the subrecipient is in the city's state (cities share names across states).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { STATES } from "../../census/states.ts";
import { parseJson } from "../../../shared/read-json.ts";
import type { Target } from "./targets.ts";

/** Words that, right after a government's name, make the name one of its offices. */
export const OFFICE_WORDS: ReadonlySet<string> = new Set([
  "department",
  "departments",
  "office",
  "division",
  "board",
  "commission",
  "bureau",
  "cabinet",
  "agency",
  "administration",
  "governor",
  "governors",
  "secretary",
  "attorney",
  "executive",
  "treasurer",
  "comptroller",
  "auditor",
  "legislature",
  "supreme",
  "judicial",
  "mayor",
  "mayors",
]);

/** Abbreviations spelled out, word by word. Only ones that mean one thing in these names. */
const SPELL: Readonly<Record<string, string>> = {
  dept: "department",
  depts: "departments",
  dpt: "department",
  deptartment: "department",
  div: "division",
  ofc: "office",
  bd: "board",
  cmsn: "commission",
  govt: "government",
};

/** Consolidated governments' own names, normalized, and the city each is. */
const CITY_FORMS: readonly [string, string][] = [
  ["municipality of anchorage", "anchorage"],
  ["metropolitan government of nashville and davidson county", "nashville"],
  ["metro government of nashville and davidson county", "nashville"],
  ["louisville jefferson county metro government", "louisville"],
  ["louisville metro government", "louisville"],
  ["city of new york", "new york city"],
];

const POSTAL = new Map(STATES.map((s) => [s.postal.toLowerCase(), s.name.toLowerCase()]));

function basic(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w !== "")
    .map((w) => SPELL[w] ?? w);
  if (words[0] === "the") words.shift();
  return words.join(" ");
}

export interface Normalized {
  /** The normalized name. */
  name: string;
  /** The postal code it began with, when step 4 spelled one out. */
  postal: string | null;
  /** Whether it was filed as "State of X ...", "Commonwealth of X ..." or "X, State of, ...". */
  stateOf: boolean;
}

/** Steps 1 to 4. The place-specific step 5 is in `matchState`. */
export function normalize(raw: string): Normalized {
  let n = basic(raw);
  let postal: string | null = null;
  const stateOf = /^(state|commonwealth) of /.test(n) || /^[a-z ]+? state of\b/.test(n);
  const rewrite = (from: RegExp, to: string): void => {
    n = n.replace(from, to);
  };
  rewrite(/^nys\b/, "new york state");
  rewrite(/^government of the district of columbia\b/, "district of columbia");
  rewrite(/^washington d ?c\b/, "district of columbia");
  // "DC" alone names only the District: no postal-code limit, unlike "LA" or "IN".
  rewrite(/^d ?c\b/, "district of columbia");
  rewrite(/^(state|commonwealth) of /, "");
  for (const [form, city] of CITY_FORMS)
    if (n === form || n.startsWith(`${form} `)) n = `city of ${city}${n.slice(form.length)}`;
  rewrite(/^city and county of /, "city of ");
  const first = n.split(" ")[0] ?? "";
  // "LA County ..." and "IN Care of ..." stay as they are: only a code followed by more words.
  if (first.length === 2 && POSTAL.has(first) && n.length > 3) {
    postal = first.toUpperCase();
    n = `${POSTAL.get(first)}${n.slice(2)}`;
  }
  return { name: n, postal, stateOf };
}

const startsWithWord = (n: string, head: string): string | null =>
  n === head ? "" : n.startsWith(`${head} `) ? n.slice(head.length + 1) : null;

/** The inverted forms: "X, State of, ..." and "Houston, City of". */
function uninvert(n: string, head: string, word: "state" | "city"): string {
  const rest = startsWithWord(n, `${head} ${word} of`);
  if (rest === null) return n;
  return word === "state"
    ? rest === ""
      ? head
      : `${head} ${rest}`
    : `city of ${head}${rest === "" ? "" : ` ${rest}`}`;
}

const officeNext = (rest: string): boolean => OFFICE_WORDS.has(rest.split(" ")[0] ?? "");

export function matchState(n: Normalized, state: Target, auditeeState: string | null): boolean {
  if (n.postal !== null && n.postal !== auditeeState) return false;
  const x = state.name.toLowerCase();
  const name = uninvert(n.name, x, "state");
  let rest = startsWithWord(name, x);
  if (rest === null) return false;
  // "State of X" names the state government, whatever office follows.
  if (rest === "" || n.stateOf) return true;
  if (rest.startsWith("state ") && officeNext(rest.slice(6))) rest = rest.slice(6);
  return officeNext(rest);
}

export function matchCity(n: Normalized, city: Target, auditeeState: string | null): boolean {
  if (auditeeState !== city.postal || n.postal !== null) return false;
  const c = city.name.toLowerCase();
  const name = uninvert(n.name, c, "city");
  if (startsWithWord(name, `city of ${c}`) !== null) return true;
  const rest = startsWithWord(name, c);
  return rest !== null && (rest === "" || officeNext(rest));
}

/** One reviewed alias: a normalized name accepted for a place, optionally only for its auditees. */
const aliasEntry = z.strictObject({
  name: z.string().min(1), // normalized, as `normalize` gives it
  auditeeState: z.string().length(2).optional(),
  reason: z.string().min(1),
});
export const aliasFile = z.strictObject({
  about: z.string(),
  reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  places: z.record(z.string().regex(/^\d{2}(\d{5})?$/), z.array(aliasEntry)),
});
export type AliasFile = z.infer<typeof aliasFile>;

export const ALIAS_PATH = join(import.meta.dirname, "aliases.json");

export function readAliases(path = ALIAS_PATH): AliasFile {
  return parseJson(readFileSync(path, "utf8"), aliasFile, path);
}

export type How = "normalized" | "alias";

export interface Matcher {
  /** The covered governments a pass-through name is, for an auditee in `auditeeState`. */
  match: (raw: string, auditeeState: string | null) => { target: Target; how: How }[];
}

export function matcher(all: readonly Target[], aliases: AliasFile): Matcher {
  const alias = new Map<string, { target: Target; auditeeState: string | undefined }[]>();
  for (const [placeId, entries] of Object.entries(aliases.places)) {
    const target = all.find((t) => t.placeId === placeId);
    if (target === undefined) throw new Error(`aliases.json: unknown place ${placeId}`);
    for (const e of entries) {
      if (normalize(e.name).name !== e.name)
        throw new Error(`aliases.json: "${e.name}" is not in normalized form`);
      alias.set(e.name, [...(alias.get(e.name) ?? []), { target, auditeeState: e.auditeeState }]);
    }
  }
  const cache = new Map<string, { target: Target; how: How }[]>();
  return {
    match(raw, auditeeState) {
      const key = `${raw}\u0000${auditeeState ?? ""}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const n = normalize(raw);
      const out: { target: Target; how: How }[] = [];
      for (const t of all) {
        const ok =
          t.kind === "state" ? matchState(n, t, auditeeState) : matchCity(n, t, auditeeState);
        if (ok) out.push({ target: t, how: "normalized" });
      }
      // An alias keeps the normalization's limits: a name begun with a postal code counts only
      // for an auditee in that state, and a city's only for an auditee in the city's state.
      for (const a of alias.get(n.name) ?? [])
        if (
          (a.auditeeState === undefined || a.auditeeState === auditeeState) &&
          (n.postal === null || n.postal === auditeeState) &&
          (a.target.kind === "state" || a.target.postal === auditeeState) &&
          !out.some((o) => o.target === a.target)
        )
          out.push({ target: a.target, how: "alias" });
      cache.set(key, out);
      return out;
    },
  };
}
