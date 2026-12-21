// The agency names each layer of a place holds, read from the validated data files: the
// checkbook's payers (by fiscal year), the latest budget cycle's department lines, the payroll
// file's agencies, and the single-audit findings' text. Each name keeps the id the layer itself
// uses, so the crosswalk points at rows, not just spellings.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateBudgetCycle, type BudgetCycleFile } from "../../schema/budgets.ts";
import { validateCheckbookFile, type CheckbookFile } from "../../schema/checkbook.ts";
import { validatePlaceFindings, type PlaceFindings } from "../../schema/findings.ts";
import { validatePayrollFile, type PayrollFile } from "../../schema/payroll.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import { must } from "../../shared/must.ts";

export interface LayerName {
  /** The layer's own id: a checkbook row id, a budget line key, a payroll agency id. */
  id: string;
  name: string;
  /** Checkbook: the fiscal years the row appears in. Budget: the tables it is a line of. Two
   *  names with one key are one agency only when they never share one of these. */
  years?: (number | string)[];
}

export interface PlaceLayers {
  placeId: string;
  name: string;
  kind: "state" | "city";
  /** The place's name and postal code, for the normalization. */
  words: string[];
  checkbook: { file: CheckbookFile; names: LayerName[]; recent: Set<string> } | null;
  budget: { cycle: BudgetCycleFile; names: LayerName[] } | null;
  payroll: { file: PayrollFile; names: LayerName[] } | null;
  findings: PlaceFindings | null;
}

const read = (path: string): unknown => parseJsonText(readFileSync(path, "utf8"), path);

/** The budget cycle the Budget tab shows: the latest by name. */
export function latestCycle(dir: string): BudgetCycleFile | null {
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir)
    .filter((n) => /^fy\d{4}(-\d{4})?\.json$/.test(n))
    .sort();
  const last = files.at(-1);
  return last === undefined ? null : validateBudgetCycle(read(join(dir, last)), join(dir, last));
}

/** Spending tables by department, from every snapshot of the cycle (years and biennium). */
export function departmentTables(cycle: BudgetCycleFile) {
  return [...cycle.snapshots, ...(cycle.biennium?.snapshots ?? [])].flatMap((s) =>
    s.tables.filter((t) => t.dimension === "department" && t.measure === "spending"),
  );
}

export function readLayers(data: string, placeId: string): PlaceLayers {
  const place = validatePlaceFile(read(join(data, "places", `${placeId}.json`))).place;
  if (place.kind === "federal") throw new Error("no agency crosswalk for the federal government");
  // A state's slug is its postal code ("mn"); "State of" and "City of" go with the DROP words.
  const words = place.kind === "state" ? [place.name, place.slug] : [place.name];

  const cbPath = join(data, "checkbooks", `${placeId}.json`);
  let checkbook: PlaceLayers["checkbook"] = null;
  if (existsSync(cbPath)) {
    const file = validateCheckbookFile(read(cbPath), cbPath);
    const byId = new Map<string, LayerName & { years: (number | string)[] }>();
    for (const y of file.years)
      for (const a of y.byAgency) {
        const row = byId.get(a.id) ?? { id: a.id, name: a.name, years: [] };
        row.name = a.name; // the latest spelling
        row.years.push(y.fiscalYear);
        byId.set(a.id, row);
      }
    // "Recent": in the latest complete year or the year in progress, the rows a reader sees.
    const lastComplete = file.coverage.latestCompleteYear;
    const recent = new Set(
      [...byId.values()]
        .filter((r) => r.years.some((y) => typeof y === "number" && y >= lastComplete))
        .map((r) => r.id),
    );
    checkbook = { file, names: [...byId.values()], recent };
  }

  const cycle = latestCycle(join(data, "budgets", placeId));
  let budget: PlaceLayers["budget"] = null;
  if (cycle !== null) {
    const byKey = new Map<string, LayerName>();
    departmentTables(cycle).forEach((t, i) => {
      for (const l of t.lines) {
        const row = byKey.get(l.key) ?? { id: l.key, name: l.name, years: [] };
        must(row.years, "row.years").push(`table ${i}`);
        byKey.set(l.key, row);
      }
    });
    if (byKey.size > 0) budget = { cycle, names: [...byKey.values()] };
  }

  const prPath = join(data, "payroll", `${placeId}.json`);
  let payroll: PlaceLayers["payroll"] = null;
  if (existsSync(prPath)) {
    const file = validatePayrollFile(read(prPath), prPath);
    const groupings = new Set((file.groupings ?? []).map((g) => g.agency));
    payroll = {
      file,
      names: file.latest.agencies
        .filter((a) => !groupings.has(a.id))
        .map((a) => ({ id: a.id, name: a.name })),
    };
  }

  const fPath = join(data, "findings", `${placeId}.json`);
  const findings = existsSync(fPath) ? validatePlaceFindings(read(fPath), fPath) : null;

  return {
    placeId,
    name: place.name,
    kind: place.kind,
    words,
    checkbook,
    budget,
    payroll,
    findings,
  };
}

/** How many of checkbook, budget and payroll a place has. */
export const layerCount = (l: PlaceLayers): number =>
  [l.checkbook, l.budget, l.payroll].filter((x) => x !== null).length;
