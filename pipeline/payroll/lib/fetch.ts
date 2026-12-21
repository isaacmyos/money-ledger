// A place's raw payroll files, through the shared fetch client (pipeline/lib/fetch/): streamed to
// data/raw/payroll/<code>/ (gitignored), with their sha256 in the place's manifest
// (data/raw-manifests/payroll/<placeId>.json). The rules are the checkbooks' (docs/agents/
// payroll-place.md): an honest User-Agent, robots.txt read first (our group, "*" and every group
// naming one of Claude's agents), no forms, no terms clicked, no browser.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cacheFile, type FetchContext, type FetchOptions, paced } from "../../lib/fetch/index.ts";
import { readManifest, sortedManifest, type RawFileEntry } from "../../lib/manifest.ts";
import type { Source } from "../../../schema/types.ts";

export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");

export interface PayrollFetchOptions extends FetchContext {
  log: (line: string) => void;
  /**
   * Hours (UTC, [from, to)) the host's robots.txt asks visitors to keep to, if it says so with the
   * non-standard Visit-time line. Downloads outside the window are refused; the cache still serves.
   */
  visitHoursUtc?: readonly [number, number] | undefined;
  /** Milliseconds to wait before each download (the host's Request-rate, or a polite pause). */
  pauseMs?: number | undefined;
}

/**
 * A place's config, as far as its receipts need it: its id, and the short code that names its raw
 * cache (data/raw/payroll/<code>/) and labels its manifest ("payroll-sf").
 */
export interface PayrollPlace {
  readonly placeId: string;
  readonly code: string;
}

/** data/raw-manifests/payroll/<placeId>.json */
export function payrollManifestPath(repoRoot: string, place: PayrollPlace): string {
  return join(repoRoot, "data", "raw-manifests", "payroll", `${place.placeId}.json`);
}

export function payrollRunOptions(
  place: PayrollPlace,
  argv: readonly string[] = process.argv,
  repoRoot: string = REPO_ROOT,
): PayrollFetchOptions {
  return {
    repoRoot,
    manifest: readManifest(payrollManifestPath(repoRoot, place), `payroll-${place.code}`),
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
    log: (line) => console.log(line),
  };
}

/** Writes the manifest, sorted by URL, only when it changed (offline reruns rewrite nothing). */
export function writeManifest(o: PayrollFetchOptions, place: PayrollPlace): void {
  const path = payrollManifestPath(o.repoRoot, place);
  mkdirSync(dirname(path), { recursive: true });
  const next = `${JSON.stringify(sortedManifest(o.manifest), null, 2)}\n`;
  if (!existsSync(path) || readFileSync(path, "utf8") !== next) writeFileSync(path, next);
}

/**
 * Makes sure the file at `url` is cached at `relPath` (repo-relative, under data/raw/payroll/) and
 * returns its manifest entry and absolute path.
 */
export const cachePayrollFile = (
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
  request: FetchOptions = {},
): Promise<{ entry: RawFileEntry; path: string }> => cache(o, url, relPath, label, request);

/**
 * cachePayrollFile for hosts whose gateways give up on a slow query now and then (ArcGIS Online,
 * Socrata): a server error is tried again a minute later, three tries in all.
 */
export const cachePayrollFileWithRetry = (
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<{ entry: RawFileEntry; path: string }> =>
  cache(o, url, relPath, label, { attempts: 3, retryDelayMs: 60_000 });

/** What a source is: everything but the cached file's address, retrieval date and hash. */
export type SourceAbout = Omit<Source, "url" | "retrieved" | "sha256">;

/** The source for a cached file: what it is, with the file's address, retrieval date and hash. */
export function cachedSource(
  cached: { entry: Pick<RawFileEntry, "url" | "retrieved" | "sha256"> },
  about: SourceAbout,
): Source {
  return {
    id: about.id,
    name: about.name,
    dataset: about.dataset,
    url: cached.entry.url,
    coversYear: about.coversYear,
    retrieved: cached.entry.retrieved,
    sha256: cached.entry.sha256,
    terms: about.terms,
  };
}

async function cache(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
  request: FetchOptions,
): Promise<{ entry: RawFileEntry; path: string }> {
  const ctx =
    o.pauseMs === undefined ? o : { ...o, transport: paced(o.pauseMs, { inner: o.transport }) };
  const entry = await cacheFile(ctx, url, relPath, label, {
    ...request,
    ...(o.visitHoursUtc === undefined ? {} : { visitHoursUtc: o.visitHoursUtc }),
  });
  return { entry, path: join(o.repoRoot, relPath) };
}
