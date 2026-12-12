// States that share a border, by postal slug: the common comparisons, pre-rendered so they work
// without JavaScript. Alaska and Hawaii share no border; each is paired with its nearest
// counterpart so every state has at least one ready comparison.
const BORDERS: Record<string, readonly string[]> = {
  al: ["fl", "ga", "ms", "tn"],
  ak: ["wa", "hi"],
  az: ["ca", "co", "nm", "nv", "ut"],
  ar: ["la", "mo", "ms", "ok", "tn", "tx"],
  ca: ["az", "nv", "or"],
  co: ["az", "ks", "ne", "nm", "ok", "ut", "wy"],
  ct: ["ma", "ny", "ri"],
  de: ["md", "nj", "pa"],
  dc: ["md", "va"],
  fl: ["al", "ga"],
  ga: ["al", "fl", "nc", "sc", "tn"],
  hi: ["ak"],
  id: ["mt", "nv", "or", "ut", "wa", "wy"],
  il: ["ia", "in", "ky", "mo", "wi"],
  in: ["il", "ky", "mi", "oh"],
  ia: ["il", "mn", "mo", "ne", "sd", "wi"],
  ks: ["co", "mo", "ne", "ok"],
  ky: ["il", "in", "mo", "oh", "tn", "va", "wv"],
  la: ["ar", "ms", "tx"],
  me: ["nh"],
  md: ["dc", "de", "pa", "va", "wv"],
  ma: ["ct", "nh", "ny", "ri", "vt"],
  mi: ["in", "oh", "wi"],
  mn: ["ia", "nd", "sd", "wi"],
  ms: ["al", "ar", "la", "tn"],
  mo: ["ar", "ia", "il", "ks", "ky", "ne", "ok", "tn"],
  mt: ["id", "nd", "sd", "wy"],
  ne: ["co", "ia", "ks", "mo", "sd", "wy"],
  nv: ["az", "ca", "id", "or", "ut"],
  nh: ["ma", "me", "vt"],
  nj: ["de", "ny", "pa"],
  nm: ["az", "co", "ok", "tx"],
  ny: ["ct", "ma", "nj", "pa", "vt"],
  nc: ["ga", "sc", "tn", "va"],
  nd: ["mn", "mt", "sd"],
  oh: ["in", "ky", "mi", "pa", "wv"],
  ok: ["ar", "co", "ks", "mo", "nm", "tx"],
  or: ["ca", "id", "nv", "wa"],
  pa: ["de", "md", "nj", "ny", "oh", "wv"],
  ri: ["ct", "ma"],
  sc: ["ga", "nc"],
  sd: ["ia", "mn", "mt", "nd", "ne", "wy"],
  tn: ["al", "ar", "ga", "ky", "mo", "ms", "nc", "va"],
  tx: ["ar", "la", "nm", "ok"],
  ut: ["az", "co", "id", "nv", "wy"],
  vt: ["ma", "nh", "ny"],
  va: ["dc", "ky", "md", "nc", "tn", "wv"],
  wa: ["id", "or"],
  wv: ["ky", "md", "oh", "pa", "va"],
  wi: ["ia", "il", "mi", "mn"],
  wy: ["co", "id", "mt", "ne", "sd", "ut"],
};

/** A few pairs people ask about that don't share a border: the largest states. */
const POPULAR: readonly (readonly [string, string])[] = [
  ["ca", "tx"],
  ["fl", "ny"],
  ["ca", "ny"],
  ["fl", "tx"],
];

export function neighbors(slug: string): readonly string[] {
  return BORDERS[slug] ?? [];
}

/** The compare page path for a set of states: "/compare/ia-mn/". Order doesn't matter. */
export function comparePath(slugs: readonly string[], scope?: "state_government"): string {
  const key = [...slugs].sort().join("-");
  return scope === undefined ? `/compare/${key}/` : `/compare/${key}/state-government/`;
}

/** Every pre-rendered pair, each once, sorted, limited to slugs that exist. */
export function commonPairs(existing: ReadonlySet<string>): [string, string][] {
  const keys = new Set<string>();
  const pairs: [string, string][] = [];
  const add = (a: string, b: string) => {
    if (!existing.has(a) || !existing.has(b) || a === b) return;
    const [x, y] = [a, b].sort() as [string, string];
    const key = `${x}-${y}`;
    if (keys.has(key)) return;
    keys.add(key);
    pairs.push([x, y]);
  };
  for (const [a, list] of Object.entries(BORDERS)) for (const b of list) add(a, b);
  for (const [a, b] of POPULAR) add(a, b);
  return pairs.sort((p, q) => p.join("-").localeCompare(q.join("-")));
}
