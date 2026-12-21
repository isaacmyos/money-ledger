// Fetch (or reuse verified cached copies of) the raw Census files for one year and parse them.
// Shared by the run and by the reconciliation test, which reads the cache offline.
import { basename } from "node:path";
import type { Source } from "../../schema/types.ts";
import { fetchCached, type FetchContext } from "../lib/fetch/index.ts";
import {
  parseIntercensalStateTotals,
  parseVintageStateTotals,
  type StatePopulation,
} from "../lib/population.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import type { YearData } from "./build.ts";
import { ASFIN_2023_URL, asfinStateTotals, gs00Totals, type OtherRelease } from "./revisions.ts";
import { parseStateType } from "./statetype.ts";
import { parseGs00, parseSummaryWorkbook, type PublishedTable } from "./summary.ts";
import { GS00_TABLE_PAGE, GS00_URL, POPULATION_FILES, type CensusYear } from "./years.ts";
import type { Manifest, RawFileEntry } from "../lib/manifest.ts";
import { must } from "../../shared/must.ts";

export const TERMS = "Public domain (US government work)";
const FINANCE_NAME = "US Census Bureau, Annual Survey of State and Local Government Finances";
const POP_NAME = "US Census Bureau, Population Estimates Program";

export function rawPath(url: string, folder: string): string {
  return `data/raw/census/${folder}/${decodeURIComponent(basename(new URL(url).pathname))}`;
}

export async function loadYear(
  options: FetchContext,
  y: CensusYear,
  gs00Text: () => Promise<string>,
  sources: Source[],
): Promise<Omit<YearData, "populationSourceId" | "otherRelease">> {
  const zip = await fetchCached(
    options,
    y.unitZipUrl,
    rawPath(y.unitZipUrl, String(y.year)),
    `${y.year} Individual Unit File`,
  );
  const entry = findEntry(readZip(zip.bytes), y.stateTypeFile);
  const items = parseStateType(entry.read().toString("latin1"), y.year, y.stateCodes);
  const unitsSourceId = `census-aslgf-units-${y.year}`;
  sources.push({
    id: unitsSourceId,
    name: FINANCE_NAME,
    dataset: `${y.year} Individual Unit File, ${entry.name.split("/").pop()} (estimates by state, level of government and item code, in thousands of dollars)`,
    url: y.unitZipUrl,
    coversYear: y.year,
    retrieved: zip.entry.retrieved,
    sha256: zip.entry.sha256,
    terms: TERMS,
  });

  let published: PublishedTable;
  let summarySourceId: (fips: string) => string;
  if (y.summary.kind === "workbook") {
    published = { sourcePart: new Map(), lines: new Map() };
    const split = y.summary.workbooks.length > 1;
    const idFor = (part: string) =>
      `census-aslgf-table1-${y.year}${split ? `-${part.toLowerCase()}` : ""}`;
    for (const wb of y.summary.workbooks) {
      const file = await fetchCached(
        options,
        wb.url,
        rawPath(wb.url, String(y.year)),
        `${y.year} Table 1 (${wb.part})`,
      );
      parseSummaryWorkbook(file.bytes, wb.part, published);
      sources.push({
        id: idFor(wb.part),
        name: FINANCE_NAME,
        dataset: `Table 1. State and Local Government Finances by Level of Government and by State: ${y.year}${split ? ` (${wb.part})` : ""}, thousands of dollars`,
        url: wb.url,
        coversYear: y.year,
        retrieved: file.entry.retrieved,
        sha256: file.entry.sha256,
        terms: TERMS,
      });
    }
    summarySourceId = (fips) => idFor(published.sourcePart.get(fips) ?? "US-WY");
  } else {
    published = parseGs00(await gs00Text(), y.year);
    const id = `census-aslgf-gs00localfin-${y.year}`;
    summarySourceId = () => id;
    const gs00 = gs00Entry(options.manifest);
    sources.push({
      id,
      name: FINANCE_NAME,
      dataset: `State and Local Government Finances by Level of Government: U.S. and States (GS00LOCALFIN, ${GS00_TABLE_PAGE}), bulk file rows for ${y.year}, thousands of dollars`,
      url: GS00_URL,
      coversYear: y.year,
      retrieved: gs00.retrieved,
      sha256: gs00.sha256,
      terms: TERMS,
    });
  }
  return { year: y, items, published, unitsSourceId, summarySourceId };
}

