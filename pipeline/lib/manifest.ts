// A raw-file manifest: one entry per downloaded file, so anyone can re-fetch it and check
// that it is byte-for-byte the file the pipeline used.
import { existsSync, readFileSync } from "node:fs";

export interface RawFileEntry {
  url: string;
  label: string;
  /** Repo-relative path of the cached copy (under data/raw/, which is not committed). */
  path: string;
  retrieved: string; // ISO date
  sha256: string;
  bytes: number;
}

export interface Manifest {
  worker: string;
  entries: RawFileEntry[];
}

export function readManifest(path: string, worker: string): Manifest {
  if (!existsSync(path)) return { worker, entries: [] };
  const parsed = JSON.parse(readFileSync(path, "utf8")) as Manifest;
  if (parsed.worker !== worker || !Array.isArray(parsed.entries)) {
    throw new Error(`${path} is not a ${worker} manifest`);
  }
  return parsed;
}

/**
 * Records `entry`, replacing any entry for the same URL or the same cached path. A path holds one
 * file, and pipelines name sources after it, so a second entry for it would be a duplicate source.
 */
export function upsertEntry(manifest: Manifest, entry: RawFileEntry): void {
  const others = manifest.entries.filter((e) => e.url !== entry.url && e.path !== entry.path);
  manifest.entries.splice(0, manifest.entries.length, ...others, entry);
}

/** Entries sorted by URL so the file only changes when a source changes. */
export function sortedManifest(manifest: Manifest): Manifest {
  const entries = [...manifest.entries].sort((a, b) => a.url.localeCompare(b.url));
  return { worker: manifest.worker, entries };
}
