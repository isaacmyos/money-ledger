// agency_payees: who one agency, department or cost center of a state or city paid, from its
// payee ledger: the largest payees with amounts and shares, and its total.
import { z } from "zod";
import {
  clip,
  defineTool,
  placeName,
  text,
  whole,
  within,
  type Facts,
  type ToolOutput,
} from "./define.ts";
import { ledgerOf, PEOPLE_NOTE } from "./ledger.ts";
import { tokens } from "./match.ts";
import { dollars, fy, round1 } from "./words.ts";
import { must } from "../../../shared/must.ts";

const input = { place: placeName, agency: text(), limit: whole().optional() };
type Input = z.output<z.ZodObject<typeof input>>;

/** Who one agency or department paid, from the payee ledger's latest agency × payee year. */
function run(facts: Facts, input: Input): ToolOutput {
  const got = ledgerOf(facts, input.place);
  if (!got.ok) return got.out;
  const { place, l } = got;
  const { one, many, why } = must(place.checkbook, "place.checkbook").payers;
  if (l.agencies.length === 0 || l.agencyYear === null)
    return {
      error: `${place.name}'s checkbook doesn't say which ${one} paid each payee in a form this site reads.`,
    };
  const want = tokens(input.agency);
  const scored = l.agencies
    .map((a) => {
      const t = tokens(a[0]);
      const hit = want.filter((w) => t.includes(w)).length;
      return { a, score: want.length === 0 ? 0 : hit / Math.max(want.length, t.length) + hit };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  const a = scored[0]?.a;
  if (a === undefined)
    return {
      error: `No ${one} of ${place.name} matches "${clip(input.agency, 60)}".`,
      payers_are: many,
      agencies: l.agencies.slice(0, 40).map((x) => x[0]),
    };
  const [name, href, total, listed, individuals, top] = a;
  const names = l.names.split("\n");
  const limit = within(input.limit, 1, 10, 10);
  const share = (n: number) => (total > 0 ? round1((n / total) * 100) : null);
  const largest = top.slice(0, limit).map(([i, amount]) => ({
    payee: names[i] ?? "",
    amount,
    share_percent: share(amount),
  }));
  const summary = [
    `${name} paid ${dollars(total)} in ${fy(l.agencyYear)}, to ${listed} organizations listed by name and the lines below.`,
  ];
  if (largest[0] !== undefined)
    summary.push(`Its largest payee was ${largest[0].payee}: ${dollars(largest[0].amount)}.`);
  return {
    place: place.name,
    agency: name,
    payer_is_a: one,
    ...(why === null ? {} : { payers_note: why }),
    fiscal_year: l.agencyYear,
    unit: "dollars",
    total_paid: total,
    payees_listed: listed,
    largest_payees: largest,
    payments_to_individuals: individuals,
    other_matches: scored.slice(1, 4).map((x) => x.a[0]),
    privacy: PEOPLE_NOTE,
    summary,
    sources: [{ label: `${name}: payees`, href }],
  };
}

export const agencyPayees = defineTool({
  name: "agency_payees",
  description:
    "Who one agency, department or cost center of a state or city paid, from its checkbook: the largest payees with amounts and shares, and its total. Give it as named on the site (get_checkbook lists the largest, and says what the place's payers are called in payers_are).",
  prompt: "For who an agency or department paid, call agency_payees.",
  input,
  step: ({ agency }) => `Listed who ${clip(agency, 30)} paid`,
  run,
});
