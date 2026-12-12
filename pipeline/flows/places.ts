// Place lists come from the Census worker's files in data/places/, never from a hard-coded table.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PLACES_DIR } from "./config.ts";

export interface PlaceRef {
  id: string;
  name: string;
  kind: "state" | "city";
  stateCode: string; // postal code, from the slug ("mn/minneapolis" -> "MN")
  slug: string;
  population: Record<string, number>;
}

export function readPlaces(kind: "state" | "city", dir = PLACES_DIR): PlaceRef[] {
  if (!existsSync(dir)) return [];
  const out: PlaceRef[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".json")) continue;
    const parsed = JSON.parse(readFileSync(join(dir, name), "utf8")) as {
      place?: {
        id: string;
        name: string;
        kind: string;
        slug: string;
        population: Record<string, number>;
      };
    };
    const place = parsed.place;
    if (!place || place.kind !== kind) continue;
    const stateCode = place.slug.split("/")[0]!.toUpperCase();
    if (!/^[A-Z]{2}$/.test(stateCode))
      throw new Error(`Cannot read a state code from slug ${place.slug}`);
    out.push({
      id: place.id,
      name: place.name,
      kind,
      stateCode,
      slug: place.slug,
      population: place.population,
    });
  }
  return out;
}
