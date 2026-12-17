// Budget books through the shared fetch client (pipeline/lib/fetch/), kept under
// data/raw/budgets/<placeId>/ with their sha256 in the place's manifest
// (data/raw-manifests/budgets/<placeId>.json). Books are read with curl, robots.txt included,
// sending only the honest User-Agent: several cities' servers answer Node's fetch with TLS
// errors. Downloads are untrusted bytes: hashed and handed to pdftotext or JSON.parse, never
// executed or unpacked.
import {
  curl,
  fetchCached,
  type FetchContext,
  type Fetched,
  type FetchOptions,
} from "../../lib/fetch/index.ts";
import { firstBytes } from "../../lib/files.ts";

export interface BudgetFetchOptions extends FetchContext {
  log: (line: string) => void;
}

/** One transport for every budget request, so robots.txt and the books travel the same way. */
const CURL = curl();

/** A budget book longer than this is not a budget book. */
const MAX_BYTES = 400 * 1024 * 1024;

/** The bytes of `url`, cached at `relPath` (repo-relative, under data/raw/budgets/). */
export function fetchBudgetFile(
  options: BudgetFetchOptions,
  url: string,
  relPath: string,
  label: string,
  request: FetchOptions = {},
): Promise<Fetched> {
  const ctx = { transport: CURL, robotsTransport: CURL, ...options };
  return fetchCached(ctx, url, relPath, label, {
    maxBytes: MAX_BYTES,
    timeoutMs: 900_000,
    ...request,
  });
}

/** Refuses a download that is not a PDF (an error page, a sign-in page, a redirect's body). */
export function verifyPdf(path: string): void {
  if (firstBytes(path, 5) !== "%PDF-") throw new Error(`${path} is not a PDF`);
}
