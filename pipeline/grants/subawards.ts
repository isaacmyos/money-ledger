// Feeder 2: federal grant money a state or city government passed on, from the subaward reports
// primes file under FFATA, through USAspending's documented search API (the endpoints the flows
// pipeline uses, with spending_level "subawards"). Grant subawards only (prime award types 02-05),
// by federal fiscal year of the subaward date.
//
// - States: the API's subaward search filters by the recipient-type tag and by the
//   subrecipient's location, not by the prime's identity. A state's figure is the subawards under
//   grants whose records carry USAspending's state-government tag, to subrecipients located in the
//   state: summed by the API (spending_over_time) and listed by subrecipient
//   (spending_by_category/recipient). The spot check (spotcheck.ts) lists two states' subawards one
//   by one to measure how much of that has the state's own agencies as the prime.
// - Cities: exact. The city government's prime grants are found by its UEIs (the flows pipeline's
//   city-government UEIs, data/flows/<id>.json), and their subawards are listed one by one by
//   prime award ID, keeping only rows whose prime UEI is the city's.
//
// Privacy: a subrecipient is named only when its name reads as an organization (the checkbook
// layer's detector); others, and subawards the API holds without a recipient name, are one line.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  GRANT_RECIPIENT_ROWS,
  type GrantRecipients,
  type SubawardFeeder,
  type SubawardYear,
} from "../../schema/grants.ts";
import { classifyName, looksGovernmental } from "../checkbooks/lib/person.ts";
import { nameKey } from "../../shared/names.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import {
  AWARD_COUNT_URL,
  AWARD_URL,
  CATEGORY_RECIPIENT_URL,
  GRANT_TYPES,
  OVER_TIME_URL,
  ROOT,
  STATE_GOVERNMENT_TAG,
  SUBAWARD_FIRST_YEAR,
  SUBAWARD_LAST_YEAR,
  SUBAWARD_SETTLED_THROUGH,
  federalYearLabel,
  periodOf,
} from "./config.ts";
import { type RecordedContext, recordedRequest } from "../lib/fetch/index.ts";
import { dollarsToCents } from "../lib/money.ts";
import { entryOf, must } from "../../shared/must.ts";

export const SUBAWARD_YEARS: readonly number[] = Array.from(
  { length: SUBAWARD_LAST_YEAR - SUBAWARD_FIRST_YEAR + 1 },
  (_, i) => SUBAWARD_FIRST_YEAR + i,
);
const WINDOW = {
  start_date: periodOf(SUBAWARD_FIRST_YEAR).start_date,
  end_date: periodOf(SUBAWARD_LAST_YEAR).end_date,
};
/** Prime awards are found over a long window: a grant made years ago can pass money on today. */
const PRIME_WINDOW = { start_date: "2007-10-01", end_date: WINDOW.end_date };
/** Subrecipients read per state and year: the largest, enough to fill the named rows. */
const CATEGORY_LIMIT = 100;
/** Prime award IDs per subaward search. */
const ID_CHUNK = 100;
const PAGE = 100;

/** USAspending reports dollars with cents as floats; everything here is in integer cents. */
const centsToDollars = (cents: number): number =>
  Math.sign(cents) * Math.round(Math.abs(cents) / 100);

/** What a subrecipient's name says it is: an organization or government, or not named. */
export function subrecipientKind(name: string | null): "o" | "g" | null {
  if (name === null || name.trim() === "") return null;
  const verdict = classifyName(name);
  if (verdict.kind !== "organization") return null;
  return looksGovernmental(name) ? "g" : "o";
}

interface Named {
  name: string | null;
  cents: number;
}

/**
 * The year's recipients: the largest named organizations (spellings joined by nameKey), the rest
 * of the listed ones, and the subawards not named. `listedCents` may be less than `totalCents`
 * when only the largest subrecipients were read; the difference is "other".
 */
