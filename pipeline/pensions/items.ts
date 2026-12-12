// One table for what each measure is in each Census file: the GS00PENSION line, the unit-file item
// codes summed into it (the "Mapping of Line Items to Item Codes" in Census's 2022-2025 file
// layout), and the row label in the summary tables.
import type { PensionCountMeasure, PensionDollarMeasure } from "../../schema/pensions.ts";

export type Measure = PensionDollarMeasure | PensionCountMeasure | "systems";

export interface MeasureItems {
  /** GS00PENSION's AGG_DESC code. */
  line: string;
  /** Row labels in the summary tables (the 2012 table words some lines differently). */
  labels: readonly string[];
  /** Unit-file items summed into the line; null where Census doesn't build it from the unit file. */
  unitItems: ((year: number, stateSystem: boolean) => readonly string[]) | null;
  dollars: boolean;
}

/**
 * Government contributions: RX60 (local systems) plus RX70 (state systems), per the layout. In
 * 2022 a few local systems also carry RX70 items, and Census's 2022 totals leave those out (the
 * layout's sum misses the published local line in 15 places, by up to $4.8 million in
 * Connecticut; counting RX60 alone for local systems matches every line to the dollar).
 */
function governmentItems(year: number, stateSystem: boolean): readonly string[] {
  if (year === 2022) return stateSystem ? ["RX70"] : ["RX60"];
  return ["RX60", "RX70"];
}

export const MEASURES: Readonly<Record<Measure, MeasureItems>> = {
  assets: {
    line: "PP0017",
    labels: ["Total cash and investments", "Total cash and investment holdings"],
    unitItems: () => ["RZ01"],
    dollars: true,
  },
  employeeContributions: {
    line: "PP0002",
    labels: ["Employee contributions"],
    unitItems: () => ["RX51", "RX52"],
    dollars: true,
  },
  governmentContributions: {
    line: "PP0003",
    labels: ["Government contributions"],
    unitItems: governmentItems,
    dollars: true,
  },
  benefitsPaid: {
    line: "PP0013",
    labels: ["Total Benefits Paid", "Benefits"],
    unitItems: () => ["RX40"],
    dollars: true,
  },
  activeMembers: {
    line: "PP0039",
    labels: ["Active membership"],
    unitItems: () => ["RJ10"],
    dollars: false,
  },
  beneficiaries: {
    line: "PP0041",
    labels: ["Total beneficiaries receiving periodic benefit payments"],
    unitItems: () => ["RJ20"],
    dollars: false,
  },
  systems: {
    line: "PP0037",
    labels: ["Number of systems"],
    unitItems: null,
    dollars: false,
  },
};

export const MEASURE_NAMES = Object.keys(MEASURES) as Measure[];

/** GASB 67 items in the unit files: fiduciary net position and total pension liability. */
export const GASB_ITEMS = { fiduciaryNetPosition: "RP01", totalPensionLiability: "RP15" } as const;

/** Census's edit codes that mean a value was imputed, and the item source code for imputed. */
export const IMPUTED_EDIT_CODES = new Set(["C", "G", "M", "W"]);
export const IMPUTED_SOURCE_CODE = "I";

/** GS00PENSION's GOVTYPE codes. */
export const LEVEL_CODES = { state_and_local: "001", state: "002", local: "003" } as const;
