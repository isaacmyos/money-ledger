// The shape of data/cities.json: which cities are included and why, which Census government each
// one's finances come from, whose population per-person figures use, and the published-total
// checks. Validated when written and in the tests.
import { z } from "zod";

const totals = z.strictObject({
  generalRevenue: z.number().int(),
  generalExpenditure: z.number().int(),
  debtOutstanding: z.number().int(),
});

export const cityEntry = z.strictObject({
  id: z.string().regex(/^\d{7}$/),
  name: z.string().min(1),
  state: z.string().regex(/^[A-Z]{2}$/),
  slug: z.string().regex(/^[a-z]{2}\/[a-z0-9-]+$/),
  reasons: z.array(z.string().min(1)).min(1),
  qualifying: z.strictObject({
    name: z.string().min(1),
    placeId: z.string().regex(/^\d{7}$/),
    population: z.number().int().positive(),
  }),
  financeUnit: z.strictObject({
    censusId: z.string().regex(/^\d{12}$/),
    name: z.string().min(1),
    surveyYear: z.number().int(),
    fiscalYear: z.number().int(),
    fiscalYearEnds: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  population: z.strictObject({
    area: z.string().min(1),
    basis: z.enum(["place", "counties"]),
    fips: z.array(z.string().regex(/^(\d{5}|\d{7})$/)).min(1),
  }),
  governmentNote: z.string().optional(),
});

export const cityList = z.strictObject({
  criteria: z.array(z.string().min(1)),
  populationSourceId: z.string(),
  cities: z.array(cityEntry),
  excluded: z.array(z.strictObject({ id: z.string(), name: z.string(), reason: z.string() })),
  publishedCheck: z.strictObject({
    description: z.string(),
    sourceId: z.string(),
    year: z.number().int(),
    honolulu: z.strictObject({ ours: totals, published: totals }),
    statesExact: z.number().int(),
    statesCompared: z.number().int(),
    largestStateGapPercent: z.number(),
  }),
});

export type CityList = z.infer<typeof cityList>;
export type CityEntry = z.infer<typeof cityEntry>;
