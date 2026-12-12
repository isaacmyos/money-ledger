// Download a raw checkbook file straight to disk, hashing it as it streams, so files of any size
// (multi-GB state exports) never sit in memory. A cached copy is reused while its sha256 matches
// the manifest; the hash of a cached file is computed by streaming it too. Downloads are
// untrusted bytes: they are hashed and parsed, never executed or unpacked.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { Manifest, RawFileEntry } from "../../lib/manifest.ts";
import { assertRobotsAllowed } from "../../lib/robots.ts";
import { requestHeaders } from "../../lib/useragent.ts";

export interface CacheOptions {
  repoRoot: string;
  manifest: Manifest;
  today: string;
  /** Never touch the network; fail if a file is not cached with a matching sha256. */
  offline: boolean;
  log?: (line: string) => void;
  /** Injected for tests; defaults to global fetch. */
  fetchImpl?: typeof fetch;
}

const RETRIES = 3;

export async function sha256OfFile(path: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
    bytes += (chunk as Buffer).length;
  }
  return { sha256: hash.digest("hex"), bytes };
}

async function streamToFile(
  fetchImpl: typeof fetch,
  url: string,
  path: string,
): Promise<{ sha256: string; bytes: number }> {
  const response = await fetchImpl(url, {
    headers: requestHeaders({ accept: "text/csv, application/json;q=0.9, */*;q=0.5" }),
    signal: AbortSignal.timeout(900_000),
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
  const partial = `${path}.partial`;
  await pipeline(
    Readable.fromWeb(response.body as unknown as WebReadableStream<Uint8Array>),
    tap,
    createWriteStream(partial),
  );
  renameSync(partial, path);
  return { sha256: hash.digest("hex"), bytes };
}

/**
 * Make sure the file at `url` is cached at `relPath` (repo-relative, under data/raw/checkbooks/),
 * and return its manifest entry. Repeated runs with a verified cache leave the manifest unchanged.
 */
export async function cacheFile(
  options: CacheOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<RawFileEntry> {
  if (!relPath.startsWith("data/raw/checkbooks/"))
    throw new Error(`Checkbook raw files belong in data/raw/checkbooks/: ${relPath}`);
  const absPath = join(options.repoRoot, relPath);
  const entries = options.manifest.entries;
  const known = entries.find((e) => e.url === url);
  if (known && existsSync(absPath)) {
    const cached = await sha256OfFile(absPath);
    if (cached.sha256 === known.sha256) {
      const entry = { ...known, label, path: relPath };
      entries.splice(entries.indexOf(known), 1, entry);
      return entry;
    }
    options.log?.(`cached copy of ${url} does not match the manifest; downloading again`);
  }
  if (options.offline) throw new Error(`Offline and no verified cached copy of ${url}`);

  // robots.txt is read with a plain GET, whatever request fetchImpl makes for the file itself.
  await assertRobotsAllowed(url);
  mkdirSync(dirname(absPath), { recursive: true });
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const { sha256, bytes } = await streamToFile(options.fetchImpl ?? fetch, url, absPath);
      if (known && known.sha256 !== sha256)
        options.log?.(`upstream file changed since ${known.retrieved}: ${url}`);
      const entry: RawFileEntry = {
        url,
        label,
        path: relPath,
        retrieved: known?.sha256 === sha256 ? known.retrieved : options.today,
        sha256,
        bytes,
      };
      if (known) entries.splice(entries.indexOf(known), 1, entry);
      else entries.push(entry);
      return entry;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
  throw lastError;
}
