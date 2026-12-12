// Cities pipeline: pick the cities, find each one's government in Census's finance files, build
// its record and "who runs what", check the totals against Census's own, and write data/.
//
//   npx tsx pipeline/cities/run.ts             fetch what is missing or changed, then build
//   npx tsx pipeline/cities/run.ts --offline   build from cached raw files only
//
// Idempotent: cached files are reused while their sha256 matches the manifest, and output files
// are rewritten only when their content changes.
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEMA_VERSION, type PlaceFile, type Source } from "../../schema/types.ts";
import { validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { MAPPING_ID } from "../census/mapping.ts";
import { STATES } from "../census/states.ts";
import { CENSUS_YEARS } from "../census/years.ts";
import { fetchRaw, type FetchOptions, type RawFile } from "../lib/download.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import {
  CITY_LIST_PATH,
  FINANCE_YEARS,
  GOV_UNITS,
  MANIFEST_PATH,
  PLACES_DIR,
  POPEST,
  PUBLISHED_CHECK,
  RAW_DIR,
  SOURCE_IDS,
  SOURCES_PATH,
  TERMS,
  unitZipUrl,
  WORKER,
} from "./config.ts";
import { COUNTY_LEVEL_GOVERNMENTS } from "./governments.ts";
import { checkCityFile } from "./invariants.ts";
import { cityList, type CityEntry, type CityList } from "./list.ts";
import { isGeneralExpenditureItem, isGeneralRevenueItem, DEBT_ITEMS } from "./mapping.ts";
import { parseSubEst, populationIn, type PopRow } from "./popest.ts";
import { parseMunicipalLines, publishedTotals, type PublishedTotals } from "./published.ts";
import { listOf, titleCase } from "./names.ts";
import { buildCityRecord, type AdjacentItems } from "./record.ts";
import { buildResponsibilities } from "./responsibilities.ts";
import { CITY_SCHOOL_SYSTEMS, checkSchoolTable, parseDependentSystems } from "./schools.ts";
import { selectCities, type CityChoice } from "./select.ts";
import {
  fiscalYearEnding,
  isCity,
  isCounty,
  parseDirectory,
  parseUnitItems,
  type Government,
  type UnitItems,
} from "./units.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const log = (line: string) => console.log(`[cities] ${line}`);
const FINANCE_NAME = "US Census Bureau, Annual Survey of State and Local Government Finances";
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

interface YearFiles {
  zip: RawFile;
  directory: Map<string, Government>;
  dataText: string;
}

async function loadYear(options: FetchOptions, year: number): Promise<YearFiles> {
  const url = unitZipUrl(year);
  const zip = await fetchRaw(
    options,
    url,
    `${RAW_DIR}/${decodeURIComponent(basename(new URL(url).pathname))}`,
    `${year} Individual Unit File`,
  );
  const entries = readZip(zip.bytes);
  const directory = parseDirectory(
    findEntry(entries, new RegExp(`^Fin_PID_${year}\\.txt$`))
      .read()
      .toString("latin1"),
    year,
  );
  const dataText = findEntry(entries, new RegExp(`^${year}FinEstDAT.*\\.txt$`))
    .read()
    .toString("latin1");
  return { zip, directory, dataText };
}

