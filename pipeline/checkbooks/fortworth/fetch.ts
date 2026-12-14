// Fort Worth's downloads: the six yearly Accounts Payable Payment Register workbooks and the FY2025
// ACFR, all from www.fortworthtexas.gov/files/assets/public/, streamed to
// data/raw/checkbooks/4827000/ through cacheFile (sha256 in the manifest) and read back from the
// cache, so --offline reproduces a run. robots.txt is read before the first request (cacheFile's
// guard); requests are spaced FTW.pauseMs apart; a 403 from the host stops the run (we never route
// around a block), and so does a redirect.
//
//   npx tsx pipeline/checkbooks/fortworth/fetch.ts   (fetch everything without building)
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { FTW, FTW_ACFR, fileRelPath, fileUrl } from "./config.ts";

export const acfrRelPath = `${FTW.rawDir}/${FTW_ACFR.file}`;

let lastRequest = 0;
let blocked: string | null = null;

const pacedFetch: typeof fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  if (blocked) throw new Error(`Stopped after a 403 from ${blocked}`);
  const wait = lastRequest + FTW.pauseMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
  const url = String(input);
  const response = await fetch(url, { ...init, redirect: "manual" });
  if (response.status === 403) {
    blocked = url;
    throw new Error(`HTTP 403 from ${url}: treated as a block; the run stops`);
  }
  if (response.status >= 300 && response.status < 400)
    throw new Error(`Redirect from ${url} to ${response.headers.get("location")}; not followed`);
  return response;
}) as typeof fetch;

export async function fetchRegister(options: CacheOptions, fy: number): Promise<string> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    fileUrl(fy),
    fileRelPath(fy),
    `City of Fort Worth, Accounts Payable Payment Register, Fiscal Year ${fy} (XLSX)`,
  );
  return join(options.repoRoot, fileRelPath(fy));
}

export async function fetchAcfr(options: CacheOptions): Promise<string> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    FTW_ACFR.url,
    acfrRelPath,
    `City of Fort Worth ${FTW_ACFR.title}`,
  );
  return join(options.repoRoot, acfrRelPath);
}

export const saveManifest = (manifest: CacheOptions["manifest"]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${FTW.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  const options = runOptions(FTW.code);
  for (let fy = FTW.firstYear; fy <= FTW.lastYear; fy++) {
    await fetchRegister(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    console.log(`FY${fy}: cached`);
  }
  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
