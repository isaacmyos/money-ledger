// Every place the site covers, read from the states table and data/cities.json; the one rule for
// naming a place's folder in a per-place pipeline (pipeline/budgets/, checkbooks/, payroll/,
// capital/, contracts/, tax-breaks/): its slug with "/" as "-", so "mn", "ca-san-francisco",
// "la" (Louisiana) and "ca-los-angeles" can't collide; and the one way a command line names a
// place: its id ("4805000", "27"), its slug or folder ("tx/austin", "tx-austin", "mn"), a state's
// postal code ("MN") or its name ("Austin").
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { STATES } from "../census/states.ts";
import { cityList } from "../cities/list.ts";
import { parseJson } from "../../shared/read-json.ts";
import { firstOf } from "../../shared/must.ts";

export interface Place {
  id: string;
  name: string;
  kind: "federal" | "state" | "city";
  slug: string;
  /** The state's postal code ("MN"), or the city's state's. */
  postal: string;
}

/** The 50 states and DC, the covered cities (data/cities.json) and the federal government. */
export function loadPlaces(root: string): Place[] {
  const states: Place[] = STATES.map((s) => ({
    id: s.fips,
    name: s.name,
    kind: "state",
    slug: s.postal.toLowerCase(),
    postal: s.postal,
  }));
  const path = join(root, "data", "cities.json");
  const cities: Place[] = existsSync(path)
    ? parseJson(readFileSync(path, "utf8"), cityList, path).cities.map((c) => ({
        id: c.id,
        name: c.name,
        kind: "city",
        slug: c.slug,
        postal: c.state,
      }))
    : [];
  const federal: Place = {
    id: "us",
    name: "United States",
    kind: "federal",
    slug: "us",
    postal: "",
  };
  return [federal, ...states, ...cities];
}

/** A place's folder in a per-place pipeline: "mn", "ca-san-francisco". */
export const placeFolder = (place: Pick<Place, "slug">): string => place.slug.replace("/", "-");

/** Each repository's place directory, read once. */
const directories = new Map<string, Place[]>();

/** The folder of place `id` in a per-place pipeline; the id itself for a place not listed. */
export function folderOf(root: string, id: string): string {
  let places = directories.get(root);
  if (places === undefined) {
    places = loadPlaces(root);
    directories.set(root, places);
  }
  const place = places.find((p) => p.id === id);
  return place === undefined ? id : placeFolder(place);
}

/** Lowercase letters and digits only: "San Francisco", "san-francisco" and "sanfrancisco" match. */
const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A place's name for a summary line: "Austin, TX (4805000)", "Minnesota (27)". */
export function placeLabel(places: readonly Place[], id: string): string {
  const p = places.find((x) => x.id === id);
  if (p === undefined) return id;
  return p.kind === "city" ? `${p.name}, ${p.postal} (${id})` : `${p.name} (${id})`;
}

/**
 * The place id a command line means. Throws with the candidates when a name is ambiguous
 * (Portland) or unknown; a well-formed id the directory doesn't list is passed through, for the
 * script's own check.
 */
export function resolvePlace(places: readonly Place[], text: string): string {
  const t = text.trim();
  if (/^(\d{2}|\d{7}|us)$/i.test(t)) return t.toLowerCase();
  const lower = t.toLowerCase();
  const exact = places.filter(
    (p) =>
      p.slug === lower ||
      placeFolder(p) === lower ||
      (p.kind === "state" && p.postal.toLowerCase() === lower),
  );
  if (exact.length === 1) return firstOf(exact).id;
  const named = places.filter(
    (p) => squash(p.name) === squash(t) || squash(p.slug.split("/").pop() ?? "") === squash(t),
  );
  if (named.length === 1) return firstOf(named).id;
  if (named.length > 1)
    throw new Error(
      `"${text}" could be ${named.map((p) => `${p.slug} (${p.id})`).join(" or ")}: give the slug or the id`,
    );
  throw new Error(
    `No place "${text}": give an id (4805000, 27), a slug (tx/austin, mn), a postal code (MN) or a name`,
  );
}
