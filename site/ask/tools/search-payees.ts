// search_payees: every payee in a state's or city's checkbook, searched by name, with what each was
// paid in the latest complete year and over every year. Organizations only.
import { z } from "zod";
import { norm } from "../places.ts";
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
import { dollars, fy } from "./words.ts";

const input = {
  place: placeName,
  query: text('One or two distinctive words of the name: "Medica", "Hennepin County".'),
  limit: whole().optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

/** Search every payee of a place by name: every word must appear. */
function run(facts: Facts, input: Input): ToolOutput {
  const got = ledgerOf(facts, input.place);
  if (!got.ok) return got.out;
  const { place, l } = got;
  const q = input.query;
  const words = norm(q).split(" ").filter(Boolean);
  if (words.length === 0) return { error: "Give one or two words of the payee's name." };
  const limit = within(input.limit, 1, 20, 12);
  const pages = new Map(l.pages);
  const names = l.names.split("\n");
  const hits = names
    .map((name, i) => ({ r: [name, l.paid[i] ?? 0, l.total[i] ?? 0] as const, i }))
    .filter(({ r }) => {
      const n = norm(r[0]);
      return words.every((w) => n.includes(w));
    })
    .sort((a, b) => b.r[1] - a.r[1] || b.r[2] - a.r[2]);
  const find = `${l.href}?q=${encodeURIComponent(q)}`;
  const span = `fiscal ${l.first} to fiscal ${l.last}`;
  const matches = hits.slice(0, limit).map(({ r, i }) => ({
    payee: r[0],
    [`paid_fiscal_${l.year}`]: r[1],
    [`total_fiscal_${l.first}_to_${l.last}`]: r[2],
    page: pages.get(i) ?? `${l.href}?q=${encodeURIComponent(r[0])}`,
  }));
  const summary =
    hits.length === 0
      ? [`No payee of ${place.name} matches "${q}" in ${span}. ${PEOPLE_NOTE}`]
      : [
          `${hits.length} payee${hits.length === 1 ? "" : "s"} of ${place.name} match "${q}".`,
          ...hits
            .slice(0, 3)
            .map(
              ({ r }) => `${r[0]}: ${dollars(r[1])} in ${fy(l.year)}, ${dollars(r[2])} in ${span}.`,
            ),
        ];
  return {
    place: place.name,
    query: q,
    unit: "dollars",
    fiscal_year: l.year,
    years: span,
    match_count: hits.length,
    matches,
    payments_to_individuals: { fiscal_year: l.year, amount: l.individuals },
    list_threshold: l.threshold,
    privacy: PEOPLE_NOTE,
    summary,
    sources: [
      { label: `${place.name}: every payee`, href: find },
      ...matches.slice(0, 2).map((m) => ({ label: m.payee, href: m.page })),
    ],
  };
}

export const searchPayees = defineTool({
  name: "search_payees",
  description:
    "Search every payee in a state's or city's checkbook by name (companies, nonprofits, counties, school districts, vendors): for each match, what it was paid in the latest complete year and over every year, and a page link. Use for any named organization, including ones too small for get_checkbook's top payees. People are never listed.",
  prompt: "For a named company, nonprofit, county or other organization, call search_payees.",
  input,
  step: ({ place, query }) => `Searched ${clip(place)}'s payees for “${clip(query, 30)}”`,
  run,
});
