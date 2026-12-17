// Austin: Capital Open Budget (ad5y-pg42), City of Austin: every active capital project's
// appropriation to date and expenses to date, by department, project and subproject. One period,
// named by the data's date: the projects active then, which may be funded over many budgets.
import { TERMS } from "../lib/terms.ts";
import { sodaCapital } from "../lib/socrata.ts";
import type { CapitalPlace } from "../lib/place.ts";

export const austin: CapitalPlace = {
  placeId: "4805000",
  name: "Austin",
  kind: "city",
  async build(ctx) {
    const built = await sodaCapital(ctx, {
      folder: "austin",
      host: "https://data.austintexas.gov",
      dataset: "ad5y-pg42",
      period: "fiscal_year",
      agency: "department_name",
      code: "project_id",
      name: "project_name",
      amount: "appropriation_to_date",
      second: "expenses_to_date",
      where: "fiscal_year IS NOT NULL",
      periods: (keys, asOf) => {
        if (keys.length !== 1 || keys[0] !== "All Years")
          throw new Error(`Austin's capital budget has periods ${keys.join(", ")}`);
        // The City's fiscal year starts in October.
        const y = Number(asOf.slice(0, 4)) + (Number(asOf.slice(5, 7)) >= 10 ? 1 : 0);
        return [
          {
            key: "All Years",
            year: y,
            label: `Active capital projects, fiscal ${y} (October ${y - 1} to September ${y})`,
            planned: false,
          },
        ];
      },
      words: {
        id: "austin-capital-open-budget",
        name: "Capital Open Budget",
        publisher: "City of Austin, Budget Office",
        publisherShort: "City of Austin, Budget Office",
        url: "https://data.austintexas.gov/d/ad5y-pg42",
        record: "active_projects",
        amountLabel: "Appropriated to date",
        amountDefinition:
          "Appropriation to date: in the dataset's words, it provides “appropriation-to-date and expenses-to-date metrics for active capital projects, which can be funded through multiple fiscal year capital budgets.” Subprojects are added to their project here.",
        secondLabel: "Spent to date",
        secondDefinition:
          "Expenses to date of the same active capital projects, as the dataset reports them beside the appropriation (“appropriation-to-date and expenses-to-date metrics for active capital projects”).",
        yearDefinition:
          "One list of the capital projects active when the data was last updated (the dataset's fiscal year column reads “All Years”); it is named by the City's fiscal year then under way (October to September). Amounts are to date, across every budget that funded a project.",
        coverage:
          "Active capital projects of every City department, “one-time infrastructure and improvement projects” in the dataset's words. Completed and closed projects are not in it.",
        agencyField: "Department",
        terms: TERMS.austin,
        notes: [],
      },
    });
    return { datasets: [built.dataset], sources: built.sources };
  },
};
