// get_workforce: who works for a state or city and what they're paid, from its own payroll file
// where the site has one (employees, wages, salaries, overtime; agencies, job titles, counties,
// bargaining units), or Census's count and why there is no file. No person is ever named.
import { z } from "zod";
import type { AskLink } from "../facts.ts";
import { findPlace } from "../places.ts";
import {
  clip,
  defineTool,
  oneOf,
  placeName,
  text,
  whole,
  within,
  type Facts,
  type ToolOutput,
  type ToolResult,
} from "./define.ts";
import { best } from "./match.ts";
import { countText, dollars, exactDollars, pctText, round1 } from "./words.ts";
import { itemAt, lastOf } from "../../../shared/must.ts";

const WORKFORCE_BREAKDOWNS = ["county", "union", "tier"] as const;
/** What each breakdown is, for a file that doesn't have it. */
const BREAKDOWN_WORDS: Record<(typeof WORKFORCE_BREAKDOWNS)[number], string> = {
  county: "work-location county",
  union: "bargaining unit",
  tier: "branch of government or similar grouping of agencies",
};

const WORKFORCE_LISTS = [
  "agencies_by_employees",
  "agencies_by_overtime",
  "agencies_by_salary",
  "jobs_by_employees",
  "jobs_by_overtime",
  "jobs_by_salary",
] as const;

