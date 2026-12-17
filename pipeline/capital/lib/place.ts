// What each place's reader gives the run: its datasets and the receipts of what it read.
import type { CapitalDataset } from "../../../schema/capital.ts";
import type { Source } from "../../../schema/types.ts";
import { type PlaceContext } from "../../lib/place-layer.ts";

export interface CapitalPlace {
  placeId: string;
  name: string;
  kind: "state" | "city";
  build(ctx: PlaceContext): Promise<{ datasets: CapitalDataset[]; sources: Source[] }>;
}
