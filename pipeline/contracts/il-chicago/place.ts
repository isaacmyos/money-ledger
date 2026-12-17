// Chicago: Contracts (rsxa-ify5), Department of Procurement Services, City of Chicago Data Portal.
// Every contract and modification approved since 1993, from the City's Financial Management and
// Purchasing System, updated daily. A modification's amount is its change to the contract
// (negative when scope is taken out); a blanket contract that "depends upon requirements" carries
// $0. Counted by the year of the approval date.
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { sodaDataset } from "../lib/socrata.ts";

export const chicago: ContractsPlace = {
  placeId: "1714000",
  name: "Chicago",
  kind: "city",
  build: async (ctx) => [
    await sodaDataset(ctx, {
      folder: "chicago",
      host: "https://data.cityofchicago.org",
      dataset: "rsxa-ify5",
      date: "approval_date",
      amount: "award_amount",
      agency: "department",
      vendor: "vendor_name",
      method: "procurement_type",
      where: "1=1",
      startMonth: 1,
      rowWord: "contracts and modifications",
      words: {
        id: "chicago-contracts",
        name: "Contracts",
        publisher: "City of Chicago, Department of Procurement Services",
        url: "https://data.cityofchicago.org/d/rsxa-ify5",
        record: "contracts",
        basis: "awarded",
        yearKind: "calendar",
        yearDefinition:
          "Contracts and modifications counted in the calendar year of their approval date, as the City's Financial Management and Purchasing System records it. The City's fiscal year is the calendar year.",
        value: "award",
        valueDefinition:
          "The award amount: for a new contract, the amount awarded; for a modification, the change it makes (negative when scope and money are taken out). A blanket contract whose total depends on what the City orders carries $0, so these are amounts awarded, not money paid.",
        coverage:
          "Every contract and modification the City approved, from its Financial Management and Purchasing System (records from older systems have no contract type). Delegate-agency agreements, which fund nonprofits' services, are included; payments under the contracts are in the City's checkbook, not here.",
        agencyField: "Department",
        methodField: "Procurement type",
        terms: TERMS.chicago,
        notes: [
          "Blanket contracts that depend on what the City orders carry $0, so a year's total leaves out what is later bought under them.",
        ],
      },
    }),
  ],
};
