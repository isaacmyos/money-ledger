// What a layer's files say at one moment: their hashes, their series, their receipts and their
// gaps entries. The command takes one before a run and one after; summary.ts compares the two.
import { createHash } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { SourceUpdated } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import type { Layer, Output } from "../layers.ts";
import { manifestSchema, rawFileEntrySchema } from "../lib/manifest.ts";
import { checkJson, parseJsonText } from "../../shared/read-json.ts";
import type { Series } from "./series.ts";

export interface FileState {
  sha256: string;
  bytes: number;
}

/** A receipt: what was read, from where, and when; for a source, when its publisher updated it. */
export interface Receipt {
  url: string;
  sha256: string | null;
  retrieved: string;
  updated?: SourceUpdated;
}

export interface Snapshot {
  /** Repo-relative path to its state, for the layer's outputs, sources and manifests. */
  files: ReadonlyMap<string, FileState>;
  /** "<place id> <key>" to the series. */
  series: ReadonlyMap<string, Series>;
  /** Source id to its receipt (data/sources/). */
  sources: ReadonlyMap<string, Receipt>;
  /** URL to its download (data/raw-manifests/). */
  downloads: ReadonlyMap<string, Receipt>;
  /** "<place id> <dataset>" to the entry's JSON, for the layer's datasets in data/gaps.json. */
  gaps: ReadonlyMap<string, string>;
  /** Files that don't pass their schema, or receipts that break a rule, with why. */
  problems: readonly string[];
}

/** federal.json fingerprints its responses without keeping them, so its entries have no path. */
const manifestFile = z.union([
  manifestSchema,
  z.strictObject({ worker: z.string(), entries: z.array(rawFileEntrySchema.omit({ path: true })) }),
]);
const gapsEntries = z.looseObject({
  gaps: z.array(z.looseObject({ placeId: z.string(), dataset: z.string() })),
});

/** Repo-relative paths matching any glob (sorted); a glob starting with "!" removes matches. */
export function expand(root: string, globs: readonly string[]): string[] {
  const take = globs.filter((g) => !g.startsWith("!"));
  const drop = new Set(
    expandPlain(
      root,
      globs.filter((g) => g.startsWith("!")).map((g) => g.slice(1)),
    ),
  );
  return expandPlain(root, take).filter((p) => !drop.has(p));
}

function expandPlain(root: string, globs: readonly string[]): string[] {
  if (globs.length === 0) return [];
  return [...new Set(globSync([...globs], { cwd: root }))].sort();
}

/** Whether a path belongs to one of `places` (data/x/<id>.json, data/x/<id>/..., data/x/y/<id>.json). */
export function isPlaceFile(path: string, places: readonly string[]): boolean {
  return places.some((id) => path.endsWith(`/${id}.json`) || path.includes(`/${id}/`));
}

/** The layer's output files, each with the output it matches; with places, only theirs. */
export function outputFiles(
  root: string,
  layer: Layer,
  places?: readonly string[],
): { path: string; output: Output }[] {
  return layer.outputs.flatMap((output) =>
    expand(root, [output.glob])
      .filter((p) => places === undefined || places.length === 0 || isPlaceFile(p, places))
      .map((path) => ({ path, output })),
  );
}

export function receiptFiles(
  root: string,
  layer: Layer,
): { sources: string[]; manifests: string[] } {
  return {
    sources: expand(root, layer.receipts?.sources ?? []),
    manifests: expand(root, layer.receipts?.manifests ?? []),
  };
}

export function hashFile(path: string): FileState {
  const bytes = readFileSync(path);
  return { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
}

/** Reads and validates one output, then summarizes it. Throws with the file named. */
export function readOutput(root: string, path: string, output: Output): readonly Series[] {
  if (!path.endsWith(".json")) {
    output.validate(undefined, path);
    return [];
  }
  const json = parseJsonText(readFileSync(join(root, path), "utf8"), path);
  const file = output.validate(json, path);
  return output.summarize === undefined ? [] : output.summarize(file as never, path);
}

export function takeSnapshot(root: string, layer: Layer, places?: readonly string[]): Snapshot {
  const files = new Map<string, FileState>();
  const series = new Map<string, Series>();
  const problems: string[] = [];
  for (const { path, output } of outputFiles(root, layer, places)) {
    files.set(path, hashFile(join(root, path)));
    try {
      for (const s of readOutput(root, path, output)) mergeSeries(series, s);
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }

  const receipts = receiptFiles(root, layer);
  const sources = new Map<string, Receipt>();
  for (const path of receipts.sources) {
    files.set(path, hashFile(join(root, path)));
    try {
      const json = parseJsonText(readFileSync(join(root, path), "utf8"), path);
      for (const s of validateSources(json, path))
        sources.set(s.id, {
          url: s.url,
          sha256: s.sha256,
          retrieved: s.retrieved,
          updated: s.sourceUpdated,
        });
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  const downloads = new Map<string, Receipt>();
  for (const path of receipts.manifests) {
    files.set(path, hashFile(join(root, path)));
    try {
      const json = parseJsonText(readFileSync(join(root, path), "utf8"), path);
      const manifest = checkJson(json, manifestFile, path);
      const paths = manifest.entries.flatMap((e) => ("path" in e ? [e.path] : []));
      const twice = paths.filter((p, i) => paths.indexOf(p) !== i);
      if (twice.length > 0) problems.push(`${path} lists ${twice.join(", ")} more than once`);
      for (const e of manifest.entries)
        downloads.set(e.url, { url: e.url, sha256: e.sha256, retrieved: e.retrieved });
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }

  return { files, series, sources, downloads, gaps: gapsOf(root, layer.gaps ?? []), problems };
}

/** Points of one place and key from several files (a budget's cycles) make one series. */
function mergeSeries(into: Map<string, Series>, s: Series): void {
  const id = `${s.placeId} ${s.key}`;
  const had = into.get(id);
  if (had === undefined) {
    into.set(id, s);
    return;
  }
  const byPeriod = new Map([...had.points, ...s.points].map((p) => [p.period, p]));
  into.set(id, { ...had, points: [...byPeriod.values()].sort((a, b) => a.year - b.year) });
}

function gapsOf(root: string, datasets: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  const path = join(root, "data", "gaps.json");
  if (datasets.length === 0 || !existsSync(path)) return out;
  const file = gapsEntries.parse(parseJsonText(readFileSync(path, "utf8"), path));
  for (const g of file.gaps)
    if (datasets.includes(g.dataset)) out.set(`${g.placeId} ${g.dataset}`, JSON.stringify(g));
  return out;
}
