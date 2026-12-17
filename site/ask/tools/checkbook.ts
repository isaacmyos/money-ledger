// get_checkbook: a state's or city's payment records for one fiscal year: the total paid, the
// agencies (or the unit the place's file names instead) that paid the most, what was bought, and
// the organizations paid the most. People are never named.
import { z } from "zod";
import type { AskCheckbookYear, AskPlace } from "../facts.ts";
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
import { dollars, pctText, round1 } from "./words.ts";

const input = {
  place: placeName,
  fiscal_year: whole().optional(),
  payees_limit: whole().optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

function checkbookYear(place: AskPlace, year: number): AskCheckbookYear | undefined {
  const years = place.checkbook?.years ?? [];
  if (year !== 0) return years.find((y) => y.fiscalYear === year);
  return [...years].reverse().find((y) => y.complete) ?? years.at(-1);
}

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return {
      error:
        "This site has no federal checkbook; federal awards are in get_federal_money for a state or city.",
    };
  if (place.checkbook === null) return gapResult(place, "checkbook");
  const y = checkbookYear(place, within(input.fiscal_year, 1900, 2100, 0));
  if (y === undefined)
    return {
      error: `No checkbook year ${String(input.fiscal_year)} for ${place.name}.`,
      years_available: place.checkbook.years.map((x) => x.fiscalYear),
    };
  const limit = within(input.payees_limit, 1, 25, 10);
  const share = (n: number) => (y.total > 0 ? round1((n / y.total) * 100) : null);
  const top10 =
    y.payees === null ? null : y.payees.rows.slice(0, 10).reduce((s, r) => s + r.amount, 0);
  // The payers in the place's own word, as the pages have them: Kansas City's are cost centers.
  const { one, many, why } = place.checkbook.payers;
  const summary = [
    `${place.name}'s checkbook, ${y.label}: ${dollars(y.total)} paid${y.complete ? "" : " so far (the year is still in progress)"}, by ${y.agencyCount} ${many}.`,
  ];
  const a0 = y.agencies[0];
  if (a0 !== undefined)
    summary.push(`The ${one} that paid the most was ${a0.name}: ${dollars(a0.amount)}.`);
  const p0 = y.payees?.rows[0];
  if (p0 !== undefined) summary.push(`The largest payee was ${p0.name}: ${dollars(p0.amount)}.`);
  if (top10 !== null && share(top10) !== null)
    summary.push(`The 10 largest payees received ${pctText(share(top10) as number)} of payments.`);
  if (y.payees !== null)
    summary.push(`${y.payees.individuals.label}: ${dollars(y.payees.individuals.amount)} in all.`);
  return {
    place: place.name,
    fiscal_year: y.fiscalYear,
    year_label: y.label,
    complete_year: y.complete,
    unit: "dollars",
    total_paid: y.total,
    payment_count: y.paymentCount,
    payers_are: many,
    ...(why === null ? {} : { payers_note: why }),
    agency_count: y.agencyCount,
    largest_agencies: y.agencies
      .slice(0, 10)
      .map((a) => ({ ...a, share_percent: share(a.amount) })),
    what_was_bought:
      y.categories === null
        ? "not reported"
        : y.categories.map((c) => ({ ...c, share_percent: share(c.amount) })),
    largest_payees:
      y.payees === null
        ? "not reported"
        : y.payees.rows.slice(0, limit).map((r) => ({ ...r, share_percent: share(r.amount) })),
    organizations_listed: y.payees?.listed ?? null,
    payments_to_individuals: y.payees?.individuals ?? null,
    top_10_payees_share_percent: top10 === null ? null : share(top10),
    privacy: "People are never named: every payment to a person is in the one total above.",
    years_available: place.checkbook.years.map((x) => ({
      fiscal_year: x.fiscalYear,
      total_paid: x.total,
      complete: x.complete,
    })),
    measure_note:
      "Payments in the government's own accounting system: a different measure from the Census figures, so they won't match.",
    summary,
    sources: [{ label: `${place.name}: payees`, href: place.checkbook.href }],
  };
}

export const getCheckbook = defineTool({
  name: "get_checkbook",
  description:
    "A state's or city's checkbook (payment records) for one fiscal year: total paid, the agencies (or departments, or the unit the place's file names instead, given as payers_are) that paid the most, what was bought, and the organizations paid the most. People are never named. Says why when the site has no checkbook.",
  prompt:
    "For what a state or city paid in a year, by agency, by what was bought and to the largest payees, call get_checkbook.",
  input,
  step: ({ place }) => `Read ${clip(place)}'s payments`,
  run,
});
