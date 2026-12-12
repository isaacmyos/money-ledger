// Download a raw source file once, keep it under data/raw/, and reuse the cached copy while its
// sha256 still matches the manifest. Downloads are untrusted bytes: they are only hashed and
// parsed in memory, never executed or unpacked to disk.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { sha256Hex } from "./hash.ts";
import { assertRobotsAllowed } from "./robots.ts";
import { requestHeaders } from "./useragent.ts";
import type { Manifest, RawFileEntry } from "./manifest.ts";

export interface FetchOptions {
  repoRoot: string;
  manifest: Manifest;
  today: string;
  /** Never touch the network; fail if a file is not cached with a matching sha256. */
  offline: boolean;
  log?: (line: string) => void;
}

export interface RawFile {
  bytes: Buffer;
  entry: RawFileEntry;
}

const RETRIES = 3;
const MAX_BYTES = 400 * 1024 * 1024;

async function download(url: string): Promise<Buffer> {
  await assertRobotsAllowed(url);
  let lastError: unknown;
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: requestHeaders(),
        signal: AbortSignal.timeout(300_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length > MAX_BYTES) throw new Error(`${url} is larger than ${MAX_BYTES} bytes`);
      return body;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
  throw lastError;
}

/**
 * Return the file at `url`, cached at `relPath` (repo-relative, under data/raw/).
 * A cached copy is used only when its sha256 equals the manifest's; the manifest entry (and its
 * retrieval date) is then left unchanged, which keeps repeated runs byte-identical.
 */
export async function fetchRaw(
  options: FetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<RawFile> {
  if (!relPath.startsWith("data/raw/"))
    throw new Error(`Raw files belong in data/raw/: ${relPath}`);
  const absPath = join(options.repoRoot, relPath);
  const entries = options.manifest.entries;
  const known = entries.find((e) => e.url === url);

  if (known && existsSync(absPath)) {
    const cached = readFileSync(absPath);
    if (sha256Hex(cached) === known.sha256) {
      const entry = { ...known, label, path: relPath };
      entries.splice(entries.indexOf(known), 1, entry);
      return { bytes: cached, entry };
    }
    options.log?.(`cached copy of ${url} does not match the manifest; downloading again`);
  }
  if (options.offline) throw new Error(`Offline and no verified cached copy of ${url}`);

  const bytes = await download(url);
  const sha256 = sha256Hex(bytes);
  if (known && known.sha256 !== sha256) {
    options.log?.(`upstream file changed since ${known.retrieved}: ${url}`);
  }
  mkdirSync(dirname(absPath), { recursive: true });
  writeFileSync(absPath, bytes);
  const entry: RawFileEntry = {
    url,
    label,
    path: relPath,
    retrieved: known?.sha256 === sha256 ? known.retrieved : options.today,
    sha256,
    bytes: bytes.length,
  };
  if (known) entries.splice(entries.indexOf(known), 1, entry);
  else entries.push(entry);
  return { bytes, entry };
}
