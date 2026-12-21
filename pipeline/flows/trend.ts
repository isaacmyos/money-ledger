// Federal awards by place for every federal fiscal year from TREND_FIRST_YEAR (gap 10 of
// docs/parity-mn.md). States use the very requests and arithmetic of the year's state files
// (spending_by_geography by state, apportioned to USAspending's national total), so the
// FISCAL_YEAR column equals data/flows/<state>.json to the dollar. Cities use spending_over_time,
// one request per city and award type for every year at once, checked against the city files'
// FISCAL_YEAR totals before anything is written.
import {
  ALL_AWARD_TYPES,
  FLOW_TYPES,
  type AwardType,
  type FlowType,
  type FlowsPlaceFile,
  type FlowsTrendFile,
  validateFlowsTrendFile,
} from "../../schema/flows.ts";
import type { Source } from "../../schema/types.ts";
import { sha256Hex } from "../lib/hash.ts";
import { AWARD_TYPE_CODES } from "./awardTypes.ts";
import { type Filters, category, filtersFor, geography, overTime } from "./api.ts";
import { buildNational, type StateRef } from "./build.ts";
import {
  CATEGORY_URL,
  FISCAL_YEAR,
  GEOGRAPHY_URL,
  OVER_TIME_URL,
  SEARCH_PAGE,
  TERMS,
  TREND_FIRST_YEAR,
  periodOf,
} from "./config.ts";
import type { RecordedContext } from "../lib/fetch/index.ts";
import type { PlaceRef } from "./places.ts";
import { centsToDollars, sumOf } from "./rounding.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../shared/must.ts";

export const TREND_SOURCE_IDS = {
  states: `usaspending-trend-geography-fy${TREND_FIRST_YEAR}`,
  cities: `usaspending-trend-over-time-fy${TREND_FIRST_YEAR}`,
};

/** A city's spending_over_time total may differ from its agency rows by their cent rounding. */
const CITY_TOLERANCE_DOLLARS = 1;

/**
 * Requests for FISCAL_YEAR are the year's own (run.ts makes them with these labels, and its
 * sources fingerprint them); other years' are marked so the year's sources leave them out.
 */
const label = (year: number, text: string): string =>
  year === FISCAL_YEAR ? text : `trend: ${text}`;

export const trendYears = (): number[] => {
  const out: number[] = [];
  for (let y = TREND_FIRST_YEAR; y <= FISCAL_YEAR + 1; y++) out.push(y);
  return out;
};

export const TREND_NOTES = [
  `Each year is a federal fiscal year (October to September), on the same basis as the year's page: federal obligations for grants, contracts, loans and other financial assistance by place of performance. Direct payments such as Social Security and Medicare are in the national totals only.`,
  "Amounts are in each year's dollars, as USAspending reports them. Inflation adjustment uses the CPI-U averaged over each federal fiscal year.",
  `FY${FISCAL_YEAR + 1} closed on September 30, ${FISCAL_YEAR + 1}, but agencies are still reporting its awards to USAspending, so its figures are what USAspending held on the date given and will change. It is shown apart from the settled years, never compared with them.`,
  "City figures count every recipient whose award names the city as its place of performance: the city government, school districts, state agencies, universities, nonprofits and businesses there. They are not the city government's own awards, which the year's city page splits out.",
  "Agencies correct past awards from time to time, so a settled year can still move slightly when the data is refreshed.",
];

interface YearInputs {
  nationalDollars: Record<AwardType, number>;
  byState: Map<string, Record<FlowType, number>>;
}

