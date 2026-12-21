// The Federal money tab's years: federal awards for work in a place for each federal fiscal year
// from data/flows/trend.json (gap 10 of docs/parity-mn.md). The settled years are drawn, after
// inflation with actual dollars one tap away; a year agencies are still reporting is a marked row
// in the table only, never on the line, because its total will still grow.
import type { FlowType, FlowsTrendFile } from "../../schema/flows.ts";
import { card, grid } from "../ui/components/kit.ts";
import { date, money } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { SiteData } from "./data.ts";
import { trendPair } from "./inflation.ts";
import { chips, sourceChip } from "./receipts.ts";
import { itemAt } from "../../shared/must.ts";

const FEDERAL_FY = { startMonth: 10, endMonth: 9 };

const TYPE_HEADS: Record<FlowType, string> = {
  grants: "Grants",
  contracts: "Contracts",
  loans: "Loans",
  other_financial_assistance: "Other",
};
const COLUMNS: FlowType[] = ["grants", "contracts", "loans", "other_financial_assistance"];

export type TrendPlace = FlowsTrendFile["places"][number];

/** A place's row of the trend file, or null when the file or the place is missing. */
export function trendOf(data: SiteData, placeId: string): TrendPlace | null {
  return data.flows.trend?.places.find((p) => p.placeId === placeId) ?? null;
}

/** "October 2018 to September 2025": the span of the settled years. */
const spanWords = (first: number, last: number): string =>
  `federal fiscal ${first} to ${last} (October ${first - 1} to September ${last})`;

export interface TrendCardsInput {
  data: SiteData;
  placeId: string;
  /** The place inside a sentence: "Minnesota", "the District of Columbia". */
  inName: string;
  /** The city's name, for a city; the cards then say whose awards these are. */
  city?: string;
}

/** The chart and the table, side by side on wide screens; "" when there is no trend. */
export function flowsTrendCards(p: TrendCardsInput): string {
  const trend = p.data.flows.trend;
  const place = trendOf(p.data, p.placeId);
  if (trend == null || place === null) return "";
  const settled = trend.years.filter((y) => y.status === "complete");
  const first = settled[0]?.fiscalYear;
  const last = settled.at(-1)?.fiscalYear;
  if (first === undefined || last === undefined || settled.length < 2) return "";
  const index = (year: number) => trend.years.findIndex((y) => y.fiscalYear === year);
  const sourceId =
    place.basis === "state"
      ? trend.sourceIds.find((id) => id.includes("geography"))
      : trend.sourceIds.find((id) => id.includes("over-time"));
  const span = spanWords(first, last);
  const whose =
    p.city === undefined
      ? `for work in ${p.inName}`
      : `for work in ${p.city}, to every recipient there`;
  const chart = trendPair(p.data, {
    id: "federal-money-years",
    title: "Federal awards each year",
    description:
      p.city === undefined
        ? "Grants, contracts, loans and other assistance obligated for work here in each federal fiscal year."
        : "Grants, contracts, loans and other assistance obligated for work here in each federal fiscal year, to the city government, school districts, state agencies, universities, nonprofits and businesses alike.",
    points: settled.map((y) => ({
      year: y.fiscalYear,
      amount: { kind: "value" as const, amount: itemAt(place.amounts.total, index(y.fiscalYear)) },
    })),
    valueLabel: "Federal awards",
    fy: FEDERAL_FY,
  });
  const cell = (n: number) => `<td class="st-num">${esc(money(n))}</td>`;
  const rowOf = (year: FlowsTrendFile["years"][number]): string => {
    const i = index(year.fiscalYear);
    const head =
      year.status === "complete"
        ? esc(String(year.fiscalYear))
        : `${esc(String(year.fiscalYear))} <span class="note-flag">so far</span><span class="sr">, still being reported</span>`;
    return `<tr><th scope="row">${head}</th>${COLUMNS.map((t) => cell(itemAt(place.amounts[t], i))).join("")}${cell(itemAt(place.amounts.total, i))}</tr>`;
  };
  const reporting = trend.years.find((y) => y.status === "reporting");
  const reportingNote =
    reporting === undefined
      ? ""
      : `<p class="block-note">${icon("info", "icon")}<span>Federal fiscal ${reporting.fiscalYear} ended on ${esc(date(reporting.period.end))}, but agencies are still reporting its awards, so its row is what USAspending held on ${esc(date(reporting.asOf))} and will grow. It is kept off the chart and out of every comparison.</span></p>`;
  const table = `<div class="st-wrap" tabindex="0" role="region" aria-label="Federal awards by type and year"><table class="st-table"><caption class="sr">Federal awards ${esc(whose)}, by type of award and federal fiscal year, in each year's dollars</caption><thead><tr><th scope="col">Year</th>${COLUMNS.map((t) => `<th scope="col" class="st-num">${TYPE_HEADS[t]}</th>`).join("")}<th scope="col" class="st-num">Total</th></tr></thead><tbody>${trend.years.map(rowOf).join("")}</tbody></table></div>`;
  const loansNote = `<p class="block-note">${icon("info", "icon")}<span>Loans are the federal subsidy cost of loans, which can be negative, not their face value. Amounts are in each year's dollars.</span></p>`;
  const receipt =
    sourceId === undefined
      ? ""
      : chips(
          sourceChip(p.data, sourceId, `Federal awards ${whose}, ${span}`, [], undefined, "awards"),
        );
  return grid(
    2,
    card({
      id: "federal-money-trend",
      title: "Over the years",
      cap: esc(`Federal awards ${whose}, ${span}.`),
      body: chart,
      foot: receipt,
    }),
    card({
      id: "federal-money-by-year",
      title: "By type of award, each year",
      cap: esc(
        p.city === undefined
          ? `The same years, by type of award.`
          : `The same years, by type of award. These are every recipient's awards in ${p.city}, not the city government's own, which the figures above split out for one year.`,
      ),
      body: `${table}${reportingNote}${loansNote}`,
    }),
  );
}
