// A Source record (schema/types.ts) for a set of cached raw files: the files under one path prefix
// in the manifest. With one file, sha256 is that file's; with several (the pages and queries of a
// year), it is the sha256 of the lines "<sha256>  <path>" for each file, sorted by path, so anyone
// holding the files can recompute it with `sha256sum` output.
import { sha256Hex } from "../../lib/hash.ts";
import type { Manifest } from "../../lib/manifest.ts";
import type { Source } from "../../../schema/types.ts";
import { firstOf } from "../../../shared/must.ts";

export function filesDigest(files: readonly { path: string; sha256: string }[]): string {
  const lines = [...files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => `${f.sha256}  ${f.path}\n`)
    .join("");
  return sha256Hex(lines);
}

export function sourceFromManifest(
  manifest: Manifest,
  pathPrefix: string,
  base: Omit<Source, "retrieved" | "sha256">,
): Source {
  const files = manifest.entries.filter((e) => e.path.startsWith(pathPrefix));
  if (files.length === 0) throw new Error(`No cached files under ${pathPrefix}`);
  const retrieved = firstOf(files.map((f) => f.retrieved).sort());
  const sha256 = files.length === 1 ? firstOf(files).sha256 : filesDigest(files);
  const how =
    files.length === 1
      ? ""
      : `; sha256 is of the sorted "<sha256>  <path>" lines of its ${files.length} cached files (data/raw-manifests/)`;
  return { ...base, dataset: `${base.dataset}${how}`, retrieved, sha256 };
}
