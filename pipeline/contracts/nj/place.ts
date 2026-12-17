// New Jersey: YourMoney Agency Purchasing (ubnu-tqu7), Division of Purchase and Property, on
// data.nj.gov. Purchasing recorded in the State's purchasing system by fiscal year, agency,
// commodity sector and vendor: amounts spent, amounts the State is obligated to pay under an
// order or contract, and amounts set aside for imminent purchases. Each fiscal year is published
// in quarterly year-to-date snapshots; only the year-end (June 30) snapshot of each year is used,
// so a year in progress appears once its June figures are posted.
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { sodaDataset } from "../lib/socrata.ts";

export const newJersey: ContractsPlace = {
  placeId: "34",
  name: "New Jersey",
  kind: "state",
  build: async (ctx) => [
    await sodaDataset(ctx, {
      folder: "nj",
      host: "https://data.nj.gov",
      dataset: "ubnu-tqu7",
      date: "",
      year: "fiscal_year",
      amount: "ytd_amt",
      agency: "department_agency_desc",
      vendor: "vendor_name",
      method: "commodity_sector_desc",
      methodSeparately: true,
      where: "fy_through_date like '30-Jun-%' AND fiscal_year >= '2016'",
      startMonth: 7,
      rowWord: "purchasing lines",
      // The publisher's figures for fiscal 2026, posted in September 2026, are less than half of
      // fiscal 2025's; it says summary data may change until agencies finalize their purchases.
      complete: (y) => y <= 2025,
      words: {
        id: "nj-agency-purchasing",
        name: "YourMoney Agency Purchasing",
        publisher:
          "State of New Jersey, Department of the Treasury, Division of Purchase and Property",
        url: "https://data.nj.gov/d/ubnu-tqu7",
        record: "purchasing",
        basis: "committed",
        yearKind: "fiscal",
        yearDefinition:
          "Purchasing counted in the State fiscal year (July to June) the purchasing system records it in, from the publisher's year-end figures (through June 30) for each year.",
        value: "committed",
        valueDefinition:
          "Purchasing as the publisher defines it: amounts already spent, amounts the State is obligated to pay a vendor under an order or contract, and amounts set aside for imminent purchases. Not contract ceilings, and not the same as payments.",
        coverage:
          "Purchases of goods and services recorded in the State's purchasing system by the executive, legislative and judicial branches, summed by agency, commodity sector and vendor. Independent authorities' purchasing is not in it, and the publisher lists no individual contracts here.",
        agencyField: "Department or agency",
        methodField: "Commodity sector",
        terms: TERMS.newJersey,
        notes: [
          "The publisher says the summary figures may change until every purchase in the period is finalized by the buying agency. Fiscal year 2026's year-end figures, posted in September 2026, are less than half of fiscal year 2025's, so the page marks the year as not final.",
          "Fiscal years 2004 to 2015 are in the source but not shown: the page keeps the latest 12 years.",
        ],
      },
    }),
  ],
};
