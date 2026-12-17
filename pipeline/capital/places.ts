// The places whose capital data is built (docs/capital-method.md says why each other candidate
// isn't, and data/gaps.json, dataset "capital", tells readers).
import { austin } from "./tx-austin/place.ts";
import { boston } from "./ma-boston/place.ts";
import type { CapitalPlace } from "./lib/place.ts";
import { mesa } from "./az-mesa/place.ts";
import { newYorkCity } from "./ny-new-york-city/place.ts";
import { oklahomaCity } from "./ok-oklahoma-city/place.ts";
import { sanDiego } from "./ca-san-diego/place.ts";
import { sanFrancisco } from "./ca-san-francisco/place.ts";

export const CAPITAL_PLACES: readonly CapitalPlace[] = [
  mesa,
  sanDiego,
  sanFrancisco,
  boston,
  newYorkCity,
  austin,
  oklahomaCity,
];
