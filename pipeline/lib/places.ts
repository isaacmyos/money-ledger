// Every place the site covers, read from the states table and data/cities.json, and the one rule
// for naming a place's folder in a per-place pipeline (pipeline/budgets/, checkbooks/, payroll/,
// capital/, contracts/, tax-breaks/): its slug with "/" as "-", so "mn", "ca-san-francisco",
// "la" (Louisiana) and "ca-los-angeles" can't collide.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { STATES } from "../census/states.ts";
import { cityList } from "../cities/list.ts";
import { parseJson } from "./read-json.ts";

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
