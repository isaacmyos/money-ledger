// Contracts pipeline: npx tsx pipeline/contracts/run.ts [--offline] [--place <id>]
// Writes data/contracts/<place id>.json for each place whose contract data is built
// (schema/contracts.ts), its sources data/sources/contracts.json and the raw-file manifest
// data/raw-manifests/contracts.json. Each place's readers are in pipeline/contracts/<place>/;
// which places are built and why the others aren't is in docs/contracts-method.md.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateContractsFile, type ContractsFile } from "../../schema/contracts.ts";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { parseJsonText } from "../lib/read-json.ts";
import { CONTRACTS_DIR, MANIFEST_FILE, SOURCES_FILE } from "./config.ts";
import type { ContractsContext } from "./lib/fetch.ts";
import { CONTRACT_PLACES } from "./places.ts";

const NOTES = [
  "Contract values are what a contract allows or awards, not money paid: they are never added to the checkbook's payments, and the datasets here are never added to each other.",
];

async function main(): Promise<void> {
  const argv = process.argv;
  const only = argv.includes("--place") ? argv[argv.indexOf("--place") + 1] : undefined;
  const manifest = readManifest(MANIFEST_FILE, "contracts");
  const ctx: ContractsContext = {
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
  };
  const sources: Source[] = [];
  for (const place of CONTRACT_PLACES) {
    if (only !== undefined && place.placeId !== only) continue;
    const built = await place.build(ctx);
    const file: ContractsFile = validateContractsFile(
      {
        schemaVersion: 1,
        placeId: place.placeId,
        name: place.name,
        kind: place.kind,
        datasets: built.map((b) => b.dataset),
        notes: NOTES,
      },
      `contracts ${place.placeId}`,
    );
    sources.push(...built.flatMap((b) => b.sources));
    await writeJsonIfChanged(join(CONTRACTS_DIR, `${place.placeId}.json`), file);
    if (!ctx.offline) await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
    for (const d of file.datasets) {
      const p = d.periods.at(-1)!;
      console.log(
        `${place.placeId} ${place.name} ${d.id}: ${d.periods.length} periods; ${p.label}: ${p.count} rows, $${p.total.toLocaleString("en-US")} (as of ${d.asOf})`,
      );
    }
  }
  if (only !== undefined) {
    // One place: merge its receipts into the file, keeping the others'.
    const old = existsSync(SOURCES_FILE)
      ? validateSources(
          parseJsonText(readFileSync(SOURCES_FILE, "utf8"), SOURCES_FILE),
          SOURCES_FILE,
        )
      : [];
    const ids = new Set(sources.map((s) => s.id));
    sources.push(...old.filter((s) => !ids.has(s.id)));
  }
  await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
  const sorted = validateSources(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    "contracts sources",
  );
  await writeJsonIfChanged(SOURCES_FILE, sorted);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
