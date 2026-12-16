// Download a place's raw payroll files once, streaming to data/raw/payroll/<code>/ (gitignored) and
// hashing as they arrive, then reuse the cached copy while its sha256 matches the place's manifest
// (data/raw-manifests/payroll-<code>.json). The same rules as checkbooks (docs/agents/
// payroll-place.md): an honest User-Agent, robots.txt read first (our group, "*" and every group
// naming one of Claude's agents), no forms, no terms clicked, no browser. Downloads are untrusted
// bytes: hashed and parsed as text, never executed or unpacked to disk.
import { createHash } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { sha256OfFile } from "../../checkbooks/lib/stream-download.ts";
import {
  readManifest,
  sortedManifest,
  type Manifest,
  type RawFileEntry,
} from "../../lib/manifest.ts";
import { assertRobotsAllowed } from "../../lib/robots.ts";
import { requestHeaders } from "../../lib/useragent.ts";

export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");

export interface PayrollFetchOptions {
  repoRoot: string;
  manifest: Manifest;
  /** ISO date of this run, recorded as the retrieval date of new downloads. */
  today: string;
  offline: boolean;
  log: (line: string) => void;
  /**
   * Hours (UTC, [from, to)) the host's robots.txt asks visitors to keep to, if it says so with the
   * non-standard Visit-time line. Downloads outside the window are refused; the cache still serves.
   */
  visitHoursUtc?: readonly [number, number] | undefined;
  /** Milliseconds to wait between downloads (the host's Request-rate, or a polite pause). */
  pauseMs?: number | undefined;
  /** Injected for tests. */
  fetchImpl?: typeof fetch;
  now?: () => Date;
}

export function payrollManifestPath(repoRoot: string, code: string): string {
  return join(repoRoot, "data", "raw-manifests", `payroll-${code}.json`);
}

export function payrollRunOptions(
  code: string,
  argv: readonly string[] = process.argv,
  repoRoot: string = REPO_ROOT,
): PayrollFetchOptions {
  return {
    repoRoot,
    manifest: readManifest(payrollManifestPath(repoRoot, code), `payroll-${code}`),
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
    log: (line) => console.log(line),
  };
}

/** Writes the manifest, sorted by URL, only when it changed (offline reruns rewrite nothing). */
export function writeManifest(o: PayrollFetchOptions, code: string): void {
  const path = payrollManifestPath(o.repoRoot, code);
  mkdirSync(dirname(path), { recursive: true });
  const next = `${JSON.stringify(sortedManifest(o.manifest), null, 2)}\n`;
  if (!existsSync(path) || readFileSync(path, "utf8") !== next) writeFileSync(path, next);
}

let lastDownload = 0;

/**
 * Make sure the file at `url` is cached at `relPath` (repo-relative, under data/raw/payroll/) and
 * return its manifest entry and absolute path.
 */
export async function cachePayrollFile(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<{ entry: RawFileEntry; path: string }> {
  if (!relPath.startsWith("data/raw/payroll/"))
    throw new Error(`Payroll raw files belong in data/raw/payroll/: ${relPath}`);
  const path = join(o.repoRoot, relPath);
  const known = o.manifest.entries.find((e) => e.url === url);
  if (known && existsSync(path) && (await sha256OfFile(path)).sha256 === known.sha256) {
    const entry = { ...known, label, path: relPath };
    o.manifest.entries.splice(o.manifest.entries.indexOf(known), 1, entry);
    return { entry, path };
  }
  if (o.offline) throw new Error(`Offline and no verified cached copy of ${url}`);
  const now = (o.now ?? (() => new Date()))();
  if (o.visitHoursUtc !== undefined) {
    const [from, to] = o.visitHoursUtc;
    const h = now.getUTCHours();
    if (h < from || h >= to)
      throw new Error(
        `${new URL(url).host} asks visitors to come between ${from}:00 and ${to}:00 UTC (robots.txt Visit-time); it is ${h}:00 UTC`,
      );
  }
  const wait = lastDownload + (o.pauseMs ?? 0) - now.getTime();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  await assertRobotsAllowed(url);
  const entry = await streamDownload(o, url, relPath, label);
  lastDownload = Date.now();
  return { entry, path };
}

/**
 * cachePayrollFile, tried again after a minute when the server answers with a gateway error (502,
 * 503 or 504), three tries in all: ArcGIS Online and Socrata sometimes give up on a slow query.
 */
export async function cachePayrollFileWithRetry(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<{ entry: RawFileEntry; path: string }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await cachePayrollFile(o, url, relPath, label);
    } catch (error) {
      const gateway = error instanceof Error && /^HTTP 50[234] /.test(error.message);
      if (!gateway || attempt === 3 || o.offline) throw error;
      o.log(`${(error as Error).message.slice(0, 12)}; trying again in a minute`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
}

async function streamDownload(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<RawFileEntry> {
  const abs = join(o.repoRoot, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  const response = await (o.fetchImpl ?? fetch)(url, {
    headers: requestHeaders(),
    signal: AbortSignal.timeout(600_000),
  });
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} for ${url}`);
  const hash = createHash("sha256");
  let bytes = 0;
  const tap = new Transform({
    transform(chunk: Buffer, _enc, done) {
      hash.update(chunk);
      bytes += chunk.length;
      done(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>),
    tap,
    createWriteStream(`${abs}.partial`),
  );
  renameSync(`${abs}.partial`, abs);
  const sha256 = hash.digest("hex");
  const known = o.manifest.entries.find((e) => e.url === url);
  if (known && known.sha256 !== sha256)
    o.log(`upstream file changed since ${known.retrieved}: ${url}`);
  const entry: RawFileEntry = {
    url,
    label,
    path: relPath,
    retrieved: known?.sha256 === sha256 ? known.retrieved : o.today,
    sha256,
    bytes,
  };
  if (known) o.manifest.entries.splice(o.manifest.entries.indexOf(known), 1, entry);
  else o.manifest.entries.push(entry);
  o.log(`downloaded ${url} (${bytes} bytes)`);
  return entry;
}
