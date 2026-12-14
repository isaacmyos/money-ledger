// Download the City of Billings's budget books one at a time before the runner reads them from the
// cache:
//
//   npx tsx pipeline/budgets/billings/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 3006550 --offline
//
// www.billingsmt.gov's robots.txt sets "Crawl-delay: 10" for every agent (./documents.ts), so
// every request this script makes to the host, robots.txt included, is at least DELAY_MS apart, and
// the first waits DELAY_MS in case another request was just made. The shared downloader
// (lib/fetch.ts) is not used for the download itself because it reads robots.txt and the file back
// to back and follows redirects and retries without a pause; this script does the same steps (the
// shared robots.txt guard, the honest User-Agent, a sha256 manifest) one request at a time, with no
// redirects and no retries. A refused request (a 403 or any status but 200, or a page that is not a
// PDF) stops the script: a bot block is recorded, never worked around. Books already cached and
// matching the manifest are not fetched again. Pass document ids to fetch only those.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { assertRobotsAllowedSync } from "../../lib/robots.ts";
import { userAgent } from "../../lib/useragent.ts";
import { BOOKS } from "./documents.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PLACE_ID = "3006550";
/** robots.txt's Crawl-delay is 10 seconds; 12 leaves a margin. */
const DELAY_MS = 12_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let last = Date.now();
async function pace(): Promise<void> {
  const wait = last + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
}

async function main(): Promise<void> {
  const only = new Set(process.argv.slice(2));
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${PLACE_ID}.json`);
  const manifest = readManifest(manifestPath, `budgets-${PLACE_ID}`);
  const today = new Date().toISOString().slice(0, 10);
  let robotsRead = false;
  for (const d of BOOKS) {
    if (only.size > 0 && !only.has(d.id)) continue;
    const relPath = `data/raw/budgets/${PLACE_ID}/${d.file}`;
    const absPath = join(ROOT, relPath);
    const known = manifest.entries.find((e) => e.url === d.url);
    if (
      known !== undefined &&
      existsSync(absPath) &&
      sha256Hex(readFileSync(absPath)) === known.sha256
    )
      continue;
    if (!robotsRead) {
      await pace();
      assertRobotsAllowedSync(d.url); // reads robots.txt once (one request), then checks the URL
      last = Date.now();
      robotsRead = true;
    } else assertRobotsAllowedSync(d.url);
    await pace();
    mkdirSync(dirname(absPath), { recursive: true });
    const partial = `${absPath}.partial`;
    console.log(`downloading ${d.url}`);
    let status: string;
    try {
      status = execFileSync(
        "curl",
        [
          "-sS",
          "--max-time",
          "900",
          "-A",
          userAgent(),
          "-o",
          partial,
          "-w",
          "%{http_code} %{content_type}",
          d.url,
        ],
        { stdio: ["ignore", "pipe", "pipe"] },
      ).toString();
    } finally {
      last = Date.now();
    }
    if (!/^200 application\/pdf/.test(status)) {
      rmSync(partial, { force: true });
      throw new Error(`${d.url} answered "${status}"; stopping (recorded, not worked around)`);
    }
    renameSync(partial, absPath);
    const bytes = readFileSync(absPath);
    const sha256 = sha256Hex(bytes);
    const entry = {
      url: d.url,
      label: d.title,
      path: relPath,
      retrieved: known?.sha256 === sha256 ? known.retrieved : today,
      sha256,
      bytes: bytes.length,
    };
    if (known) manifest.entries.splice(manifest.entries.indexOf(known), 1, entry);
    else manifest.entries.push(entry);
    await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  }
}

await main();
