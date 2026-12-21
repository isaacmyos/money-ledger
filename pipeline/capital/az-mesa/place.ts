// Mesa: CIP Budget (9bk7-3e9s), City of Mesa Office of Management and Budget: every financially
// active capital project's total budget and accumulated expenses, by project phase. One period:
// the data's date, in the City's fiscal year. Phases and programs are added to their project.
import { TERMS } from "../lib/terms.ts";
import { sodaCapital } from "../lib/socrata.ts";
import type { CapitalPlace } from "../lib/place.ts";
import { firstOf } from "../../../shared/must.ts";

export const mesa: CapitalPlace = {
  placeId: "0446000",
  name: "Mesa",
  kind: "city",
  async build(ctx) {
    const built = await sodaCapital(ctx, {
      folder: "mesa",
      host: "https://data.mesaaz.gov",
      dataset: "9bk7-3e9s",
      period: "fiscal_year",
      agency: "major_program_category_name",
      code: "major_program",
      name: "major_program_name",
      amount: "project_budget",
      second: "project_actuals",
      where: "fiscal_year IS NOT NULL",
      periods: (keys) => {
        if (keys.length !== 1) throw new Error(`Mesa's CIP budget has years ${keys.join(", ")}`);
        const y = Number(keys[0]);
        return [
          {
            key: firstOf(keys),
            year: y,
            label: `Active capital projects, fiscal ${y} (July ${y - 1} to June ${y})`,
            planned: false,
          },
        ];
      },
      words: {
        id: "mesa-cip-budget",
        name: "CIP Budget",
        publisher: "City of Mesa, Office of Management and Budget",
        publisherShort: "City of Mesa, Office of Management and Budget",
        url: "https://data.mesaaz.gov/d/9bk7-3e9s",
        record: "active_projects",
        amountLabel: "Total project budget",
        amountDefinition:
          "Project budget: “The current project budget for the total project cost over the life of the project” (the dataset's column description). A project's phases and programs are added together here.",
        secondLabel: "Spent to date",
        secondDefinition:
          "Project actuals: “The current accumulated expenditures for a specific project” (the dataset's column description). The dataset calls the data unaudited.",
        yearDefinition:
          "One list of the City's financially active capital projects, “a point in time” in the dataset's words, refreshed monthly; it is named by the fiscal year (July to June) the data is in. Budgets and spending are over each project's whole life.",
        coverage:
          "Every financially active City capital project, in the City's capital budget structure. The dataset has no department column: projects are grouped by the City's program category (Streets, Water, Parks and others), the lowest of its two project classifications.",
        agencyField: "Program category",
        terms: TERMS.mesa,
        notes: [],
      },
    });
    return { datasets: [built.dataset], sources: built.sources };
  },
};