/** The city government Census reports finances for: matched by state and FIPS place code. */
function findUnit(city: CityChoice, directory: Map<string, Government>): Government | undefined {
  const codes = new Set([city.id.slice(2), city.qualifying.placeId.slice(2)]);
  const matches = [...directory.values()].filter(
    (g) => isCity(g) && g.id.startsWith(city.stateId) && codes.has(g.fipsPlace),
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

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

async function main() {
  const offline = process.argv.includes("--offline");
  const manifest = readManifest(join(REPO, MANIFEST_PATH), WORKER);
  const options: FetchOptions = {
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
    file: RawFile,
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
  const popFile = await fetchRaw(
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

  // 2. Each city's government in the newest finance year that includes it.
  const years = new Map<number, YearFiles>();
  const unitOf = new Map<string, { year: number; unit: Government }>();
  for (const year of FINANCE_YEARS) {
    const remaining = cities.filter((c) => !unitOf.has(c.id));
    if (remaining.length === 0) break;
    const files = await loadYear(options, year);
    years.set(year, files);
    for (const c of remaining) {
      const unit = findUnit(c, files.directory);
      if (unit) unitOf.set(c.id, { year, unit });
    }
  }
  const missing = cities.filter((c) => !unitOf.has(c.id));
  if (missing.length > 0) {
    throw new Error(`No Census finance unit for ${missing.map((c) => c.name).join(", ")}`);
  }
  const items = new Map<number, UnitItems>();
  for (const [year, files] of years) {
    const wanted = new Set(
      [...unitOf.values()].filter((u) => u.year === year).map((u) => u.unit.id),
    );
    if (wanted.size === 0) continue;
    items.set(year, parseUnitItems(files.dataText, year, wanted));
    addSource(
      SOURCE_IDS.units(year),
      `${year} Individual Unit File: Fin_PID_${year}.txt (directory) and the item file for each government, in thousands of dollars`,
      files.zip,
      year,
    );
  }

  // 2b. The survey year before each city's, for the missing-value rule (lib/missing.ts): the same
  // government, found by its Census ID or, failing that, by its place code.
  const before = new Map<string, { year: number; unit: Government }>();
  const wantedIn = new Map<number, Set<string>>();
  for (const c of cities) {
    const { year, unit } = unitOf.get(c.id)!;
    const y = year - 1;
    if (!CENSUS_YEARS.some((cy) => cy.year === y)) continue;
    if (!years.has(y)) years.set(y, await loadYear(options, y));
    const directory = years.get(y)!.directory;
    const same = directory.get(unit.id) ?? findUnit(c, directory);
    if (same === undefined) continue;
    before.set(c.id, { year: y, unit: same });
    wantedIn.set(y, (wantedIn.get(y) ?? new Set()).add(same.id));
  }
  const adjacentItems = new Map<number, UnitItems>();
  for (const [y, wanted] of wantedIn) {
    adjacentItems.set(y, parseUnitItems(years.get(y)!.dataText, y, wanted));
    if (!sources.some((s) => s.id === SOURCE_IDS.units(y))) {
      addSource(
        SOURCE_IDS.units(y),
        `${y} Individual Unit File: Fin_PID_${y}.txt (directory) and the item file for each government, in thousands of dollars (used to tell a field the city didn't report from a real zero)`,
        years.get(y)!.zip,
        y,
      );
    }
  }

  // 3. Cities that are also their county's government need an explicit population decision.
  const problems: string[] = [];
  for (const c of cities) {
    const { year, unit } = unitOf.get(c.id)!;
    const directory = years.get(year)!.directory;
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
  const goFile = await fetchRaw(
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

  // 5. Records.
  const places: PlaceFile[] = [];
  const entries: CityEntry[] = [];
  for (const c of cities) {
    const { year, unit } = unitOf.get(c.id)!;
    const cityItems = items.get(year)!.get(unit.id);
    if (!cityItems || cityItems.size === 0) throw new Error(`${c.name}: no items in ${year}`);
    const end = unit.fiscalYearEnd;
    if (!end) throw new Error(`${c.name}: Census lists no fiscal year end for ${unit.id}`);
    const fiscalYear = fiscalYearEnding(year, end.month);
    const fyEnds = isoDate(fiscalYear, end.month, end.day);
    const gov = COUNTY_LEVEL_GOVERNMENTS.find((g) => g.placeId === c.id);

    // Population: the place (or consolidated city), or the counties the government serves.
    let popRows: PopRow[];
    let area: string;
    if (gov?.population === "counties") {
      popRows = gov.counties.map((fips) => {
        const row = pop.find((r) => r.sumlev === "050" && r.state + r.county === fips);
        if (!row) throw new Error(`County ${fips} is missing from the estimates`);
        return row;
      });
      area = popRows.map((r) => r.name).join(", ");
    } else {
      const row = pop.find(
        (r) => (r.sumlev === "162" || r.sumlev === "170") && r.state + r.place === c.id,
      );
      if (!row) throw new Error(`${c.name}: place ${c.id} is missing from the estimates`);
      popRows = [row];
      area = `${c.name} (${row.name})`;
    }
    const population: Record<string, number> = {};
    for (let y = POPEST.firstYear; y <= POPEST.vintage; y++) {
      population[String(y)] = popRows.reduce((s, r) => s + populationIn(r, y), 0);
    }

    const responsibilities = buildResponsibilities({
      placeId: c.id,
      items: cityItems,
      surveyYear: year,
      unitsSourceId: SOURCE_IDS.units(year),
      govUnitsSourceId: SOURCE_IDS.govUnits,
      dependentSystems: dependentById,
      sheetName: GOV_UNITS.dependentSchoolsSheet,
    });

    const notes: string[] = [
      `Fiscal year ending ${MONTHS[end.month - 1]} ${end.day}, ${fiscalYear}: Census survey year ${year}, which covers fiscal years ending July 1, ${year - 1} through June 30, ${year}.`,
      `Census reports these figures for ${titleCase(unit.name)} (Census government ID ${unit.id}).`,
    ];
    if (gov) notes.push(gov.note);
    if (gov?.population === "counties") {
      notes.push(
        `This government serves all of ${listOf(popRows.map((r) => r.name))}, so per-person figures use the county's population.`,
      );
    }
    const schools = CITY_SCHOOL_SYSTEMS[c.id];
    if (schools) {
      const names = schools.systems.map((id) => titleCase(dependentById.get(id)!.name));
      notes.push(`Includes ${listOf(names)}, which Census counts as part of the city government.`);
    }
    const imputed = [...cityItems.values()].filter((i) => i.flag === "I").length;
    if (imputed > 0) {
      notes.push(
        `Census estimated ${imputed} of the ${cityItems.size} items in this record because the city did not report them.`,
      );
    }
    const prior = before.get(c.id);
    const adjacent: AdjacentItems[] = (prior === undefined ? [] : [prior]).flatMap((a) => {
      const its = adjacentItems.get(a.year)?.get(a.unit.id);
      const aEnd = a.unit.fiscalYearEnd ?? end;
      return its === undefined
        ? []
        : [
            {
              label: `Census survey ${a.year} (fiscal year ending ${MONTHS[aEnd.month - 1]} ${aEnd.day}, ${fiscalYearEnding(a.year, aEnd.month)})`,
              items: its,
            },
          ];
    });
    const record = buildCityRecord({
      placeId: c.id,
      surveyYear: year,
      fiscalYear,
      items: cityItems,
      responsibilities,
      unitsSourceId: SOURCE_IDS.units(year),
      mappingId: MAPPING_ID,
      population: {
        sourceId: SOURCE_IDS.popest,
        column: `POPESTIMATE${fiscalYear}`,
        area,
        count: population[String(fiscalYear)] ?? null,
      },
      adjacent,
      notes,
    });

    // A city that spends heavily on schools without a school system Census counts as its own
    // means the school table is incomplete.
    const k12 = record.spending.byFunction.k12_education;
    const total = record.spending.total;
    if (
      responsibilities.services.k12_schools !== "direct" &&
      k12.kind === "value" &&
      total.kind === "value" &&
      k12.amount > total.amount * 0.2
    ) {
      problems.push(
        `${c.name}: K-12 is over 20% of spending but no dependent school system is listed`,
      );
    }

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
      records: [record],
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
      const stateName = STATES.find((s) => s.fips === c.stateId)!.name;
      reasons.push(
        `Largest city in ${stateName} (${c.qualifying.name}, ${c.qualifying.population.toLocaleString("en-US")} residents on July 1, ${POPEST.selectionYear})`,
      );
    }
    entries.push({
      id: c.id,
      name: c.name,
      state: STATES.find((s) => s.fips === c.stateId)!.postal,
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
  const gs00Zip = await fetchRaw(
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
  validateSources(sources, "cities sources");
  await writeJsonIfChanged(join(REPO, SOURCES_PATH), sources);
  await writeJsonIfChanged(join(REPO, MANIFEST_PATH), sortedManifest(manifest));
  const usedYears = [...new Set(entries.map((e) => e.financeUnit.surveyYear))].join(", ");
  log(`wrote ${places.length} city files (Census survey year ${usedYears})`);
}

await main();
