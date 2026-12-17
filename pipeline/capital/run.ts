// Capital pipeline: npx tsx pipeline/capital/run.ts [--offline] [--place <id>]
// Writes data/capital/<place id>.json for each place whose capital budget, plan or project list
// is built (schema/capital.ts), its receipts data/sources/capital.json and the raw-file manifest
// data/raw-manifests/capital.json. Each place's reader is in pipeline/capital/<place>/.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateCapitalFile } from "../../schema/capital.ts";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { parseJsonText } from "../lib/read-json.ts";
import { MANIFEST_FILE, SOURCES_FILE, CAPITAL_DIR } from "./config.ts";
import type { CapitalContext } from "./lib/fetch.ts";
import { CAPITAL_PLACES } from "./places.ts";

const NOTES = [
  "Capital amounts are plans and authority to spend, not money paid: they are never added to the checkbook's payments or to the operating budget, and the datasets here are never added to each other.",
];

async function main(): Promise<void> {
  const argv = process.argv;
  const only = argv.includes("--place") ? argv[argv.indexOf("--place") + 1] : undefined;
  const manifest = readManifest(MANIFEST_FILE, "capital");
  const ctx: CapitalContext = {
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
  };
  const sources: Source[] = [];
  for (const place of CAPITAL_PLACES) {
    if (only !== undefined && place.placeId !== only) continue;
    const built = await place.build(ctx);
    const file = validateCapitalFile(
      {
        schemaVersion: 1,
        placeId: place.placeId,
        name: place.name,
        kind: place.kind,
        datasets: built.datasets,
        notes: NOTES,
      },
      `capital ${place.placeId}`,
    );
    sources.push(...built.sources);
    await writeJsonIfChanged(join(CAPITAL_DIR, `${place.placeId}.json`), file);
    if (!ctx.offline) await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
    for (const d of file.datasets) {
      const p = d.periods.at(-1)!;
      console.log(
        `${place.placeId} ${place.name} ${d.id}: ${d.periods.length} periods; ${p.label}: ${p.count} lines, $${p.total.toLocaleString("en-US")} (as of ${d.asOf})`,
      );
    }
  }
  if (only !== undefined && existsSync(SOURCES_FILE)) {
    // One place: keep the other places' receipts.
    const old = validateSources(
      parseJsonText(readFileSync(SOURCES_FILE, "utf8"), SOURCES_FILE),
      SOURCES_FILE,
    );
    const ids = new Set(sources.map((s) => s.id));
    sources.push(...old.filter((s) => !ids.has(s.id)));
  }
  await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
  const sorted = validateSources(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    "capital sources",
  );
  await writeJsonIfChanged(SOURCES_FILE, sorted);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
