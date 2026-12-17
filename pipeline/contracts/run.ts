// Contracts pipeline: npx tsx pipeline/contracts/run.ts [--offline] [--place <id>]
// Writes data/contracts/<place id>.json for each place whose contract data is built
// (schema/contracts.ts); each place's readers are in pipeline/contracts/<place>/, and which places
// are built and why the others aren't is in docs/contracts-method.md.
import { validateContractsFile } from "../../schema/contracts.ts";
import { describeDatasets, runPlaceLayer } from "../lib/place-layer.ts";
import { CONTRACT_PLACES } from "./places.ts";

const NOTES = [
  "Contract values are what a contract allows or awards, not money paid: they are never added to the checkbook's payments, and the datasets here are never added to each other.",
];

await runPlaceLayer({
  id: "contracts",
  places: CONTRACT_PLACES,
  async build(place, ctx) {
    const built = await place.build(ctx);
    const { placeId, name, kind } = place;
    const datasets = built.map((b) => b.dataset);
    const body = { schemaVersion: 1, placeId, name, kind, datasets, notes: NOTES };
    const sources = built.flatMap((b) => b.sources);
    return { file: validateContractsFile(body, `contracts ${placeId}`), sources };
  },
  describe: (place, file) => describeDatasets(place, file.datasets, "rows"),
});
