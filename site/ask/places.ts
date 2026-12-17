// Finding the place a question is about, by the names people use: "Portland, OR", "the City of
// Houston", "MN", "Washington DC", "the federal government". One match, or the candidates.
import type { AskIndexEntry, AskPlace, AskScope } from "./facts.ts";
import type { Facts, ToolError } from "./tools/define.ts";

const STATE_HINT = /\b(state|state government|commonwealth)\b/;

/** A name folded for matching: no accents, case or punctuation; "Saint" as "st". */
export function norm(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\bsaint\b/g, "st")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const FEDERAL_WORDS = new Set([
  "us",
  "usa",
  "united states",
  "federal",
  "federal government",
  "the federal government",
  "national",
  "the us",
  "us government",
  "united states government",
]);

/** A place by name, "Name, ST", "Name, State", slug or id: one match, or the candidates. */
export function resolvePlace(
  facts: Facts,
  query: string,
): { place: AskIndexEntry } | { error: string; candidates: string[] } {
  const raw = norm(query.replace(/^(the )?(city|state|commonwealth) of /i, ""));
  if (raw === "") return { error: "Name a place.", candidates: [] };
  const all = facts.index;
  const byId = all.find((p) => p.id === query.trim() || p.slug === query.trim().toLowerCase());
  if (byId !== undefined) return { place: byId };
  if (FEDERAL_WORDS.has(raw)) {
    const us = all.find((p) => p.kind === "federal");
    if (us !== undefined) return { place: us };
  }
  if (/^(washington )?d ?c$|^washington d c$|^district of columbia$/.test(raw)) {
    const dc = all.find((p) => p.id === "11");
    if (dc !== undefined) return { place: dc };
  }
  // A trailing state, by code or name: "Portland, OR", "Charleston West Virginia".
  const exact = all.filter((p) => norm(p.name) === raw);
  if (exact.length === 1 && exact[0] !== undefined) return { place: exact[0] };
  // The longest tail wins, so "West Virginia" isn't read as "Virginia".
  let name = raw;
  let state: string | null = null;
  let longest = 0;
  for (const s of all.filter((p) => p.kind === "state"))
    for (const tail of [norm(s.name), (s.code ?? "").toLowerCase()])
      if (tail.length > longest && raw.endsWith(` ${tail}`) && raw.length > tail.length + 1) {
        longest = tail.length;
        name = raw.slice(0, -tail.length - 1).trim();
        state = s.name;
      }
  const wantsState = STATE_HINT.test(norm(query));
  let hits = all.filter(
    (p) => norm(p.name) === name && (state === null || p.state === state || p.name === state),
  );
  if (hits.length === 0 && name.endsWith(" city"))
    hits = all.filter((p) => p.kind === "city" && norm(p.name) === name.slice(0, -5));
  if (hits.length === 0 && name.length === 2 && state === null)
    hits = all.filter((p) => p.kind === "state" && (p.code ?? "").toLowerCase() === name);
  if (hits.length === 0)
    hits = all.filter(
      (p) =>
        norm(p.name).startsWith(name) && name.length >= 3 && (state === null || p.state === state),
    );
  if (hits.length > 1 && wantsState) hits = hits.filter((p) => p.kind === "state");
  if (hits.length > 1) {
    const states = hits.filter((p) => p.kind === "state");
    // "New York" is the state; the city is "New York City".
    if (states.length === 1 && norm(states[0]?.name ?? "") === name) hits = states;
  }
  const only = hits[0];
  if (hits.length === 1 && only !== undefined) return { place: only };
  if (hits.length > 1)
    return {
      error: `More than one place matches "${query}". Ask again with the state.`,
      candidates: hits.map(placeLabel),
    };
  return {
    error: `This site has no place called "${query}". It covers the federal government, every state and DC, and about 65 large cities.`,
    candidates: [],
  };
}

/** "Portland, OR" for a city; a state or the federal government by name. */
export const placeLabel = (p: AskIndexEntry): string =>
  p.kind === "city" ? `${p.name}, ${p.code ?? ""}` : p.name;

/** A place and its figures by name, or an error the model can read. */
export function findPlace(facts: Facts, query: string): AskPlace | ToolError {
  const found = resolvePlace(facts, query);
  if ("error" in found) return { error: found.error, candidates: found.candidates };
  const place = facts.place(found.place.id);
  return place ?? { error: `No data file for ${found.place.name}.` };
}

/** The level of government asked for, or the place's main one. */
export function scopeOf(place: AskPlace, wanted: string | undefined): AskScope | ToolError {
  const scope = place.scopes.find((s) => s.scope === wanted) ?? place.scopes[0];
  if (scope === undefined) return { error: `${place.name} has no Census or Treasury figures.` };
  return scope;
}

/** Whose figures these are: "Minnesota's state government". */
export const who = (place: AskPlace, scope: AskScope): string =>
  place.kind === "federal"
    ? "The federal government"
    : scope.scope === "state_and_local"
      ? `${place.name}'s state and local governments together`
      : scope.scope === "state_government"
        ? `${place.name}'s state government`
        : `${place.name}'s ${scope.label.toLowerCase()}`;
