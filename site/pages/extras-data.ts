// What the build loaded beyond Census finances, looked up by a place's id: the site layers'
// files (site/layers.ts), each place's budget books, and a place's own tabs' data in one bundle
// (extras()). A file that lands in data/ shows up with no code naming the place.
import type {
  BudgetCensusCrosscheck,
  BudgetCycleFile,
  BudgetExecutionFile,
} from "../../schema/budgets.ts";
import type { CheckbookFile } from "../../schema/checkbook.ts";
import type { PayrollFile } from "../../schema/payroll.ts";
import type { CityPensionFile, StatePensionFile } from "../../schema/pensions.ts";
import type { WorkforceFile, WorkforceRecord, WorkforceScope } from "../../schema/workforce.ts";
import type { PlaceFile, Scope } from "../../schema/types.ts";
import type { LayerFile, LayerId } from "../layers.ts";
import { hasFigures, type SiteData } from "./data.ts";
import { transparencyOf } from "./transparency-data.ts";

export type PensionFile = StatePensionFile | CityPensionFile;

export interface PlaceBudgets {
  cycles: readonly BudgetCycleFile[];
  crosscheck: BudgetCensusCrosscheck | null;
  /** Budget against actual spending (data/budgets/<id>/execution.json), where published. */
  execution: BudgetExecutionFile | null;
}

/** A license a checkbook publisher attached, from data/checkbooks/LICENSES.md's table. */
export interface CheckbookLicense {
  name: string;
  url: string;
  attribution: string;
}

/** What the build loaded beyond Census finances; every map is keyed by place id. */
export interface ExtraData {
  /** Each site layer's files (site/layers.ts), by layer id. */
  layers: ReadonlyMap<LayerId, ReadonlyMap<string, unknown>>;
  /** Each place's budget cycles, with its Census crosscheck and budget against actual. */
  budgets: ReadonlyMap<string, PlaceBudgets>;
  /** Licenses some checkbook publishers attach (data/checkbooks/LICENSES.md). */
  licenses: ReadonlyMap<string, CheckbookLicense>;
}

const NONE: ReadonlyMap<string, never> = new Map<string, never>();

/** Every file of a layer, by place id; none when the build loaded none. */
export function layerFiles<K extends LayerId>(
  data: SiteData,
  layer: K,
): ReadonlyMap<string, LayerFile<K>> {
  // load.ts fills each layer's map with what that layer's validate() returned.
  return (data.extras?.layers.get(layer) ?? NONE) as ReadonlyMap<string, LayerFile<K>>;
}

/** A place's file in a layer, or null when it has none. */
export function layerFile<K extends LayerId>(
  data: SiteData,
  layer: K,
  placeId: string,
): LayerFile<K> | null {
  return layerFiles(data, layer).get(placeId) ?? null;
}

/** Each place's budget books, by place id. */
export function budgetsOf(data: SiteData): ReadonlyMap<string, PlaceBudgets> {
  return data.extras?.budgets ?? NONE;
}

export interface PlaceExtras {
  checkbook: CheckbookFile | null;
  workforce: WorkforceFile | null;
  pensions: PensionFile | null;
  budgets: readonly BudgetCycleFile[];
  crosscheck: BudgetCensusCrosscheck | null;
  execution: BudgetExecutionFile | null;
  transparency: boolean;
  /** The workforce records for a scope, oldest first, when the latest has a value. */
  workforceFor: (scope: Scope) => WorkforceRecord[] | null;
  /** The pensions file, when it covers the scope's level of government. */
  pensionsFor: (scope: Scope) => PensionFile | null;
  /**
   * The place's payroll file, for the scope it describes: a state's payroll is its state
   * government's, a city's its city government's.
   */
  payrollFor: (scope: Scope) => PayrollFile | null;
}

const hasValue = (r: WorkforceRecord): boolean => r.totals.totalEmployees.kind === "value";

export function extras(data: SiteData, file: PlaceFile): PlaceExtras {
  const id = file.place.id;
  const workforce = layerFile(data, "workforce", id);
  const pensions = layerFile(data, "pensions", id);
  const budgets = budgetsOf(data).get(id);
  const payroll = layerFile(data, "payroll", id);
  return {
    checkbook: layerFile(data, "checkbooks", id),
    workforce,
    pensions,
    budgets: budgets?.cycles ?? [],
    crosscheck: budgets?.crosscheck ?? null,
    execution: budgets?.execution ?? null,
    transparency: hasEvidencePage(data, id),
    workforceFor: (scope) => {
      if (workforce === null || scope === "federal") return null;
      const records = workforce.records
        .filter((r) => r.scope === (scope as WorkforceScope))
        .sort((a, b) => a.year - b.year);
      const latest = records.at(-1);
      return latest !== undefined && hasValue(latest) ? records : null;
    },
    pensionsFor: (scope) => {
      // A file with no year in it (a city whose workers are all in state-run systems) has nothing
      // to show: the tab stays "Debt".
      if (pensions === null || pensions.years.length === 0) return null;
      // A state's levels map to its scopes; a city's systems are the city government's.
      if (file.place.kind === "city") return scope === "city_government" ? pensions : null;
      return scope === "state_government" || scope === "state_and_local" ? pensions : null;
    },
    payrollFor: (scope) => (payroll !== null && scope === payrollScope(file) ? payroll : null),
  };
}

/**
 * The scope a place's own payroll file describes: the city government, the state government, or
 * for the District of Columbia, whose one government Census files under state and local (it has
 * no state-government figures), that scope.
 */
export function payrollScope(file: PlaceFile): Scope {
  if (file.place.kind === "city") return "city_government";
  return hasFigures(file, "state_government") ? "state_government" : "state_and_local";
}

/** A state with an evidence page: scored (or checked) and with evidence (transparency.ts). */
function hasEvidencePage(data: SiteData, id: string): boolean {
  const t = transparencyOf(data);
  return t !== null && t.evidence.has(id) && t.scores.places.some((p) => p.fips === id);
}
