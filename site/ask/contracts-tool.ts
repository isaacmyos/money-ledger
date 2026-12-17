// get_contracts: a state's or city's contracts or purchasing, from its own data
// (site/ask/contracts-facts.ts), each dataset with its own definitions. Contract values are what a
// contract allows or awards, not money paid: never added to checkbook payments, and datasets are
// never added to each other. Organizations only.
import type { AskContracts } from "./contracts-facts.ts";

const BASIS: Record<string, string> = {
  awarded: "counted in the year awarded or approved",
  started: "counted in the year the contract term starts",
  committed: "counted in the year purchasing was committed",
  active: "one list of contracts open on the data's date",
};

/** What get_contracts answers, given the place's name and its contracts facts. */
export function contractsResult(
  name: string,
  contracts: AskContracts,
  year: number | null,
  dollars: (n: number) => string,
): Record<string, unknown> & { summary: string[]; sources: { label: string; href: string }[] } {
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
    const lead = [...d.years].reverse().find((y) => y.complete) ?? d.years.at(-1)!;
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
