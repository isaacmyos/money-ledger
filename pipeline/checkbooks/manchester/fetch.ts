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
import { cacheFile, type FetchContext, paced, refusingRedirects } from "../../lib/fetch/index.ts";
import { MAN, MAN_CHECK_PAGES, MAN_PAGES, pageRelPath, pageUrl } from "./config.ts";

/** Requests spaced MAN.pauseMs apart; a redirect stops the run instead of being followed. */
const pacedFetch = paced(MAN.pauseMs, { inner: refusingRedirects() });

/** Cache one page (a fiscal year's list, or a FY2025 cross-check page) and return its path. */
export async function fetchPage(options: FetchContext, key: string): Promise<string> {
  const page = [...MAN_PAGES, ...MAN_CHECK_PAGES].find((p) => p.key === key);
  if (!page) throw new Error(`No Manchester page ${key}`);
  await cacheFile(
    { ...options, transport: pacedFetch },
    pageUrl(page),
    pageRelPath(page),
    `City of Manchester, ${page.title} (HTML page)`,
  );
  return join(options.repoRoot, pageRelPath(page));
}

export const saveManifest = (manifest: FetchContext["manifest"]) =>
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
