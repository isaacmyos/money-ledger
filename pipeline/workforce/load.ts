// Fetch (or reuse verified cached) raw files and parse them, recording each as a source.
import type { Source } from "../../schema/types.ts";
import { parseSubEst, type PopRow } from "../cities/popest.ts";
import { fetchCached, type FetchContext } from "../lib/fetch/index.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import { parseBulkTable, type BulkTable } from "./bulk.ts";
import {
  BULK_TABLES,
  FIRST_YEAR,
  LAST_YEAR,
  METHODOLOGY,
  POPULATION_FILES,
  PUBLISHED_TABLES,
  rawPath,
  SOURCE_IDS,
  TERMS,
  UNIT_YEARS,
  type PublishedScope,
} from "./config.ts";
import type { PopulationTable } from "./population.ts";
import { parseEstimatesFile, parseWorkbook, type PublishedTableLines } from "./published.ts";
import { parseUnitDirectory, parseUnitLines, type Unit, type UnitLines } from "./units.ts";

const NAME = "US Census Bureau, Annual Survey of Public Employment & Payroll";

export async function loadMethodology(options: FetchContext, sources: Source[]): Promise<void> {
  const raw = await fetchCached(
    options,
    METHODOLOGY.url,
    rawPath(METHODOLOGY.url, "docs"),
    "ASPEP 2025 methodology",
  );
  sources.push({
    id: SOURCE_IDS.methodology,
    name: NAME,
    dataset:
      "2025 methodology: reference period (pay period including March 12), definitions, full-time equivalent, sample design",
    url: METHODOLOGY.url,
    coversYear: METHODOLOGY.year,
    retrieved: raw.entry.retrieved,
    sha256: raw.entry.sha256,
    terms: TERMS,
  });
}

export async function loadBulk(
  options: FetchContext,
  sources: Source[],
): Promise<Record<PublishedScope, BulkTable>> {
  const out = {} as Record<PublishedScope, BulkTable>;
  for (const [scope, t] of Object.entries(BULK_TABLES) as [
    PublishedScope,
    (typeof BULK_TABLES)[PublishedScope],
  ][]) {
    const raw = await fetchCached(
      options,
      t.url,
      rawPath(t.url, "tables"),
      `${t.table} bulk download`,
    );
    const text = findEntry(readZip(raw.bytes), new RegExp(`^${t.table}\\.dat$`))
      .read()
      .toString("latin1");
    out[scope] = parseBulkTable(text, t.govType, FIRST_YEAR);
    sources.push({
      id: SOURCE_IDS.bulk(scope),
      name: NAME,
      dataset: `${t.table}: ${scope === "state_and_local" ? "state and local government" : "state government"} employment and March payroll by state and function, 1993-${LAST_YEAR} (data.census.gov GOVSEMPTIMESERIES.${t.table}, bulk download; table page ${t.page})`,
      url: t.url,
      coversYear: LAST_YEAR,
      retrieved: raw.entry.retrieved,
      sha256: raw.entry.sha256,
      terms: TERMS,
    });
  }
  return out;
}

export async function loadPopulation(
  options: FetchContext,
  sources: Source[],
): Promise<PopulationTable> {
  const files: { firstYear: number; lastYear: number; rows: PopRow[] }[] = [];
  for (const f of POPULATION_FILES) {
    const raw = await fetchCached(
      options,
      f.url,
      rawPath(f.url, "popest"),
      `Census city and town population estimates (${f.vintage})`,
    );
    files.push({ firstYear: f.firstYear, lastYear: f.lastYear, rows: parseSubEst(raw.bytes) });
    sources.push({
      id: f.firstYear < 2020 ? SOURCE_IDS.popest2010s : SOURCE_IDS.popest,
      name: "US Census Bureau, Population Estimates Program",
      dataset: `City and town population totals, ${f.vintage === "2020 intercensal" ? "2010-2020 intercensal estimates (SUB-EST2020INT)" : `vintage ${f.vintage} (SUB-EST${f.vintage})`}: July 1 resident population of states, counties and places`,
      url: f.url,
      coversYear: f.lastYear,
      retrieved: raw.entry.retrieved,
      sha256: raw.entry.sha256,
      terms: TERMS,
    });
  }
  const years = files.flatMap((f) =>
    Array.from({ length: f.lastYear - f.firstYear + 1 }, (_, i) => f.firstYear + i),
  );
  return {
    years,
    rowsFor(year: number) {
      const file = files.find((f) => year >= f.firstYear && year <= f.lastYear);
      if (!file) throw new Error(`No population estimates for ${year}`);
      return file.rows;
    },
  };
}

