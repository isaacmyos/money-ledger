// Download the City of Portland, Maine's budget documents one at a time before the runner reads
// them from the cache:
//
//   npx tsx pipeline/budgets/portlandme/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 2360545 --offline
//
// www.portlandmaine.gov's robots.txt sets "Crawl-delay: 20" for every agent, so requests (the
// robots.txt read included) are spaced DELAY_MS apart; content.civicplus.com gets the same spacing.
// www.portlandmaine.gov sends its certificate without its intermediate, so curl is given a CA
// bundle made of the usual bundle plus that intermediate (./network-solutions-rsa-ov-ssl-ca-3.pem,
// checked here by its SHA-256 fingerprint); verification stays on. The shared downloader
// (lib/fetch.ts: honest User-Agent, robots.txt guard, sha256 manifest) does each download.
// Documents already cached and matching the manifest are not fetched again. Pass document ids to
// fetch only those.
import { X509Certificate } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { assertRobotsAllowedSync } from "../../lib/robots.ts";
import { fetchBudgetFile } from "../lib/fetch.ts";
import { DOCUMENTS } from "./documents.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const PLACE_ID = "2360545";
const DELAY_MS = 21_000;
const INTERMEDIATE = join(HERE, "network-solutions-rsa-ov-ssl-ca-3.pem");
const INTERMEDIATE_SHA256 =
  "90:33:34:50:A3:AF:1F:42:DB:59:54:F8:49:14:B1:86:27:71:EA:B4:66:CE:52:FD:D1:9E:AA:C3:59:4E:DD:3B";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A CA bundle: the one curl would use anyway, plus the checked intermediate. */
function caBundle(): string {
  const pem = readFileSync(INTERMEDIATE, "utf8");
  const cert = new X509Certificate(pem);
  if (cert.fingerprint256 !== INTERMEDIATE_SHA256)
    throw new Error(`${INTERMEDIATE} is not the expected intermediate`);
  const base = [
    process.env.CURL_CA_BUNDLE,
    process.env.SSL_CERT_FILE,
    "/etc/ssl/certs/ca-certificates.crt",
  ].find((p): p is string => p !== undefined && p !== "" && existsSync(p));
  if (!base) throw new Error("No CA bundle found to add the intermediate to");
  const out = join(mkdtempSync(join(tmpdir(), "portlandme-ca-")), "bundle.pem");
  writeFileSync(out, `${readFileSync(base, "utf8")}\n${pem}`);
  return out;
}

async function main(): Promise<void> {
  const only = new Set(process.argv.slice(2));
  process.env.CURL_CA_BUNDLE = caBundle();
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
    if (cached) continue;
    const origin = new URL(d.url).origin;
    if (!robotsRead.has(origin)) {
      await sleep(DELAY_MS);
      assertRobotsAllowedSync(d.url); // reads robots.txt once per host
      robotsRead.add(origin);
    }
    await sleep(DELAY_MS);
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
