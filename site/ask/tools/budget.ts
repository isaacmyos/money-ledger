// get_budget: a state's or city's own budget books (proposed and adopted totals, the largest
// departments), and where the government publishes them, its spending against the budget so far
// and its budget by program. Says why when the site has no budget.
import { z } from "zod";
import type { AskExecution } from "../execution-facts.ts";
import { findPlace } from "../places.ts";
import {
  clip,
  defineTool,
  placeName,
  whole,
  within,
  type Facts,
  type ToolOutput,
} from "./define.ts";
import { gapResult } from "./why-missing.ts";
import { dollars, fy } from "./words.ts";

const input = { place: placeName, fiscal_year: whole().optional() };
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return {
      error: "This site has no federal budget books; use get_finances for the federal government.",
    };
  if (place.budget === null) return gapResult(place, "budget");
  const year = within(input.fiscal_year, 1900, 2100, 0);
  const cycles = place.budget.cycles
    .filter((c) => year === 0 || c.snapshots.some((s) => s.fiscalYear === year))
    .slice(-2);
  if (cycles.length === 0)
    return {
      error: `No budget for ${fy(year)} in ${place.name}'s budget books on this site.`,
      years_available: [
        ...new Set(place.budget.cycles.flatMap((c) => c.snapshots.map((s) => s.fiscalYear))),
      ].filter((y) => y !== null),
    };
  const out = cycles.map((c) => ({
    cycle: c.label,
    cadence: c.cadence,
    snapshots: c.snapshots
      .filter((s) => year === 0 || s.fiscalYear === year || s.fiscalYear === null)
      .map((s) => ({
        fiscal_year: s.fiscalYear,
        stage: s.stageLabel,
        totals: s.totals,
        largest_departments: s.departments.slice(0, 8),
        departments_fund_scope: s.departmentsScope,
      })),
  }));
  const summary: string[] = [];
  for (const c of cycles) {
    for (const s of c.snapshots.filter((x) => year === 0 || x.fiscalYear === year)) {
      const spend = s.totals.filter((t) => t.measure === "Spending");
      if (spend.length === 0) continue;
      summary.push(
        `${place.name}, ${s.fiscalYear === null ? c.label : fy(s.fiscalYear)}, ${s.stageLabel.toLowerCase()}: ${spend.map((t) => `${t.scope} ${dollars(t.amount)}`).join("; ")}.`,
      );
    }
  }
  const execution = executionOutput(place.budget.execution ?? null, year);
  return {
    place: place.name,
    unit: "dollars (positions are full-time equivalents)",
    note: "Budget figures are the government's own plan, on its own basis: they differ from the Census figures used elsewhere on the site.",
    cycles: out,
    summary: summary.slice(-6),
    ...execution,
    sources: [
      { label: `${place.name}: budget`, href: place.budget.href },
      ...(execution.spending_so_far === undefined
        ? []
        : [
            {
              label: `${place.name}: budget and spending so far`,
              href: `${place.budget.href}#spending-so-far`,
            },
          ]),
    ],
  };
}

/** get_budget's execution part: spending so far and programs, for one year or every year. */
function executionOutput(
  e: AskExecution | null,
  year: number,
): { spending_so_far?: Record<string, unknown>; programs?: Record<string, unknown> } {
  if (e === null) return {};
  const tables = e.tables.filter((t) => year === 0 || t.fiscalYear === year);
  const shown = year === 0 ? tables.slice(0, 4) : tables;
  const missing = e.missing.filter((m) => year === 0 || m.startsWith(`Fiscal ${year},`));
  const out: { spending_so_far?: Record<string, unknown>; programs?: Record<string, unknown> } = {};
  if (e.tables.length > 0)
    out.spending_so_far = {
      source: e.source,
      budget_figure: e.budgetFigure,
      spent_figure: e.spentFigure,
      note: "Spending against the source's own budget figure, from the same dataset. A year 'in progress' counts spending so far, as of the date given, not the year's total. A year or agency not listed is not in the data: never treat it as zero.",
      years:
        shown.length === 0
          ? `No figures for ${fy(year)}; years on file: ${[...new Set(e.tables.map((t) => t.fiscalYear))].join(", ")}.`
          : shown.map((t) => ({
              fiscal_year: t.fiscalYear,
              funds: t.scope,
              status: t.status,
              data_as_of: t.asOf,
              budget: t.budget,
              spent: t.spent,
              encumbered: t.encumbered,
              share_spent: t.shareSpent,
              largest: t.lines,
              lines_in_table: t.lineCount,
            })),
      checked_against: e.comparisons,
      not_in_the_data: missing,
      notes: e.notes,
    };
  if (e.programs !== null && (year === 0 || e.programs.fiscalYear === year))
    out.programs = {
      fiscal_year: e.programs.fiscalYear,
      funds: e.programs.scope,
      status: e.programs.status,
      data_as_of: e.programs.asOf,
      budget: e.programs.budget,
      spent: e.programs.spent,
      largest_programs: e.programs.lines,
      programs_in_table: e.programs.lineCount,
    };
  return out;
}

export const getBudget = defineTool({
  name: "get_budget",
  description:
    "A state's or city's own budget books: proposed and adopted totals (all funds, general fund), and the largest departments, by fiscal year. Where the government publishes them, also how much of each year's budget has been spent (budget against actual, by year and agency, with the date the data runs to and whether the year is still in progress) and its budget by program. Says why when the site has no budget.",
  prompt:
    "For what a state or city proposed and adopted in its budget, or how much of it has been spent so far, call get_budget.",
  input,
  step: ({ place }) => `Read ${clip(place)}'s budget`,
  run,
});
