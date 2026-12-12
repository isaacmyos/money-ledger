// Write a state's checkbook outputs: the validated file data/checkbooks/<fips>.json, its sources
// data/sources/checkbooks-<st>.json and the raw-file manifest data/raw-manifests/checkbooks-<st>.json.
// Nothing is written unless the checkbook file validates, so a failed check never lands in data/.
import { join } from "node:path";
import { validateCheckbookFile, type CheckbookFile } from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { validateSources } from "../../../schema/validate.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest, type Manifest } from "../../lib/manifest.ts";
import type { CacheOptions } from "./stream-download.ts";

export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");

export function runOptions(st: string, argv: readonly string[] = process.argv): CacheOptions {
  const manifest = readManifest(manifestPath(st), `checkbooks-${st}`);
  return {
    repoRoot: REPO_ROOT,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
    log: (line) => console.log(line),
  };
}

function manifestPath(st: string): string {
  return join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${st}.json`);
}

/**
 * With --review, print the names held back as unverified top payees, for a person to check and
 * add to the state's reviewed list. Console only: these names are never written to a file.
 */
export function printHeldForReview(
  fiscalYear: number,
  held: readonly { name: string; cents: number }[],
  argv: readonly string[] = process.argv,
): void {
  if (!argv.includes("--review")) return;
  for (const h of held)
    console.log(
      `review FY${fiscalYear}: $${Math.round(h.cents / 100).toLocaleString("en-US")}  ${h.name}`,
    );
}

export async function writeOutputs(
  st: string,
  file: CheckbookFile,
  sources: Source[],
  manifest: Manifest,
): Promise<void> {
  // The manifest records what was downloaded, so it is kept even when a check below fails.
  await writeJsonIfChanged(manifestPath(st), sortedManifest(manifest));
  for (const r of file.reconciliation.filter((c) => c.status === "fail"))
    console.error(
      `FAILED ${r.check} FY${r.fiscalYear}: ours ${r.ours}, theirs ${r.theirs}. ${r.note}`,
    );
  const valid = validateCheckbookFile(file, `checkbook ${st}`);
  const sorted = validateSources(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    `checkbooks-${st} sources`,
  );
  const known = new Set(sorted.map((s) => s.id));
  for (const y of valid.years)
    for (const r of Object.values(y.receipts))
      if (r && !known.has(r.sourceId))
        throw new Error(`FY${y.fiscalYear}: unknown source ${r.sourceId}`);
  await writeJsonIfChanged(join(REPO_ROOT, "data", "checkbooks", `${valid.placeId}.json`), valid);
  await writeJsonIfChanged(join(REPO_ROOT, "data", "sources", `checkbooks-${st}.json`), sorted);
}
