// A place's name as running text needs it. One place for the rules, so every page says them the
// same way: "the District of Columbia" inside a sentence (the District is one government, so it is
// "it", never "they"), possessives in one style, and consolidated city-counties by the name of
// their government ("the City and County of Denver", "Louisville Metro Government") rather than
// "Denver's city government".
import type { PlaceFile } from "../../schema/types.ts";

/** "the District of Columbia", but "Minnesota": the name as it reads inside a sentence. */
export function inSentence(name: string): string {
  return /^District\b/.test(name) ? `the ${name}` : name;
}

/**
 * The possessive in one style site-wide (AP): "Minnesota's", "Massachusetts'", "Texas'". A name
 * that already starts with "the" keeps it: "the District of Columbia's".
 */
export function possessive(text: string): string {
  return /s$/.test(text) ? `${text}'` : `${text}'s`;
}

/** First letter upper case, for a phrase that starts a sentence or a link. */
export function capitalFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "the District of Columbia's", "Minnesota's". */
export const possessiveName = (name: string): string => possessive(inSentence(name));

/**
 * Governments that are more than a city: consolidated city-counties and a municipality-borough.
 * `who` is the government in a sentence; `noun` replaces "city government" in labels.
 */
interface Government {
  who: string;
  noun: string;
}

const GOVERNMENTS: Readonly<Record<string, Government>> = {
  // Anchorage: the Municipality of Anchorage, a unified city and borough.
  "0203000": { who: "the Municipality of Anchorage", noun: "municipal government" },
  "0667000": { who: "the City and County of San Francisco", noun: "city and county government" },
  "0820000": { who: "the City and County of Denver", noun: "city and county government" },
  "1517000": { who: "the City and County of Honolulu", noun: "city and county government" },
  // Jacksonville and Duval County; Indianapolis and Marion County.
  "1235000": { who: "Jacksonville's consolidated government", noun: "city-county government" },
  "1836000": { who: "Indianapolis' consolidated government", noun: "city-county government" },
  "2148003": { who: "Louisville Metro Government", noun: "metro government" },
  "4752004": { who: "Nashville's metro government", noun: "metro government" },
  "3651000": { who: "New York City's government", noun: "city government" },
};

/** The government a city page is about, by its own name where it isn't simply "the city". */
export function cityGovernment(file: Pick<PlaceFile, "place">): Government {
  return (
    GOVERNMENTS[file.place.id] ?? {
      who: `${possessive(file.place.name)} city government`,
      noun: "city government",
    }
  );
}

/** "city government", or a consolidated government's own kind, by place id. */
export function governmentNoun(placeId: string): string {
  return GOVERNMENTS[placeId]?.noun ?? "city government";
}
