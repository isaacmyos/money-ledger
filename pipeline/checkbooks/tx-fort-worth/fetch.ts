// Fort Worth's downloads: the six yearly Accounts Payable Payment Register workbooks and the FY2025
// ACFR, all from www.fortworthtexas.gov/files/assets/public/, streamed to
// data/raw/checkbooks/4827000/ through cacheFile (sha256 in the manifest) and read back from the
// cache, so --offline reproduces a run. robots.txt is read before the first request (cacheFile's
// guard); requests are spaced FTW.pauseMs apart; a 403 from the host stops the run (we never route
// around a block), and so does a redirect.
//
//   npx tsx pipeline/checkbooks/tx-fort-worth/fetch.ts   (fetch everything without building)
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { checkbookManifestPath, runOptions } from "../lib/output.ts";
import { cacheFile, type FetchContext, paced, refusingRedirects } from "../../lib/fetch/index.ts";
import { FTW, FTW_ACFR, fileRelPath, fileUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";
import { yearRange } from "../lib/place-runner.ts";

export const acfrRelPath = `${FTW.rawDir}/${FTW_ACFR.file}`;

/** Requests spaced FTW.pauseMs apart; a redirect stops the run instead of being followed. */
const pacedFetch = paced(FTW.pauseMs, { inner: refusingRedirects() });

export async function fetchRegister(options: FetchContext, fy: number): Promise<string> {
  await cacheFile(
    { ...options, transport: pacedFetch },
    fileUrl(fy),
    fileRelPath(fy),
    `City of Fort Worth, Accounts Payable Payment Register, Fiscal Year ${fy} (XLSX)`,
  );
  return join(options.repoRoot, fileRelPath(fy));
}

export async function fetchAcfr(options: FetchContext): Promise<string> {
  await cacheFile(
    { ...options, transport: pacedFetch },
    FTW_ACFR.url,
    acfrRelPath,
    `City of Fort Worth ${FTW_ACFR.title}`,
  );
  return join(options.repoRoot, acfrRelPath);
}

export const saveManifest = (manifest: FetchContext["manifest"]) =>
  writeJsonIfChanged(checkbookManifestPath(FTW), sortedManifest(manifest));

async function main(): Promise<void> {
  const options = runOptions(FTW);
  for (const fy of yearRange(FTW.firstYear, FTW.lastYear)) {
    await fetchRegister(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    console.log(`FY${fy}: cached`);
  }
  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
}

if (isMain(import.meta)) await main();