export interface UnitYearData {
  year: number;
  directory: Map<string, Unit>;
  lines: UnitLines;
  /** The zip's bytes, for the 2012 and 2013 published estimate files inside it. */
  zip: Buffer;
}

/**
 * One survey year's Individual Unit Files, keeping lines for the unit IDs `select` picks once it
 * has seen the year's directory.
 */
export async function loadUnitYear(
  options: FetchContext,
  sources: Source[],
  year: number,
  select: (directory: ReadonlyMap<string, Unit>) => ReadonlySet<string>,
): Promise<UnitYearData> {
  const y = UNIT_YEARS.find((u) => u.year === year)!;
  const raw = await fetchCached(
    options,
    y.url,
    rawPath(y.url, "units"),
    `${year} ASPEP Individual Unit Files`,
  );
  const entries = readZip(raw.bytes);
  const directory = parseUnitDirectory(
    findEntry(entries, y.idFile).read().toString("latin1"),
    year,
  );
  const wanted = select(directory);
  const lines = parseUnitLines(
    findEntry(entries, y.dataFile).read().toString("latin1"),
    year,
    (id) => wanted.has(id),
  );
  sources.push({
    id: SOURCE_IDS.units(year),
    name: NAME,
    dataset: `${year} Individual Unit Files (${y.censusOfGovernments ? "Census of Governments: every government" : "survey sample"}): employees and March payroll by government and function`,
    url: y.url,
    coversYear: year,
    retrieved: raw.entry.retrieved,
    sha256: raw.entry.sha256,
    terms: TERMS,
  });
  return { year, directory, lines, zip: raw.bytes };
}

export interface LoadedPublishedTable {
  year: number;
  sourceId: string;
  /** Lines keyed by unit item code (estimate files) or Census label (workbooks). */
  keyedBy: "item" | "label";
  lines: PublishedTableLines;
}

/** The per-year published state tables; the estimate files come from the unit-file zips. */
export async function loadPublishedTables(
  options: FetchContext,
  sources: Source[],
  unitZip: (year: number) => Buffer,
): Promise<LoadedPublishedTable[]> {
  const out: LoadedPublishedTable[] = [];
  for (const t of PUBLISHED_TABLES) {
    if (t.kind === "estimates") {
      const text = findEntry(readZip(unitZip(t.year)), t.file)
        .read()
        .toString("latin1");
      out.push({
        year: t.year,
        sourceId: SOURCE_IDS.units(t.year),
        keyedBy: "item",
        lines: parseEstimatesFile(text, t.year),
      });
      continue;
    }
    const raw = await fetchCached(
      options,
      t.url,
      rawPath(t.url, "tables"),
      `${t.year} ASPEP ${t.scope} table`,
    );
    const id = SOURCE_IDS.workbook(t.year, t.scope);
    out.push({
      year: t.year,
      sourceId: id,
      keyedBy: "label",
      lines: parseWorkbook(raw.bytes, t.scope),
    });
    sources.push({
      id,
      name: NAME,
      dataset: `${t.scope === "state_and_local" ? "State and local government" : "State government"}: employment and payroll data by state and by function, March ${t.year}`,
      url: t.url,
      coversYear: t.year,
      retrieved: raw.entry.retrieved,
      sha256: raw.entry.sha256,
      terms: TERMS,
    });
  }
  return out;
}
