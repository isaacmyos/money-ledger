// New York City: Capital Budget (46m8-77gv), Mayor's Office of Management and Budget, NYC Open
// Data: capital appropriations by project type (agency), budget line and source of funds, as
// published three times a year to match the Capital Budget publication. One period per fiscal
// year: the budget year's appropriations in that year's Adopted Budget (the July publication).
// The dataset's later-year columns are left out: its own descriptions of them don't say what they
// are ("Year1 + 1").
import { TERMS } from "../lib/terms.ts";
import { sodaCapital } from "../lib/socrata.ts";
import type { CapitalPlace } from "../lib/place.ts";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const newYorkCity: CapitalPlace = {
  placeId: "3651000",
  name: "New York City",
  kind: "city",
  async build(ctx) {
    const built = await sodaCapital(ctx, {
      folder: "nyc",
      host: "https://data.cityofnewyork.us",
      dataset: "46m8-77gv",
      period: "pub_date",
      agency: "proj_type_name",
      code: "budline",
      name: "budline_title",
      amount: "year1_amt",
      second: null,
      where: "yr1_fy >= 2019",
      // Each budget year is published three times (Preliminary, Executive, Adopted); the Adopted
      // Budget's is the one in July.
      periods: (keys) =>
        keys
          .filter((k) => /^\d{4}07\d{2}$/.test(k))
          .map((k) => {
            const y = Number(k.slice(0, 4)) + 1;
            const day = `${MONTHS[6]} ${Number(k.slice(6))}, ${k.slice(0, 4)}`;
            return {
              key: k,
              year: y,
              label: `Fiscal year ${y} (July ${y - 1} to June ${y}), Adopted Budget of ${day}`,
              planned: false,
            };
          }),
      words: {
        id: "nyc-capital-budget",
        name: "Capital Budget",
        publisher: "City of New York, Mayor's Office of Management and Budget",
        publisherShort: "City of New York, Mayor's Office of Management and Budget",
        url: "https://data.cityofnewyork.us/d/46m8-77gv",
        record: "capital_budget",
        amountLabel: "Appropriated",
        amountDefinition:
          "The budget year's capital appropriation: the dataset “contains capital appropriation data by project type, budget line and source of funds. Amounts are in whole dollars,” created “to match appropriation numbers in the Capital Budget publication.” City, federal, state and private funds of a budget line are added together here.",
        secondLabel: null,
        secondDefinition: null,
        yearDefinition:
          "By the City's fiscal year (July to June): each year's appropriations as published with its Adopted Budget in July. The Preliminary and Executive publications of the same year are left out.",
        coverage:
          "Every capital budget line of the City's Capital Budget, by project type, named for the agency or department it serves (“Agency or Department Name” in the dataset). Appropriations are authority to commit money, not spending.",
        agencyField: "Project type (agency or department)",
        terms: TERMS.newYorkCity,
        notes: [
          "Appropriations can be negative where the budget takes money back from a budget line; they are shown as published.",
        ],
      },
    });
    return { datasets: [built.dataset], sources: built.sources };
  },
};
