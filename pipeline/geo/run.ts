// US state outlines for the map: downloads the Census cartographic boundary file, projects it
// with Albers USA (Alaska and Hawaii as insets), simplifies it and writes data/geo/states.json.
// Usage: npx tsx pipeline/geo/run.ts [--offline]
// Idempotent: an unchanged source gives a byte-identical file.
import { readZip } from "../lib/zip.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { fetchCached } from "../lib/fetch/index.ts";
import * as shapefile from "shapefile";
import type { Source } from "../../schema/types.ts";
import {
  BOUNDARY_URL,
  CALLOUT_ABBRS,
  CALLOUT_LABELS,
  LABEL_NUDGES,
  MANIFEST_FILE,
  OUT_FILE,
  PRECISION,
  RAW_PATH,
  ROOT,
  SOURCE_ID,
  SOURCES_FILE,
  TERRITORY_FIPS,
} from "./config.ts";
import { labelPoint } from "./labels.ts";
import { projectAndSimplify, type Point, type ProjectedPolygon } from "./project.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

export interface GeoState {
  fips: string;
  name: string;
  abbr: string;
  d: string;
  labelX: number;
  labelY: number;
  /** Callouts only: the point inside the shape where the leader line ends. */
  anchorX?: number;
  anchorY?: number;
}

const today = (): string => new Date().toISOString().slice(0, 10);
const round = (n: number): number => Math.round(n * PRECISION) / PRECISION;

/** Tenths as short as possible: ".5", "-1.2", "3". */
function fmt(tenths: number): string {
  const text = (tenths / PRECISION).toString();
  return text.replace(/^(-?)0\./, "$1.");
}

/** One move, then relative line segments on the rounded grid, so rounding never drifts. */
function pathOf(polygons: readonly ProjectedPolygon[]): string {
  let d = "";
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const grid = ring.map(([x, y]): Point => [
        Math.round(x * PRECISION),
        Math.round(y * PRECISION),
      ]);
      const points = grid.filter(
        (p, i) => i === 0 || p[0] !== grid[i - 1]?.[0] || p[1] !== grid[i - 1]?.[1],
      );
      if (
        points.length > 1 &&
        points.at(-1)?.[0] === points[0]?.[0] &&
        points.at(-1)?.[1] === points[0]?.[1]
      )
        points.pop();
      if (points.length < 3) continue;
      const [first, ...rest] = points as [Point, ...Point[]];
      d += `M${fmt(first[0])} ${fmt(first[1])}l`;
      let prev = first;
      const parts: string[] = [];
      for (const p of rest) {
        const dx = fmt(p[0] - prev[0]);
        const dy = fmt(p[1] - prev[1]);
        parts.push(`${dx} ${dy}`);
        prev = p;
      }
      d += `${parts.join(" ").replace(/ -/g, "-")}z`;
    }
  }
  return d;
}

const MARGIN = 8;
const CHIP_REACH = 14; // half a callout chip's width, plus its outline

/** The drawing's box: every projected point and every callout chip, plus a margin all round. */
function boundsOf(
  states: readonly GeoState[],
  projected: ReadonlyMap<string, { polygons: ProjectedPolygon[] }>,
): [number, number, number, number] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const shape of projected.values())
    for (const polygon of shape.polygons)
      for (const ring of polygon)
        for (const [x, y] of ring) {
          xs.push(x);
          ys.push(y);
        }
  for (const s of states) {
    if (s.anchorX === undefined) continue;
    xs.push(s.labelX - CHIP_REACH, s.labelX + CHIP_REACH);
    ys.push(s.labelY - CHIP_REACH, s.labelY + CHIP_REACH);
  }
  const x0 = Math.floor(Math.min(...xs) - MARGIN);
  const y0 = Math.floor(Math.min(...ys) - MARGIN);
  return [
    x0,
    y0,
    Math.ceil(Math.max(...xs) + MARGIN) - x0,
    Math.ceil(Math.max(...ys) + MARGIN) - y0,
  ];
}

async function main(): Promise<void> {
  const manifest = readManifest(MANIFEST_FILE, "geo");
  const raw = await fetchCached(
    {
      repoRoot: ROOT,
      manifest,
      today: today(),
      offline: process.argv.includes("--offline"),
      log: console.log,
    },
    BOUNDARY_URL,
    RAW_PATH,
    "Census cartographic boundary file, states, 1:20,000,000 (2025)",
  );
  const entries = readZip(raw.bytes);
  const read = (ext: string): Buffer => {
    const entry = entries.find((e) => e.name.endsWith(ext));
    if (entry === undefined) throw new Error(`The boundary zip has no ${ext} file`);
    return entry.read();
  };
  const collection = await shapefile.read(read(".shp"), read(".dbf"));
  const features = collection.features.filter(
    (f) => !TERRITORY_FIPS.has(String(f.properties?.STATEFP)),
  );
  if (features.length !== 51)
    throw new Error(`Expected 50 states and DC, found ${features.length}`);

  const projected = projectAndSimplify(features, (f) => String(f.properties?.STATEFP));
  const states: GeoState[] = features
    .map((f) => {
      const fips = String(f.properties?.STATEFP);
      const abbr = String(f.properties?.STUSPS);
      const shape = projected.get(fips);
      if (shape === undefined) throw new Error(`No shape for ${fips}`);
      const [lx, ly] = labelPoint(shape.polygons.map((p) => p[0] ?? []));
      const nudge = LABEL_NUDGES[abbr] ?? [0, 0];
      const base: GeoState = {
        fips,
        name: String(f.properties?.NAME),
        abbr,
        d: pathOf(shape.polygons),
        labelX: round(lx + nudge[0]),
        labelY: round(ly + nudge[1]),
      };
      const callout = (CALLOUT_ABBRS as readonly string[]).includes(abbr)
        ? CALLOUT_LABELS[abbr as (typeof CALLOUT_ABBRS)[number]]
        : undefined;
      if (callout === undefined) return base;
      return {
        ...base,
        labelX: callout[0],
        labelY: callout[1],
        anchorX: round(lx),
        anchorY: round(ly),
      };
    })
    .sort((a, b) => a.fips.localeCompare(b.fips));

  const viewBox = boundsOf(states, projected);
  const bytes = states.reduce((sum, s) => sum + s.d.length, 0);
  console.log(`${states.length} shapes, ${bytes} bytes of path data, viewBox ${viewBox.join(" ")}`);

  const source: Source = {
    id: SOURCE_ID,
    name: "US Census Bureau, Cartographic Boundary Files",
    dataset:
      "State boundaries, 1:20,000,000 (cb_2025_us_state_20m); projected and simplified for the map",
    url: BOUNDARY_URL,
    coversYear: 2025,
    retrieved: raw.entry.retrieved,
    sha256: raw.entry.sha256,
    terms: "Public domain (US government work)",
  };
  await writeJsonIfChanged(OUT_FILE, { viewBox, sourceId: SOURCE_ID, states });
  await writeJsonIfChanged(SOURCES_FILE, stampReceipts([source], SOURCES_FILE));
  await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
}

await main();