async function stateYear(
  ctx: RecordedContext,
  states: StateRef[],
  year: number,
): Promise<YearInputs> {
  const period = periodOf(year);
  const nationalCents = {} as Record<AwardType, number>;
  const geographyCents = {} as Record<FlowType, Map<string, number>>;
  const foreignCents = {} as Record<FlowType, number>;
  for (const type of ALL_AWARD_TYPES) {
    const agencies = await category(
      ctx,
      "awarding_agency",
      filtersFor(AWARD_TYPE_CODES[type], {}, period),
      { limit: 100, all: true },
      label(year, `${type} nationwide FY${year}, no place filter`),
    );
    nationalCents[type] = sumOf(agencies.map((row) => row.cents));
  }
  for (const type of FLOW_TYPES) {
    const codes = AWARD_TYPE_CODES[type];
    geographyCents[type] = await geography(
      ctx,
      filtersFor(codes, {}, period),
      "state",
      label(year, `${type} by state FY${year}`),
    );
    const foreign = await geography(
      ctx,
      filtersFor(codes, { place_of_performance_scope: "foreign" }, period),
      "country",
      label(year, `${type} by foreign country FY${year}`),
    );
    foreignCents[type] = sumOf([...foreign.values()]);
  }
  // The same apportionment as the year's national file, so states add up to the national total.
  const national = buildNational(
    states,
    { nationalCents, geographyCents, foreignCents },
    { sourceIds: ["trend"], yearChoice: "trend", notes: [] },
  );
  const byState = new Map<string, Record<FlowType, number>>();
  for (const s of states) {
    const amounts = {} as Record<FlowType, number>;
    for (const type of FLOW_TYPES)
      amounts[type] = national.byType[type].find((row) => row.id === s.id)!.amount;
    byState.set(s.id, amounts);
  }
  return { nationalDollars: national.nationalTotals, byState };
}

export interface TrendInputs {
  states: PlaceRef[];
  cities: PlaceRef[];
  /** The year's files, for the FISCAL_YEAR check. */
  yearFiles: ReadonlyMap<string, FlowsPlaceFile>;
  /** How the year's pipeline filters a city's awards by place of performance. */
  cityLocation: (city: PlaceRef) => NonNullable<Filters["place_of_performance_locations"]>;
}

const familySha = (manifestUrls: Iterable<string>, ctx: RecordedContext): string => {
  const wanted = new Set(manifestUrls);
  const lines = ctx.manifest.entries
    .filter((e) => wanted.has(e.url))
    .map((e) => `${e.url} ${e.sha256}`)
    .sort();
  return sha256Hex(lines.join("\n"));
};

const newest = (manifestUrls: Iterable<string>, ctx: RecordedContext): string => {
  const wanted = new Set(manifestUrls);
  return (
    ctx.manifest.entries
      .filter((e) => wanted.has(e.url))
      .map((e) => e.retrieved)
      .sort()
      .at(-1) ?? ctx.today
  );
};

