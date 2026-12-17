// Typed wrappers over the three USAspending endpoints the pipeline uses.
import { z } from "zod";
import { CATEGORY_URL, GEOGRAPHY_URL, OVER_TIME_URL, PERIOD, RECIPIENT_URL } from "./config.ts";
import { type RecordedContext, recordedRequest } from "../lib/fetch/index.ts";
import { dollarsToCents } from "../lib/money.ts";

export interface Filters {
  time_period: { start_date: string; end_date: string }[];
  award_type_codes: string[];
  recipient_type_names?: string[];
  recipient_search_text?: string[];
  place_of_performance_scope?: "foreign";
  /** A city name, or a county's 3-digit FIPS code, within the state. */
  place_of_performance_locations?: {
    country: "USA";
    state: string;
    city?: string;
    county?: string;
  }[];
}

export const filtersFor = (
  codes: string[],
  extra: Omit<Filters, "time_period" | "award_type_codes"> = {},
  period = PERIOD,
): Filters => ({
  time_period: [{ start_date: period.start, end_date: period.end }],
  award_type_codes: codes,
  ...extra,
});

// USAspending reports dollars with cents as floats; all arithmetic here is in integer cents.

const geographyResponse = z.object({
  spending_level: z.literal("transactions"),
  results: z.array(z.object({ shape_code: z.string(), aggregated_amount: z.number().nullable() })),
});

const categoryResponse = z.object({
  results: z.array(
    z.object({
      // Some years have a row for awards with no awarding agency, which omits both keys.
      code: z.string().nullish(),
      name: z.string().nullish(),
      amount: z.number(),
    }),
  ),
  page_metadata: z.object({ hasNext: z.boolean() }),
});

/** Obligations by place, in cents, keyed by the endpoint's shape code (state postal code or country). */
export async function geography(
  ctx: RecordedContext,
  filters: Filters,
  layer: "state" | "country",
  label: string,
): Promise<Map<string, number>> {
  const body = { filters, scope: "place_of_performance", geo_layer: layer };
  const text = await recordedRequest(ctx, GEOGRAPHY_URL, body, label);
  const parsed = geographyResponse.parse(JSON.parse(text));
  const out = new Map<string, number>();
  for (const result of parsed.results) {
    if (result.aggregated_amount === null) continue;
    out.set(
      result.shape_code,
      (out.get(result.shape_code) ?? 0) + dollarsToCents(result.aggregated_amount),
    );
  }
  return out;
}

const overTimeResponse = z.object({
  group: z.literal("fiscal_year"),
  results: z.array(
    z.object({
      aggregated_amount: z.number(),
      time_period: z.object({ fiscal_year: z.string().regex(/^\d{4}$/) }),
    }),
  ),
});

/** Obligations by federal fiscal year, in cents, for the filters (spending_over_time). */
export async function overTime(
  ctx: RecordedContext,
  filters: Filters,
  label: string,
): Promise<Map<number, number>> {
  const body = { group: "fiscal_year", filters };
  const text = await recordedRequest(ctx, OVER_TIME_URL, body, label);
  const parsed = overTimeResponse.parse(JSON.parse(text));
  return new Map(
    parsed.results.map((r) => [
      Number(r.time_period.fiscal_year),
      dollarsToCents(r.aggregated_amount),
    ]),
  );
}

export interface CategoryRow {
  code: string;
  name: string;
  cents: number;
}

/** Rows of a spending_by_category endpoint. `limit` rows of page 1 only, or every page when `all`. */
export async function category(
  ctx: RecordedContext,
  name: "awarding_agency" | "cfda" | "state_territory" | "recipient",
  filters: Filters,
  options: { limit: number; all: boolean },
  label: string,
): Promise<CategoryRow[]> {
  const rows: CategoryRow[] = [];
  for (let page = 1; ; page++) {
    const body = { filters, limit: options.limit, page };
    const text = await recordedRequest(ctx, `${CATEGORY_URL}${name}/`, body, label);
    const parsed = categoryResponse.parse(JSON.parse(text));
    for (const result of parsed.results) {
      rows.push({
        code: result.code ?? "unknown",
        name: result.name ?? "(unnamed)",
        cents: dollarsToCents(result.amount),
      });
    }
    if (!options.all || !parsed.page_metadata.hasNext) return rows;
  }
}

const recipientResponse = z.object({
  results: z.array(
    z.object({
      recipient_id: z.string().nullable(),
      name: z.string().nullable(),
      uei: z.string().nullable(),
      amount: z.number(),
    }),
  ),
  page_metadata: z.object({ hasNext: z.boolean() }),
});

export interface RecipientRow {
  recipientId: string | null;
  uei: string | null;
  name: string;
  cents: number;
}

/** Every recipient row (all pages) of spending_by_category/recipient for the filters. */
export async function recipients(
  ctx: RecordedContext,
  filters: Filters,
  label: string,
): Promise<RecipientRow[]> {
  const rows: RecipientRow[] = [];
  for (let page = 1; ; page++) {
    const body = { filters, limit: 100, page };
    const text = await recordedRequest(ctx, `${CATEGORY_URL}recipient/`, body, label);
    const parsed = recipientResponse.parse(JSON.parse(text));
    for (const r of parsed.results) {
      rows.push({
        recipientId: r.recipient_id,
        uei: r.uei,
        name: r.name ?? "(unnamed)",
        cents: dollarsToCents(r.amount),
      });
    }
    if (!parsed.page_metadata.hasNext) return rows;
  }
}

const profileResponse = z.object({
  uei: z.string().nullable(),
  parent_uei: z.string().nullable(),
  parent_name: z.string().nullable().optional(),
});

/** A recipient's own UEI and its parent's UEI and name in SAM's hierarchy, from its USAspending profile. */
export async function recipientParent(
  ctx: RecordedContext,
  recipientId: string,
  label: string,
): Promise<{ uei: string | null; parentUei: string | null; parentName: string | null }> {
  const text = await recordedRequest(ctx, `${RECIPIENT_URL}${recipientId}/`, null, label);
  const parsed = profileResponse.parse(JSON.parse(text));
  return { uei: parsed.uei, parentUei: parsed.parent_uei, parentName: parsed.parent_name ?? null };
}

const recipientSearchResponse = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      uei: z.string().nullable(),
      recipient_level: z.string(),
    }),
  ),
});

/** USAspending's recipient IDs for a UEI, by level (P parent, C child, R recipient). */
export async function recipientIds(
  ctx: RecordedContext,
  uei: string,
  label: string,
): Promise<{ id: string; level: string }[]> {
  const body = { keyword: uei, award_type: "all", limit: 10 };
  const text = await recordedRequest(ctx, RECIPIENT_URL, body, label);
  return recipientSearchResponse
    .parse(JSON.parse(text))
    .results.filter((r) => r.uei === uei)
    .map((r) => ({ id: r.id, level: r.recipient_level }));
}

const childrenResponse = z.array(z.object({ uei: z.string().nullable() }));

/** UEIs registered under a parent UEI in SAM's hierarchy (every year USAspending knows). */
export async function childUeis(ctx: RecordedContext, parentUei: string, label: string) {
  const text = await recordedRequest(
    ctx,
    `${RECIPIENT_URL}children/${parentUei}/?year=all`,
    null,
    label,
  );
  return childrenResponse.parse(JSON.parse(text)).flatMap((r) => (r.uei ? [r.uei] : []));
}
