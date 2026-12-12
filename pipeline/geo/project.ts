// Turns Census boundary polygons into simplified, projected rings in drawing units.
// Simplification runs on the projected rings through a shared topology, so two states that share
// a border keep exactly the same border and no slivers open between them.
import { geoAlbersUsa, geoArea, geoStream, type GeoStream } from "d3-geo";
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from "geojson";
import { presimplify, simplify } from "topojson-simplify";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import type { GeometryCollection } from "topojson-specification";
import { CENTER_X, HEIGHT, MIN_RING_AREA, SIMPLIFY_WEIGHT } from "./config.ts";

export type Point = [number, number];
export type Ring = Point[];
/** One polygon: the outer ring, then any holes. */
export type ProjectedPolygon = Ring[];

export function albersUsa() {
  return geoAlbersUsa()
    .scale(1300)
    .translate([CENTER_X, HEIGHT / 2]);
}

/** Signed planar area of a ring (shoelace); the sign only says which way it winds. */
export function ringArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i] as Point;
    const [x1, y1] = ring[i + 1] as Point;
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

function polygonsOf(geometry: Geometry): number[][][][] {
  if (geometry.type === "Polygon") return [geometry.coordinates];
  if (geometry.type === "MultiPolygon") return geometry.coordinates;
  throw new Error(`Unexpected geometry ${geometry.type}`);
}

/** d3 needs spherical polygons to wind the other way from a shapefile's; flip any that are inside out. */
function windForSphere(geometry: Geometry): MultiPolygon {
  const coordinates = polygonsOf(geometry).map((polygon) => {
    const probe: Polygon = { type: "Polygon", coordinates: polygon };
    if (geoArea(probe) <= 2 * Math.PI) return polygon;
    return polygon.map((ring) => [...ring].reverse());
  });
  return { type: "MultiPolygon", coordinates };
}

/** Projects with Albers USA (Alaska and Hawaii moved and scaled into insets), clipped by d3. */
function project(geometry: Geometry): ProjectedPolygon[] {
  const polygons: ProjectedPolygon[] = [];
  let polygon: ProjectedPolygon = [];
  let ring: Ring = [];
  const sink = {
    polygonStart: () => {
      polygon = [];
    },
    polygonEnd: () => {
      if (polygon.length > 0) polygons.push(polygon);
    },
    lineStart: () => {
      ring = [];
    },
    lineEnd: () => {
      if (ring.length > 3) {
        const [fx, fy] = ring[0] as Point;
        const [lx, ly] = ring.at(-1) as Point;
        if (fx !== lx || fy !== ly) ring.push([fx, fy]);
        polygon.push(ring);
      }
    },
    point: (x: number, y: number) => {
      ring.push([x, y]);
    },
    sphere: () => undefined,
  } satisfies GeoStream;
  geoStream(windForSphere(geometry), albersUsa().stream(sink));
  return polygons;
}

/** Outer rings come out of the projection winding one way; make every outer ring the same. */
function orient(polygon: ProjectedPolygon): ProjectedPolygon {
  return polygon.map((ring, i) => {
    const outerShouldBePositive = i === 0;
    return ringArea(ring) > 0 === outerShouldBePositive ? ring : [...ring].reverse();
  });
}

export interface ProjectedState {
  polygons: ProjectedPolygon[];
}

/** Project every feature, simplify all of them together, and drop specks. */
export function projectAndSimplify(
  features: readonly Feature[],
  keyOf: (f: Feature) => string,
): Map<string, ProjectedState> {
  const planar: FeatureCollection<MultiPolygon, Record<string, never>> = {
    type: "FeatureCollection",
    features: features.map((f) => ({
      type: "Feature",
      id: keyOf(f),
      properties: {},
      geometry: {
        type: "MultiPolygon",
        coordinates: project(f.geometry).map((p) => orient(p)),
      },
    })),
  };
  // topojson-server types its output with nullable properties; simplify wants plain ones.
  const built = topology({ states: planar }) as unknown as Parameters<typeof presimplify>[0];
  const topo = simplify(presimplify(built), SIMPLIFY_WEIGHT);
  const simplified = feature(topo, topo.objects["states"] as GeometryCollection);
  const result = new Map<string, ProjectedState>();
  for (const f of simplified.features) {
    const polygons = polygonsOf(f.geometry)
      .map((p) => p.filter((r, i) => i === 0 || Math.abs(ringArea(r as Ring)) >= MIN_RING_AREA))
      .filter((p) => p[0] !== undefined && Math.abs(ringArea(p[0] as Ring)) >= MIN_RING_AREA);
    const key = String(f.id);
    const largest = polygonsOf(f.geometry).sort(
      (a, b) => Math.abs(ringArea(b[0] as Ring)) - Math.abs(ringArea(a[0] as Ring)),
    )[0];
    result.set(key, {
      polygons:
        polygons.length > 0
          ? (polygons as ProjectedPolygon[])
          : [(largest ?? []) as ProjectedPolygon],
    });
  }
  return result;
}
