// The federal manifest keeps no cached paths: each response is cached at a name derived from its
// URL (data/raw/federal/<16 hex of the URL's sha256>.raw), so the path is added on reading and
// left out on writing, and the file keeps the shape it has always had.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { sha256Hex } from "../lib/hash.ts";
import { type Manifest, rawFileEntrySchema, sortedManifest } from "../lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const WORKER = "federal";
const federalEntry = rawFileEntrySchema.omit({ path: true });

/** Where the response to `url` is cached, repo-relative. */
export const cachePathOf = (url: string): string =>
  `data/raw/federal/${sha256Hex(url).slice(0, 16)}.raw`;

export function readFederalManifest(path: string): Manifest {
  if (!existsSync(path)) return { worker: WORKER, entries: [] };
  const { entries } = readJson(path, z.object({ entries: z.array(federalEntry) }));
  return {
    worker: WORKER,
    entries: entries.map((e) => ({
      url: e.url,
      label: e.label,
      path: cachePathOf(e.url),
      retrieved: e.retrieved,
      sha256: e.sha256,
      bytes: e.bytes,
    })),
  };
}

export function saveFederalManifest(path: string, manifest: Manifest): void {
  const entries = sortedManifest(manifest).entries.map(({ path: _cached, ...entry }) => entry);
  const text = `${JSON.stringify({ worker: WORKER, entries }, null, 2)}\n`;
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
