// Download the City of Des Moines's budget documents one at a time before the runner reads them
// from the cache:
//
//   npx tsx pipeline/budgets/desmoines/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 1921000 --offline
//
// robots.txt on www.dsm.city and cms2.revize.com allows every PDF read here and sets no
// Crawl-delay (./documents.ts); the files are still spaced DELAY_MS apart as a courtesy. The shared
// downloader (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each
// download. Files already cached and matching the manifest are not fetched again. Pass document
// ids to fetch only those.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { fetchBudgetFile } from "../lib/fetch.ts";
import { BOOKS, NOTICES } from "./documents.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PLACE_ID = "1921000";
const DELAY_MS = 5_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const only = new Set(process.argv.slice(2));
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${PLACE_ID}.json`);
  const manifest = readManifest(manifestPath, `budgets-${PLACE_ID}`);
  const today = new Date().toISOString().slice(0, 10);
  for (const d of [...BOOKS, ...NOTICES]) {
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
