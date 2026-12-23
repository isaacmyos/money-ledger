// Refresh the federal overview data from Treasury Fiscal Data (MTS, MSPD) and Census.
// Usage: npx tsx pipeline/federal/run.ts [--offline]
// Idempotent: unchanged upstream responses produce byte-identical files and manifest.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Source } from "../../schema/types.ts";
import {
  buildPlace,
  buildPlaceFile,
  buildYear,
  buildYtdYear,
  mspdSourceId,
  mtsMonthSourceId,
  mtsSourceId,
} from "./build.ts";
import { parseIntercensalStateTotals } from "../lib/population.ts";
import { POPULATION_FILES } from "../census/years.ts";
import {
  CENSUS_2025_URL,
  FEDERAL_DIR,
  FIRST_FISCAL_YEAR,
  MANIFEST_FILE,
  MSPD_DATASET_PAGE,
  MTS_DATASET_PAGE,
  PLACE_FILE,
  ROOT,
  SOURCES_FILE,
  TERMS,
} from "./config.ts";
import type { FetchContext } from "../lib/fetch/index.ts";
import { parseApiPage, recordedGet } from "./fetcher.ts";
import { readFederalManifest, saveFederalManifest } from "./manifest.ts";
import { parseCensusNational, parseDebtHeldByPublic, parseTable1, parseTable9 } from "./parse.ts";
import {
  MSPD_T1,
  MTS_T9,
  fiscalMonthsThrough,
  fiscalYearEnd,
  fiscalYearOf,
  latestRecordDateUrl,
  monthLabel,
  mspdUrl,
  sameMonthLastYear,
  table1Url,
  table9Url,
} from "./requests.ts";
import type { FunctionsFile, SummaryFile, SummaryYear, YtdFile } from "./types.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

