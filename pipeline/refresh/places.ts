// Every place the site covers, and the one way the refresh command names a place: `--place`
// followed by its id ("4805000", "27"), its slug ("tx/austin", "mn"), a state's postal code
// ("MN"), its name ("Austin", "san-francisco") or a layer's folder for it ("sf"). The command
// turns that into the spelling each script takes (the registry's `run.place`).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { STATES } from "../census/states.ts";
import { cityList } from "../cities/list.ts";
import { parseJson } from "../lib/read-json.ts";
import type { Layer } from "../layers.ts";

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

/** Lowercase letters and digits only: "San Francisco", "san-francisco" and "sanfrancisco" match. */
const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A place's name for a summary line: "Austin, TX (4805000)", "Minnesota (27)". */
export function placeLabel(places: readonly Place[], id: string): string {
  const p = places.find((x) => x.id === id);
  if (p === undefined) return id;
  return p.kind === "city" ? `${p.name}, ${p.postal} (${id})` : `${p.name} (${id})`;
}

/**
 * The place id a user means. Throws with the candidates when a name is ambiguous (Portland) or
 * unknown; a well-formed id the directory doesn't list is passed through, for a layer's own check.
 */
export function resolvePlace(places: readonly Place[], text: string, layer?: Layer): string {
  const t = text.trim();
  if (/^(\d{2}|\d{7}|us)$/i.test(t)) return t.toLowerCase();
  const lower = t.toLowerCase();
  const exact = places.filter(
    (p) => p.slug === lower || (p.kind === "state" && p.postal.toLowerCase() === lower),
  );
  const folder = Object.entries(layer?.run?.folders ?? {}).find(([, f]) => f === lower)?.[0];
  // "la" is Louisiana's postal code and the checkbook and payroll folder of Los Angeles.
  if (folder !== undefined && exact.length === 1 && exact[0]!.id !== folder)
    throw new Error(
      `"${text}" could be ${placeLabel(places, exact[0]!.id)} or ${layer?.id}'s folder ${lower}, ${placeLabel(places, folder)}: give the id`,
    );
  if (exact.length === 1) return exact[0]!.id;
  if (folder !== undefined) return folder;
  const named = places.filter(
    (p) => squash(p.name) === squash(t) || squash(p.slug.split("/").pop() ?? "") === squash(t),
  );
  if (named.length === 1) return named[0]!.id;
  if (named.length > 1)
    throw new Error(
      `"${text}" could be ${named.map((p) => `${p.slug} (${p.id})`).join(" or ")}: give the slug or the id`,
    );
  throw new Error(
    `No place "${text}": give an id (4805000, 27), a slug (tx/austin, mn), a postal code (MN) or a name`,
  );
}