export function recipientsOf(listed: readonly Named[], totalCents: number): GrantRecipients {
  const groups = new Map<string, { name: string; kind: "o" | "g"; cents: number }>();
  let notNamed = 0;
  for (const r of listed) {
    const kind = subrecipientKind(r.name);
    if (kind === null) {
      notNamed += r.cents;
      continue;
    }
    const key = nameKey(must(r.name, "r.name"));
    const g = groups.get(key) ?? {
      name: must(r.name, "r.name").replace(/\s+/g, " ").trim(),
      kind,
      cents: 0,
    };
    g.cents += r.cents;
    groups.set(key, g);
  }
  const sorted = [...groups.values()]
    .filter((g) => g.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
  const rows = sorted.slice(0, GRANT_RECIPIENT_ROWS).map((g) => ({
    name: g.name,
    amount: centsToDollars(g.cents),
    kind: g.kind,
  }));
  const total = centsToDollars(totalCents);
  const notNamedDollars = centsToDollars(notNamed);
  const rowSum = rows.reduce((s, r) => s + r.amount, 0);
  // USAspending's sums by subrecipient can add up to a little more than its own sum for the year
  // (spotcheck.ts: Minnesota's by 1.2% in federal 2025); the year's total is the API's yearly sum,
  // which matches the subawards listed one by one, so the rest can come out below zero.
  return { rows, otherNamed: total - rowSum - notNamedDollars, notNamed: notNamedDollars };
}

const overTimeResponse = z.object({
  results: z.array(
    z.object({
      aggregated_amount: z.number(),
      time_period: z.object({ fiscal_year: z.string().regex(/^\d{4}$/) }),
    }),
  ),
});
const categoryResponse = z.object({
  results: z.array(z.object({ amount: z.number(), name: z.string().nullable() })),
});
const countResponse = z.object({ results: z.object({ subgrants: z.number().int() }) });

function stateFilters(postal: string, timePeriod: { start_date: string; end_date: string }) {
  return {
    award_type_codes: GRANT_TYPES,
    time_period: [timePeriod],
    recipient_type_names: [STATE_GOVERNMENT_TAG],
    recipient_locations: [{ country: "USA", state: postal }],
  };
}

/** A state's subawards: totals by year, the count and the largest subrecipients each year. */
export async function stateSubawards(
  ctx: RecordedContext,
  postal: string,
): Promise<{ feeder: SubawardFeeder; sourceIds: string[] }> {
  const overTimeBody = {
    group: "fiscal_year",
    spending_level: "subawards",
    filters: stateFilters(postal, WINDOW),
  };
  const overTime = overTimeResponse.parse(
    parseJsonText(
      await recordedRequest(ctx, OVER_TIME_URL, overTimeBody, `${postal} subawards by fiscal year`),
      `${postal} over time`,
    ),
  );
  const totals = new Map<number, number>();
  for (const r of overTime.results)
    totals.set(Number(r.time_period.fiscal_year), dollarsToCents(r.aggregated_amount));
  const years: SubawardYear[] = [];
  for (const fy of SUBAWARD_YEARS) {
    const filters = stateFilters(postal, periodOf(fy));
    const category = categoryResponse.parse(
      parseJsonText(
        await recordedRequest(
          ctx,
          CATEGORY_RECIPIENT_URL,
          { spending_level: "subawards", limit: CATEGORY_LIMIT, page: 1, filters },
          `${postal} FY${fy} subrecipients`,
        ),
        `${postal} FY${fy} category`,
      ),
    );
    const count = countResponse.parse(
      parseJsonText(
        await recordedRequest(
          ctx,
          AWARD_COUNT_URL,
          { spending_level: "subawards", filters },
          `${postal} FY${fy} subaward count`,
        ),
        `${postal} FY${fy} count`,
      ),
    );
    const totalCents = totals.get(fy) ?? 0;
    years.push({
      fiscalYear: fy,
      label: federalYearLabel(fy),
      settled: fy <= SUBAWARD_SETTLED_THROUGH,
      total: centsToDollars(totalCents),
      count: count.results.subgrants,
      recipients: recipientsOf(
        category.results.map((r) => ({ name: r.name, cents: dollarsToCents(r.amount) })),
        totalCents,
      ),
    });
  }
  return {
    feeder: {
      prime: "state_government",
      method: `Grant subawards (prime award types 02 to 05) whose records carry USAspending's state-government recipient tag, to subrecipients located in ${postal}, by the subaward's date. USAspending's search selects subawards by the recipient tag and the subrecipient's location, not by the prime's name, so this counts subawards the state's agencies made to subrecipients in the state; a few made by another state's agencies to subrecipients here are in it, and subawards the state's agencies made to subrecipients in other states are not.`,
      years,
      sourceIds: [`usaspending-subawards-${postal.toLowerCase()}`],
      notes: [],
    },
    sourceIds: [`usaspending-subawards-${postal.toLowerCase()}`],
  };
}

// ---------- Cities ----------

const flowsCity = z.object({
  byRecipient: z
    .object({
      cityGovernmentUeis: z.array(z.string()),
      cityGovernmentRecipients: z.array(z.object({ uei: z.string().nullable().optional() })),
    })
    .optional(),
});

/** The city government's UEIs, as the flows pipeline matched them (data/flows/<id>.json). */
export function cityUeis(placeId: string): string[] {
  const parsed = flowsCity.parse(
    parseJsonText(
      readFileSync(join(ROOT, "data", "flows", `${placeId}.json`), "utf8"),
      `flows ${placeId}`,
    ),
  );
  const b = parsed.byRecipient;
  if (b === undefined) return [];
  const all = new Set([
    ...b.cityGovernmentUeis,
    ...b.cityGovernmentRecipients.flatMap((r) => (r.uei ? [r.uei] : [])),
  ]);
  return [...all].sort();
}

const primeList = z.object({
  results: z.array(
    z.object({ "Award ID": z.string().nullable(), "Recipient UEI": z.string().nullable() }),
  ),
  page_metadata: z.object({ hasNext: z.boolean() }),
});
const subList = z.object({
  results: z.array(
    z.object({
      "Sub-Award ID": z.string().nullable(),
      "Sub-Awardee Name": z.string().nullable(),
      "Sub-Award Amount": z.number().nullable(),
      "Sub-Award Date": z.string().nullable(),
      "Prime Award Recipient UEI": z.string().nullable(),
      "Prime Award ID": z.string().nullable(),
    }),
  ),
  page_metadata: z.object({ hasNext: z.boolean() }),
});

/** Prime grant award IDs of the city government's UEIs. */
async function cityPrimeAwards(ctx: RecordedContext, label: string, ueis: readonly string[]) {
  const ids = new Set<string>();
  for (const uei of ueis)
    for (let page = 1; ; page++) {
      const body = {
        limit: PAGE,
        page,
        fields: ["Award ID", "Recipient Name", "Recipient UEI"],
        filters: {
          award_type_codes: GRANT_TYPES,
          time_period: [PRIME_WINDOW],
          recipient_search_text: [uei],
        },
        sort: "Award ID",
        order: "asc",
      };
      const parsed = primeList.parse(
        parseJsonText(
          await recordedRequest(
            ctx,
            AWARD_URL,
            body,
            `${label} prime grants of UEI ${uei}, page ${page}`,
          ),
          `${label} primes`,
        ),
      );
      for (const r of parsed.results)
        if (r["Award ID"] && r["Recipient UEI"] === uei) ids.add(r["Award ID"]);
      if (!parsed.page_metadata.hasNext) break;
    }
  return [...ids].sort();
}

/** A city's subawards, listed one by one under its own prime grants. */
export async function citySubawards(
  ctx: RecordedContext,
  placeId: string,
  label: string,
): Promise<{ feeder: SubawardFeeder; sourceIds: string[] } | null> {
  const ueis = cityUeis(placeId);
  if (ueis.length === 0) return null;
  const own = new Set(ueis);
  const awards = await cityPrimeAwards(ctx, label, ueis);
  const byYear = new Map<number, Named[]>(SUBAWARD_YEARS.map((y) => [y, []]));
  const seen = new Set<string>();
  for (let i = 0; i < awards.length; i += ID_CHUNK) {
    const chunk = awards.slice(i, i + ID_CHUNK);
    for (let page = 1; ; page++) {
      const body = {
        spending_level: "subawards",
        limit: PAGE,
        page,
        fields: [
          "Sub-Award ID",
          "Sub-Awardee Name",
          "Sub-Award Amount",
          "Sub-Award Date",
          "Prime Award Recipient UEI",
          "Prime Award ID",
        ],
        filters: { award_type_codes: GRANT_TYPES, time_period: [WINDOW], award_ids: chunk },
        sort: "Sub-Award ID",
        order: "asc",
      };
      const parsed = subList.parse(
        parseJsonText(
          await recordedRequest(
            ctx,
            AWARD_URL,
            body,
            `${label} subawards, awards ${i + 1}-${i + chunk.length}, page ${page}`,
          ),
          `${label} subawards`,
        ),
      );
      for (const r of parsed.results) {
        if (!own.has(r["Prime Award Recipient UEI"] ?? "")) continue;
        const date = r["Sub-Award Date"] ?? "";
        const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(date);
        if (!m) continue;
        const fy = Number(m[1]) + (Number(m[2]) >= 10 ? 1 : 0);
        const list = byYear.get(fy);
        if (list === undefined) continue;
        // A subaward can come back under two chunks when its ID matches another award's.
        const key = [r["Prime Award ID"], r["Sub-Award ID"], date, r["Sub-Award Amount"]].join(
          "\u0000",
        );
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          name: r["Sub-Awardee Name"],
          cents: dollarsToCents(r["Sub-Award Amount"] ?? 0),
        });
      }
      if (!parsed.page_metadata.hasNext) break;
    }
  }
  const years: SubawardYear[] = SUBAWARD_YEARS.map((fy) => {
    const list = entryOf(byYear, fy);
    const cents = list.reduce((s, r) => s + r.cents, 0);
    return {
      fiscalYear: fy,
      label: federalYearLabel(fy),
      settled: fy <= SUBAWARD_SETTLED_THROUGH,
      total: centsToDollars(cents),
      count: list.length,
      recipients: recipientsOf(list, cents),
    };
  });
  const sourceId = `usaspending-subawards-${placeId}`;
  return {
    feeder: {
      prime: "city_government",
      method: `Grant subawards (prime award types 02 to 05) under the city government's own prime grants: its ${awards.length.toLocaleString("en-US")} prime grants found by its ${ueis.length} UEI${ueis.length === 1 ? "" : "s"} in USAspending (the city-government UEIs on the Federal money tab), and every subaward reported under them listed one by one, by the subaward's date.`,
      years,
      sourceIds: [sourceId],
      notes: [],
    },
    sourceIds: [sourceId],
  };
}
