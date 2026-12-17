// The places whose contract data is built, the largest first within states and cities
// (docs/contracts-method.md has the triage of every candidate).
import { austin } from "./tx-austin/place.ts";
import { boston } from "./ma-boston/place.ts";
import { chicago } from "./il-chicago/place.ts";
import { detroit } from "./mi-detroit/place.ts";
import type { ContractsPlace } from "./lib/place.ts";
import { louisiana } from "./la/place.ts";
import { newJersey } from "./nj/place.ts";
import { oregon } from "./or/place.ts";
import { sanDiego } from "./ca-san-diego/place.ts";
import { sanFrancisco } from "./ca-san-francisco/place.ts";

export const CONTRACT_PLACES: readonly ContractsPlace[] = [
  newJersey,
  louisiana,
  oregon,
  chicago,
  sanDiego,
  austin,
  sanFrancisco,
  boston,
  detroit,
];
