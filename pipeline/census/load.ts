// Fetch (or reuse verified cached copies of) the raw Census files for one year and parse them.
// Shared by the run and by the reconciliation test, which reads the cache offline.
import { basename } from "node:path";
import type { Source } from "../../schema/types.ts";
import { fetchRaw, type FetchOptions } from "../lib/download.ts";
import {
  parseIntercensalStateTotals,
  parseVintageStateTotals,
  type StatePopulation,
} from "../lib/population.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import type { YearData } from "./build.ts";
import { parseStateType } from "./statetype.ts";
import { parseGs00, parseSummaryWorkbook, type PublishedTable } from "./summary.ts";
import { GS00_TABLE_PAGE, GS00_URL, POPULATION_FILES, type CensusYear } from "./years.ts";

export const TERMS = "Public domain (US government work)";
const FINANCE_NAME = "US Census Bureau, Annual Survey of State and Local Government Finances";
const POP_NAME = "US Census Bureau, Population Estimates Program";

export function rawPath(url: string, folder: string): string {
  return `data/raw/census/${folder}/${decodeURIComponent(basename(new URL(url).pathname))}`;
}

export async function loadYear(
  options: FetchOptions,
  y: CensusYear,
  gs00Text: () => Promise<string>,
  sources: Source[],
): Promise<Omit<YearData, "populationSourceId">> {
  const zip = await fetchRaw(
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
      const file = await fetchRaw(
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
    const gs00 = options.manifest.entries.find((e) => e.url === GS00_URL)!;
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

export async function loadPopulation(options: FetchOptions, sources: Source[]) {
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
    const file = await fetchRaw(options, f.url, rawPath(f.url, "popest"), f.label);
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

/** The GS00LOCALFIN.dat text, fetched and unzipped once per run. */
export function gs00Loader(options: FetchOptions): () => Promise<string> {
  let text: string | null = null;
  return async () => {
    if (text === null) {
      const zip = await fetchRaw(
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
