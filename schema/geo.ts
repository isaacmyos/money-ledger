// data/geo/states.json: the US map's 50 states and DC, projected and simplified by pipeline/geo.
import { z } from "zod";

export const geoStateSchema = z.strictObject({
  /** Two-digit FIPS code: "27" is Minnesota. */
  fips: z.string().regex(/^\d{2}$/),
  name: z.string().min(1),
  abbr: z.string().regex(/^[A-Z]{2}$/),
  /** SVG path data. */
  d: z.string().min(1),
  labelX: z.number(),
  labelY: z.number(),
  /** Callouts only: the point inside the shape where the leader line ends. */
  anchorX: z.number().optional(),
  anchorY: z.number().optional(),
});
export type GeoState = z.infer<typeof geoStateSchema>;

export const geoFileSchema = z.strictObject({
  /** x, y, width, height of the drawing. */
  viewBox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  sourceId: z.string().min(1),
  states: z.array(geoStateSchema).length(51),
});
export type GeoFile = z.infer<typeof geoFileSchema>;
