// How a run treats the answers it has cached under data/raw/. The refresh command
// (pipeline/refresh/) sets these variables on every script it runs, so a layer needs no flag of
// its own beyond --offline:
//
//   cache    the default: reuse a verified cached answer; with a maximum age, fetch again any
//            answer last fetched (or confirmed unchanged) longer ago than that
//   fresh    fetch every answer again; an answer whose bytes are unchanged keeps its retrieval date
//   offline  never touch the network; a missing or altered cached answer stops the run
//
// A script's own --offline flag wins over the environment.

export const FETCH_MODE_ENV = "ML_FETCH_MODE";
/** The layer's maxAgeDays (pipeline/layers.ts), read in cache mode. */
export const MAX_AGE_ENV = "ML_FETCH_MAX_AGE_DAYS";

export const FETCH_MODES = ["cache", "fresh", "offline"] as const;
export type FetchMode = (typeof FETCH_MODES)[number];

const isMode = (value: string): value is FetchMode =>
  (FETCH_MODES as readonly string[]).includes(value);

/** The mode named by the environment: "cache" when unset. */
export function fetchModeFrom(env: NodeJS.ProcessEnv = process.env): FetchMode {
  const value = env[FETCH_MODE_ENV] ?? "";
  if (value === "") return "cache";
  if (isMode(value)) return value;
  throw new Error(`${FETCH_MODE_ENV} is "${value}"; expected one of ${FETCH_MODES.join(", ")}`);
}

/** The maximum age, in days, of a cached answer a cache run reuses: none when unset. */
export function maxAgeDaysFrom(env: NodeJS.ProcessEnv = process.env): number | undefined {
  const value = env[MAX_AGE_ENV] ?? "";
  if (value === "") return undefined;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0)
    throw new Error(`${MAX_AGE_ENV} is "${value}"; expected a whole number of days`);
  return days;
}

/** The variables that run a script in `mode`, for the refresh command to set. */
export function fetchModeEnv(mode: FetchMode, maxAgeDays?: number): Record<string, string> {
  return {
    [FETCH_MODE_ENV]: mode,
    ...(maxAgeDays === undefined ? {} : { [MAX_AGE_ENV]: String(maxAgeDays) }),
  };
}
