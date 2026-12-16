import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { readJson } from "../lib/read-json.ts";
import { rawFileEntrySchema } from "../lib/manifest.ts";

/** A raw-file entry without a cached path: federal responses are fingerprinted, not kept. */
const federalEntry = rawFileEntrySchema.omit({ path: true });
/** `retrieved` is the ISO date (UTC) the response with this fingerprint was first seen. */
export type ManifestEntry = z.infer<typeof federalEntry>;

export function loadManifest(path: string): Map<string, ManifestEntry> {
  if (!existsSync(path)) return new Map();
  const parsed = readJson(path, z.object({ entries: z.array(federalEntry) }));
  return new Map(parsed.entries.map((entry) => [entry.url, entry]));
}

/**
 * Keep the earlier retrieved date when the response is byte-identical, so that
 * running the pipeline again on unchanged upstream data changes nothing.
 */
export function recordEntry(
  manifest: Map<string, ManifestEntry>,
  next: ManifestEntry,
): ManifestEntry {
  const previous = manifest.get(next.url);
  const kept = previous && previous.sha256 === next.sha256 ? previous : next;
  manifest.set(next.url, { ...kept, label: next.label });
  return manifest.get(next.url) as ManifestEntry;
}

export function saveManifest(path: string, manifest: Map<string, ManifestEntry>): void {
  const entries = [...manifest.values()].sort((a, b) => a.url.localeCompare(b.url));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ worker: "federal", entries }, null, 2)}\n`);
}
