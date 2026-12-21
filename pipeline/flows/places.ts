// Place lists come from the Census worker's files in data/places/, never from a hard-coded table.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PLACES_DIR } from "./config.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";
import { firstOf } from "../../shared/must.ts";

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
    const parsed = readJson(
      join(dir, name),
      z.object({
        place: z
          .object({
            id: z.string(),
            name: z.string(),
            kind: z.string(),
            slug: z.string(),
            population: z.record(z.string(), z.number()),
          })
          .optional(),
      }),
    );
    const place = parsed.place;
    if (!place || place.kind !== kind) continue;
    const stateCode = firstOf(place.slug.split("/")).toUpperCase();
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
