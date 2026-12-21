// Shared by the raw-book tests (raw.test.ts, raw-slow.test.ts): whether a place's books are cached,
// and the second-reading fingerprints committed with its data.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { validateBudgetCycle, type BudgetCycleFile } from "../../schema/budgets.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson, readValidated } from "../../shared/read-json.ts";
import { hasRaw } from "../support/raw.ts";

export const ROOT = join(import.meta.dirname, "..", "..");

/** Whether this run reads raw files and every book in the place's manifest is cached. */
export function rawCached(placeId: string): boolean {
  const path = join(ROOT, "data", "raw-manifests", "budgets", `${placeId}.json`);
  if (!existsSync(path)) return false;
  const manifest = readJson(path, manifestSchema);
  return hasRaw(...manifest.entries.map((e) => join(ROOT, e.path)));
}

export function committedCycle(placeId: string, cycle: string): BudgetCycleFile {
  return readValidated(
    join(ROOT, "data", "budgets", placeId, `${cycle}.json`),
    validateBudgetCycle,
  );
}

/** Cycle to the fingerprint committed on its second-reading check (cycles without one are left out). */
export function committedFingerprints(placeId: string, cycles: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const cycle of cycles) {
    const fingerprint = committedCycle(placeId, cycle).checks.find(
      (c) => c.id === "second-reading",
    )?.fingerprint;
    if (fingerprint) out.set(cycle, fingerprint);
  }
  return out;
}
