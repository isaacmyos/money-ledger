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

/**
 * Why the online refresh is paused, or null when it may fetch. While set, `npx tsx
 * pipeline/prices/run.ts` (`npm run refresh -- prices`) makes no request at all: it keeps the committed data/prices/cpi-u.json, prints
 * one status line and exits 0, so the scheduled refresh skips prices instead of failing.
 * `--offline` still rebuilds from a verified local cache. Every candidate was checked on
 * 2026-12-12 with our own User-Agent, reading only robots.txt and pages it allows:
 * - api.bls.gov: robots.txt disallows all agents; its documentation (www.bls.gov/developers/)
 *   answers with an Akamai 403, so it can't go on the reviewed API allowlist.
 * - download.bls.gov (/pub/time.series/cu/) and www.bls.gov: even /robots.txt gets an Akamai 403.
 * - FRED (fred.stlouisfed.org/graph/fredgraph.csv, series CPIAUCNS): robots.txt allows it, but the
 *   FRED Services Terms of Use license access through a browser or app for personal use, forbid
 *   storing, caching or incorporating FRED content in a database without written consent, and
 *   the API needs a key. api.stlouisfed.org: keyed API only.
 * - www.treasurydirect.gov: robots.txt disallows all agents. api.fiscaldata.treasury.gov (TIPS
 *   and CPI Data) is allowed but publishes TIPS reference CPI, not the series, and fills October
 *   2025 (which BLS never published) with Treasury's fallback index (325.604), so its values
 *   aren't identical.
 * Set back to null only once an allowed source serves the same values (docs/operations.md).
 */
export const REFRESH_PAUSED: string | null =
  "no allowed source for BLS CPI-U (api.bls.gov: robots.txt disallows all; www.bls.gov and download.bls.gov: Akamai bot block; FRED: terms of use forbid storing its data without written consent; TreasuryDirect: robots.txt disallows all)";

/**
 * January of the first year fetched. The earliest record is fiscal 2011, which for cities with a
 * September or August year end began in August 2010 (and for New York State in April 2010); 2009
 * leaves a margin. tests/prices/coverage.test.ts checks every record year has a price level.
 */
export const FIRST_YEAR = 2009;
/** The keyless v1 API returns at most 10 years per request. */
export const YEARS_PER_REQUEST = 10;

export function chunks(first: number, last: number): [number, number][] {
  const out: [number, number][] = [];
  for (let start = first; start <= last; start += YEARS_PER_REQUEST)
    out.push([start, Math.min(last, start + YEARS_PER_REQUEST - 1)]);
  return out;
}

export const sourceId = (start: number, end: number): string => `bls-cpi-u-${start}-${end}`;
