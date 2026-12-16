// The one normalization every agency name goes through before two layers' names are compared
// (docs/agencies-method.md). It only sets aside what never tells two agencies apart: case,
// punctuation, "&" against "and", "Department"/"Dept", "of"/"the"/"for", the place's own name
// ("Minnesota", "State of", "City of"), a few spelled-out abbreviations, and the order of an
// inverted name ("Dentistry, Board of" is "Board of Dentistry"). Two names match only when their
// keys are equal; nothing is scored or guessed.

/** Words that never tell agencies apart ("Office of the Governor" is the Governor's office). */
const DROP = new Set([
  "department",
  "dept",
  "dpt",
  "dep",
  "of",
  "the",
  "and",
  "for",
  "on",
  "agency",
  "office",
  "offices",
  "division",
  "div",
  "state",
  "city",
]);

/**
 * Head words: kept, but moved to the end, so "Board of Dentistry", "Dentistry Board" and
 * "Dentistry, Board of" are one key ("dentistry board").
 */
const HEADS = new Set(["board", "commission", "council", "authority", "bureau"]);

/** Abbreviations publishers use in agency names, spelled out. Only unambiguous ones. */
const SPELL: Readonly<Record<string, string>> = {
  bd: "board",
  brd: "board",
  cmsn: "commission",
  comm: "commission",
  ofc: "office",
  offc: "office",
  off: "office",
  auth: "authority",
  svcs: "services",
  svc: "services",
  srvcs: "services",
  servs: "services",
  hlth: "health",
  mgmt: "management",
  mgt: "management",
  admin: "administration",
  admn: "administration",
  govt: "government",
  ctr: "center",
  cntr: "center",
  assoc: "association",
  econ: "economic",
  devel: "development",
  dev: "development",
  employ: "employment",
  educ: "education",
  retire: "retirement",
  rehab: "rehabilitation",
  univ: "university",
  transp: "transportation",
  // Ordinals in words, as budgets spell judicial districts ("First Judicial District Court").
  first: "1st",
  second: "2nd",
  third: "3rd",
  fourth: "4th",
  fifth: "5th",
  sixth: "6th",
  seventh: "7th",
  eighth: "8th",
  ninth: "9th",
  tenth: "10th",
  eleventh: "11th",
  twelfth: "12th",
  thirteenth: "13th",
};

export interface PlaceWords {
  /** The place's name and postal code, set aside wherever they appear: "minnesota", "mn". */
  names: readonly string[];
}

/** The tokens of a name, lowercased, with "&" as "and" and possessives dropped. */
function tokens(name: string): string[] {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]s\b/g, "")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t !== "");
}

/**
 * The key two names are compared by. "HUMAN SERVICES, DEPARTMENT OF", "Human Services Dept",
 * "Minnesota Department of Human Services" and "Department of Human Services" all give
 * "human services".
 */
export function agencyKey(name: string, place: PlaceWords): string {
  const names = place.names.map(tokens).filter((r) => r.length > 0);
  // The place's own name is set aside wherever it appears, a multi-word one ("new jersey") as a
  // run of words, never word by word: "New Jersey Transit" loses "new jersey", "New Schools" keeps
  // "new".
  const words = new Set(names.filter((r) => r.length === 1).map((r) => r[0]!));
  let ts = tokens(name);
  for (const run of names.filter((r) => r.length > 1))
    for (let i = 0; i + run.length <= ts.length; i++)
      if (run.every((w, k) => ts[i + k] === w)) {
        ts = [...ts.slice(0, i), ...ts.slice(i + run.length)];
        i--;
      }
  const body: string[] = [];
  const heads: string[] = [];
  for (const t of ts.map((x) => SPELL[x] ?? x)) {
    if (DROP.has(t) || words.has(t)) continue;
    (HEADS.has(t) ? heads : body).push(t);
  }
  const key = [...body, ...heads.sort()].join(" ");
  // "Department of State" would key to nothing: its own word "state" (or "city") is its key.
  if (key === "")
    return ts
      .filter((t) => t === "state" || t === "city")
      .slice(0, 1)
      .join("");
  return key;
}
