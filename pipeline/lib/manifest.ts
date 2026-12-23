// A raw-file manifest: one entry per downloaded file, so anyone can re-fetch it and check
// that it is byte-for-byte the file the pipeline used.
import { existsSync } from "node:fs";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

/** One downloaded file. Keys in the order the files are written, so a reread rewrites nothing. */
export const rawFileEntrySchema = z.strictObject({
  url: z.string().min(1),
  label: z.string(),
  /** Repo-relative path of the cached copy (under data/raw/, which is not committed). */
  path: z.string().min(1),
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date"),
  sha256: z.string().regex(/^[0-9a-f]{64}$/, "a sha256 in hex"),
  bytes: z.number().int().nonnegative(),
  /** The answer's Last-Modified header, as an ISO date and time, when the server sent one. */
  lastModified: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T[\d:]+Z$/, "an ISO date and time")
    .optional(),
  /** The answer's ETag header, when the server sent one. */
  etag: z.string().min(1).optional(),
  /**
   * When the portal says the dataset behind this answer last changed, read from its metadata
   * (pipeline/lib/source-dates.ts) by the Socrata, ArcGIS and CKAN readers.
   */
  published: z
    .strictObject({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date"),
      /** The metadata field: "rowsUpdatedAt", "editingInfo.dataLastEditDate", "last_modified". */
      field: z.string().min(1),
      /** The metadata document's address. */
      from: z.string().min(1),
      /** The dataset's page for readers, when the metadata gives one. */
      page: z.string().min(1).optional(),
      /** When the metadata was read (ISO date). */
      checked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date"),
    })
    .optional(),
});
export type RawFileEntry = z.infer<typeof rawFileEntrySchema>;

export const manifestSchema = z.strictObject({
  worker: z.string().min(1),
  entries: z.array(rawFileEntrySchema),
});
export type Manifest = z.infer<typeof manifestSchema>;

export function readManifest(path: string, worker: string): Manifest {
  if (!existsSync(path)) return { worker, entries: [] };
  const parsed = readJson(path, manifestSchema);
  if (parsed.worker !== worker) throw new Error(`${path} is not a ${worker} manifest`);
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