const input = {
  place: placeName,
  fiscal_year: whole().optional(),
  agency: text('Agency name or words from it: "corrections".').optional(),
  job_title: text('Job title words: "corrections officer", "nurse".').optional(),
  list: oneOf(WORKFORCE_LISTS).optional(),
  breakdown: oneOf(
    WORKFORCE_BREAKDOWNS,
    "county: work-location county; union: bargaining unit; tier: branch of government or the publisher's grouping of agencies.",
  ).optional(),
  breakdown_value: text('One county or unit by name: "Hennepin", "nurses".').optional(),
  limit: whole().optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

const salaryText = (n: number | null): string => (n === null ? "not reported" : exactDollars(n));
const pctChange = (a: number, b: number): number | null =>
  b > 0 ? round1(((a - b) / b) * 100) : null;

/**
 * Leaves out the figures a payroll file doesn't publish (they are zeros in the data, never
 * measurements): wages paid and people paid when it has none, overtime and other pay when it gives
 * gross pay only.
 */
function stripUnpublished(out: ToolResult, wages: boolean, summary: string[]): void {
  const drop = wages
    ? ["overtime", "other", "overtime_share_percent"]
    : [
        "wages",
        "overtime",
        "other",
        "regular",
        "overtime_share_percent",
        "people_paid_during_year",
        "people_paid_100k_or_more",
        "people_paid_150k_or_more",
      ];
  const clean = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(clean);
    if (v === null || typeof v !== "object") return v;
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => !drop.includes(k))
        .map(([k, x]) => [k, clean(x)]),
    );
  };
  for (const k of Object.keys(out)) if (k !== "summary" && k !== "sources") out[k] = clean(out[k]);
  // Sentences built from the dropped figures go too.
  for (let i = summary.length - 1; i >= 0; i--)
    if (
      /overtime \(|in overtime|\$0\b/.test(itemAt(summary, i)) ||
      (!wages && itemAt(summary, i).includes(" in wages"))
    )
      summary.splice(i, 1);
}

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return { error: "The site has no federal workforce figures; ask about a state or city." };
  const wfPage = place.scopes[0]?.pages.workforce ?? place.sourcesPage;
  const census = place.censusWorkforce ?? null;
  const censusLine =
    census === null
      ? null
      : `Census's survey counted ${countText(census.employees)} employees of ${place.name}'s own government in ${census.payPeriod}${census.perThousand === null ? "" : ` (${census.perThousand} per 1,000 residents)`}.`;
  const p = place.payroll ?? null;
  if (p === null) {
    const gap = place.gaps.find((g) => g.dataset === "payroll");
    return {
      place: place.name,
      payroll_file: false,
      reason: gap?.text ?? "The place's own payroll file hasn't been added to this site yet.",
      official_pages: gap?.links ?? [],
      census,
      summary: [
        gap === undefined
          ? `The site doesn't have ${place.name}'s own payroll file yet, so it has no figures by agency, job title or salary.`
          : `The site has no payroll file for ${place.name}: ${gap.text} Checked ${gap.checked}.`,
        ...(censusLine === null ? [] : [censusLine]),
      ],
      sources: [{ label: `${place.name}: workforce`, href: wfPage }],
    };
  }
  const want = within(input.fiscal_year, 1900, 2100, 0);
  const y = p.years.find((x) => x.year === want) ?? p.years.at(-1)!;
  const prev = p.years.find((x) => x.year === y.year - 1);
  const latest = lastOf(p.years);
  const limit = within(input.limit, 1, 25, 10);
  const pub = p.published ?? { wages: true, payTypes: true, headcountDuringYear: false };
  const day = pub.day ?? { kind: "stated" };
  // What the count counts: employees, or a listing's filled positions.
  const unit = pub.unit ?? "employees";
  // A roster's pay to date is never a whole year's pay.
  const paid =
    pub.payThrough === undefined
      ? "wages paid during the year"
      : `pay so far in the year, through ${pub.payThrough} (year-to-date gross, not a whole year's pay)`;
  const who = pub.headcountDuringYear
    ? `${countText(y.headcount)} people held a position during the year`
    : day.kind === "average"
      ? `${countText(y.headcount)} ${unit}, ${day.words}`
      : day.kind === "budget"
        ? `${countText(y.headcount)} ${unit} in the year's budget, as the publisher's budget lists them (not a count of people on any day)`
        : day.kind === "roster"
          ? `${countText(y.headcount)} ${unit} on the roster ${day.asOf !== undefined ? `as of ${day.asOf} (published ${y.headcountDate})` : `${day.updated === "read" ? "as read on" : "last updated"} ${y.headcountDate}`}, which the publisher replaces ${day.cadence}`
          : day.kind === "unstated"
            ? day.snapshot !== undefined
              ? `${countText(y.headcount)} ${unit} in ${day.snapshot}`
              : `${countText(y.headcount)} ${unit} in the year's count (the publisher doesn't say which day it is taken)`
            : `${countText(y.headcount)} ${unit} on ${y.headcountDate}`;
  const summary = [
    !pub.wages
      ? `${place.name}'s payroll, ${y.label}: ${who}. ${pub.rates === false ? "The file publishes no pay figures." : "The file publishes salaries or pay rates, not wages paid."}`
      : !pub.payTypes
        ? `${place.name}'s payroll, ${y.label}: ${who}; ${dollars(y.wages)} in ${paid}. The file gives gross pay only, with no overtime figure.`
        : `${place.name}'s payroll, ${y.label}: ${who}; ${dollars(y.wages)} in ${paid}, ${dollars(y.overtime)} of it overtime (${pctText((y.overtime / y.wages) * 100)}).`,
  ];
  if (pub.jobs === false)
    summary.push("The file has no job titles: it counts employees by department only.");
  if (y.medianSalary !== null)
    summary.push(`The median full-time salary was ${salaryText(y.medianSalary)} a year.`);
  if (prev !== undefined)
    summary.push(
      `Compared with ${prev.label}: employees ${pctChange(y.headcount, prev.headcount)}%${pub.wages ? `, wages ${pctChange(y.wages, prev.wages)}%` : ""}${y.medianSalary !== null && prev.medianSalary !== null ? `, median full-time salary ${pctChange(y.medianSalary, prev.medianSalary)}%` : ""}.`,
    );
  const sources: AskLink[] = [{ label: `${place.name}: workforce`, href: p.href }];
  const out: ToolResult = {
    place: place.name,
    payroll_file: true,
    publisher: p.publisher,
    year: y.year,
    year_label: y.label,
    headcount_date: y.headcountDate,
    employees: y.headcount,
    ...(pub.unit === undefined ? {} : { employees_counts: `${pub.unit}, not people` }),
    full_time_equivalent: y.fte,
    people_paid_during_year: y.peoplePaid,
    wages: { total: y.wages, regular: y.regular, overtime: y.overtime, other: y.other },
    ...(pub.payThrough === undefined
      ? {}
      : {
          wages_are: `pay so far in ${y.year}, through ${pub.payThrough}: not a whole year's pay`,
        }),
    overtime_share_percent: round1((y.overtime / y.wages) * 100),
    median_full_time_salary: y.medianSalary,
    average_full_time_salary: y.averageSalary,
    people_paid_100k_or_more: y.paid100k,
    people_paid_150k_or_more: y.paid150k,
    change_from_previous_year_percent:
      prev === undefined
        ? null
        : {
            from_year: prev.year,
            employees: pctChange(y.headcount, prev.headcount),
            wages: pctChange(y.wages, prev.wages),
            overtime: pctChange(y.overtime, prev.overtime),
            median_full_time_salary:
              y.medianSalary === null || prev.medianSalary === null
                ? null
                : pctChange(y.medianSalary, prev.medianSalary),
          },
    years_available: p.years.map((x) => ({
      year: x.year,
      employees: x.headcount,
      wages: x.wages,
      overtime: x.overtime,
      median_full_time_salary: x.medianSalary,
    })),
    detail_year: latest.year,
    summary,
    sources,
  };
  // Agencies and job titles are for the latest year only.
  const agencyQ = input.agency ?? "";
  const jobQ = input.job_title ?? "";
  if (agencyQ !== "") {
    const found = best(p.agencies, agencyQ);
    out.agency_matches = found;
    if (found.length === 0)
      summary.push(
        `No agency on the payroll matches "${agencyQ}"; agency names are the state's own, often abbreviated ("Dept").`,
      );
    for (const a of found.slice(0, 2)) {
      summary.push(
        `${a.name}, ${latest.label}: ${countText(a.employees)} ${unit}, ${dollars(a.wages)} in ${pub.payThrough === undefined ? "wages" : "pay so far"}, ${dollars(a.overtime)} in overtime; median full-time salary ${salaryText(a.medianSalary)}.`,
      );
      sources.push({ label: a.name, href: a.href });
    }
  }
  if (jobQ !== "") {
    const found = best(p.jobs, jobQ);
    out.job_title_matches = found;
    if (found.length === 0)
      summary.push(
        `None of the ${p.jobs.length} largest job titles (by people, overtime or pay) matches "${jobQ}". Titles are the state's own and often shortened ("Corr Officer 2"): try one word. All ${countText(p.jobTitles)} titles with 3 or more people are on the list of every job title.`,
      );
    for (const j of found.slice(0, 3)) {
      summary.push(
        `${j.name}, ${latest.label}: ${countText(j.employees)} ${unit}; median full-time salary ${salaryText(j.medianSalary)}; ${dollars(j.overtime)} in overtime, about ${salaryText(Math.round(j.overtime / j.employees))} for each person.`,
      );
      sources.push({ label: j.name, href: j.href });
    }
    sources.push({ label: `${place.name}: every job title`, href: p.jobsHref });
  }
  const list = input.list;
  if (list !== undefined) {
    const rows = (list.startsWith("agencies") ? p.agencies : p.jobs) as readonly {
      name: string;
      href: string;
      employees: number;
      overtime: number;
      medianSalary: number | null;
    }[];
    const key = list.endsWith("overtime")
      ? (r: (typeof rows)[number]) => r.overtime
      : list.endsWith("salary")
        ? (r: (typeof rows)[number]) => (r.employees >= 5 ? (r.medianSalary ?? 0) : 0)
        : (r: (typeof rows)[number]) => r.employees;
    const ranked = [...rows].sort((a, b) => key(b) - key(a)).slice(0, limit);
    out.list = { kind: list, year: latest.year, rows: ranked };
    const first = ranked[0];
    if (first !== undefined)
      summary.push(
        `${list.startsWith("agencies") ? "Agency" : "Job title"} with the most ${list.endsWith("overtime") ? "overtime" : list.endsWith("salary") ? "pay (median full-time salary, 5 or more people)" : unit} in ${latest.label}: ${first.name} (${list.endsWith("overtime") ? dollars(first.overtime) : list.endsWith("salary") ? salaryText(first.medianSalary) : `${countText(first.employees)} ${unit}`}).`,
      );
  }
  const breakdowns = p.breakdowns ?? [];
  if (breakdowns.length > 0)
    out.breakdowns_available = breakdowns.map((b) => ({ breakdown: b.kind, is: b.label }));
  const kind = input.breakdown;
  if (kind !== undefined) {
    const b = breakdowns.find((x) => x.kind === kind);
    if (b === undefined)
      summary.push(
        `${place.name}'s payroll file has no ${BREAKDOWN_WORDS[kind]} field, so the site can't break its ${unit} down that way.`,
      );
    else {
      // "Hennepin County" names the county Hennepin, as the file writes it.
      const raw = input.breakdown_value ?? "";
      const valueQ = (kind === "county" ? raw.replace(/\s+county$/i, "") : raw).trim();
      const found = valueQ === "" ? [] : best(b.rows, valueQ);
      const rows = valueQ === "" ? b.rows.slice(0, limit) : found;
      out.breakdown = {
        kind: b.kind,
        is: b.label,
        year: latest.year,
        column: b.field,
        values_listed: b.rows.length,
        rows,
        fewer_than_3_each: b.other,
        no_value_in_file: b.noValue,
        note: b.note,
      };
      const row = (r: (typeof b.rows)[number]) =>
        `${r.name}: ${countText(r.employees)} ${unit}${pub.wages ? `, ${dollars(r.wages)} in ${pub.payThrough === undefined ? "wages" : "pay so far"}` : ""}${r.medianSalary === null ? "" : `, median full-time salary ${salaryText(r.medianSalary)}`}`;
      if (valueQ !== "" && found.length === 0)
        summary.push(
          `No ${b.label} with 3 or more ${unit} matches "${valueQ}" in ${latest.label}; ${b.label}s with fewer are counted together and never named.`,
        );
      else
        summary.push(
          `By ${b.label}, ${latest.label} (each person once, in their main position's ${b.label}): ${rows.map(row).join("; ")}.`,
        );
      if (b.noValue !== null)
        summary.push(`${countText(b.noValue.employees)} ${unit} have no ${b.label} in the file.`);
      if (b.note !== null) summary.push(b.note);
    }
  }
  out.census_comparison =
    p.census === null
      ? null
      : {
          ...p.census,
          note: `The payroll file held ${pctText(p.census.ratio * 100)} of Census's count for ${p.census.year}: they count different things.`,
        };
  if (p.census !== null)
    summary.push(
      `In ${p.census.year} the payroll file counted ${countText(p.census.payroll)} people against Census's ${countText(p.census.census)} for the state government (${pctText(p.census.ratio * 100)}): ${p.excludes[0] ?? ""}`,
    );
  if (!pub.wages || !pub.payTypes) stripUnpublished(out, pub.wages, summary);
  out.covers = p.includes;
  out.leaves_out = p.excludes;
  out.cannot_show = p.gaps;
  out.definitions = p.definitions;
  out.privacy = p.privacy;
  out.measure_note =
    "Payroll figures are the place's own records for a fiscal year; Census's workforce survey counts one March. They are different measures: never add or divide them.";
  return out;
}

export const getWorkforce = defineTool({
  name: "get_workforce",
  description:
    "Who works for a state or city and what they're paid, from its own payroll file where the site has one: employees, wages (regular, overtime, other), median full-time salary and changes by year; one agency or job title by name (titles are the publisher's own, often abbreviated); a ranked list of agencies or job titles by employees, overtime or salary; or, where the file has the field, employees and pay by work-location county, bargaining unit (union) or tier (Minnesota's branch of government, San Francisco's organization group), with breakdown_value for one county or unit. No person is ever named. Without a payroll file it says why and gives Census's count.",
  prompt:
    "For who works for a state or city and what they're paid (employees, wages, salaries and overtime, by agency, job title, county or bargaining unit), call get_workforce.",
  input,
  step: ({ place }) => `Looked up ${clip(place)}'s workforce`,
  run,
});
