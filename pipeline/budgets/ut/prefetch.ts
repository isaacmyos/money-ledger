// Download Utah's budget books and the Governor's releases one at a time, keeping the Crawl-delay
// that gopb.utah.gov's, le.utah.gov's and governor.utah.gov's robots.txt set (10 seconds; we wait
// 11 before every request),
// before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/ut/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 49 --offline
//
// The shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does
// each download; this script only spaces them out. Books already cached and matching the manifest
// are not fetched again. Pass document ids to fetch only those.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { assertRobotsAllowedSync } from "../../lib/robots.ts";
import { fetchBudgetFile } from "../lib/fetch.ts";
import { DOCUMENTS } from "./documents.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PLACE_ID = "49";
const DELAY_MS = 11_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const only = new Set(process.argv.slice(2));
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${PLACE_ID}.json`);
  const manifest = readManifest(manifestPath, `budgets-${PLACE_ID}`);
  const today = new Date().toISOString().slice(0, 10);
  const robotsRead = new Set<string>();
  for (const d of DOCUMENTS) {
    if (only.size > 0 && !only.has(d.id)) continue;
    const relPath = `data/raw/budgets/${PLACE_ID}/${d.file}`;
    const absPath = join(ROOT, relPath);
    const known = manifest.entries.find((e) => e.url === d.url);
    const cached =
      known !== undefined &&
      existsSync(absPath) &&
      sha256Hex(readFileSync(absPath)) === known.sha256;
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
