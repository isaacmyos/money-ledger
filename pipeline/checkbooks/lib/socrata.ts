// Socrata (SODA 2.1) helpers: build SoQL queries, page through their CSV results into the raw
// cache, and stream the records back. States that publish their checkbook on Socrata are summed
// on the server with GROUP BY, so a year of a million payments arrives as a few thousand rows,
// and the query URL itself is the receipt that reproduces each figure.
import { csvFileRecords } from "./csv-stream.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { join } from "node:path";

export interface SoqlQuery {
  /** Host of the open-data portal, e.g. "data.ct.gov". */
  domain: string;
  /** Four-by-four dataset id, e.g. "ajdm-rvz7". */
  dataset: string;
  select: string[];
  where?: string;
  group?: string[];
  /** Must give a total order over the result for paging to be stable. */
  order: string[];
}

/** SoQL text for a query, without paging. */
export function soqlText(q: SoqlQuery): string {
  const parts = [`SELECT ${q.select.join(", ")}`];
  if (q.where) parts.push(`WHERE ${q.where}`);
  if (q.group && q.group.length > 0) parts.push(`GROUP BY ${q.group.join(", ")}`);
  if (q.order.length > 0) parts.push(`ORDER BY ${q.order.join(", ")}`);
  return parts.join(" ");
}

/** The https URL of a query's CSV results; with a page, LIMIT and OFFSET are appended. */
export function soqlUrl(q: SoqlQuery, page?: { size: number; index: number }): string {
  const text =
    page === undefined
      ? `${soqlText(q)} LIMIT ${RECEIPT_LIMIT}`
      : `${soqlText(q)} LIMIT ${page.size} OFFSET ${page.size * page.index}`;
  return `https://${q.domain}/resource/${q.dataset}.csv?$query=${encodeURIComponent(text)}`;
}

/** Receipt URLs ask for every row at once, so one link reproduces a whole table. */
export const RECEIPT_LIMIT = 1_000_000;

/** A SoQL string literal, quotes doubled. */
export function soqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function countRecords(path: string): Promise<number> {
  let n = 0;
  const records = csvFileRecords(path);
  while (!(await records.next()).done) n++;
  return n;
}

/**
 * Page through a query into data/raw/checkbooks/<dir>/<name>-p<k>.csv and return the cached paths,
 * in order. Stops at the first page shorter than `pageSize`.
 */
export async function fetchSoqlPages(
  options: FetchContext,
  q: SoqlQuery,
  dir: string,
  name: string,
  pageSize = 50_000,
): Promise<string[]> {
  const paths: string[] = [];
  for (let index = 0; ; index++) {
    if (index > 10_000) throw new Error(`${name}: too many pages`);
    const rel = `${dir}/${name}-p${index}.csv`;
    const url = soqlUrl(q, { size: pageSize, index });
    await cacheFile(options, url, rel, `${name}, page ${index + 1}`);
    const abs = join(options.repoRoot, rel);
    paths.push(abs);
    if ((await countRecords(abs)) < pageSize) return paths;
  }
}

/** Every record of a paged query, streamed in order. */
export async function* pagedRecords(paths: string[]): AsyncGenerator<Record<string, string>> {
  for (const path of paths) yield* csvFileRecords(path);
}
