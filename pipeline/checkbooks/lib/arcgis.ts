// The table totals the ArcGIS checkbooks check themselves against: a statistics query that counts
// and sums the payments table on the City's server (pipeline/lib/arcgis.ts builds its URL).
import { join } from "node:path";
import { z } from "zod";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { arcgisStatsAnswer, readArcgis, readArcgisRows } from "../../lib/arcgis.ts";
import { parseCents } from "../../lib/money.ts";

export interface TableTotal {
  lines: number;
  cents: number;
}

/** `lines` and `total`; the sum is null when the table has no rows. */
const totalRow = z.object({ lines: z.number(), total: z.number().nullable() });

/** The service sums in floating point; its total is rounded to the cent here. */
const toTotal = (a: z.infer<typeof totalRow>): TableTotal => ({
  lines: a.lines,
  cents: parseCents((a.total ?? 0).toFixed(2)),
});

/** A statistics answer with one row, `lines` and `total`. */
export function readTableTotal(path: string): TableTotal {
  const a = readArcgisRows(path, totalRow)[0];
  if (a === undefined) throw new Error(`${path}: statistics query failed`);
  return toTotal(a);
}

/** A statistics answer with one row per fiscal year (`fiscal_year`, `lines`, `total`). */
export function readTableTotals(path: string): Map<number, TableTotal> {
  const rows = readArcgisRows(path, totalRow.extend({ fiscal_year: z.number() }));
  if (rows.length === 0) throw new Error(`${path}: statistics query failed`);
  return new Map(rows.map((a) => [a.fiscal_year, toTotal(a)]));
}

/**
 * A checkbook read as a public record with no license fails once its ArcGIS item states a license
 * or credit, so a person can check the place's terms (`terms` names that setting).
 */
export function checkNoLicense(
  item: { licenseInfo?: string | null; accessInformation?: string | null },
  terms: string,
): void {
  if ((item.licenseInfo ?? "").trim() !== "" || (item.accessInformation ?? "").trim() !== "")
    throw new Error(`The item now states a license or credit: check ${terms}`);
}

/** One row of a statistics answer: its group fields and its statistics. */
export type StatsRow = Record<string, string | number | null>;

/**
 * The rows of a cached statistics answer. The service upper-cases the names of statistic fields,
 * so they are lower-cased here; the group fields (`groupFields`) keep the table's spelling.
 */
export function readStats(
  path: string,
  groupFields: ReadonlySet<string>,
): { rows: StatsRow[]; exceeded: boolean } {
  const json = readArcgis(path, arcgisStatsAnswer);
  const rows = json.features.map((f) =>
    Object.fromEntries(
      Object.entries(f.attributes).map(([k, v]) => [groupFields.has(k) ? k : k.toLowerCase(), v]),
    ),
  );
  return { rows, exceeded: json.exceededTransferLimit === true };
}

/** A sum the service computed in floating point, to the cent. */
export const statCents = (v: string | number | null | undefined): number =>
  parseCents(Number(v ?? 0).toFixed(2));

/** A group field's value as text: "" for none. */
export const statText = (v: string | number | null | undefined): string =>
  typeof v === "string" ? v : v === null || v === undefined ? "" : String(v);

/** A count and sum from a statistics row (`lines`, `total`). */
export interface StatSum {
  lines: number;
  cents: number;
}

export const statSum = (r: StatsRow): StatSum => ({
  lines: Number(r.lines),
  cents: statCents(r.total),
});

/** A grouped statistics query, read page by page. */
export interface StatsPages {
  url: (page: number) => string;
  /** Where a page is cached, repo-relative. */
  path: (page: number) => string;
  label: string;
  groupFields: ReadonlySet<string>;
  /** The service's page size: a shorter page is the last. */
  pageSize: number;
  /** More pages than this is an error. */
  maxPages: number;
}

/** Every page of a grouped statistics query, cached, each row read by `read`. */
export async function statsPages<T>(
  ctx: FetchContext,
  q: StatsPages,
  read: (r: StatsRow) => T,
): Promise<{ groups: T[]; pages: number }> {
  const groups: T[] = [];
  for (let page = 1; ; page++) {
    const path = q.path(page);
    await cacheFile(ctx, q.url(page), path, `${q.label} page ${page}`);
    const { rows, exceeded } = readStats(join(ctx.repoRoot, path), q.groupFields);
    groups.push(...rows.map(read));
    if (rows.length < q.pageSize && !exceeded) return { groups, pages: page };
    if (page > q.maxPages) throw new Error(`${q.label}: more than ${q.maxPages} pages`);
  }
}

/** The counts and sums of several statistics rows, added. */
export const addStats = (rows: readonly StatSum[]): StatSum => ({
  lines: rows.reduce((s, r) => s + r.lines, 0),
  cents: rows.reduce((s, r) => s + r.cents, 0),
});
