// Download Arkansas's budget documents one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ar/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 05 --offline
//
// arkleg.state.ar.us (robots.txt: "Allow: /" for every agent but ChatGPT's, no Crawl-delay) drops
// connections when requests come quickly, so requests are spaced DELAY_MS apart and a dropped
// download is tried again after a longer wait. The shared downloader (lib/fetch.ts: honest
// User-Agent, robots.txt guard, sha256 manifest) does each download, and the manifest is saved after
// each one. Documents already cached and matching the manifest are not fetched again.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { fetchBudgetFile } from "../lib/fetch.ts";
import { DOCUMENTS } from "./documents.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const PLACE_ID = "05";
const DELAY_MS = 12_000;
const RETRY_MS = 45_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${PLACE_ID}.json`);
  const manifest = readManifest(manifestPath, `budgets-${PLACE_ID}`);
  const today = new Date().toISOString().slice(0, 10);
  for (const d of DOCUMENTS) {
    const relPath = `data/raw/budgets/${PLACE_ID}/${d.file}`;
    const known = manifest.entries.find((e) => e.url === d.url);
    const absPath = join(ROOT, relPath);
    if (known && existsSync(absPath) && sha256Hex(readFileSync(absPath)) === known.sha256) continue;
    for (let attempt = 1; ; attempt++) {
      await sleep(attempt === 1 ? DELAY_MS : RETRY_MS);
      try {
        fetchBudgetFile(
          { repoRoot: ROOT, manifest, today, offline: false, log: (l) => console.log(l) },
          d.url,
          relPath,
          d.title,
        );
        break;
      } catch (error) {
        if (attempt >= 3) throw error;
        console.log(`retrying ${d.id}: ${(error as Error).message}`);
      }
    }
    await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  }
}

await main();
