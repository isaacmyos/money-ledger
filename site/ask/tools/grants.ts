// get_grants: grants to organizations for one state or city, from each record that shows them
// (site/ask/grants-facts.ts), kept apart as the Grants page keeps them: the records overlap, so
// they are never added together. Organizations only.
import { z } from "zod";
import type { AskGrants } from "../grants-facts.ts";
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
import { must } from "../../../shared/must.ts";

/** What get_grants answers, given the place's name and its grants facts. */
function grantsResult(name: string, grants: AskGrants, fiscalYear: number | null): ToolResult {
  const summary: string[] = [];
  const records = grants.records.map((r) => {
    const year = fiscalYear === null ? undefined : r.years.find(([y]) => y === fiscalYear);
    const lead = must(
      r.years.find(([y]) => y === r.lead),
      `${r.name}'s lead year`,
    );
    const shown = year ?? lead;
    summary.push(`${r.name}, ${shown[1]}: ${dollars(shown[2])}.`);
    const top = r.recipients?.rows[0];
    if (shown === lead && top !== undefined)
      summary.push(`Its largest recipient in ${lead[1]} was ${top[0]}: ${dollars(top[1])}.`);
    return {
      record: r.name,
      covers: r.covers,
      years: r.years.map(([y, label, amount, settled]) => ({
        year: y,
        label,
        amount,
        settled_or_complete: settled,
      })),
      ...(year === undefined && fiscalYear !== null
        ? { note: `No year ${fiscalYear} in this record; its latest is shown.` }
        : {}),
      lists_year: lead[1],
      largest_recipients:
        r.recipients === null
          ? "not shown: the source's rows for these codes carry no payees"
          : r.recipients.rows.map(([n, amount, kind]) => ({
              name: n,
              amount,
              kind: kind === "g" ? "government" : "organization",
            })),
      other_recipients: r.recipients?.other ?? null,
      not_named: r.recipients?.notNamed ?? null,
      ...(r.agencies === null
        ? {}
        : { by_paying_agency: r.agencies.map(([n, amount]) => ({ name: n, amount })) }),
    };
  });
  if (grants.checkbookNote !== null)
    summary.push(
      `${name}'s checkbook can't separate grants by its own codes: ${grants.checkbookNote}`,
    );
  summary.push(
    "The records overlap (a federal subaward passed to a nonprofit is also a checkbook payment) and their years differ: never add them together.",
  );
  return {
    place: name,
    unit: "dollars",
    records,
    privacy: "Only organizations are named; payments to people are counted, never named.",
    summary,
    sources: [{ label: `${name}: grants to organizations`, href: grants.href }],
  };
}

const input = { place: placeName, fiscal_year: whole().optional() };
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal" || place.grants === undefined || place.grants === null)
    return { error: `The site has no grants file for ${place.name}.` };
  const fy = within(input.fiscal_year, 1900, 2100, 0);
  return grantsResult(place.name, place.grants, fy === 0 ? null : fy);
}

export const getGrants = defineTool({
  name: "get_grants",
  description:
    "Grants to organizations (nonprofits, businesses and others) a state or city government made, from each record that shows them, kept apart: its checkbook under the source's own grant codes, federal grant money it passed on (subawards reported to USAspending, incomplete), and its own grant dataset where one is published. By year, with the largest recipients and, for the checkbook, the paying agencies. People are never named. The records overlap: never add them together.",
  prompt:
    "For grants a state or city made to nonprofits, businesses or other organizations, call get_grants; it keeps its records (checkbook grant codes, federal subawards, the place's own grant data) apart, and so do you: never add them.",
  input,
  step: ({ place }) => `Looked up grants ${clip(place)} made to organizations`,
  run,
});
