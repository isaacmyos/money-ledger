// Download Charleston's budget documents one at a time before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/charlestonsc/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 4513330 --offline
//
// www.charleston-sc.gov's robots.txt sets "Crawl-delay: 10" for "*" (./documents.ts), so requests
// are spaced DELAY_MS apart, counting the robots.txt request the shared downloader makes first. The
// shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each
// download. Documents already cached and matching the manifest are not fetched again. Pass
// document ids to fetch only those.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { checkRobots } from "../../lib/robots.ts";
import { fetchBudgetFile } from "../lib/fetch.ts";
import { DOCUMENTS, PLACE_ID } from "./documents.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DELAY_MS = 12_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const only = new Set(process.argv.slice(2));
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${PLACE_ID}.json`);
  const manifest = readManifest(manifestPath, `budgets-${PLACE_ID}`);
  const today = new Date().toISOString().slice(0, 10);
  // Read robots.txt first (once per run), so the first download also waits out the crawl delay.
  const first = DOCUMENTS[0];
  if (first) await checkRobots(first.url);
  for (const d of DOCUMENTS) {
    if (only.size > 0 && !only.has(d.id)) continue;
    const relPath = `data/raw/budgets/${PLACE_ID}/${d.file}`;
    const absPath = join(ROOT, relPath);
    const known = manifest.entries.find((e) => e.url === d.url);
    const cached =
      known !== undefined &&
      existsSync(absPath) &&
      sha256Hex(readFileSync(absPath)) === known.sha256;
    if (!cached) await sleep(DELAY_MS);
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
