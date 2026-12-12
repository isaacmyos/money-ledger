// Download Honolulu's budget documents one at a time, keeping data.honolulu.gov's robots.txt
// Crawl-delay (1 second; we wait 2), before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/honolulu/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 1517000 --offline
//
// The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does
// each download; this script only spaces them out. Documents already cached and matching the
// manifest are not fetched again.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { assertRobotsAllowedSync } from "../../lib/robots.ts";
import { fetchBudgetFile } from "../lib/fetch.ts";
import { HONOLULU } from "./1517000.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DELAY_MS = 2000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const spec = HONOLULU;
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${spec.placeId}.json`);
  const manifest = readManifest(manifestPath, `budgets-${spec.placeId}`);
  const today = new Date().toISOString().slice(0, 10);
  const robotsRead = new Set<string>();
  for (const d of spec.documents) {
    const relPath = `data/raw/budgets/${spec.placeId}/${d.file}`;
    const cached = manifest.entries.some((e) => e.url === d.url) && existsSync(join(ROOT, relPath));
    // Wait before every request, robots.txt included, so no two come within the delay.
    if (!cached) {
      const origin = new URL(d.url).origin;
      if (!robotsRead.has(origin)) {
        await sleep(DELAY_MS);
        assertRobotsAllowedSync(d.url);
        robotsRead.add(origin);
      }
      await sleep(DELAY_MS);
    }
    fetchBudgetFile(
      { repoRoot: ROOT, manifest, today, offline: false, log: (line) => console.log(line) },
      d.url,
      relPath,
      d.title,
    );
    await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  }
}

await main();
