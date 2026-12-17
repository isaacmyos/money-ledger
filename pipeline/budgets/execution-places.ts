// The places whose budget execution (budget against actual spending) is built, one spec each in
// the place's own folder (docs/budgets-method.md, "Budget and spending so far"). The places
// triaged and not built, and why, are recorded in data/inventory/<placeId>.json
// (items.budget_execution) and in the method doc.
import type { ExecutionPlaceSpec } from "./lib/execution.ts";
import { austinExecution } from "./tx-austin/execution.ts";
import { bostonExecution } from "./ma-boston/execution.ts";
import { dallasExecution } from "./tx-dallas/execution.ts";
import { delawareExecution } from "./de/execution.ts";
import { losAngelesExecution } from "./ca-los-angeles/execution.ts";
import { massachusettsExecution } from "./ma/execution.ts";
import { mesaExecution } from "./az-mesa/execution.ts";
import { nashvilleExecution } from "./tn-nashville/execution.ts";
import { sanDiegoExecution } from "./ca-san-diego/execution.ts";
import { sanFranciscoExecution } from "./ca-san-francisco/execution.ts";

export const EXECUTION_PLACES: readonly ExecutionPlaceSpec[] = [
  massachusettsExecution,
  delawareExecution,
  losAngelesExecution,
  dallasExecution,
  austinExecution,
  nashvilleExecution,
  mesaExecution,
  sanFranciscoExecution,
  bostonExecution,
  sanDiegoExecution,
];
