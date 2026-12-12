// The shapefile package ships no types; this is the one function the geo pipeline uses.
declare module "shapefile" {
  import type { Feature, FeatureCollection, Geometry } from "geojson";

  export function read(
    shp: ArrayBuffer | Uint8Array,
    dbf: ArrayBuffer | Uint8Array,
  ): Promise<
    FeatureCollection<Geometry, Record<string, string | number>> & { features: Feature[] }
  >;
}
