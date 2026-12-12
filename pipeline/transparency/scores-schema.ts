// The shape of data/transparency/scores.json, and the five score bands with their words. The site
// reads both: bands are fixed score ranges, never "top fifth", so one state's evidence can't move
// another state's band.
import { z } from "zod";

/** Lowest first. A band's words never rely on its color. */
export const SCORE_BANDS: readonly { min: number; label: string; range: string }[] = [
  { min: 0, label: "Very low", range: "under 60" },
  { min: 60, label: "Low", range: "60 to 69.9" },
  { min: 70, label: "Middle", range: "70 to 79.9" },
  { min: 80, label: "High", range: "80 to 89.9" },
  { min: 90, label: "Very high", range: "90 to 100" },
];

export const NOT_RANKED = "Not ranked yet";

/** "Not ranked yet: we checked 13 of 16". */
export const notRankedLabel = (known: number): string => `${NOT_RANKED}: we checked ${known} of 16`;

const share = z.number().min(0).max(1);
const score = z.number().min(0).max(100).nullable();

const placeSchema = z.strictObject({
  fips: z.string().regex(/^\d{2}$/),
  /** 0 to 100, one decimal; null when nothing is known. */
  score,
  /** Share of the 16 criteria with evidence. */
  coverage: share,
  known: z.number().int().min(0).max(16),
  /** 1 is the highest score; ties share a rank. Null when coverage is under 85%. */
  rank: z.number().int().positive().nullable(),
  /** Index into SCORE_BANDS; null when unranked. */
  band: z
    .number()
    .int()
    .min(0)
    .max(SCORE_BANDS.length - 1)
    .nullable(),
  categories: z.array(
    z.strictObject({
      id: z.enum(["money", "budgets", "audits", "debt", "open"]),
      score,
      known: z.number().int().nonnegative(),
      total: z.number().int().positive(),
    }),
  ),
  criteria: z.array(
    z.strictObject({
      criterion: z.number().int().min(1).max(16),
      points: share.nullable(),
      weight: z.union([z.literal(1), z.literal(0.5)]),
    }),
  ),
});

export const scoresFileSchema = z.strictObject({
  checkedFrom: z.string(),
  checkedTo: z.string(),
  auditsRetrieved: z.string(),
  rankedCount: z.number().int().nonnegative(),
  places: z.array(placeSchema),
});

export type PlaceScore = z.infer<typeof placeSchema>;
export type ScoresFile = z.infer<typeof scoresFileSchema>;

export function validateScores(json: unknown, label: string): ScoresFile {
  const parsed = scoresFileSchema.safeParse(json);
  if (!parsed.success) throw new Error(`${label}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
