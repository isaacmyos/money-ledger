// Cities pipeline: pick the cities, find each one's government in Census's finance files for every
// survey year 2012-2024 (checking it is the same government each year), build one record per year
// and "who runs what", check the totals against Census's own, and write data/.
//
//   npx tsx pipeline/cities/run.ts             fetch what is missing or changed, then build
//   npx tsx pipeline/cities/run.ts --offline   build from cached raw files only
//
// Idempotent: cached files are reused while their sha256 matches the manifest, and output files
// are rewritten only when their content changes.
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEMA_VERSION, type PlaceFile, type Source } from "../../schema/types.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { annotateSeries } from "../census/data-notes.ts";
import { MAPPING_ID } from "../census/mapping.ts";
import { stateByFips } from "../census/states.ts";
import { parseStateType } from "../census/statetype.ts";
import { CENSUS_YEARS, censusYear } from "../census/years.ts";
import { fetchCached, type FetchContext, type Fetched } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { MONTHS } from "../../shared/months.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import {
  CITY_LIST_PATH,
  FINANCE_YEARS,
  GOV_UNITS,
  MANIFEST_PATH,
  MUNICIPAL_LEVEL_CHECK,
  PLACES_DIR,
  POPEST,
  POPEST_2010S,
  PUBLISHED_CHECK,
  RAW_DIR,
  SERIES_YEARS,
  SOURCE_IDS,
  SOURCES_PATH,
  TERMS,
  unitZipUrl,
  WORKER,
} from "./config.ts";
import { imputedShare } from "./estimated.ts";
import { COUNTY_LEVEL_GOVERNMENTS, FISCAL_YEAR_END_OVERRIDES } from "./governments.ts";
import { identityProblems } from "./identity.ts";
import { checkCityFile } from "./invariants.ts";
import { cityList, type CityEntry, type CityList } from "./list.ts";
import {
  isGeneralExpenditureItem,
  isGeneralRevenueItem,
  DEBT_ITEMS,
  SERVICE_ITEMS,
} from "./mapping.ts";
import { parseSubEst, populationIn, type PopRow } from "./popest.ts";
import { parseMunicipalLines, publishedTotals, type PublishedTotals } from "./published.ts";
import { listOf, titleCase } from "./names.ts";
import { buildCityRecord, buildMissingRecord, type AdjacentItems } from "./record.ts";
import { buildResponsibilities } from "./responsibilities.ts";
import {
  CITY_SCHOOL_SYSTEMS,
  FORMER_CITY_SCHOOL_SYSTEMS,
  checkSchoolTable,
  parseDependentSystems,
  POST_SECONDARY,
} from "./schools.ts";
import { selectCities, type CityChoice } from "./select.ts";
import { understatementsFor } from "./understated.ts";
import {
  directoryFileFor,
  isCity,
  isCounty,
  parseDirectory,
  parseUnitItems,
  type Government,
  type UnitItems,
} from "./units.ts";
import { fiscalYearEnding } from "../../shared/census-years.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const log = (line: string) => console.log(`[cities] ${line}`);
const FINANCE_NAME = "US Census Bureau, Annual Survey of State and Local Government Finances";

interface YearFiles {
  zip: Fetched;
  entries: ReturnType<typeof readZip>;
  directoryName: string;
  directory: Map<string, Government>;
  dataText: string;
}

async function loadYear(options: FetchContext, year: number): Promise<YearFiles> {
  const url = unitZipUrl(year);
  const zip = await fetchCached(
    options,
    url,
    `${RAW_DIR}/${decodeURIComponent(basename(new URL(url).pathname))}`,
    `${year} Individual Unit File`,
  );
  const entries = readZip(zip.bytes);
  const directoryEntry = findEntry(entries, directoryFileFor(year));
  const directory = parseDirectory(directoryEntry.read().toString("latin1"), year);
  const dataText = findEntry(entries, new RegExp(`^${year}FinEstDAT.*\\.txt$`))
    .read()
    .toString("latin1");
  return {
    zip,
    entries,
    directoryName: lastOf(directoryEntry.name.split("/")),
    directory,
    dataText,
  };
}

