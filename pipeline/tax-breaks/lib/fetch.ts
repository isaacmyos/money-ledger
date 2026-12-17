// Cached downloads for the tax breaks pipeline, through the shared fetchRaw (robots.txt guard,
// honest User-Agent, sha256 manifest, --offline from the cache). Every file is kept under
// data/raw/tax-breaks/<state>/, and its receipt says what it is and its reuse terms.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type { Source } from "../../../schema/types.ts";
import { fetchRaw } from "../../lib/download.ts";
import type { Manifest, RawFileEntry } from "../../lib/manifest.ts";
import { RAW_REL_DIR, ROOT } from "../config.ts";

export interface TaxBreaksContext {
  manifest: Manifest;
  today: string;
  offline: boolean;
}

export interface Fetched {
  bytes: Buffer;
  /** Where the cached copy is, for tools that read files (pdftotext). */
  path: string;
  entry: RawFileEntry;
}

/** One GET, cached at data/raw/tax-breaks/<state>/<name>. */
export async function get(
  ctx: TaxBreaksContext,
  state: string,
  name: string,
  url: string,
  label: string,
): Promise<Fetched> {
  const rel = `${RAW_REL_DIR}/${state}/${name}`;
  const raw = await fetchRaw(
    { repoRoot: ROOT, manifest: ctx.manifest, today: ctx.today, offline: ctx.offline },
    url,
    rel,
    label,
  );
  return { bytes: raw.bytes, path: join(ROOT, rel), entry: raw.entry };
}

/** A PDF's whole text with its columns kept in place (poppler's pdftotext -layout). */
export function pdfLayoutText(path: string): string {
  return execFileSync("pdftotext", ["-layout", path, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}

export function sourceOf(
  id: string,
  o: { publisher: string; dataset: string; url: string; coversYear: number; terms: string },
  entry: RawFileEntry,
): Source {
  return {
    id,
    name: o.publisher,
    dataset: o.dataset,
    url: o.url,
    coversYear: o.coversYear,
    retrieved: entry.retrieved,
    sha256: entry.sha256,
    terms: o.terms,
  };
}
