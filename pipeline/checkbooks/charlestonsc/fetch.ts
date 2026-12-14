// Charleston's downloads: the twelve monthly Spending Transparency Report workbooks and PDFs of
// 2025 and the FY2025 ACFR, all from www.charleston-sc.gov/DocumentCenter/View/, streamed to
// data/raw/checkbooks/4513330/ through cacheFile (sha256 in the manifest) and read back from the
// cache, so --offline reproduces a run. robots.txt is read before the first request (cacheFile's
// guard); every request, the first included, waits CHS.pauseMs (the "*" group's ten-second crawl
// delay) after the one before; a 403 from the host stops the run (we never route around a block),
// and so does a redirect.
//
//   npx tsx pipeline/checkbooks/charlestonsc/fetch.ts   (fetch everything without building)
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import {
  CHS,
  CHS_ACFR,
  monthInWords,
  monthsOf,
  pdfRelPath,
  pdfUrl,
  xlsRelPath,
  xlsUrl,
} from "./config.ts";

export const acfrRelPath = `${CHS.rawDir}/${CHS_ACFR.file}`;

// cacheFile's guard reads robots.txt just before the first file request, so the first request
// waits a full CHS.pauseMs too.
let lastRequest = 0;
let blocked: string | null = null;

async function pause(): Promise<void> {
  const wait = lastRequest === 0 ? CHS.pauseMs : lastRequest + CHS.pauseMs - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
}

/**
 * A file link without its name (/DocumentCenter/View/40485) is answered with a redirect to the same
 * document with its name added (/DocumentCenter/View/40485/Spending-Transparency-Report---May-2025).
 * That one hop, on the same host and to the same document, is followed after the pause; any other
 * redirect stops the run.
 */
export function sameDocumentRedirect(from: string, location: string | null): string | null {
  if (!location) return null;
  const a = new URL(from);
  const b = new URL(location, from);
  if (b.origin !== a.origin || !b.pathname.startsWith(`${a.pathname}/`)) return null;
  if (!/^\/DocumentCenter\/View\/\d+$/.test(a.pathname)) return null;
  return b.href;
}

const pacedFetch: typeof fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  if (blocked) throw new Error(`Stopped after a 403 from ${blocked}`);
  let url = String(input);
  for (let hop = 0; ; hop++) {
    await pause();
    const response = await fetch(url, { ...init, redirect: "manual" });
    if (response.status === 403) {
      blocked = url;
      throw new Error(`HTTP 403 from ${url}: treated as a block; the run stops`);
    }
    if (response.status < 300 || response.status >= 400) return response;
    const next = hop === 0 ? sameDocumentRedirect(url, response.headers.get("location")) : null;
    if (!next)
      throw new Error(`Redirect from ${url} to ${response.headers.get("location")}; not followed`);
    url = next;
  }
}) as typeof fetch;

/** One month's workbook, cached; returns its absolute path. */
export async function fetchMonth(options: CacheOptions, month: string): Promise<string> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    xlsUrl(month),
    xlsRelPath(month),
    `City of Charleston, Spending Transparency Report, ${monthInWords(month)} (Excel workbook)`,
  );
  return join(options.repoRoot, xlsRelPath(month));
}

/** One month's PDF, cached (checked by hand for printed totals; none is printed). */
export async function fetchMonthPdf(options: CacheOptions, month: string): Promise<string> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    pdfUrl(month),
    pdfRelPath(month),
    `City of Charleston, Spending Transparency Report, ${monthInWords(month)} (PDF)`,
  );
  return join(options.repoRoot, pdfRelPath(month));
}

export async function fetchAcfr(options: CacheOptions): Promise<string> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    CHS_ACFR.url,
    acfrRelPath,
    `City of Charleston ${CHS_ACFR.title}`,
  );
  return join(options.repoRoot, acfrRelPath);
}

export const saveManifest = (manifest: CacheOptions["manifest"]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${CHS.code}.json`),
    sortedManifest(manifest),
  );

async function main(): Promise<void> {
  const options = runOptions(CHS.code);
  for (let year = CHS.firstYear; year <= CHS.lastYear; year++)
    for (const month of monthsOf(year)) {
      await fetchMonth(options, month);
      await fetchMonthPdf(options, month);
      if (!options.offline) await saveManifest(options.manifest);
      console.log(`${month}: cached`);
    }
  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
