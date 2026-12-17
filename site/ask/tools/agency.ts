// get_agency: everything the site joins for one agency (or department) of a state or city, from
// the same file the agency pages are built from (agency-facts.ts): what the checkbook paid it by
// year and whom it paid, its budget lines (proposed and adopted), its staff and pay, and the audit
// findings that name it. Each layer keeps its own year; a missing layer says why.
//
// This file is in the server's bundle, so it imports no schema or page code.
import { z } from "zod";
import type { AskAgencies, AskAgency } from "../agency-facts.ts";
import { resolvePlace } from "../places.ts";
import { clip, defineTool, text, type Facts, type ToolOutput } from "./define.ts";
import { dollars, fy } from "./words.ts";

const norm = (s: string): string =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const STOP = new Set(["the", "of", "and", "a", "for", "department", "dept", "office", "agency"]);
const words = (s: string): string[] =>
  norm(s)
    .split(" ")
    .filter((w) => w !== "" && !STOP.has(w));

/** The agencies whose names hold every word asked for, best first (an exact name first). */
function findAgency(file: AskAgencies, query: string): AskAgency[] {
  const want = words(query);
  if (want.length === 0) return [];
  return file.agencies
    .map((a) => {
      const best = Math.max(
        ...a.names.map((n) => {
          if (norm(n) === norm(query)) return 100;
          const have = words(n);
          const hit = want.filter((w) => have.includes(w)).length;
          return hit === want.length ? 10 + hit - have.length / 100 : 0;
        }),
      );
      return { a, best };
    })
    .filter((x) => x.best > 0)
    .sort((x, y) => y.best - x.best)
    .map((x) => x.a);
}

const input = {
  place: text('A state or city: "Minnesota", "New York City".'),
  agency: text('Agency or department words: "corrections".'),
};
type Input = z.output<z.ZodObject<typeof input>>;

function run(facts: Facts, input: Input): ToolOutput {
  const found = resolvePlace(facts, input.place);
  if ("error" in found) return { error: found.error, candidates: found.candidates };
  const place = found.place;
  const file = facts.agencies?.(place.id) ?? null;
  if (file === null)
    return {
      error: `The site doesn't join ${place.name}'s agencies across its records yet. get_checkbook, get_budget and get_workforce read each record on its own.`,
    };
  const q = input.agency;
  const hits = findAgency(file, q);
  const a = hits[0];
  if (a === undefined)
    return {
      error: `No ${file.unit.one} of ${place.name} with a joined page matches "${q}".`,
      [file.unit.many]: file.agencies.slice(0, 60).map((x) => x.name),
    };
  const summary: string[] = [];
  const cb = a.checkbook;
  if (cb !== null) {
    const lead = cb.years.find((y) => y[0] === cb.lead_year);
    if (lead !== undefined)
      summary.push(`${a.name}: the checkbook records ${dollars(lead[1])} paid in ${fy(lead[0])}.`);
    const top = cb.payees?.top[0];
    if (cb.payees !== null && top !== undefined)
      summary.push(
        `Its largest payee in ${fy(cb.payees.fiscal_year)} was ${top[0]}: ${dollars(top[1])}.`,
      );
  }
  const b = a.budget;
  const row = b?.rows[0];
  if (b !== null && row !== undefined) {
    const at = row.adopted ?? row.proposed;
    const label = row.adopted !== null ? b.adopted_label : b.proposed_label;
    if (at !== null)
      summary.push(`Budget for ${b.when}, ${row.funds} (${label ?? "budget"}): ${dollars(at)}.`);
  }
  const p = a.payroll;
  if (p !== null) {
    const n = p.groupings.reduce((s, g) => s + g.headcount, 0);
    summary.push(`${p.headcount_label}: ${n.toLocaleString("en-US")}.`);
  }
  if (a.findings.length > 0)
    summary.push(
      `${a.findings.length} single-audit finding${a.findings.length === 1 ? "" : "s"} name${a.findings.length === 1 ? "s" : ""} it.`,
    );
  return {
    place: place.name,
    agency: a.name,
    is_a: file.unit.one,
    unit: "dollars",
    checkbook: cb,
    budget: b,
    payroll: p,
    findings: a.findings,
    missing: a.missing,
    ...(file.notes.length === 0 ? {} : { notes: file.notes }),
    other_matches: hits.slice(1, 4).map((x) => x.name),
    summary,
    sources: [{ label: `${a.name}: everything the site has`, href: a.page }],
  };
}

export const getAgency = defineTool({
  name: "get_agency",
  description:
    'Everything the site joins for one agency or department of a state or city: what its checkbook paid it each year and the organizations it paid most, its lines in the latest budget (proposed and adopted), its staff and pay from the payroll file, and the federal single-audit findings that name it. Each part has its own year; a part the site doesn\'t have says why. Give the agency as people name it: "human services", "police".',
  prompt:
    "For everything about one agency or department at once (payments, budget, staff, audit findings), call get_agency.",
  input,
  step: ({ place, agency }) => `Looked up ${clip(agency, 30)} in ${clip(place)}'s records`,
  run,
});
