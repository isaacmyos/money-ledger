// Download a budget book once with curl (the shared honest User-Agent, no other headers), keep it
// under data/raw/budgets/<placeId>/, and reuse the cached copy while its sha256 matches the place's
// manifest (data/raw-manifests/budgets-<placeId>.json). Downloads are untrusted bytes: they are
// hashed and handed to pdftotext or JSON.parse, never executed or unpacked.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { sha256Hex } from "../../lib/hash.ts";
import type { Manifest, RawFileEntry } from "../../lib/manifest.ts";
import { assertRobotsAllowedSync } from "../../lib/robots.ts";
import { userAgent } from "../../lib/useragent.ts";

export interface BudgetFetchOptions {
  repoRoot: string;
  manifest: Manifest;
  today: string;
  offline: boolean;
  log: (line: string) => void;
}

const MAX_BYTES = 400 * 1024 * 1024;

function curl(url: string, outPath: string): void {
  // -f fails on HTTP errors, so an error page is never cached as a budget book.
  execFileSync(
    "curl",
    ["-sS", "-f", "-L", "--retry", "3", "--max-time", "900", "-A", userAgent(), "-o", outPath, url],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
}

/** The bytes of `url`, cached at `relPath` (repo-relative, under data/raw/budgets/). */
export function fetchBudgetFile(
  options: BudgetFetchOptions,
  url: string,
  relPath: string,
  label: string,
): { bytes: Buffer; entry: RawFileEntry; absPath: string } {
  if (!relPath.startsWith("data/raw/budgets/"))
    throw new Error(`Budget raw files belong in data/raw/budgets/: ${relPath}`);
  const absPath = join(options.repoRoot, relPath);
  const entries = options.manifest.entries;
  const known = entries.find((e) => e.url === url);

  if (known && existsSync(absPath)) {
    const cached = readFileSync(absPath);
    if (sha256Hex(cached) === known.sha256) {
      const entry = { ...known, label, path: relPath };
      entries.splice(entries.indexOf(known), 1, entry);
      return { bytes: cached, entry, absPath };
    }
    options.log(`cached copy of ${url} does not match the manifest; downloading again`);
  }
  if (options.offline) throw new Error(`Offline and no verified cached copy of ${url}`);

  assertRobotsAllowedSync(url);
  mkdirSync(dirname(absPath), { recursive: true });
  const partial = `${absPath}.partial`;
  options.log(`downloading ${url}`);
  try {
    curl(url, partial);
  } catch (error) {
    rmSync(partial, { force: true });
    throw new Error(`Download failed for ${url}`, { cause: error });
  }
  if (statSync(partial).size > MAX_BYTES) {
    rmSync(partial, { force: true });
    throw new Error(`${url} is larger than ${MAX_BYTES} bytes`);
  }
  renameSync(partial, absPath);
  const bytes = readFileSync(absPath);
  const sha256 = sha256Hex(bytes);
  if (known && known.sha256 !== sha256)
    options.log(`upstream file changed since ${known.retrieved}: ${url}`);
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
  return { bytes, entry, absPath };
}
