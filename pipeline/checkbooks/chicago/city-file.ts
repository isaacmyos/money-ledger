// Write Chicago's checkbook file. The shared schema (schema/checkbook.ts) takes two-digit state
// FIPS codes as placeId, and lib/output.ts writes only through it, so a city's seven-digit place id
// is refused there. Until the lead widens the schema (docs/checkbooks-requests.md), this file
// validates with the shared schema extended only in `placeId` (every other field, and every
// refinement: sums, redaction log for every year, no failed check, are the shared ones) and writes
// the same three outputs lib/output.ts writes.
import { join } from "node:path";
import { z } from "zod";
import { checkbookFileSchema, type CheckbookFile } from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { ValidationError, validateSources } from "../../../schema/validate.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest, type Manifest } from "../../lib/manifest.ts";
import { REPO_ROOT } from "../lib/output.ts";

/** The shared schema, with a Census place id (seven digits) in place of a state FIPS code. */
export const cityCheckbookFileSchema = checkbookFileSchema.safeExtend({
  placeId: z.string().regex(/^\d{7}$/),
});

export function validateCityCheckbookFile(input: unknown, label = "city checkbook file") {
  const result = cityCheckbookFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data as CheckbookFile;
}

export async function writeCityOutputs(
  code: string,
  file: CheckbookFile,
  sources: Source[],
  manifest: Manifest,
): Promise<void> {
  await writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${code}.json`),
    sortedManifest(manifest),
  );
  for (const r of file.reconciliation.filter((c) => c.status === "fail"))
    console.error(
      `FAILED ${r.check} FY${r.fiscalYear}: ours ${r.ours}, theirs ${r.theirs}. ${r.note}`,
    );
  const valid = validateCityCheckbookFile(file, `checkbook ${code}`);
  const sorted = validateSources(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    `checkbooks-${code} sources`,
  );
  const own = new Set(sorted.map((s) => s.id));
  for (const y of valid.years)
    for (const r of Object.values(y.receipts))
      if (r && !own.has(r.sourceId))
        throw new Error(`FY${y.fiscalYear}: unknown source ${r.sourceId}`);
  await writeJsonIfChanged(join(REPO_ROOT, "data", "checkbooks", `${valid.placeId}.json`), valid);
  await writeJsonIfChanged(join(REPO_ROOT, "data", "sources", `checkbooks-${code}.json`), sorted);
}