export async function loadPopulation(options: FetchContext, sources: Source[]) {
  const byYear = new Map<number, { population: StatePopulation; sourceId: string }>();
  const files = [
    {
      ...POPULATION_FILES.intercensal,
      parse: parseIntercensalStateTotals,
      label:
        "State intercensal estimates 2010-2020 by characteristics (sc-est2020int-alldata6.csv), summed over age, sex, race and origin",
    },
    {
      ...POPULATION_FILES.vintage2025,
      parse: parseVintageStateTotals,
      label: "State population totals, vintage 2025 (NST-EST2025-ALLDATA.csv)",
    },
  ];
  for (const f of files) {
    const file = await fetchCached(options, f.url, rawPath(f.url, "popest"), f.label);
    const population = f.parse(file.bytes.toString("utf8"));
    for (const year of f.years) {
      const sourceId = `census-popest-state-${year}`;
      byYear.set(year, { population, sourceId });
      sources.push({
        id: sourceId,
        name: POP_NAME,
        dataset: `${f.label}, July 1, ${year}`,
        url: f.url,
        coversYear: year,
        retrieved: file.entry.retrieved,
        sha256: file.entry.sha256,
        terms: TERMS,
      });
    }
  }
  return byYear;
}

/** The GS00LOCALFIN bulk table's manifest entry, which gs00Loader's first call made. */
const gs00Entry = (manifest: Manifest): RawFileEntry =>
  must(
    manifest.entries.find((e) => e.url === GS00_URL),
    "the GS00LOCALFIN download in the census manifest",
  );

/** The GS00LOCALFIN.dat text, fetched and unzipped once per run. */
export function gs00Loader(options: FetchContext): () => Promise<string> {
  let text: string | null = null;
  return async () => {
    if (text === null) {
      const zip = await fetchCached(
        options,
        GS00_URL,
        rawPath(GS00_URL, "gs00"),
        "GS00LOCALFIN bulk table",
      );
      text = findEntry(readZip(zip.bytes), /^GS00LOCALFIN\.dat$/)
        .read()
        .toString("latin1");
    }
    return text;
  };
}

/**
 * The other Census release to compare this year's totals with, if there is one (revisions.ts):
 * the newer GS00 time series for 2017-2021, the older 2023 State Government Finances table for 2023.
 */
export async function loadOtherRelease(
  options: FetchContext,
  y: CensusYear,
  gs00Text: () => Promise<string>,
  sources: Source[],
): Promise<OtherRelease | null> {
  if (y.summary.kind === "workbook" && y.year >= 2017) {
    const text = await gs00Text();
    const retrieved = gs00Entry(options.manifest).retrieved;
    return {
      label: `GS00LOCALFIN time series on data.census.gov (retrieved ${retrieved})`,
      ours: `${y.year} Table 1 workbook`,
      newer: true,
      totals: gs00Totals(text, y.year),
    };
  }
  if (y.year === 2023) {
    const file = await fetchCached(
      options,
      ASFIN_2023_URL,
      rawPath(ASFIN_2023_URL, "2023"),
      "2023 State Government Finances table",
    );
    sources.push({
      id: "census-asfin-state-totals-2023",
      name: "US Census Bureau, Annual Survey of State Government Finances",
      dataset:
        "Table 1. State Government Finances by State: 2023 (last revised September 16, 2025), thousands of dollars",
      url: ASFIN_2023_URL,
      coversYear: 2023,
      retrieved: file.entry.retrieved,
      sha256: file.entry.sha256,
      terms: TERMS,
    });
    return {
      label: "2023 State Government Finances table (September 2025)",
      ours: "GS00LOCALFIN time series on data.census.gov",
      newer: false,
      totals: asfinStateTotals(file.bytes),
    };
  }
  return null;
}
