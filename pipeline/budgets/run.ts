// Budgets pipeline: each place's proposed and adopted budgets, read from its own budget books.
//
//   npx tsx pipeline/budgets/run.ts                      every place in places.ts
//   npx tsx pipeline/budgets/run.ts --place 4824000      one place (repeatable; or tx/el-paso)
//   npx tsx pipeline/budgets/run.ts --offline            build from cached raw files only
//
// For each place: download its documents (data/raw/budgets/<placeId>/, manifest in
// data/raw-manifests/budgets/<placeId>.json), read the tables its place file points at, run the
// arithmetic and labeling checks (any failure blocks the place and nothing of it is written),
// confirm every PDF figure with a second extractor (pdfplumber) when installed, and write
// data/budgets/<placeId>/<cycle>.json, census-crosscheck.json and data/sources/budgets/<placeId>.json.
// Idempotent: cached files are reused while their sha256 matches, and outputs are rewritten only
// when their content changes.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateBudgetCrosscheck } from "../../schema/budgets.ts";
import type { Source } from "../../schema/types.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { sortedManifest } from "../lib/manifest.ts";
import { censusCrosscheck } from "./lib/census.ts";
import { assembleCycles } from "./lib/assemble.ts";
import { contextFor, loadDocuments } from "./lib/context.ts";
import { hasPdfplumber } from "../lib/pdf.ts";
import type { PlaceBudgetSpec } from "./lib/place.ts";
import { PLACES } from "./places.ts";
import { placeArgs } from "../lib/cli.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const log = (line: string) => console.log(line);

async function runPlace(spec: PlaceBudgetSpec, offline: boolean, today: string): Promise<void> {
  log(`budgets ${spec.placeId} ${spec.placeName}`);
  const { docs, manifestPath, manifest } = await loadDocuments(ROOT, spec, { offline, today, log });
  // Recorded before any check runs, so a blocked place keeps its downloads for the next run.
  await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  const ctx = contextFor(docs);
  const plumber = hasPdfplumber();
  if (!plumber) log("  pdfplumber is not installed: skipping the second reading of PDF figures");
  const files = assembleCycles(spec, docs, ctx, plumber);
  for (const file of files)
    log(
      `  ${file.cycle}: ${file.snapshots.length} snapshot(s)${file.biennium ? `, ${file.biennium.snapshots.length} two-year snapshot(s)` : ""}, ${file.checks.length} checks passed`,
    );

  const outDir = join(ROOT, "data", "budgets", spec.placeId);
  for (const file of files) await writeJsonIfChanged(join(outDir, `${file.cycle}.json`), file);
  const crosscheck = validateBudgetCrosscheck(
    censusCrosscheck(spec, files, join(ROOT, "data", "places", `${spec.placeId}.json`)),
  );
  await writeJsonIfChanged(join(outDir, "census-crosscheck.json"), crosscheck);

  const sources: Source[] = [...docs.values()].map((d) => ({
    id: d.document.sourceId,
    name: d.spec.publisher,
    dataset: d.spec.title,
    url: d.spec.url,
    coversYear: d.spec.coversYear,
    retrieved: d.document.retrieved,
    sha256: d.document.sha256,
    terms: d.spec.terms,
  }));
  await writeJsonIfChanged(
    join(ROOT, "data", "sources", "budgets", `${spec.placeId}.json`),
    stampReceipts(sources, `data/sources/budgets/${spec.placeId}.json`),
  );
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const offline = args.includes("--offline");
  const wanted = placeArgs(process.argv);
  const today = new Date().toISOString().slice(0, 10);
  const places = wanted.length > 0 ? PLACES.filter((p) => wanted.includes(p.placeId)) : PLACES;
  const missing = wanted.filter((id) => !PLACES.some((p) => p.placeId === id));
  if (missing.length > 0) throw new Error(`No place file for ${missing.join(", ")}`);
  const blocked: string[] = [];
  for (const spec of places) {
    try {
      await runPlace(spec, offline, today);
    } catch (error) {
      blocked.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (blocked.length > 0) {
    console.error(blocked.join("\n\n"));
    process.exit(1);
  }
}

await main();
