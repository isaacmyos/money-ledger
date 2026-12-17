// get_federal_money: federal awards (grants, contracts, loans) obligated for work in a state or
// city (USAspending), with per-resident figures, the largest programs and agencies, and every
// federal fiscal year since 2019 with the change between two settled years.
import { z } from "zod";
import type { AskFederalTrend } from "../facts.ts";
import { findPlace } from "../places.ts";
import { clip, defineTool, placeName, whole, type Facts, type ToolOutput } from "./define.ts";
import { dollars, fy, pctText, perResidentText, round1 } from "./words.ts";

const input = {
  place: placeName,
  first_year: whole("Federal fiscal year to measure change from.").optional(),
  last_year: whole("Federal fiscal year to measure change to.").optional(),
};
type Input = z.output<z.ZodObject<typeof input>>;

/**
 * Every federal fiscal year on the same basis, with the change between two settled years (by
 * default the first and the latest). A year agencies are still reporting is listed, marked, and
 * never used in a change.
 */
function federalTrend(
  name: string,
  t: AskFederalTrend | null,
  input: Input,
): { out: Record<string, unknown>; summary: string[] } {
  if (t === null) return { out: {}, summary: [] };
  const settled = t.years.filter((y) => y.status === "complete");
  const pick = (v: number | undefined, fallback: AskFederalTrend["years"][number] | undefined) =>
    settled.find((y) => y.fiscalYear === v) ?? fallback;
  const from = pick(input.first_year, settled[0]);
  const to = pick(input.last_year, settled.at(-1));
  const summary: string[] = [];
  const out: Record<string, unknown> = {
    by_federal_fiscal_year: t.years.map((y) => ({
      federal_fiscal_year: y.fiscalYear,
      status: y.status === "complete" ? "complete" : `still being reported (as of ${y.asOf})`,
      total_awards: y.total,
      by_award_type: y.byType,
      ...(y.afterInflation === null || t.priceYear === null
        ? {}
        : { [`total_in_${t.priceYear}_dollars`]: y.afterInflation }),
    })),
    trend_basis:
      t.basis === "state"
        ? "Awards for work in the state, on the same basis every year."
        : "Every recipient's awards for work in the city (city government, school districts, state agencies, universities, nonprofits, businesses), not the city government's own.",
    trend_notes: t.notes,
  };
  if (from !== undefined && to !== undefined && from.fiscalYear < to.fiscalYear && from.total > 0) {
    const change: Record<string, unknown> = {
      from_year: from.fiscalYear,
      to_year: to.fiscalYear,
      from: from.total,
      to: to.total,
      difference: to.total - from.total,
      change_percent: round1((to.total / from.total - 1) * 100),
    };
    if (from.afterInflation !== null && to.afterInflation !== null && from.afterInflation > 0)
      change["change_percent_after_inflation"] = round1(
        (to.afterInflation / from.afterInflation - 1) * 100,
      );
    out["change"] = change;
    const after = change["change_percent_after_inflation"];
    summary.push(
      `Federal awards for work in ${name} went from ${dollars(from.total)} in federal ${fy(from.fiscalYear)} to ${dollars(to.total)} in federal ${fy(to.fiscalYear)}: ${pctText(change["change_percent"] as number)} before inflation${typeof after === "number" ? `, ${pctText(after)} after inflation` : ""}.`,
    );
  }
  const open = t.years.find((y) => y.status !== "complete");
  if (open !== undefined)
    summary.push(
      `Federal ${fy(open.fiscalYear)} is still being reported: ${dollars(open.total)} recorded as of ${open.asOf}, which will grow, so it isn't compared with other years.`,
    );
  return { out, summary };
}

function run(facts: Facts, input: Input): ToolOutput {
  const place = findPlace(facts, input.place);
  if ("error" in place) return place;
  if (place.kind === "federal")
    return {
      error:
        "For the federal government's own revenue and spending use get_finances. Federal money to a place is per state or city.",
    };
  const f = place.federalMoney;
  if (f === null)
    return {
      error: `The site has no federal award figures for ${place.name}.`,
      sources: [{ label: `${place.name}: sources`, href: place.sourcesPage }],
    };
  const summary = [
    `Federal awards obligated for work in ${place.name}, federal ${fy(f.fiscalYear)} (${f.period}): ${dollars(f.total)}${f.perResident === null ? "" : `, ${perResidentText(f.perResident)} per resident`}. Grants were ${dollars(f.grants)}.`,
  ];
  if (f.cityGovernment !== null)
    summary.push(`Of that, the city government itself received ${dollars(f.cityGovernment)}.`);
  const p0 = f.programs[0];
  if (p0 !== undefined)
    summary.push(`The largest grant program was ${p0.name}: ${dollars(p0.amount)}.`);
  const trend = federalTrend(place.name, f.trend ?? null, input);
  summary.push(...trend.summary);
  return {
    place: place.name,
    federal_fiscal_year: f.fiscalYear,
    period: f.period,
    unit: "dollars",
    total_awards: f.total,
    by_award_type: f.byType,
    per_resident: f.perResident === null ? null : Math.round(f.perResident),
    grants_total: f.grants,
    largest_grant_programs: f.programs.slice(0, 8),
    largest_grant_agencies: f.agencies.slice(0, 8),
    city_government_received: f.cityGovernment,
    recipients: f.recipients,
    ...trend.out,
    caveats: [
      "These are awards obligated (promised), not cash paid.",
      "Counted where the work happens (place of performance).",
      "Direct payments such as Medicare and Social Security are left out of every state and city.",
    ],
    summary,
    sources: [{ label: `${place.name}: federal money`, href: f.href }],
  };
}

export const getFederalMoney = defineTool({
  name: "get_federal_money",
  description:
    "Federal awards (grants, contracts, loans) obligated for work in a state or city, with per-resident figures, the largest grant programs and agencies, and for a city how much went to the city government itself. Also every federal fiscal year since 2019 by type of award, with the change between two years before and after inflation.",
  prompt:
    "For federal grants, contracts and loans for work in a state or city, and how they changed since 2019, call get_federal_money.",
  input,
  step: ({ place }) => `Looked up federal money for ${clip(place)}`,
  run,
});
