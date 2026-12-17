// San Francisco: Supplier Contracts (cqi5-hm2d), Controller's Office, DataSF. Every fully
// executed expenditure contract in the City's PeopleSoft system: those awarded from July 1, 2017,
// and the unused authority of contracts still active then. One row per project-team supplier;
// the prime contractor's rows carry the contract's agreed (not-to-exceed) amount, so only they are
// counted. Counted by the fiscal year of the term start date; contracts that started before fiscal
// year 2018 were loaded with only their remaining authority, so they are left out.
import type { ContractsPlace } from "../lib/place.ts";
import { TERMS } from "../lib/terms.ts";
import { sodaDataset } from "../lib/socrata.ts";

export const sanFrancisco: ContractsPlace = {
  placeId: "0667000",
  name: "San Francisco",
  kind: "city",
  build: async (ctx) => [
    await sodaDataset(ctx, {
      folder: "san-francisco",
      host: "https://data.sfgov.org",
      dataset: "cqi5-hm2d",
      date: "term_start_date",
      amount: "agreed_amt",
      agency: "department",
      vendor: "prime_contractor",
      method: "contract_type",
      where: "project_team_constituent = 'Prime Contractor'",
      startMonth: 7,
      firstYear: 2018,
      rowWord: "contracts",
      words: {
        id: "san-francisco-supplier-contracts",
        name: "Supplier Contracts",
        publisher: "City and County of San Francisco, Controller's Office",
        url: "https://data.sfgov.org/d/cqi5-hm2d",
        record: "contracts",
        basis: "started",
        yearKind: "fiscal",
        yearDefinition:
          "Contracts counted in the City's fiscal year (July to June) in which their term starts, by the term start date the contracting department entered. The dataset has no award date.",
        value: "ceiling",
        valueDefinition:
          "The agreed amount: the most the City may pay under the contract over its whole term (its not-to-exceed amount): a ceiling, not money paid. The same dataset's consumed and paid amounts are not shown here.",
        coverage:
          "Every fully executed expenditure contract in the City's financial system since July 1, 2017, including grant agreements with nonprofits; revenue contracts (concessions and rents) and contracts withheld as confidential are not in it. Only prime contractors' rows are counted, since subcontractors' rows repeat parts of the same contract.",
        agencyField: "Department",
        methodField: "Contract type",
        terms: TERMS.sanFrancisco,
        notes: [
          "Contracts whose term started before fiscal year 2018 were loaded into the City's system with only the authority they had left on July 1, 2017, so they are not shown.",
        ],
      },
    }),
  ],
};
