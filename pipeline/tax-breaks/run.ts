// Tax breaks pipeline: npx tsx pipeline/tax-breaks/run.ts [--offline] [--place <fips>]
// Writes data/tax-breaks/<state fips>.json for each state whose tax expenditure report is built
// (schema/tax-breaks.ts), its receipts data/sources/tax-breaks.json and the raw-file manifest
// data/raw-manifests/tax-breaks.json. Each state's reader is in pipeline/tax-breaks/<state>/.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateTaxBreaksFile } from "../../schema/tax-breaks.ts";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { parseJsonText } from "../lib/read-json.ts";
import { MANIFEST_FILE, SOURCES_FILE, TAX_BREAKS_DIR } from "./config.ts";
import type { TaxBreaksContext } from "./lib/fetch.ts";
import { TAX_BREAK_PLACES } from "./places.ts";

async function main(): Promise<void> {
  const argv = process.argv;
  const only = argv.includes("--place") ? argv[argv.indexOf("--place") + 1] : undefined;
  const manifest = readManifest(MANIFEST_FILE, "tax-breaks");
  const ctx: TaxBreaksContext = {
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
  };
  const sources: Source[] = [];
  for (const place of TAX_BREAK_PLACES) {
    if (only !== undefined && place.placeId !== only) continue;
    const built = await place.build(ctx);
    const file = validateTaxBreaksFile(
      {
        schemaVersion: 1,
        placeId: place.placeId,
        name: place.name,
        ...built.body,
        sourceIds: built.sources.map((s) => s.id),
      },
      `tax breaks ${place.placeId}`,
    );
    sources.push(...built.sources);
    await writeJsonIfChanged(join(TAX_BREAKS_DIR, `${place.placeId}.json`), file);
    if (!ctx.offline) await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
    const lines = file.tables.reduce((s, t) => s + t.rows.length, 0);
    console.log(
      `${place.placeId} ${place.name}: ${file.tables.length} taxes, ${lines} lines, ${file.checks.length} checks against printed totals`,
    );
  }
  if (only !== undefined && existsSync(SOURCES_FILE)) {
    // One state: keep the other states' receipts.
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
    "tax breaks sources",
  );
  await writeJsonIfChanged(SOURCES_FILE, sorted);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