function writeIfChanged(path: string, content: string): void {
  if (existsSync(path) && readFileSync(path, "utf8") === content) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

async function main(): Promise<void> {
  const ctx: FetchContext = {
    repoRoot: ROOT,
    manifest: readFederalManifest(MANIFEST_FILE),
    today: new Date().toISOString().slice(0, 10),
    offline: process.argv.includes("--offline"),
    // Treasury posts each month's statement on its own schedule: an online run always asks.
    maxAgeDays: 0,
  };
  const rows = async (url: string, label: string, partial = false) =>
    parseApiPage(await recordedGet(ctx, url, label), url, partial).data;
  const sources: Source[] = [];
  const addSource = (
    id: string,
    name: string,
    dataset: string,
    url: string,
    coversYear: number,
  ): void => {
    const entry = ctx.manifest.entries.find((e) => e.url === url);
    if (!entry) throw new Error(`No manifest entry for ${url}`);
    sources.push({
      id,
      name,
      dataset,
      url,
      coversYear,
      retrieved: entry.retrieved,
      sha256: entry.sha256,
      terms: TERMS,
    });
  };

  const latestMts = (await rows(latestRecordDateUrl(MTS_T9), "MTS latest record date", true))[0]
    ?.record_date;
  const latestMspd = (await rows(latestRecordDateUrl(MSPD_T1), "MSPD latest record date", true))[0]
    ?.record_date;
  if (!latestMts || !latestMspd) throw new Error("Could not find the latest record dates");
  const currentFiscalYear = fiscalYearOf(latestMts);
  const lastCompleteYear = fiscalYearOf(latestMts) - (latestMts.slice(5, 7) === "09" ? 0 : 1);

  const records = [];
  const functionFiles: FunctionsFile[] = [];
  const summaryYears: SummaryYear[] = [];
  // 2015-2019: the 2010-2020 intercensal state estimates summed over the 50 states and DC, the
  // series the state pages use. Like vintage 2025 it rests on the 2020 Census, so there is no step
  // at 2020 (vintage 2019's national 2019 total was 0.6% lower).
  const population = new Map<number, number>();
  const intercensal = parseIntercensalStateTotals(
    await recordedGet(
      ctx,
      POPULATION_FILES.intercensal.url,
      "Census intercensal state estimates 2010-2020 (sc-est2020int-alldata6.csv)",
    ),
  );
  if (intercensal.size !== 51) throw new Error(`Intercensal file has ${intercensal.size} states`);
  for (const byYear of intercensal.values()) {
    for (const [year, count] of byYear) {
      if (year < 2020) population.set(year, (population.get(year) ?? 0) + count);
    }
  }
  for (const [year, count] of parseCensusNational(
    await recordedGet(ctx, CENSUS_2025_URL, "Census population estimates, vintage 2025, national"),
  )) {
    if (year >= 2020) population.set(year, count);
  }
  addSource(
    "census-popest-intercensal-2020",
    "US Census Bureau, Population Estimates Program",
    "State intercensal estimates 2010-2020 (sc-est2020int-alldata6.csv), July 1 estimates for 2015-2019, summed over the 50 states and DC",
    POPULATION_FILES.intercensal.url,
    2020,
  );
  addSource(
    "census-popest-2025",
    "US Census Bureau, Population Estimates Program",
    "National totals, vintage 2025 (NST-EST2025-ALLDATA), July 1 estimates for 2020-2025",
    CENSUS_2025_URL,
    2025,
  );

  for (let fiscalYear = FIRST_FISCAL_YEAR; fiscalYear <= lastCompleteYear; fiscalYear++) {
    const end = fiscalYearEnd(fiscalYear);
    const t9Url = table9Url(end);
    const table9 = parseTable9(
      await rows(
        t9Url,
        `MTS Table 9, September ${fiscalYear} report (full fiscal year ${fiscalYear})`,
      ),
    );
    const table1 = parseTable1(
      await rows(table1Url(end), `MTS Table 1, September ${fiscalYear} report`),
    );
    const yearTotals = table1.get(fiscalYear);
    if (
      !yearTotals ||
      yearTotals.yearToDate.receiptsCents !== table9.receiptsTotal.fytdCents ||
      yearTotals.yearToDate.outlaysCents !== table9.outlaysTotal.fytdCents
    ) {
      throw new Error(`FY${fiscalYear}: MTS Table 1 and Table 9 disagree on totals`);
    }
    const debtUrl = mspdUrl(end);
    const debt = parseDebtHeldByPublic(
      await rows(debtUrl, `MSPD Table 1, September ${fiscalYear}`),
    );

    const { record, functions } = buildYear({ fiscalYear, table9, debt });
    records.push(record);
    functionFiles.push(functions);
    summaryYears.push({
      fiscalYear,
      receipts: functions.totalReceipts.amount,
      outlays: functions.totalOutlays.amount,
      balance: functions.totalReceipts.amount - functions.totalOutlays.amount,
      debtHeldByPublic: { asOf: debt.recordDate, amount: debt.dollars },
      population: population.get(fiscalYear) ?? null,
    });
    addSource(
      mtsSourceId(fiscalYear),
      "US Treasury, Bureau of the Fiscal Service, Monthly Treasury Statement",
      `Table 9. Summary of Receipts by Source, and Outlays by Function of the U.S. Government (September ${fiscalYear} report; dataset page ${MTS_DATASET_PAGE})`,
      t9Url,
      fiscalYear,
    );
    addSource(
      mspdSourceId(fiscalYear),
      "US Treasury, Bureau of the Fiscal Service, Monthly Statement of the Public Debt",
      `Table 1. Summary of Treasury Securities Outstanding, September ${fiscalYear} (dataset page ${MSPD_DATASET_PAGE})`,
      debtUrl,
      fiscalYear,
    );
  }

  const populationByYear = Object.fromEntries(
    summaryYears
      .filter((year) => year.population !== null)
      .map((year) => [String(year.fiscalYear), year.population as number]),
  );

  const latestDebt = parseDebtHeldByPublic(
    await rows(mspdUrl(latestMspd), `MSPD Table 1, latest (${latestMspd})`),
  );
  const summary: SummaryFile = {
    basis: "treasury_mts",
    outlaysBasis: "net",
    years: summaryYears,
    latestDebtHeldByPublic: { asOf: latestDebt.recordDate, amount: latestDebt.dollars },
    notes: [
      "Outlays are net outlays, matching the official budget totals. The deficit is outlays minus receipts.",
      "Debt is held by the public at the stated date (Monthly Statement of the Public Debt); it excludes what the government owes its own trust funds.",
      "Population is the Census Bureau's July 1 estimate within the fiscal year (July 1 falls inside October-September). 2015-2019 are the 2010-2020 intercensal estimates summed over the 50 states and DC, the same series as the state pages; 2020 on are vintage 2025. Both rest on the 2020 Census, so there is no step between 2019 and 2020. A year with no estimate yet is null.",
    ],
  };

  const latestT1 = parseTable1(
    await rows(table1Url(latestMts), `MTS Table 1, latest (${latestMts})`),
  );
  const latestT9 = parseTable9(
    await rows(table9Url(latestMts), `MTS Table 9, latest (${latestMts})`),
  );
  const yearAgoDate = sameMonthLastYear(latestMts);
  const yearAgoT9 = parseTable9(
    await rows(table9Url(yearAgoDate), `MTS Table 9, same month a year earlier (${yearAgoDate})`),
  );
  const calendarMonth = Number(latestMts.slice(5, 7));
  const months = fiscalMonthsThrough(calendarMonth);
  const currentT1 = latestT1.get(currentFiscalYear);
  const priorT1 = latestT1.get(currentFiscalYear - 1);
  const twoBackT1 = parseTable1(
    await rows(table1Url(yearAgoDate), `MTS Table 1, same month a year earlier (${yearAgoDate})`),
  ).get(currentFiscalYear - 2);
  if (!currentT1 || !priorT1 || !twoBackT1)
    throw new Error("MTS Table 1 does not cover the three fiscal years needed for year-over-year");

  const monthName = (date: string) => monthLabel(date);
  const ytdSources: [string, string, string, string][] = [
    [
      mtsMonthSourceId("t1", latestMts),
      "Table 1. Summary of Receipts, Outlays, and the Deficit/Surplus",
      table1Url(latestMts),
      latestMts,
    ],
    [
      mtsMonthSourceId("t9", latestMts),
      "Table 9. Summary of Receipts by Source, and Outlays by Function",
      table9Url(latestMts),
      latestMts,
    ],
    [
      mtsMonthSourceId("t1", yearAgoDate),
      "Table 1. Summary of Receipts, Outlays, and the Deficit/Surplus",
      table1Url(yearAgoDate),
      yearAgoDate,
    ],
    [
      mtsMonthSourceId("t9", yearAgoDate),
      "Table 9. Summary of Receipts by Source, and Outlays by Function",
      table9Url(yearAgoDate),
      yearAgoDate,
    ],
  ];
  for (const [id, table, url, date] of ytdSources) {
    addSource(
      id,
      "US Treasury, Bureau of the Fiscal Service, Monthly Treasury Statement",
      `${table} (${monthName(date)} report; dataset page ${MTS_DATASET_PAGE})`,
      url,
      fiscalYearOf(date),
    );
  }
  const ytd: YtdFile = {
    basis: "treasury_mts",
    outlaysBasis: "net",
    currentFiscalYear,
    dataThrough: latestMts,
    dataThroughLabel: monthLabel(latestMts),
    monthsReported: months.length,
    years: [
      buildYtdYear(currentT1, months, latestT9, "current"),
      buildYtdYear(priorT1, months, latestT9, "prior"),
      buildYtdYear(twoBackT1, months, yearAgoT9, "prior"),
    ],
    sourceIds: ytdSources.map(([id]) => id),
    notes: [
      `Data through ${monthLabel(latestMts)}: the first ${months.length} month(s) of fiscal year ${currentFiscalYear} (October start), with the same months of the two prior fiscal years for comparison.`,
      "Outlays are net outlays. Monthly figures are what Treasury reported in the latest Monthly Treasury Statement and can be revised in later reports; we update them when Treasury publishes a new one.",
      "Month-to-month swings are partly calendar effects: when the 1st of a month falls on a weekend, payments move into the previous month.",
      "The deficit is net outlays minus receipts.",
    ],
  };
  const place = buildPlace(populationByYear);
  writeIfChanged(PLACE_FILE, json(buildPlaceFile(place, records)));
  writeIfChanged(join(FEDERAL_DIR, "summary.json"), json(summary));
  writeIfChanged(join(FEDERAL_DIR, "ytd.json"), json(ytd));
  writeIfChanged(
    SOURCES_FILE,
    json(
      stampReceipts(
        sources.sort((a, b) => a.id.localeCompare(b.id)),
        SOURCES_FILE,
      ),
    ),
  );
  for (const file of functionFiles)
    writeIfChanged(join(FEDERAL_DIR, `functions-${file.fiscalYear}.json`), json(file));
  saveFederalManifest(MANIFEST_FILE, ctx.manifest);
  console.log(
    `Federal data written: FY${FIRST_FISCAL_YEAR}-FY${lastCompleteYear}, year to date through ${ytd.dataThroughLabel}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
