// The places whose capital data is built (docs/capital-method.md says why each other candidate
// isn't, and data/gaps.json, dataset "capital", tells readers).
import { austin } from "./austin/place.ts";
import { boston } from "./boston/place.ts";
import type { CapitalPlace } from "./lib/place.ts";
import { mesa } from "./mesa/place.ts";
import { newYorkCity } from "./nyc/place.ts";
import { oklahomaCity } from "./oklahoma-city/place.ts";
import { sanDiego } from "./san-diego/place.ts";
import { sanFrancisco } from "./san-francisco/place.ts";

export const CAPITAL_PLACES: readonly CapitalPlace[] = [
  mesa,
  sanDiego,
  sanFrancisco,
  boston,
  newYorkCity,
  austin,
  oklahomaCity,
];
