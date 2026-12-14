// Manchester's downloads: the City's yearly "Departmental Expenditures" pages (one HTML page per
// fiscal year under www.manchesternh.gov/Government/Departmental-Expenditures/), each fetched with
// one plain GET and streamed to data/raw/checkbooks/3345140/ through cacheFile (sha256 in the
// manifest), then read back from the cache, so --offline reproduces a run. Every row of a year is
// in the page that a plain GET returns: the list has no paging, and its search and sort buttons are
// form postbacks, which we never use. robots.txt is read before the first request (cacheFile's
// guard); requests are spaced MAN.pauseMs apart (robots.txt asks for 2 seconds); a 403 stops the
// run (we never route around a block), and so does a redirect.
//
//   npx tsx pipeline/checkbooks/manchester/fetch.ts   (fetch everything without building)
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { MAN, MAN_CHECK_PAGES, MAN_PAGES, pageRelPath, pageUrl } from "./config.ts";

let lastRequest = 0;
let blocked: string | null = null;

const pacedFetch: typeof fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  if (blocked) throw new Error(`Stopped after a 403 from ${blocked}`);
  const wait = lastRequest + MAN.pauseMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
  const url = String(input);
  const response = await fetch(url, { ...init, method: "GET", redirect: "manual" });
  if (response.status === 403) {
    blocked = url;
    throw new Error(`HTTP 403 from ${url}: treated as a block; the run stops`);
  }
  if (response.status >= 300 && response.status < 400)
    throw new Error(`Redirect from ${url} to ${response.headers.get("location")}; not followed`);
  return response;
}) as typeof fetch;

/** Cache one page (a fiscal year's list, or a FY2025 cross-check page) and return its path. */
export async function fetchPage(options: CacheOptions, key: string): Promise<string> {
  const page = [...MAN_PAGES, ...MAN_CHECK_PAGES].find((p) => p.key === key);
  if (!page) throw new Error(`No Manchester page ${key}`);
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    pageUrl(page),
    pageRelPath(page),
    `City of Manchester, ${page.title} (HTML page)`,
  );
  return join(options.repoRoot, pageRelPath(page));
}

export const saveManifest = (manifest: CacheOptions["manifest"]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${MAN.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  const options = runOptions(MAN.code);
  for (const page of [...MAN_PAGES, ...MAN_CHECK_PAGES]) {
    await fetchPage(options, page.key);
    if (!options.offline) await saveManifest(options.manifest);
    console.log(`${page.key}: cached`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
