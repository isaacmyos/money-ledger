// Download a place's budget documents one at a time, spaced apart, before the runner reads them from
// the cache (`npx tsx pipeline/budgets/<place>/prefetch.ts && npx tsx pipeline/budgets/run.ts
// --place <id> --offline`). Each place's prefetch.ts says why its delay is what it is; this does
// the loop they share: read the manifest, skip documents already cached with a matching sha256,
// wait, download through the shared downloader (lib/fetch.ts: honest User-Agent, robots.txt guard,
// sha256 manifest), and save the manifest after each document.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkRobots,
  curl,
  type FetchOptions,
  servedFromCache,
  type Transport,
} from "../../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest } from "../../lib/manifest.ts";
import { fetchBudgetFile, type BudgetFetchOptions } from "./fetch.ts";
import type { DocumentSpec } from "./place.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export type PrefetchDocument = Pick<DocumentSpec, "id" | "url" | "file" | "title">;

export interface PrefetchOptions {
  placeId: string;
  documents: readonly PrefetchDocument[];
  /** The wait before each download. */
  delayMs: number;
  /**
   * Also rewrite a cached document's manifest label and path from `documents` (default true). Places
   * written before the label could change skip cached documents untouched.
   */
  refreshLabels?: boolean;
  /**
   * Read each host's robots.txt on its own, `delayMs` after the previous request and `delayMs`
   * before the download, so no two requests to a host with a Crawl-delay come closer than that.
   * Without it the shared downloader reads robots.txt right before the first download.
   */
  spaceRobots?: boolean;
  /** Try a failed download again, after `delayMs` of its own, up to `attempts` tries in all. */
  retry?: { attempts: number; delayMs: number };
  /** Document ids to fetch; every document when empty. Defaults to the command line's arguments. */
  only?: readonly string[];
  /** The host's own transport, when curl's defaults don't suit it (./fetch.ts). */
  transport?: Transport;
  /** Per-download settings: retries, a check of what arrived. */
  request?: FetchOptions;
}

/** What a prefetch reaches outside itself; tests pass their own. */
export interface PrefetchDeps {
  repoRoot: string;
  today: string;
  fetch: (
    options: BudgetFetchOptions,
    url: string,
    relPath: string,
    label: string,
    request: FetchOptions,
  ) => unknown;
  readRobots: (url: string) => unknown;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
}

const defaultDeps = (): PrefetchDeps => ({
  repoRoot: ROOT,
  today: new Date().toISOString().slice(0, 10),
  fetch: fetchBudgetFile,
  readRobots: (url) => checkRobots(url, { transport: curl() }),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  log: (line) => console.log(line),
});

export async function prefetchDocuments(
  options: PrefetchOptions,
  deps: Partial<PrefetchDeps> = {},
): Promise<void> {
  const d = { ...defaultDeps(), ...deps };
  const { placeId, delayMs, refreshLabels = true, spaceRobots = false, retry } = options;
  const request = options.request ?? {};
  const only = new Set(options.only ?? process.argv.slice(2));
  const manifestPath = join(d.repoRoot, "data", "raw-manifests", "budgets", `${placeId}.json`);
  const manifest = readManifest(manifestPath, `budgets-${placeId}`);
  const fetchOptions: BudgetFetchOptions = {
    repoRoot: d.repoRoot,
    manifest,
    today: d.today,
    offline: false,
    log: d.log,
    ...(options.transport === undefined ? {} : { transport: options.transport }),
  };
  const robotsRead = new Set<string>();
  for (const doc of options.documents) {
    if (only.size > 0 && !only.has(doc.id)) continue;
    const relPath = `data/raw/budgets/${placeId}/${doc.file}`;
    if (await servedFromCache(fetchOptions, doc.url, relPath)) {
      if (!refreshLabels) continue;
      // Cached: the downloader only rewrites the entry's label and path, with no request.
      await d.fetch(fetchOptions, doc.url, relPath, doc.title, request);
      await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
      continue;
    }
    const origin = new URL(doc.url).origin;
    if (spaceRobots && !robotsRead.has(origin)) {
      await d.sleep(delayMs);
      await d.readRobots(doc.url);
      robotsRead.add(origin);
    }
    for (let attempt = 1; ; attempt++) {
      await d.sleep(attempt === 1 ? delayMs : (retry?.delayMs ?? delayMs));
      try {
        await d.fetch(fetchOptions, doc.url, relPath, doc.title, request);
        break;
      } catch (error) {
        if (!retry || attempt >= retry.attempts) throw error;
        d.log(`retrying ${doc.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  }
}
