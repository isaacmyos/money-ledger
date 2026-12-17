// What each state's reader gives the run: the file's body and the receipts of what it read.
import type { TaxBreaksFile } from "../../../schema/tax-breaks.ts";
import type { Source } from "../../../schema/types.ts";
import { type PlaceContext } from "../../lib/place-layer.ts";

export type TaxBreaksBody = Omit<TaxBreaksFile, "schemaVersion" | "placeId" | "name" | "sourceIds">;

export interface TaxBreaksPlace {
  placeId: string;
  name: string;
  /** Folder under data/raw/tax-breaks/. */
  folder: string;
  build(ctx: PlaceContext): Promise<{ body: TaxBreaksBody; sources: Source[] }>;
}
