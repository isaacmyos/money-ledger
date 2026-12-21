import { firstOf } from "../../shared/must.ts";
// The header search's matching and ranking, with no DOM, so interactions.ts can bundle it and the
// unit tests can run it (tests/ui/search-rank.test.ts). Two indexes feed it: the site's own
// (/data/search.json: places and the national pages, site/pages/search-data.ts) and, on a place's
// pages, that place's (/data/search/<id>.json: its agencies, payees, job titles, local
// governments and tabs, site/pages/place-search.ts), fetched the first time search has focus.

/** The groups results are shown in, and their order when two groups match equally well. */
export type Kind = "place" | "agency" | "payee" | "job" | "local" | "page";
export const KINDS: readonly Kind[] = ["place", "agency", "payee", "job", "local", "page"];
export const KIND_LABELS: Readonly<Record<Kind, string>> = {
  place: "Places",
  agency: "Agencies",
  payee: "Payees",
  job: "Jobs",
  local: "Local governments",
  page: "Pages",
};

/** A row of /data/search.json: a place, or (with "s") one of the site's national pages. */
export type SiteEntry = [name: string, sub: string, value: string, href: string, site?: "s"];

/** A row of a place's index: its address is under the index's `base` unless it starts with "/";
 *  without one it points to its kind's table, searched for the name. */
export type PlaceRow = [kind: PlaceKind, name: string, sub: string, href?: string];
export type PlaceKind = "a" | "p" | "j" | "l" | "t";
const PLACE_KINDS: Readonly<Record<PlaceKind, Kind>> = {
  a: "agency",
  p: "payee",
  j: "job",
  l: "local",
  t: "page",
};

/** /data/search/<id>.json. */
export interface PlaceIndex {
  /** The place's name: "Search every payee in Minnesota". */
  name: string;
  /** The place's pages, "/mn/": rows' addresses are written under it, to keep the file small. */
  base: string;
  /** Group labels in the place's own words ("Cost centers and departments", "Job categories"). */
  labels: Partial<Record<Kind, string>>;
  /** Each kind's table, which fills its search field from "?q=": where a row without an address
   *  points, and (for payees) the "every payee" row. */
  find: Partial<Record<"a" | "p" | "j" | "l", string>>;
  rows: PlaceRow[];
}

export interface Row {
  kind: Kind;
  name: string;
  sub: string;
  value: string;
  href: string;
}

export const fromSite = (e: SiteEntry): Row => ({
  kind: e[4] === "s" ? "page" : "place",
  name: e[0],
  sub: e[1],
  value: e[2],
  href: e[3],
});

/** The table a kind's rows point to, searched for a name. */
export const findHref = (table: string, name: string): string =>
  `${table}?q=${encodeURIComponent(name)}`;

export function fromPlace(index: PlaceIndex): Row[] {
  return index.rows.flatMap(([k, name, sub, href]) => {
    const table = k === "t" ? undefined : index.find[k];
    const own = href === undefined || href.startsWith("/") ? href : `${index.base}${href}`;
    const to = own ?? (table === undefined ? undefined : findHref(table, name));
    return to === undefined ? [] : [{ kind: PLACE_KINDS[k], name, sub, value: "", href: to }];
  });
}

/** Lower case, accents and punctuation set aside, "&" read as "and": "Saint Paul's" ~ "saint pauls". */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * How well a row matches what was typed, best first: 0 the name is exactly it, 1 the name starts
 * with it, 2 every word typed starts a word of the name, 3 every word typed is somewhere in the
 * name or the line under it. Null when a word is missing.
 */
export function score(name: string, sub: string, query: string): number | null {
  const q = fold(query);
  if (q === "") return null;
  const n = fold(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = q.split(" ");
  const nameWords = n.split(" ");
  if (words.every((w) => nameWords.some((nw) => nw.startsWith(w)))) return 2;
  const hay = ` ${n} ${fold(sub)}`;
  return words.every((w) => hay.includes(w)) ? 3 : null;
}

export interface Group {
  kind: Kind;
  label: string;
  rows: Row[];
  /** Matches before the cap. */
  total: number;
}

/**
 * The matches, grouped by kind. Within a group, better matches first, then the index's own order
 * (largest first); groups in KINDS order, except that a group with an exact or leading match
 * comes before groups with only weaker ones. At most `perGroup` rows a group.
 */
export function rank(
  rows: readonly Row[],
  query: string,
  perGroup: number,
  labels: Partial<Record<Kind, string>> = {},
): Group[] {
  const scored = new Map<Kind, { row: Row; s: number; i: number }[]>();
  rows.forEach((row, i) => {
    const s = score(row.name, row.sub, query);
    if (s === null) return;
    const list = scored.get(row.kind) ?? [];
    list.push({ row, s, i });
    scored.set(row.kind, list);
  });
  const groups = KINDS.flatMap((kind, order) => {
    const list = scored.get(kind);
    if (list === undefined) return [];
    list.sort((a, b) => a.s - b.s || a.i - b.i);
    const best = Math.min(firstOf(list).s, 2);
    return [{ order, best, list }];
  });
  groups.sort((a, b) => a.best - b.best || a.order - b.order);
  return groups.map(({ list }) => {
    const kind = firstOf(list).row.kind;
    return {
      kind,
      label: labels[kind] ?? KIND_LABELS[kind],
      rows: list.slice(0, perGroup).map((x) => x.row),
      total: list.length,
    };
  });
}

/** What a screen reader hears after typing: "12 results: 2 places, 10 payees". */
export function countWords(groups: readonly Group[]): string {
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);
  if (shown === 0) return "No results";
  const parts = groups.map((g) => `${g.rows.length} in ${g.label}`);
  return `${shown} result${shown === 1 ? "" : "s"}: ${parts.join(", ")}`;
}
