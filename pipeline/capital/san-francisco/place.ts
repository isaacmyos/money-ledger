// San Francisco: the Capital Budget for General Fund Departments (qf4b-pv4d), Office of Resilience
// and Capital Planning, DataSF: every capital appropriation in the City's budget for its general
// fund departments since fiscal 2006, by project and funding source. One period per budget year:
// each year's final adopted budget, and the second year of the current two-year budget, which the
// dataset calls a plan.
import { TERMS } from "../lib/terms.ts";
import { sodaCapital } from "../lib/socrata.ts";
import type { CapitalPlace } from "../lib/place.ts";

/** Budget years shown, the latest last: eleven adopted years and the plan's second year. */
const YEARS = 12;

export const sanFrancisco: CapitalPlace = {
  placeId: "0667000",
  name: "San Francisco",
  kind: "city",
  async build(ctx) {
    const built = await sodaCapital(ctx, {
      folder: "san-francisco",
      host: "https://data.sf.gov",
      dataset: "qf4b-pv4d",
      period: "budget_fy",
      agency: "dept_standardized",
      code: null,
      name: "project_title_display",
      amount: "dollar_amount",
      second: null,
      where: "budget_fy IS NOT NULL",
      periods: (keys) =>
        keys.slice(-YEARS).map((k, i, all) => {
          const start = Number(k.slice(0, 4));
          if (!/^\d{4}-\d{2}$/.test(k) || (start + 1) % 100 !== Number(k.slice(5)))
            throw new Error(`Not a budget year: ${k}`);
          const planned = i === all.length - 1 && all.length > 1;
          return {
            key: k,
            year: start + 1,
            label: `Fiscal year ${k} (July ${start} to June ${start + 1})${planned ? ", planned" : ""}`,
            planned,
          };
        }),
      words: {
        id: "san-francisco-capital-budget",
        name: "Capital Budget for General Fund Departments",
        publisher: "City and County of San Francisco, Office of Resilience and Capital Planning",
        publisherShort:
          "City and County of San Francisco, Office of Resilience and Capital Planning",
        url: "https://data.sfgov.org/d/qf4b-pv4d",
        record: "capital_budget",
        amountLabel: "Appropriated",
        amountDefinition:
          '“Final amount appropriated for this capital project with the stated funding source. … In the financial system, this is the "Board Approved" amount appropriated at the beginning of the fiscal year (does not account for transfers that may have occurred later in the fiscal year).” (the dataset\'s column description). Lines of one project with several funding sources are added together here.',
        secondLabel: null,
        secondDefinition: null,
        yearDefinition:
          "By budget year, the City's fiscal year from July to June. Since 2013 the City adopts two-year capital budgets: “The first budget year is the final budget, the second budget year is the plan but is subject to change before it actually gets loaded into the financial system.” Earlier years show only the final budget appropriated.",
        coverage:
          "Capital projects of the City's general fund departments funded through the capital budget (the Pay-As-You-Go Program), from all their sources. In the dataset's words, “many large-scale capital projects are funded with other sources outside of the budget process, like general obligation bonds and revenue bonds. Those are not included in this dataset,” and enterprise departments (PUC, MTA, Port) appear only for a few citywide funding sources.",
        agencyField: "Department (standardized over time)",
        terms: TERMS.sanFrancisco,
        notes: [
          "Some lines are re-allocations of money already appropriated (flagged in the dataset), not new appropriations; they are counted as the dataset lists them, and can be negative.",
        ],
      },
    });
    return { datasets: [built.dataset], sources: built.sources };
  },
};
