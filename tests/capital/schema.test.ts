// schema/capital.ts: every period adds up (agencies, projects and the rest equal its total), the
// lists are largest first, and a second figure comes with its label and definition.
import { describe, expect, it } from "vitest";
import { validateCapitalFile } from "../../schema/capital.ts";
import { firstOf } from "../../shared/must.ts";

const project = (name: string, amount: number) => ({
  name,
  code: null,
  agency: "Parks",
  amount,
  second: null,
});

const base = () => ({
  schemaVersion: 1,
  placeId: "2507000",
  name: "Boston",
  kind: "city",
  datasets: [
    {
      id: "boston-plan",
      name: "Capital Plan",
      publisher: "City of Boston",
      url: "https://data.boston.gov/dataset/capital-budget",
      record: "capital_plan",
      amountLabel: "Total project budget",
      amountDefinition: "The sum of all authorizations and grants associated with a project.",
      secondLabel: null as string | null,
      secondDefinition: null as string | null,
      yearDefinition: "One period: the five-year capital plan for fiscal years 2027 to 2031.",
      coverage: "Every project in the City's adopted five-year capital plan, with its department.",
      agencyField: "Department",
      asOf: "2026-08-03",
      periods: [
        {
          year: 2027,
          label: "Five-year capital plan",
          planned: false,
          count: 2,
          total: 30,
          second: null as number | null,
          byAgency: [
            {
              name: "Parks",
              amount: 30,
              second: null,
              count: 2,
              projects: [project("Pool", 20), project("Path", 10)],
            },
          ],
          projects: [project("Pool", 20)],
          otherProjects: { amount: 10, count: 1, second: null },
        },
      ],
      checks: [],
      sourceIds: ["capital-boston"],
      notes: [],
    },
  ],
  notes: [],
});

describe("capital schema", () => {
  it("accepts a period that adds up", () => {
    expect(() => validateCapitalFile(base())).not.toThrow();
  });

  it("refuses agencies or projects that don't add to the total", () => {
    const f = base();
    firstOf(firstOf(f.datasets).periods).total = 31;
    expect(() => validateCapitalFile(f)).toThrow(/agencies sum to 30/);
    const g = base();
    firstOf(firstOf(g.datasets).periods).otherProjects.amount = 9;
    expect(() => validateCapitalFile(g)).toThrow(/projects sum to 29/);
  });

  it("refuses a list that isn't largest first", () => {
    const f = base();
    const p = firstOf(firstOf(f.datasets).periods);
    p.projects = [project("Path", 10), project("Pool", 20)];
    p.otherProjects = { amount: 0, count: 0, second: null };
    expect(() => validateCapitalFile(f)).toThrow(/largest first/);
  });

  it("needs a second column's label and definition together, and its totals", () => {
    const f = base();
    firstOf(f.datasets).secondLabel = "Spent to date";
    expect(() => validateCapitalFile(f)).toThrow(/second column/);
    firstOf(f.datasets).secondDefinition =
      "Accumulated expenditures for the project, as the dataset says.";
    expect(() => validateCapitalFile(f)).toThrow(/second total/);
  });
});
