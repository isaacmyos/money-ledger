// get_contracts: a state's or city's contracts or purchasing, from its own data
// (site/ask/contracts-facts.ts), each dataset with its own definitions. Contract values are what a
// contract allows or awards, not money paid: never added to checkbook payments, and datasets are
// never added to each other. Organizations only.
import { z } from "zod";
import type { AskContracts } from "../contracts-facts.ts";
import { findPlace } from "../places.ts";
import {
  clip,
  defineTool,
  placeName,
  whole,
  within,
  type Facts,
  type ToolOutput,
  type ToolResult,
} from "./define.ts";
import { dollars } from "./words.ts";
import { lastOf } from "../../../shared/must.ts";

const BASIS: Record<string, string> = {
  awarded: "counted in the year awarded or approved",
  started: "counted in the year the contract term starts",
  committed: "counted in the year purchasing was committed",
  active: "one list of contracts open on the data's date",
};

/** What get_contracts answers, given the place's name and its contracts facts. */
function contractsResult(name: string, contracts: AskContracts, year: number | null): ToolResult {
  if (contracts.href === null)
    return {
      place: name,
      contracts: "not on this site",
      why: contracts.why,
      see_for_yourself: contracts.links,
      summary: [`${name}'s contracts aren't on this site: ${contracts.why}`],
      sources: [],
    };
  const summary: string[] = [];
  const datasets = contracts.datasets.map((d) => {
    const lead = [...d.years].reverse().find((y) => y.complete) ?? lastOf(d.years);
    const asked = year === null ? undefined : d.years.find((y) => y.year === year);
    const shown = asked ?? lead;
    summary.push(
      `${d.name} (${d.publisher}), ${shown.label}: ${shown.count.toLocaleString("en-US")} rows, ${dollars(shown.total)} (${d.value === "ceiling" ? "the most the contracts allow" : d.value === "committed" ? "purchasing committed" : "amounts awarded"}, not money paid).`,
    );
    const v = shown.vendors[0];
    if (v !== undefined)
      summary.push(`The largest vendor in ${shown.label} was ${v[0]}: ${dollars(v[1])}.`);
    return {
      dataset: d.name,
      publisher: d.publisher,
      what_a_row_is: d.record,
      years_are: BASIS[d.basis],
      year_definition: d.yearDefinition,
      amounts_are: d.valueDefinition,
      covers: d.coverage,
      data_as_of: d.asOf,
      years: d.years.map((y) => ({
        year: y.year,
        label: y.label,
        complete: y.complete,
        count: y.count,
        total: y.total,
      })),
      ...(asked === undefined && year !== null
        ? { note: `No year ${year} in this dataset; its latest complete year is shown.` }
        : {}),
      lists_year: shown.label,
      largest_vendors: shown.vendors.map(([n, amount, count]) => ({ name: n, amount, count })),
      other_vendors: shown.otherVendors,
      not_named: shown.notNamed,
      by_agency:
        shown.agencies === null
          ? "the dataset has no agency field"
          : shown.agencies.map(([n, amount, count]) => ({ name: n, amount, count })),
      ...(shown.methods === null
        ? {}
        : {
            [`by_${(d.methodField ?? "method").toLowerCase().replace(/\W+/g, "_")}`]:
              shown.methods.map(([n, amount, count]) => ({ name: n, amount, count })),
          }),
    };
  });
  summary.push(
    "Contract values are not payments: never add them to the checkbook's payments, and never add datasets to each other.",
  );
  return {
    place: name,
    unit: "dollars",
    datasets,
    privacy: "Only organizations are named; people are counted, never named.",
    summary,
    sources: [{ label: `${name}: contracts`, href: contracts.href }],
  };
}

const input = { place: placeName, year: whole().optional() };
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal" || place.contracts === undefined || place.contracts === null)
    return {
      error: `The site has no contract data for ${place.name}, and no recorded reason; it may not have been looked at yet.`,
    };
  const year = within(input.year, 1900, 2100, 0);
  return contractsResult(place.name, place.contracts, year === 0 ? null : year);
}

export const getContracts = defineTool({
  name: "get_contracts",
  description:
    "A state's or city's contracts or purchasing, from its own published data where the site has it: by year (each dataset's own definition: the year awarded, the year the term starts, the year purchasing was committed, or one list of open contracts), with the count, the total value, the largest vendors, the agencies and the procurement method or type. Values are what contracts allow or award (often a ceiling over the whole term), not money paid: never add them to checkbook payments. Where the site has none, says why. People are never named.",
  prompt:
    "For a place's contracts or purchase orders (who it contracted with, for how much, by agency or method), call get_contracts. Contract values are what a contract allows or awards, not money paid: never add them to checkbook payments, and say which the figure is.",
  input,
  step: ({ place }) => `Looked up ${clip(place)}'s contracts`,
  run,
});