/** The trend file and its two sources. Throws if a year's figures disagree with its files. */
export async function buildTrend(
  parent: RecordedContext,
  input: TrendInputs,
): Promise<{ file: FlowsTrendFile; sources: Source[] }> {
  const years = trendYears();
  const stateCtx: RecordedContext = { ...parent, used: new Set() };
  const cityCtx: RecordedContext = { ...parent, used: new Set() };
  const refs: StateRef[] = input.states.map((s) => ({
    id: s.id,
    name: s.name,
    code: s.stateCode,
  }));

  const perYear: YearInputs[] = [];
  for (const year of years) perYear.push(await stateYear(stateCtx, refs, year));

  const national = Object.fromEntries(
    ALL_AWARD_TYPES.map((type) => [type, perYear.map((y) => y.nationalDollars[type])]),
  ) as FlowsTrendFile["national"];

  const series = (pick: (yearIndex: number, type: FlowType) => number) => {
    const out = {} as FlowsTrendFile["places"][number]["amounts"];
    for (const type of FLOW_TYPES) out[type] = years.map((_, i) => pick(i, type));
    out.total = years.map((_, i) => sumOf(FLOW_TYPES.map((type) => itemAt(out[type], i))));
    return out;
  };

  const places: FlowsTrendFile["places"] = [];
  const at = years.indexOf(FISCAL_YEAR);
  for (const s of input.states) {
    const amounts = series((i, type) => entryOf(itemAt(perYear, i).byState, s.id)[type]);
    const own = input.yearFiles.get(s.id);
    for (const type of FLOW_TYPES)
      if (own !== undefined && amounts[type][at] !== own.byType[type])
        throw new Error(`${s.name} FY${FISCAL_YEAR} ${type}: trend and year file disagree`);
    places.push({
      placeId: s.id,
      placeKind: "state",
      name: s.name,
      basis: "state",
      amounts,
    });
  }

  const first = periodOf(firstOf(years)).start;
  const last = periodOf(lastOf(years)).end;
  for (const city of input.cities) {
    const cents = {} as Record<FlowType, Map<number, number>>;
    for (const type of FLOW_TYPES) {
      const filters = filtersFor(
        AWARD_TYPE_CODES[type],
        { place_of_performance_locations: input.cityLocation(city) },
        { start: first, end: last },
      );
      cents[type] = await overTime(
        cityCtx,
        filters,
        `trend: ${type} ${city.name} FY${years[0]}-FY${years.at(-1)}, by fiscal year`,
      );
    }
    const amounts = series((i, type) => centsToDollars(cents[type].get(itemAt(years, i)) ?? 0));
    const own = input.yearFiles.get(city.id);
    for (const type of FLOW_TYPES)
      if (
        own !== undefined &&
        Math.abs(itemAt(amounts[type], at) - own.byType[type]) > CITY_TOLERANCE_DOLLARS
      )
        throw new Error(
          `${city.name} FY${FISCAL_YEAR} ${type}: over-time ${amounts[type][at]} against the year file's ${own.byType[type]}`,
        );
    places.push({
      placeId: city.id,
      placeKind: "city",
      name: city.name,
      basis: "city_all_recipients",
      amounts,
    });
  }
  places.sort((a, b) => a.placeId.localeCompare(b.placeId));

  const stateAsOf = newest(must(stateCtx.used, "stateCtx.used"), stateCtx);
  const file = validateFlowsTrendFile({
    schemaVersion: 1,
    years: years.map((year) => ({
      fiscalYear: year,
      period: periodOf(year),
      status: year <= FISCAL_YEAR ? "complete" : "reporting",
      asOf: stateAsOf,
    })),
    national,
    places,
    sourceIds: [TREND_SOURCE_IDS.cities, TREND_SOURCE_IDS.states],
    notes: TREND_NOTES,
  });

  const span = `FY${years[0]} to FY${years.at(-1)} (${first} to ${last})`;
  const sources: Source[] = [
    {
      id: TREND_SOURCE_IDS.states,
      name: "USAspending.gov (US Department of the Treasury), Spending by Geography and Spending by Category",
      dataset: `Prime award obligations by state (place of performance) and nationwide by awarding agency, by award type, for each federal fiscal year ${span}. The link opens Award Search; set the same filters (each fiscal year, award type, place of performance) to see the figures. Read through the API (POST ${GEOGRAPHY_URL} and ${CATEGORY_URL}awarding_agency/; each request body is in data/raw-manifests/flows.json); sha256 is of the sorted list of every response's URL and sha256 there`,
      url: SEARCH_PAGE,
      coversYear: lastOf(years),
      retrieved: stateAsOf,
      sha256: familySha(must(stateCtx.used, "stateCtx.used"), stateCtx),
      terms: TERMS,
    },
    {
      id: TREND_SOURCE_IDS.cities,
      name: "USAspending.gov (US Department of the Treasury), Spending over Time",
      dataset: `Prime award obligations by federal fiscal year for every recipient whose award names the city as its place of performance, by award type, ${span}. The link opens Award Search (time view); set the same filters to see the figures. Read through the API (POST ${OVER_TIME_URL}, grouped by fiscal year; each request body is in data/raw-manifests/flows.json); sha256 is of the sorted list of every response's URL and sha256 there`,
      url: SEARCH_PAGE,
      coversYear: lastOf(years),
      retrieved: newest(must(cityCtx.used, "cityCtx.used"), cityCtx),
      sha256: familySha(must(cityCtx.used, "cityCtx.used"), cityCtx),
      terms: TERMS,
    },
  ];
  return { file, sources };
}
