// Typed wrappers over the three USAspending endpoints the pipeline uses.
import { z } from "zod";
import { CATEGORY_URL, GEOGRAPHY_URL, PERIOD } from "./config.ts";
import { type FlowsContext, recordedRequest } from "./fetcher.ts";

export interface Filters {
  time_period: { start_date: string; end_date: string }[];
  award_type_codes: string[];
  recipient_type_names?: string[];
  place_of_performance_scope?: "foreign";
  place_of_performance_locations?: { country: "USA"; state: string; city?: string }[];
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

/** USAspending reports dollars with cents as floats; all arithmetic here is in integer cents. */
export const toCents = (amount: number): number => Math.round(amount * 100);

const geographyResponse = z.object({
  spending_level: z.literal("transactions"),
  results: z.array(z.object({ shape_code: z.string(), aggregated_amount: z.number().nullable() })),
});

const categoryResponse = z.object({
  results: z.array(
    z.object({
      code: z.string().nullable(),
      name: z.string().nullable(),
      amount: z.number(),
    }),
  ),
  page_metadata: z.object({ hasNext: z.boolean() }),
});

/** Obligations by place, in cents, keyed by the endpoint's shape code (state postal code or country). */
export async function geography(
  ctx: FlowsContext,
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
      (out.get(result.shape_code) ?? 0) + toCents(result.aggregated_amount),
    );
  }
  return out;
}

export interface CategoryRow {
  code: string;
  name: string;
  cents: number;
}

/** Rows of a spending_by_category endpoint. `limit` rows of page 1 only, or every page when `all`. */
export async function category(
  ctx: FlowsContext,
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
        cents: toCents(result.amount),
      });
    }
    if (!options.all || !parsed.page_metadata.hasNext) return rows;
  }
}
