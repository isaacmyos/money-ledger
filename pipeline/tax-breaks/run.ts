// Tax breaks pipeline: npx tsx pipeline/tax-breaks/run.ts [--offline] [--place <fips>]
// Writes data/tax-breaks/<state fips>.json for each state whose tax expenditure report is built
// (schema/tax-breaks.ts); each state's reader is in pipeline/tax-breaks/<state>/.
import { validateTaxBreaksFile } from "../../schema/tax-breaks.ts";
import { runPlaceLayer } from "../lib/place-layer.ts";
import { TAX_BREAK_PLACES } from "./places.ts";

await runPlaceLayer({
  id: "tax-breaks",
  places: TAX_BREAK_PLACES,
  async build(place, ctx) {
    const { body, sources } = await place.build(ctx);
    const { placeId, name } = place;
    const file = { schemaVersion: 1, placeId, name, ...body, sourceIds: sources.map((s) => s.id) };
    return { file: validateTaxBreaksFile(file, `tax breaks ${placeId}`), sources };
  },
  describe: (place, file) => [
    `${place.placeId} ${place.name}: ${file.tables.length} taxes, ${file.tables.reduce((s, t) => s + t.rows.length, 0)} lines, ${file.checks.length} checks against printed totals`,
  ],
});
