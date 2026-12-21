// Detroit: OCP Procurement Agreements (ArcGIS item 1d58bb77...), Office of Contracting and
// Procurement, City of Detroit open data. Contracts and the purchase orders issued under them, one
// row per agreement; the purchase orders pay for work under the contracts, so only the contract
// rows are counted. Every contract row is open (the dataset keeps contracts while they are open),
// so the list is one period, named by the date the City last changed the data. The dataset has
// no department field.
import { z } from "zod";
import { arcgisAllRows, arcgisLayer, arcgisStats } from "../../lib/arcgis.ts";
import { checkJson, parseJsonText } from "../../../shared/read-json.ts";
import type { ContractRow } from "../lib/aggregate.ts";
import { buildDataset, checkTotals, totalsOf } from "../lib/build.ts";
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { fetchPlaceFile } from "../../lib/place-layer.ts";
import { toCents } from "../../lib/money.ts";
import { firstOf } from "../../../shared/must.ts";

const LAYER =
  "https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/OCP_Procurement_Contracts/FeatureServer/0";

const row = z.object({
  supplier: z.string().nullable(),
  amount: z.number().nullable(),
  status: z.string().nullable(),
  po_type: z.string().nullable(),
});

const STATS = encodeURIComponent(
  JSON.stringify([
    { statisticType: "count", onStatisticField: "ObjectId", outStatisticFieldName: "n" },
    { statisticType: "sum", onStatisticField: "amount", outStatisticFieldName: "amount" },
  ]),
);
const STATS_URL = `${LAYER}/query?where=po_type%3D%27CONTRACT%27&outStatistics=${STATS}&f=json`;

export const detroit: ContractsPlace = {
  placeId: "2622000",
  name: "Detroit",
  kind: "city",
  build: async (ctx) => {
    const l = await fetchPlaceFile(
      ctx,
      "detroit",
      "layer.json",
      `${LAYER}?f=json`,
      "The layer's description",
    );
    const edited = checkJson(parseJsonText(l.bytes.toString("utf8"), LAYER), arcgisLayer, LAYER)
      .editingInfo?.dataLastEditDate;
    if (edited === undefined) throw new Error(`${LAYER}: no date of the last change`);
    const asOf = new Date(edited).toISOString().slice(0, 10);
    const all = await arcgisAllRows(
      ctx,
      "detroit",
      LAYER,
      ["ObjectId", "supplier", "amount", "status", "po_type"],
      2000,
      "ObjectId",
    );
    const contracts = all.rows
      .map((r, i) => checkJson(r, row, `detroit row ${i}`))
      .filter((r) => r.po_type === "CONTRACT");
    if (contracts.some((r) => r.status !== "Open"))
      throw new Error("detroit: a contract row that isn't open; the list is no longer one period");
    const rows: ContractRow[] = contracts.map((r) => ({
      year: 0,
      cents: toCents(r.amount),
      count: 1,
      agency: null,
      vendor: r.supplier,
      method: null,
    }));
    const stats = await arcgisStats(
      ctx,
      "detroit",
      "totals",
      STATS_URL,
      "Contract rows: count and sum",
    );
    const t = firstOf(stats.rows);
    checkTotals(
      "detroit",
      rows,
      totalsOf([
        {
          year: 0,
          cents: toCents(t.amount),
          count: Number(t.n),
          agency: null,
          vendor: null,
          method: null,
        },
      ]),
    );
    return [
      buildDataset({
        rows,
        asOf,
        startMonth: 7,
        active: true,
        rowWord: "contracts",
        words: {
          id: "detroit-procurement-agreements",
          name: "OCP Procurement Agreements",
          publisher:
            "City of Detroit, Office of the Chief Financial Officer, Office of Contracting and Procurement",
          url: "https://data.detroitmi.gov/datasets/1d58bb7735bd4ab9b5dc07be2bfe7027",
          record: "contracts",
          basis: "active",
          yearKind: "calendar",
          yearDefinition:
            "One list: every contract the dataset holds, all marked open (available for invoicing and receiving) in the City's procurement system on the date of the data. Contracts leave the list when they close, so earlier years can't be shown.",
          value: "award",
          valueDefinition:
            "The contract's amount as the dataset records it, for initial and amended contracts; the dataset doesn't say whether it is a ceiling or an amount awarded. Not money paid.",
          coverage:
            "Contract agreements between the City and suppliers of materials, equipment and services, from the Office of Contracting and Procurement. The purchase orders in the same dataset, which pay for work under the contracts, are left out so nothing is counted twice. The dataset has no department field.",
          agencyField: null,
          methodField: null,
          terms: TERMS.detroit,
          notes: [
            "The dataset's purchase orders (about 4,000 rows) are left out: the City says some are issued to pay suppliers for work under the contracts listed here.",
          ],
        },
        receipt: {
          url: STATS_URL,
          dataset: `every row of the layer (${LAYER}), read in pages of 2,000 in ObjectId order; counted where the agreement type is CONTRACT, and checked against the layer's own count and sum (${STATS_URL})`,
          entry: stats.entry,
        },
      }),
    ];
  },
};