/** The city government Census reports finances for: matched by FIPS state and place code. */
function findUnit(city: CityChoice, directory: Map<string, Government>): Government | undefined {
  const codes = new Set([city.id.slice(2), city.qualifying.placeId.slice(2)]);
  const matches = [...directory.values()].filter(
    (g) => isCity(g) && g.fipsState === city.stateId && codes.has(g.fipsPlace),
  );
  if (matches.length > 1) throw new Error(`${city.name}: several Census governments match`);
  return matches[0];
}

const sumBy = (items: Map<string, { amount: number }>, keep: (code: string) => boolean) => {
  let total = 0;
  for (const [code, item] of items) if (keep(code)) total += item.amount;
  return total;
};

function totalsOf(items: Map<string, { amount: number }>): PublishedTotals {
  return {
    generalRevenue: sumBy(items, isGeneralRevenueItem),
    generalExpenditure: sumBy(items, isGeneralExpenditureItem),
    debtOutstanding: sumBy(items, (c) => DEBT_ITEMS.includes(c)),
  };
}

/** What a city's dependent systems are, in words: its public schools, colleges, or both. */
function schoolKind(levels: readonly string[]): string {
  const colleges = levels.filter((l) => l === POST_SECONDARY).length;
  if (colleges === 0) return "the city's public schools";
  return colleges === levels.length
    ? "the city's public colleges"
    : "the city's public schools and colleges";
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

async function main() {
  const offline = process.argv.includes("--offline");
  const manifest = readManifest(join(REPO, MANIFEST_PATH), WORKER);
  const options: FetchContext = {
    repoRoot: REPO,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline,
    log,
  };
  const sources: Source[] = [];
  const addSource = (
    id: string,
    dataset: string,
    file: Fetched,
    year: number,
    name = FINANCE_NAME,
  ) =>
    sources.push({
      id,
      name,
      dataset,
      url: file.entry.url,
      coversYear: year,
      retrieved: file.entry.retrieved,
      sha256: file.entry.sha256,
      terms: TERMS,
    });

  // 1. The cities.
  const popFile = await fetchCached(
    options,
    POPEST.url,
    `${RAW_DIR}/${basename(new URL(POPEST.url).pathname)}`,
    `City and town population estimates, vintage ${POPEST.vintage}`,
  );
  addSource(
    SOURCE_IDS.popest,
    `City and town population totals, vintage ${POPEST.vintage} (SUB-EST${POPEST.vintage}), July 1 estimates for ${POPEST.firstYear}-${POPEST.vintage}`,
    popFile,
    POPEST.vintage,
    "US Census Bureau, Population Estimates Program",
  );
  const pop = parseSubEst(popFile.bytes);
  const { cities, excluded } = selectCities(pop);
  log(`selected ${cities.length} cities`);

  // The 2010s estimates, for fiscal years ending 2011-2019.
  const pop2010sFile = await fetchCached(
    options,
    POPEST_2010S.url,
    `${RAW_DIR}/${basename(new URL(POPEST_2010S.url).pathname)}`,
    "City and town intercensal population estimates, 2010-2020",
  );
  addSource(
    SOURCE_IDS.popest2010s,
    `City and town intercensal population estimates, 2010-2020 (SUB-EST2020INT), July 1 estimates for ${POPEST_2010S.firstYear}-${POPEST_2010S.lastYear}`,
    pop2010sFile,
    POPEST_2010S.lastYear,
    "US Census Bureau, Population Estimates Program",
  );
  const pop2010s = parseSubEst(pop2010sFile.bytes);
  const popRowsFor = (year: number) => (year <= POPEST_2010S.lastYear ? pop2010s : pop);

  // 2. Each city's government in every survey year, found by FIPS state and place code.
  const years = new Map<number, YearFiles>();
  for (const year of SERIES_YEARS) years.set(year, await loadYear(options, year));
  const unitsOf = new Map<string, Map<number, Government>>();
  for (const c of cities) {
    const byYear = new Map<number, Government>();
    for (const [year, files] of years) {
      const unit = findUnit(c, files.directory);
      if (unit) byYear.set(year, unit);
    }
    unitsOf.set(c.id, byYear);
  }
  // The list names the newest year that includes the city; "who runs what" comes from it.
  const unitOf = new Map<string, { year: number; unit: Government }>();
  for (const c of cities) {
    const year = FINANCE_YEARS.find((y) => entryOf(unitsOf, c.id).has(y));
    if (year !== undefined) unitOf.set(c.id, { year, unit: entryOf(entryOf(unitsOf, c.id), year) });
  }
  const missing = cities.filter((c) => !unitOf.has(c.id));
  if (missing.length > 0) {
    throw new Error(`No Census finance unit for ${missing.map((c) => c.name).join(", ")}`);
  }
  const items = new Map<number, UnitItems>();
  for (const [year, files] of years) {
    const wanted = new Set(cities.flatMap((c) => entryOf(unitsOf, c.id).get(year)?.id ?? []));
    items.set(year, parseUnitItems(files.dataText, year, wanted));
    addSource(
      SOURCE_IDS.units(year),
      `${year} Individual Unit File: ${files.directoryName} (directory) and the item file for each government, in thousands of dollars${(MUNICIPAL_LEVEL_CHECK.years as readonly number[]).includes(year) ? `; ${String(year).slice(2)}statetypepu.txt (municipal governments by state) to check Honolulu's items` : ""}`,
      files.zip,
      year,
    );
  }
  /** A city's items in a survey year, or undefined where Census has no record with items. */
  const itemsOf = (c: CityChoice, year: number) => {
    const unit = entryOf(unitsOf, c.id).get(year);
    const own = unit && entryOf(items, year).get(unit.id);
    return unit && own && own.size > 0 ? { unit, items: own } : undefined;
  };

  /** The population area's rows in one estimates file: the place, or a city-county's counties. */
  const areaRows = (c: CityChoice, rows: PopRow[]): PopRow[] => {
    const gov = COUNTY_LEVEL_GOVERNMENTS.find((g) => g.placeId === c.id);
    if (gov?.population === "counties") {
      return gov.counties.map((fips) => {
        const row = rows.find((r) => r.sumlev === "050" && r.state + r.county === fips);
        if (!row) throw new Error(`County ${fips} is missing from the estimates`);
        return row;
      });
    }
    const row = rows.find(
      (r) => (r.sumlev === "162" || r.sumlev === "170") && r.state + r.place === c.id,
    );
    if (!row) throw new Error(`${c.name}: place ${c.id} is missing from the estimates`);
    return [row];
  };

  const problems: string[] = [];

  // 2b. The same government every year: by name, county and population (identity.ts).
  for (const c of cities) {
    const expected = entryOf(unitOf, c.id).unit;
    const gov = COUNTY_LEVEL_GOVERNMENTS.find((g) => g.placeId === c.id);
    for (const [year, unit] of entryOf(unitsOf, c.id)) {
      const popYear = Math.min(
        Math.max(unit.population?.year ?? year, POPEST_2010S.firstYear),
        POPEST.vintage,
      );
      const rows = popRowsFor(popYear);
      const at = (row: PopRow | undefined) => row?.population.get(popYear) ?? 0;
      const place = (id: string) =>
        rows.find((r) => (r.sumlev === "162" || r.sumlev === "170") && r.state + r.place === id);
      const estimates = [at(place(c.id)), at(place(c.qualifying.placeId))];
      if (gov) {
        estimates.push(
          gov.counties.reduce(
            (sum, fips) =>
              sum + at(rows.find((r) => r.sumlev === "050" && r.state + r.county === fips)),
            0,
          ),
        );
      }
      problems.push(
        ...identityProblems({
          city: c.name,
          placeId: c.id,
          surveyYear: year,
          unit,
          expected,
          estimates,
        }),
      );
    }
    // Census of Governments years cover every government: a city can only be missing in a sample.
    for (const y of CENSUS_YEARS.filter((cy) => cy.censusOfGovernments)) {
      if (!itemsOf(c, y.year)) problems.push(`${c.name}: no ${y.year} record in a census year`);
    }
  }

  // 3. Cities that are also their county's government need an explicit population decision.
  for (const c of cities) {
    const { year, unit } = entryOf(unitOf, c.id);
    const directory = entryOf(years, year).directory;
    const countyGovernment = [...directory.values()].some(
      (g) => isCounty(g) && g.countyArea === unit.countyArea,
    );
    const listed = COUNTY_LEVEL_GOVERNMENTS.find((g) => g.placeId === c.id);
    if (!countyGovernment && !listed)
      problems.push(
        `${c.name}: Census lists no county government for ${unit.name}'s county area; add it to governments.ts`,
      );
    if (countyGovernment && listed)
      problems.push(
        `${c.name}: Census lists a county government, but governments.ts says there is none`,
      );
    for (const fips of listed?.counties ?? []) {
      const fipsPlace = `99${fips.slice(2)}`;
      if (
        [...directory.values()].some(
          (g) => isCounty(g) && g.id.startsWith(fips.slice(0, 2)) && g.fipsPlace === fipsPlace,
        )
      )
        problems.push(`${c.name}: Census lists a county government for ${fips}`);
    }
  }
  for (const g of COUNTY_LEVEL_GOVERNMENTS) {
    if (!cities.some((c) => c.id === g.placeId))
      problems.push(`governments.ts lists ${g.placeId}, not a selected city`);
  }

  // 4. Dependent school systems.
  const goFile = await fetchCached(
    options,
    GOV_UNITS.url,
    `${RAW_DIR}/${basename(new URL(GOV_UNITS.url).pathname)}`,
    `Census government units list, ${GOV_UNITS.year}`,
  );
  const workbook = findEntry(readZip(goFile.bytes), /^Govt_Units_\d{4}_Final\.xlsx$/).read();
  const dependent = parseDependentSystems(workbook, GOV_UNITS.dependentSchoolsSheet);
  addSource(
    SOURCE_IDS.govUnits,
    `Government Units List ${GOV_UNITS.year} (Govt_Units_${GOV_UNITS.year}_Final.xlsx), "${GOV_UNITS.dependentSchoolsSheet}" tab: school systems that are part of another government`,
    goFile,
    GOV_UNITS.year,
    "US Census Bureau, Census of Governments: Government Organization",
  );
  problems.push(...checkSchoolTable(dependent, cities));
  const dependentById = new Map(dependent.map((s) => [s.censusId, s]));

  // 5. Records: one per survey year, oldest first.
  const places: PlaceFile[] = [];
  const entries: CityEntry[] = [];
  for (const c of cities) {
    const { year, unit } = entryOf(unitOf, c.id);
    const cityItems = entryOf(items, year).get(unit.id);
    if (!cityItems || cityItems.size === 0) throw new Error(`${c.name}: no items in ${year}`);
    const override = FISCAL_YEAR_END_OVERRIDES[c.id];
    const end = override ?? unit.fiscalYearEnd;
    if (!end) throw new Error(`${c.name}: Census lists no fiscal year end for ${unit.id}`);
    const fyNote = (month: number, day: number, fy: number, y: number): string =>
      `Fiscal year ending ${MONTHS[month - 1]} ${day}, ${fy}${override ? ` (Census's directory lists ${override.censusSays})` : ""}: Census survey year ${y}, which covers fiscal years ending July 1, ${y - 1} through June 30, ${y}.`;
    const fiscalYear = fiscalYearEnding(year, end.month);
    const fyEnds = isoDate(fiscalYear, end.month, end.day);
    const gov = COUNTY_LEVEL_GOVERNMENTS.find((g) => g.placeId === c.id);

    // Population: the place (or consolidated city), or the counties the government serves; the
    // 2010s intercensal estimates through 2019, then vintage 2025.
    const popRows = areaRows(c, pop);
    const area =
      gov?.population === "counties"
        ? popRows.map((r) => r.name).join(", ")
        : `${c.name} (${firstOf(popRows).name})`;
    const population: Record<string, number> = {};
    for (let y = POPEST_2010S.firstYear; y <= POPEST.vintage; y++) {
      const rows = y <= POPEST_2010S.lastYear ? areaRows(c, pop2010s) : popRows;
      population[String(y)] = rows.reduce((s, r) => s + populationIn(r, y), 0);
    }
    const populationRef = (fy: number) => ({
      sourceId: fy <= POPEST_2010S.lastYear ? SOURCE_IDS.popest2010s : SOURCE_IDS.popest,
      column: `POPESTIMATE${fy}`,
      area,
      count: population[String(fy)] ?? null,
    });

    // From the latest year the city reported: a year Census mostly estimated can leave whole
    // services out (Salt Lake City's 2024 estimate has no utility items; QA cities-b).
    const reported = [...SERIES_YEARS]
      .reverse()
      .map((y) => ({ y, found: itemsOf(c, y) }))
      .find(({ found }) => found !== undefined && !imputedShare(found.items).mostlyEstimated);
    const respYear = reported?.y ?? year;
    const responsibilities = buildResponsibilities({
      placeId: c.id,
      items: reported?.found?.items ?? cityItems,
      surveyYear: respYear,
      unitsSourceId: SOURCE_IDS.units(respYear),
      govUnitsSourceId: SOURCE_IDS.govUnits,
      dependentSystems: dependentById,
      sheetName: GOV_UNITS.dependentSchoolsSheet,
    });

    const cityNotes: string[] = [];
    if (gov) cityNotes.push(gov.note);
    if (gov?.population === "counties") {
      cityNotes.push(
        `This government serves all of ${listOf(popRows.map((r) => r.name))}, so per-person figures use the county's population.`,
      );
    }
    const schools = CITY_SCHOOL_SYSTEMS[c.id];
    const schoolNames = (schools?.systems ?? []).map((id) =>
      titleCase(entryOf(dependentById, id).name),
    );

    const records = SERIES_YEARS.map((y) => {
      const found = itemsOf(c, y);
      if (!found) {
        const fy = fiscalYearEnding(y, end.month);
        return buildMissingRecord({
          placeId: c.id,
          surveyYear: y,
          fiscalYear: fy,
          unitsSourceId: SOURCE_IDS.units(y),
          mappingId: MAPPING_ID,
          population: populationRef(fy),
          notes: [fyNote(end.month, end.day, fy, y), ...cityNotes],
        });
      }
      const yEnd = override ?? found.unit.fiscalYearEnd;
      if (!yEnd)
        throw new Error(`${c.name}: Census lists no ${y} fiscal year end for ${found.unit.id}`);
      const fy = fiscalYearEnding(y, yEnd.month);
      const notes: string[] = [
        fyNote(yEnd.month, yEnd.day, fy, y),
        // Census's own unit name ("Charleston City"), quoted as Census's, not as the city's name.
        `Census lists this government as “${titleCase(found.unit.name)}” (Census government ID ${found.unit.id}).`,
        ...cityNotes,
      ];
      if (schoolNames.length > 0) {
        // Census's names for school systems aren't their own ("Boston City Schools"), so the note
        // says what they are and quotes Census's names (QA cities-a P14, cities-b NYC row).
        const systems = must(schools, "the city's school systems, as it has school names").systems;
        const what = schoolKind(systems.map((id) => entryOf(dependentById, id).level));
        const listed = listOf(schoolNames.map((n) => `“${n}”`));
        notes.push(
          y === year
            ? `Includes ${what}, which Census counts as part of the city government (Census lists ${schoolNames.length === 1 ? "it" : "them"} as ${listed}).`
            : `Includes ${what}, which Census's ${GOV_UNITS.year} government units list counts as part of the city government (as ${listed}).`,
        );
      }
      const former = FORMER_CITY_SCHOOL_SYSTEMS[c.id];
      if (former?.surveyYears.includes(y)) notes.push(former.note);
      const estimate = imputedShare(found.items);
      if (estimate.imputedItems > 0) {
        // "1 of the 65 items ... for it", "all 46 items ... for them" (QA cities-a P2).
        const count =
          estimate.imputedItems === estimate.totalItems
            ? `all ${estimate.totalItems} items`
            : `${estimate.imputedItems} of the ${estimate.totalItems} items`;
        notes.push(
          `Census estimated ${count} in this record; it had no survey response from the city for ${estimate.imputedItems === 1 ? "it" : "them"}.`,
        );
      }
      // The survey year before, for the missing-value rule (lib/missing.ts).
      const prior = itemsOf(c, y - 1);
      const adjacent: AdjacentItems[] = [];
      if (prior) {
        const pEnd = override ?? prior.unit.fiscalYearEnd ?? yEnd;
        adjacent.push({
          label: `Census survey ${y - 1} (fiscal year ending ${MONTHS[pEnd.month - 1]} ${pEnd.day}, ${fiscalYearEnding(y - 1, pEnd.month)})`,
          items: prior.items,
        });
      }
      const built = buildCityRecord({
        placeId: c.id,
        surveyYear: y,
        fiscalYear: fy,
        items: found.items,
        responsibilities,
        unitsSourceId: SOURCE_IDS.units(y),
        mappingId: MAPPING_ID,
        population: populationRef(fy),
        adjacent,
        notes,
      });
      return { ...built, imputedShare: estimate };
    });

    // Notes from the anomaly review (census/data-notes.ts, docs/data-anomalies.md).
    annotateSeries(
      "city",
      SERIES_YEARS.map((y, i) => ({
        record: itemAt(records, i),
        surveyYear: y,
        items: itemsOf(c, y)?.items ?? new Map(),
      })),
    );
    // Figures checked against the city's audited report and found far too low (review I1).
    for (const record of records) {
      const understates = understatementsFor(record);
      if (understates.length > 0) record.understates = understates;
    }

    // A city whose own K-12 spending is a large share of its spending, without a school system
    // Census counts as its own, means the school table is incomplete. Payments to a school
    // district (M12) don't count: they show the district is another government.
    SERIES_YEARS.forEach((y, i) => {
      const found = itemsOf(c, y);
      const total = itemAt(records, i).spending.total;
      if (!found || total.kind !== "value") return;
      const own = SERVICE_ITEMS.k12_schools.reduce(
        (sum, code) => sum + (found.items.get(code)?.amount ?? 0),
        0,
      );
      if (
        responsibilities.services.k12_schools !== "direct" &&
        !FORMER_CITY_SCHOOL_SYSTEMS[c.id]?.surveyYears.includes(y) &&
        own * 1000 > total.amount * 0.2
      ) {
        problems.push(
          `${c.name} ${y}: K-12 is over 20% of spending but no dependent school system is listed`,
        );
      }
    });

    const file: PlaceFile = {
      schemaVersion: SCHEMA_VERSION,
      place: {
        id: c.id,
        kind: "city",
        name: c.name,
        stateId: c.stateId,
        slug: c.slug,
        population,
        fiscalYear: { startMonth: (end.month % 12) + 1, endMonth: end.month },
      },
      records,
      responsibilities,
    };
    problems.push(...checkCityFile(file));
    places.push(validatePlaceFile(file, `data/places/${c.id}.json`));

    const reasons: string[] = [];
    if (c.reasons.population500k)
      reasons.push(
        `${c.qualifying.name}: ${c.qualifying.population.toLocaleString("en-US")} residents on July 1, ${POPEST.selectionYear} (500,000 or more)`,
      );
    if (c.reasons.largestInState) {
      const stateName = stateByFips(c.stateId).name;
      reasons.push(
        `Largest city in ${stateName} (${c.qualifying.name}, ${c.qualifying.population.toLocaleString("en-US")} residents on July 1, ${POPEST.selectionYear})`,
      );
    }
    entries.push({
      id: c.id,
      name: c.name,
      state: stateByFips(c.stateId).postal,
      slug: c.slug,
      reasons,
      qualifying: c.qualifying,
      financeUnit: {
        censusId: unit.id,
        name: unit.name,
        surveyYear: year,
        fiscalYear,
        fiscalYearEnds: fyEnds,
      },
      population: {
        area,
        basis: gov?.population === "counties" ? "counties" : "place",
        fips: gov?.population === "counties" ? [...gov.counties] : [c.id],
      },
      ...(gov ? { governmentNote: gov.note } : {}),
    });
  }

  // 6. Our totals against Census's published totals (Census of Governments year).
  const checkYear = PUBLISHED_CHECK.year;
  const checkFiles = years.get(checkYear) ?? (await loadYear(options, checkYear));
  const gs00Zip = await fetchCached(
    options,
    PUBLISHED_CHECK.url,
    `${RAW_DIR}/${basename(new URL(PUBLISHED_CHECK.url).pathname)}`,
    "GS00LOCALFIN bulk table",
  );
  addSource(
    SOURCE_IDS.gs00,
    `State and Local Government Finances by Level of Government (GS00LOCALFIN), municipal government rows for ${checkYear}, thousands of dollars`,
    gs00Zip,
    checkYear,
  );
  if (!sources.some((s) => s.id === SOURCE_IDS.units(checkYear))) {
    addSource(
      SOURCE_IDS.units(checkYear),
      `${checkYear} Individual Unit File (used only to check totals against Census's published ${checkYear} figures)`,
      checkFiles.zip,
      checkYear,
    );
  }
  const published = parseMunicipalLines(
    findEntry(readZip(gs00Zip.bytes), /^GS00LOCALFIN\.dat$/)
      .read()
      .toString("latin1"),
    checkYear,
  );
  const allCities = new Set([...checkFiles.directory.values()].filter(isCity).map((g) => g.id));
  const checkItems = parseUnitItems(checkFiles.dataText, checkYear, allCities);
  const byState = new Map<string, PublishedTotals>();
  for (const [id, unitItems] of checkItems) {
    const t = totalsOf(unitItems);
    const s = byState.get(id.slice(0, 2)) ?? {
      generalRevenue: 0,
      generalExpenditure: 0,
      debtOutstanding: 0,
    };
    byState.set(id.slice(0, 2), {
      generalRevenue: s.generalRevenue + t.generalRevenue,
      generalExpenditure: s.generalExpenditure + t.generalExpenditure,
      debtOutstanding: s.debtOutstanding + t.debtOutstanding,
    });
  }
  let exact = 0;
  let largestGap = 0;
  for (const [state, lines] of published) {
    const pub = publishedTotals(lines);
    const ours = byState.get(state) ?? {
      generalRevenue: 0,
      generalExpenditure: 0,
      debtOutstanding: 0,
    };
    const keys = ["generalRevenue", "generalExpenditure", "debtOutstanding"] as const;
    if (keys.every((k) => ours[k] === pub[k])) exact++;
    for (const k of keys) {
      if (pub[k] !== 0) largestGap = Math.max(largestGap, Math.abs(ours[k] - pub[k]) / pub[k]);
    }
  }
  const honoluluItems = checkItems.get(PUBLISHED_CHECK.unitId);
  const hawaii = published.get(PUBLISHED_CHECK.state);
  if (!honoluluItems || !hawaii) throw new Error("Honolulu's 2022 figures are missing");
  const honolulu = { ours: totalsOf(honoluluItems), published: publishedTotals(hawaii) };
  if (JSON.stringify(honolulu.ours) !== JSON.stringify(honolulu.published)) {
    problems.push(
      `Honolulu ${checkYear}: ours ${JSON.stringify(honolulu.ours)} vs published ${JSON.stringify(honolulu.published)}`,
    );
  }
  // Census of Governments years before 2022: Hawaii's municipal estimates, item by item, from the
  // same release as the unit file, must be Honolulu's own items.
  const honoluluId = "1517000";
  for (const y of MUNICIPAL_LEVEL_CHECK.years) {
    const cy = censusYear(y);
    const levels = parseStateType(
      findEntry(entryOf(years, y).entries, cy.stateTypeFile).read().toString("latin1"),
      y,
      cy.stateCodes,
    );
    const published = levels.get(`${MUNICIPAL_LEVEL_CHECK.state}|${MUNICIPAL_LEVEL_CHECK.level}`);
    const own = itemsOf(
      must(
        cities.find((c) => c.id === honoluluId),
        "Honolulu among the cities",
      ),
      y,
    )?.items;
    const ours = new Map([...(own ?? [])].map(([code, i]) => [code, i.amount]));
    const same =
      published !== undefined &&
      published.size === ours.size &&
      [...published].every(([code, amount]) => ours.get(code) === amount);
    if (!same) problems.push(`Honolulu ${y}: items differ from Hawaii's municipal estimates`);
    else log(`${y}: Honolulu's ${ours.size} items equal Hawaii's municipal estimates exactly`);
  }
  log(
    `${checkYear} municipal totals: ${exact} of ${published.size} states match Census's published totals exactly; largest gap ${(largestGap * 100).toFixed(2)}%`,
  );

  if (problems.length > 0) {
    for (const p of problems) console.error(`[cities] PROBLEM ${p}`);
    throw new Error(`Cities pipeline failed: ${problems.length} problems`);
  }

  // 7. Write.
  for (const file of places) {
    await writeJsonIfChanged(join(REPO, PLACES_DIR, `${file.place.id}.json`), file);
  }
  const list: CityList = cityList.parse({
    criteria: [
      `Every incorporated place with at least 500,000 residents on July 1, ${POPEST.selectionYear}, by Census's vintage ${POPEST.vintage} city and town estimates. Consolidated cities are ranked by their balance, as Census ranks them.`,
      "Plus the largest incorporated place in each state.",
      "Hawaii has no incorporated places; its largest city government, the City and County of Honolulu, is included.",
      "The District of Columbia is covered with the states.",
      `Each city's finances come from the newest Census finance survey year that includes its government (${FINANCE_YEARS.join(", then ")}).`,
    ],
    populationSourceId: SOURCE_IDS.popest,
    cities: entries,
    excluded,
    publishedCheck: {
      description: `Census publishes city government totals only summed by state, for Census of Governments years. Hawaii's ${checkYear} municipal total is the City and County of Honolulu alone, so it must equal our ${checkYear} Honolulu totals exactly. For every state, the sum of all city governments in the ${checkYear} unit file is also compared; differences come from Census revisions published after the unit file.`,
      sourceId: SOURCE_IDS.gs00,
      year: checkYear,
      honolulu,
      statesExact: exact,
      statesCompared: published.size,
      largestStateGapPercent: Math.round(largestGap * 10000) / 100,
    },
  });
  await writeJsonIfChanged(join(REPO, CITY_LIST_PATH), list);
  sources.sort((a, b) => a.id.localeCompare(b.id));
  await writeJsonIfChanged(join(REPO, SOURCES_PATH), stampReceipts(sources, SOURCES_PATH));
  await writeJsonIfChanged(join(REPO, MANIFEST_PATH), sortedManifest(manifest));
  const usedYears = [...new Set(entries.map((e) => e.financeUnit.surveyYear))].join(", ");
  const reported = places.reduce(
    (n, f) => n + f.records.filter((r) => r.revenue.total.kind === "value").length,
    0,
  );
  log(
    `wrote ${places.length} city files: survey years ${SERIES_YEARS[0]}-${SERIES_YEARS.at(-1)}, ${reported} of ${places.length * SERIES_YEARS.length} city-years in Census's files; the list names survey year ${usedYears}`,
  );
}

await main();
