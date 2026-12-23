// Budget execution pipeline: how much of each budget has been spent, by agency or fund and fiscal
// year, for the places that publish budget and actual spending side by side in one dataset
// (execution-places.ts; docs/budgets-method.md, "Budget and spending so far").
//
//   npx tsx pipeline/budgets/run-execution.ts                    every place
//   npx tsx pipeline/budgets/run-execution.ts --place 0644000    one place (repeatable)
//   npx tsx pipeline/budgets/run-execution.ts --offline          from cached queries only
//
// Writes data/budgets/<placeId>/execution.json, data/sources/budget-execution/<placeId>.json and
// data/raw-manifests/budget-execution/<placeId>.json. A failed check writes nothing for the place.
// Cached queries are reused while their sha256 matches; to refresh a place, delete
// data/raw/budgets/<placeId>/execution/ and run it online.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateBudgetExecution } from "../../schema/budgets.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { sortedManifest } from "../lib/manifest.ts";
import {
  assembleExecution,
  executionContext,
  executionSources,
  loadExecutionDocuments,
  type ExecutionPlaceSpec,
} from "./lib/execution.ts";
import { EXECUTION_PLACES } from "./execution-places.ts";
import { placeArgs } from "../lib/cli.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const log = (line: string) => console.log(line);

async function runPlace(spec: ExecutionPlaceSpec, offline: boolean, today: string): Promise<void> {
  log(`budget execution ${spec.placeId} ${spec.placeName}`);
  const { docs, manifestPath, manifest } = await loadExecutionDocuments(ROOT, spec, {
    offline,
    today,
    log,
  });
  await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  const draft = spec.build(executionContext(docs));
  const file = validateBudgetExecution(
    assembleExecution(spec, docs, draft),
    `${spec.placeId} execution`,
  );
  for (const t of file.tables)
    log(
      `  ${t.id}: ${t.lines.length} lines, budget ${t.total.budget}, spent ${t.total.spent} (${t.status}, as of ${t.asOf})`,
    );
  for (const r of file.reconciliations)
    log(
      `  ${r.id}: ours ${r.ours}, other ${r.other.amount}, difference ${r.difference} (${(r.share * 100).toFixed(2)}%)`,
    );
  await writeJsonIfChanged(join(ROOT, "data", "budgets", spec.placeId, "execution.json"), file);
  await writeJsonIfChanged(
    join(ROOT, "data", "sources", "budget-execution", `${spec.placeId}.json`),
    stampReceipts(
      executionSources(spec, docs),
      `data/sources/budget-execution/${spec.placeId}.json`,
    ),
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const offline = args.includes("--offline");
  const wanted = placeArgs(process.argv);
  const today = new Date().toISOString().slice(0, 10);
  const missing = wanted.filter((id) => !EXECUTION_PLACES.some((p) => p.placeId === id));
  if (missing.length > 0) throw new Error(`No execution spec for ${missing.join(", ")}`);
  const places =
    wanted.length > 0
      ? EXECUTION_PLACES.filter((p) => wanted.includes(p.placeId))
      : EXECUTION_PLACES;
  const blocked: string[] = [];
  for (const spec of places) {
    try {
      await runPlace(spec, offline, today);
    } catch (error) {
      blocked.push(
        `BLOCKED ${spec.placeId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (blocked.length > 0) {
    console.error(blocked.join("\n\n"));
    process.exit(1);
  }
}

await main();
