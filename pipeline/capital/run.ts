// Capital pipeline: npx tsx pipeline/capital/run.ts [--offline] [--place <id>]
// Writes data/capital/<place id>.json for each place whose capital budget, plan or project list
// is built (schema/capital.ts); each place's reader is in pipeline/capital/<place>/.
import { validateCapitalFile } from "../../schema/capital.ts";
import { describeDatasets, runPlaceLayer } from "../lib/place-layer.ts";
import { CAPITAL_PLACES } from "./places.ts";

const NOTES = [
  "Capital amounts are plans and authority to spend, not money paid: they are never added to the checkbook's payments or to the operating budget, and the datasets here are never added to each other.",
];

await runPlaceLayer({
  id: "capital",
  places: CAPITAL_PLACES,
  async build(place, ctx) {
    const { datasets, sources } = await place.build(ctx);
    const { placeId, name, kind } = place;
    const body = { schemaVersion: 1, placeId, name, kind, datasets, notes: NOTES };
    return { file: validateCapitalFile(body, `capital ${placeId}`), sources };
  },
  describe: (place, file) => describeDatasets(place, file.datasets, "lines"),
});
