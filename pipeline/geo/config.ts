import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..", "..");
export const OUT_FILE = join(ROOT, "data", "geo", "states.json");
export const MANIFEST_FILE = join(ROOT, "data", "raw-manifests", "geo.json");
export const SOURCES_FILE = join(ROOT, "data", "sources", "geo.json");
export const RAW_PATH = "data/raw/geo/cb_2025_us_state_20m.zip";

/** The Census Bureau's cartographic boundary file: states at 1:20,000,000, 2025 vintage. */
export const BOUNDARY_URL =
  "https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_state_20m.zip";
export const SOURCE_ID = "census-cb-state-20m-2025";

// The drawing's coordinate space is about 1,000 units wide; every path, label and leader line is
// in these units, and the viewBox is fitted to the projected shapes (run.ts, boundsOf).
/** Where the projection's center sits; left of middle, so the Northeast has sea to its east for labels. */
export const CENTER_X = 484;
export const HEIGHT = 610;

/** Puerto Rico and the other territories are in the Census file but not in this site's states. */
export const TERRITORY_FIPS = new Set(["60", "66", "69", "72", "78"]);

/** Coordinates are written to one decimal place; shorter than that only blurs borders. */
export const PRECISION = 10;
/** Planar triangle area (square units) below which a border vertex is dropped. */
export const SIMPLIFY_WEIGHT = 0.6;
/** Islands and slivers smaller than this (square units) are dropped, unless they are all a state has. */
export const MIN_RING_AREA = 2.5;

/** States whose names are too small to sit inside them; they get a label and leader line in the sea. */
export const CALLOUT_ABBRS = ["VT", "NH", "MA", "RI", "CT", "NJ", "DE", "MD", "DC"] as const;

/** Where each callout's label sits, in drawing units: out at sea, clear of the coast. */
export const CALLOUT_LABELS: Record<(typeof CALLOUT_ABBRS)[number], [number, number]> = {
  VT: [851, 90],
  NH: [883, 66],
  MA: [962, 172],
  RI: [962, 189],
  CT: [962, 206],
  NJ: [962, 223],
  DE: [962, 240],
  MD: [962, 257],
  DC: [962, 274],
};

/** Hand placement for states whose widest inner point is a poor spot for a label. */
export const LABEL_NUDGES: Record<string, [number, number]> = {};
