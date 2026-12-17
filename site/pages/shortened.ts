// Names a checkbook's source cut off at a fixed width (polish pass, December 2026). Minnesota's
// export keeps 30 characters of an agency's name ("Council for MN of African Heri"), Missouri's
// and New Jersey's 30 of a payee's, Delaware's 40. Shown as the source has them, the last word
// reads as a typo; the page adds an ellipsis and says the source shortened it.
//
// A name counts as shortened only when all of these hold:
// - the source's names in that list stop at one width (at least three of them reach it, none go
//   past it), and this name is exactly that long;
// - it ends where no name could: on "of", "for", "and"..., on "&", "-" or ",", or on a fragment
//   that isn't a word in any other name the site has (every checkbook's names and every budget
//   line) but begins one ("Heri", "Heritage"; "CORPORAT", "Corporation").
// So a name that merely fills the width ("POWER AUTHORITY OF THE STATE OF NEW YORK") is shown as
// it is. The data keeps the source's text; only the page adds the ellipsis.
import type { CheckbookFile } from "../../schema/checkbook.ts";
import type { SiteData } from "./data.ts";
import { budgetsOf, layerFiles } from "./extras-data.ts";

const WORD = /[A-Za-z][A-Za-z']*/g;
const ENDS = new Set(["of", "for", "and", "the", "to", "in", "on", "at", "de", "by", "with"]);

const words = (name: string): string[] => (name.match(WORD) ?? []).map((w) => w.toLowerCase());

interface Lists {
  agencies: Set<string>;
  payees: Set<string>;
  /** Every name in the file, shown or as recorded. */
  all: Set<string>;
}

function lists(file: CheckbookFile): Lists {
  const out: Lists = { agencies: new Set(), payees: new Set(), all: new Set() };
  for (const y of file.years) {
    for (const a of y.byAgency) for (const n of a.originalNames) out.agencies.add(n);
    if ("rows" in y.payees)
      for (const p of y.payees.rows) for (const n of p.originalNames) out.payees.add(n);
    for (const a of y.byAgency) out.all.add(a.name);
    if ("rows" in y.payees) for (const p of y.payees.rows) out.all.add(p.name);
    if (Array.isArray(y.byCategory))
      for (const c of y.byCategory) for (const s of c.stateCategories) out.all.add(s.name);
  }
  for (const n of out.agencies) out.all.add(n);
  for (const n of out.payees) out.all.add(n);
  return out;
}

/** The width a source cuts a list's names at, or null when its names don't stop at one. */
function cutWidth(names: ReadonlySet<string>): number | null {
  let max = 0;
  let atMax = 0;
  for (const n of names) {
    if (n.length > max) {
      max = n.length;
      atMax = 1;
    } else if (n.length === max) atMax += 1;
  }
  return atMax >= 3 ? max : null;
}

interface Vocabulary {
  /** Every word, sorted, for prefix search. */
  sorted: string[];
  set: Set<string>;
  widths: Map<CheckbookFile, { agencies: number | null; payees: number | null }>;
}

const vocabularies = new WeakMap<SiteData, Vocabulary>();

/** Words from every name the site has, leaving out names that might themselves be cut. */
function vocabulary(data: SiteData): Vocabulary {
  const hit = vocabularies.get(data);
  if (hit !== undefined) return hit;
  const set = new Set<string>();
  const widths: Vocabulary["widths"] = new Map();
  for (const file of layerFiles(data, "checkbooks").values()) {
    const l = lists(file);
    const w = { agencies: cutWidth(l.agencies), payees: cutWidth(l.payees) };
    widths.set(file, w);
    for (const n of l.all) {
      if (n.length === w.agencies || n.length === w.payees) continue;
      for (const word of words(n)) set.add(word);
    }
  }
  for (const b of budgetsOf(data).values())
    for (const cycle of b.cycles)
      for (const s of cycle.snapshots)
        for (const t of s.tables)
          for (const line of t.lines) for (const w of words(line.name)) set.add(w);
  for (const f of data.places) for (const w of words(f.place.name)) set.add(w);
  const v: Vocabulary = { sorted: [...set].sort(), set, widths };
  vocabularies.set(data, v);
  return v;
}

/** True when some word in the vocabulary starts with this fragment and is longer. */
function beginsAWord(v: Vocabulary, fragment: string): boolean {
  let lo = 0;
  let hi = v.sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((v.sorted[mid] ?? "") <= fragment) lo = mid + 1;
    else hi = mid;
  }
  return (v.sorted[lo] ?? "").startsWith(fragment);
}

function endsCut(v: Vocabulary, name: string): boolean {
  const trimmed = name.trimEnd();
  if (/[&,-]$/.test(trimmed)) return true;
  const last = words(trimmed).at(-1);
  if (last === undefined) return false;
  if (ENDS.has(last)) return true;
  return !v.set.has(last) && beginsAWord(v, last);
}

const shortenedCache = new WeakMap<CheckbookFile, Set<string>>();

/** The names in a checkbook file that its source cut off, as the file has them. */
export function shortenedNames(data: SiteData, file: CheckbookFile): ReadonlySet<string> {
  const hit = shortenedCache.get(file);
  if (hit !== undefined) return hit;
  const v = vocabulary(data);
  const w = v.widths.get(file) ?? { agencies: null, payees: null };
  const l = lists(file);
  const out = new Set<string>();
  for (const [names, width] of [
    [l.agencies, w.agencies],
    [l.payees, w.payees],
  ] as const) {
    if (width === null) continue;
    for (const n of names) if (n.length === width && endsCut(v, n)) out.add(n);
  }
  shortenedCache.set(file, out);
  return out;
}

/** A name as text for the page: an ellipsis where the source cut it off. */
export function shownName(name: string, shortened: ReadonlySet<string>): string {
  return shortened.has(name) ? `${name.trimEnd()}…` : name;
}
