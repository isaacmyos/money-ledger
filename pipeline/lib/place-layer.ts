// A dataset built place by place, each place by its own reader: capital budgets, contracts, tax
// breaks. A layer names its places and how a place's file is made; this runs them the same way
// for every layer:
//
//   npx tsx pipeline/<layer>/run.ts [--offline] [--place <id>]
//
// It writes data/<layer>/<place id>.json for each place, the receipts data/sources/<layer>.json
// (merged with the other places' when one place is run) and the raw-file manifest
// data/raw-manifests/<layer>.json, every file only when it changed. Each place's answers are
// cached under data/raw/<layer>/<folder>/ through the fetch client.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import { fetchCached, type FetchContext, type Fetched, type FetchRequest } from "./fetch/index.ts";
import { writeJsonIfChanged } from "./json.ts";
import { readManifest, sortedManifest } from "./manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { z } from "zod";
import { placeArgs } from "./cli.ts";
import { stampReceipts } from "./receipt-stamp.ts";

const ROOT = join(import.meta.dirname, "..", "..");

/** What a place's reader fetches through. */
export interface PlaceContext extends FetchContext {
  /** The layer's raw cache, repo-relative: data/raw/<layer>. */
  rawDir: string;
}

/** The answer to `request`, cached as data/raw/<layer>/<folder>/<name>. */
export const fetchPlaceFile = (
  ctx: PlaceContext,
  folder: string,
  name: string,
  request: FetchRequest,
  label: string,
): Promise<Fetched> => fetchCached(ctx, request, `${ctx.rawDir}/${folder}/${name}`, label);

export interface LayerPlace {
  placeId: string;
  name: string;
}

export interface PlaceLayer<P extends LayerPlace, F> {
  /** "capital": its data/ folder, receipts, manifest and raw cache are named after it. */
  id: string;
  places: readonly P[];
  /** A place's file, validated against the layer's schema, and the receipts of what it read. */
  build: (place: P, ctx: PlaceContext) => Promise<{ file: F; sources: Source[] }>;
  /** The run's log lines for a place's file. */
  describe: (place: P, file: F) => string[];
}

export async function runPlaceLayer<P extends LayerPlace, F>(
  layer: PlaceLayer<P, F>,
  argv: readonly string[] = process.argv,
): Promise<void> {
  const wanted = placeArgs(argv);
  const missing = wanted.filter((id) => !layer.places.some((p) => p.placeId === id));
  if (missing.length > 0) throw new Error(`No ${layer.id} place ${missing.join(", ")}`);
  const places = layer.places.filter((p) => wanted.length === 0 || wanted.includes(p.placeId));
  const manifestFile = join(ROOT, "data", "raw-manifests", `${layer.id}.json`);
  const sourcesFile = join(ROOT, "data", "sources", `${layer.id}.json`);
  const ctx: PlaceContext = {
    repoRoot: ROOT,
    rawDir: `data/raw/${layer.id}`,
    manifest: readManifest(manifestFile, layer.id),
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
    log: (line) => console.log(line),
  };
  const sources: Source[] = [];
  for (const place of places) {
    const { file, sources: read } = await layer.build(place, ctx);
    sources.push(...read);
    await writeJsonIfChanged(join(ROOT, "data", layer.id, `${place.placeId}.json`), file);
    // Kept after each place, so a failure later costs only that place's downloads.
    await writeJsonIfChanged(manifestFile, sortedManifest(ctx.manifest));
    for (const line of layer.describe(place, file)) console.log(line);
  }
  if (wanted.length > 0 && existsSync(sourcesFile)) {
    const ids = new Set(sources.map((s) => s.id));
    const others = readJson(sourcesFile, z.array(z.unknown()));
    sources.push(...validateSources(others, sourcesFile).filter((s) => !ids.has(s.id)));
  }
  sources.sort((a, b) => a.id.localeCompare(b.id));
  await writeJsonIfChanged(sourcesFile, stampReceipts(sources, sourcesFile));
}

/** One log line per dataset: its periods, and the latest period's count, total and date. */
export function describeDatasets(
  place: LayerPlace,
  datasets: readonly {
    id: string;
    asOf: string;
    periods: readonly { label: string; count: number; total: number }[];
  }[],
  counted: "lines" | "rows",
): string[] {
  return datasets.map((d) => {
    const p = d.periods.at(-1);
    const latest = p
      ? `; ${p.label}: ${p.count} ${counted}, $${p.total.toLocaleString("en-US")}`
      : "";
    return `${place.placeId} ${place.name} ${d.id}: ${d.periods.length} periods${latest} (as of ${d.asOf})`;
  });
}
