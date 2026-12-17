// One place's contracts: its datasets, each built by a reader in pipeline/contracts/<place>/.
import type { BuiltDataset } from "./build.ts";
import type { ContractsContext } from "./fetch.ts";

export interface ContractsPlace {
  placeId: string;
  name: string;
  kind: "state" | "city";
  build: (ctx: ContractsContext) => Promise<BuiltDataset[]>;
}
