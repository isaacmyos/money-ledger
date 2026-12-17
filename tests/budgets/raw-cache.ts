// Shared by the raw-book tests (raw.test.ts, raw-slow.test.ts): whether a place's books are cached,
// and the second-reading fingerprints committed with its data.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { BudgetCycleFile } from "../../schema/budgets.ts";
import type { Manifest } from "../../pipeline/lib/manifest.ts";

export const ROOT = join(import.meta.dirname, "..", "..");

export function hasPdftotext(): boolean {
  try {
    execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export function rawCached(placeId: string): boolean {
  const path = join(ROOT, "data", "raw-manifests", "budgets", `${placeId}.json`);
  if (!existsSync(path)) return false;
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
  return manifest.entries.every((e) => existsSync(join(ROOT, e.path)));
}

export function committedCycle(placeId: string, cycle: string): BudgetCycleFile {
  return JSON.parse(
    readFileSync(join(ROOT, "data", "budgets", placeId, `${cycle}.json`), "utf8"),
  ) as BudgetCycleFile;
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
