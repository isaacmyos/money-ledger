// How a run treats the answers it has cached under data/raw/: the variables the refresh command
// sets on every script it runs. The shared fetch client reads them (pipeline/lib/fetch/mode.ts);
// this copy of its interface goes once that file is on main, and the imports below move to it.
//
//   cache    the default: reuse a cached answer, fetching again one older than maxAgeDays
//   fresh    fetch every answer again; unchanged bytes keep their retrieval date
//   offline  never touch the network
export const FETCH_MODE_ENV = "ML_FETCH_MODE";
export const MAX_AGE_ENV = "ML_FETCH_MAX_AGE_DAYS";

export type FetchMode = "cache" | "fresh" | "offline";

/** The variables that run a script in `mode`. */
export function fetchModeEnv(mode: FetchMode, maxAgeDays?: number): Record<string, string> {
  return {
    [FETCH_MODE_ENV]: mode,
    ...(maxAgeDays === undefined ? {} : { [MAX_AGE_ENV]: String(maxAgeDays) }),
  };
}
