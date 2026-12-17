// Oregon: Purchases and Contracts Published in OregonBuys - Multi-Year Report (qyug-f2km), the
// State's eProcurement system, on data.oregon.gov. Contracts, purchases made under them and
// purchases with no contract, fiscal years 2022 to date. The publisher's column notes say which
// amount each record type uses: master blanket contracts carry a not-to-exceed limit, every other
// type the purchase document's total. Only the purchases are counted here (every type but master
// blanket), so a contract's limit and the purchases made under it are never added together.
// Counted by the fiscal year of the date the record was published in OregonBuys.
import type { ContractsPlace } from "../lib/place.ts";
import { sodaDataset } from "../lib/socrata.ts";
import { TERMS } from "../lib/terms.ts";

export const oregon: ContractsPlace = {
  placeId: "41",
  name: "Oregon",
  kind: "state",
  build: async (ctx) => [
    await sodaDataset(ctx, {
      folder: "oregon",
      host: "https://data.oregon.gov",
      dataset: "qyug-f2km",
      date: "sent_date",
      amount: "purchase_order_total_amount",
      agency: "org_name",
      vendor: "vendor_name",
      method: "po_type",
      where: "po_type != 'MASTER BLANKET'",
      startMonth: 7,
      firstYear: 2023,
      rowWord: "purchases",
      words: {
        id: "oregon-oregonbuys-purchases",
        name: "Purchases and Contracts Published in OregonBuys",
        publisher: "State of Oregon, Department of Administrative Services (OregonBuys)",
        url: "https://data.oregon.gov/d/qyug-f2km",
        record: "purchase_orders",
        basis: "committed",
        yearKind: "fiscal",
        yearDefinition:
          "Purchases counted in the State fiscal year (July to June) in which the purchase record was published in OregonBuys, by its published date.",
        value: "committed",
        valueDefinition:
          "The purchase document's total, the sum of its items (quantity times unit cost), as the publisher defines it for every record type but master blanket contracts. What was ordered, not money paid.",
        coverage:
          "Purchases by executive-branch agencies recorded in OregonBuys: purchases made under contracts (releases) and purchases with no contract (open market and others). Master blanket contracts, whose not-to-exceed limits would count the same spending again, are left out, and so are statewide price agreements, which the State reports separately.",
        agencyField: "Agency",
        methodField: "Purchase type",
        terms: TERMS.oregon,
        notes: [
          "OregonBuys replaced the State's earlier system in July 2021 and began reporting in July 2022, so the data starts with fiscal year 2023; the earlier system's contracts are in separate historical datasets.",
          "Fiscal year 2023, the first year OregonBuys reported, holds far fewer purchases than the years after it (6,968, against 16,901 in fiscal year 2024).",
          "A vendor is the one named on the purchase document, which may be a distributor rather than the supplier of the goods, as the publisher notes.",
        ],
      },
    }),
  ],
};
