// Where the prices pipeline reads and writes. One series: the Consumer Price Index for All Urban
// Consumers (CPI-U), all items, US city average, not seasonally adjusted, from the BLS API.
export const WORKER = "prices";
export const SERIES = "CUUR0000SA0";
export const ENDPOINT = `https://api.bls.gov/publicAPI/v1/timeseries/data/`;
/** A human-readable page for the same series, shown as the source link. */
export const SERIES_PAGE = `https://data.bls.gov/timeseries/${SERIES}`;
export const RAW_DIR = "data/raw/prices";
export const MANIFEST_PATH = "data/raw-manifests/prices.json";
export const SOURCES_PATH = "data/sources/prices.json";
export const OUTPUT_PATH = "data/prices/cpi-u.json";
export const TERMS = "Public domain (US government work)";

/** January of the first year needed: fiscal 2012 starts as early as April 2011 (New York). */
export const FIRST_YEAR = 2011;
/** The keyless v1 API returns at most 10 years per request. */
export const YEARS_PER_REQUEST = 10;

export function chunks(first: number, last: number): [number, number][] {
  const out: [number, number][] = [];
  for (let start = first; start <= last; start += YEARS_PER_REQUEST)
    out.push([start, Math.min(last, start + YEARS_PER_REQUEST - 1)]);
  return out;
}

export const sourceId = (start: number, end: number): string => `bls-cpi-u-${start}-${end}`;
