// The places whose contract data is built, the largest first within states and cities
// (docs/contracts-method.md has the triage of every candidate).
import { austin } from "./austin/place.ts";
import { boston } from "./boston/place.ts";
import { chicago } from "./chicago/place.ts";
import { detroit } from "./detroit/place.ts";
import type { ContractsPlace } from "./lib/place.ts";
import { louisiana } from "./louisiana/place.ts";
import { newJersey } from "./nj/place.ts";
import { oregon } from "./oregon/place.ts";
import { sanDiego } from "./san-diego/place.ts";
import { sanFrancisco } from "./san-francisco/place.ts";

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
