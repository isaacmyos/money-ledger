// Public pensions pipeline: Census's Annual Survey of Public Pensions for every state (2012-2025)
// and the systems of the 64 city governments (2017-2025).
//
//   npx tsx pipeline/pensions/run.ts              fetch what is missing or changed, then build
//   npx tsx pipeline/pensions/run.ts --offline    build from cached raw files only
//
// Idempotent: cached files are reused while their sha256 matches the manifest, and output files
// are rewritten only when their content changes. The run fails unless the unit files add up to
// Census's state totals to the dollar (2017-2025) and the totals equal Census's summary tables
// (2012, 2017, 2021).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateCityPensionFile,
  validatePublishedSummary,
  validateStatePensionFile,
  type CityPensionFile,
  type PublishedSummary,
  type StatePensionFile,
} from "../../schema/pensions.ts";
import type { Source } from "../../schema/types.ts";
import { STATES } from "../census/states.ts";
import { fetchCached, type FetchContext } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { parseBulk } from "./bulk.ts";
import { citySystems } from "./cities.ts";
import { duplicateNote, findDuplicates } from "./duplicates.ts";
import { buildCityYears, expectedYears } from "./city-years.ts";
import { fundedYear } from "./funded.ts";
import { findCityGovernment, parseGovernmentDirectory, parseIdFile } from "./ids.ts";
import { summaryDifferences, unitSumProblems } from "./reconcile.ts";
import { revisionNotes, stateNotes } from "./notes.ts";
import {
  BULK_URL,
  GOVERNMENT_DIRECTORY_URL,
  IDS_URL,
  LAYOUT_URL,
  METHODOLOGY_URL,
  RECONCILIATION_YEARS,
  REVISED_YEARS,
  SUMMARY_URLS,
  SURVEY_NAME,
  SURVEY_YEARS,
  TERMS,
  UNIT_YEARS,
  rawPath,
  unitFileUrl,
} from "./sources.ts";
import { buildStateYears } from "./state-years.ts";
import { parseSummary, type SummaryYear } from "./summary.ts";
import { buildSystem, type BuiltSystem } from "./systems.ts";
import { parseUnitFile, type UnitSystem } from "./units.ts";
import { cityList } from "../cities/list.ts";
import { readJson } from "../../shared/read-json.ts";
import { entryOf, must } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MANIFEST_PATH = join(REPO, "data/raw-manifests/pensions.json");
export const PUBLISHED_PATH = "data/pensions/census-summary-tables.json";

const log = (line: string) => console.log(`[pensions] ${line}`);

interface CityEntry {
  id: string;
  name: string;
  state: string;
  slug: string;
  financeUnit: { name: string };
}

async function main() {
  const offline = process.argv.includes("--offline");
  const manifest = readManifest(MANIFEST_PATH, "pensions");
  const options: FetchContext = {
    repoRoot: REPO,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline,
    log,
  };
  const sources: Source[] = [];
  const get = async (url: string, label: string) => fetchCached(options, url, rawPath(url), label);
  const addSource = (
    id: string,
    dataset: string,
    url: string,
    year: number,
    sha: string,
    date: string,
    name = SURVEY_NAME,
  ) =>
    sources.push({
      id,
      name,
      dataset,
      url,
      coversYear: year,
      retrieved: date,
      sha256: sha,
      terms: TERMS,
    });

  // Census's state totals, and its methods.
  const bulkFile = await get(BULK_URL, "GS00PENSION bulk table");
  const bulk = parseBulk(bulkFile.bytes);
  for (const y of SURVEY_YEARS) {
    addSource(
      `census-aspp-gs00pension-${y}`,
      `State and local totals by level of government (GS00PENSION, https://data.census.gov/table/GOVSPENSIONTIMESERIES.GS00PENSION), rows for ${y}, whole dollars and persons`,
      BULK_URL,
      y,
      bulkFile.entry.sha256,
      bulkFile.entry.retrieved,
    );
  }
  for (const [url, id, dataset, label] of [
    [
      METHODOLOGY_URL,
      "census-aspp-methodology-2025",
      "2025 survey methodology: survey year and fiscal years, sample design",
      "2025 methodology",
    ],
    [
      LAYOUT_URL,
      "census-aspp-layout-2022-2025",
      "2022-2025 individual unit file layout: item codes and how they add up to the published lines",
      "2022-2025 file layout",
    ],
  ] as const) {
    const f = await get(url, label);
    addSource(id, dataset, url, 2025, f.entry.sha256, f.entry.retrieved);
  }

  // The unit files, checked against the state totals to the dollar.
  const units = new Map<number, UnitSystem[]>();
  const problems: string[] = [];
  for (const y of UNIT_YEARS) {
    const url = unitFileUrl(y);
    const f = await get(url, `${y} individual unit file`);
    const parsed = parseUnitFile(f.bytes, y, url.endsWith(".xlsx") ? "xlsx" : "dsv");
    units.set(y, parsed);
    problems.push(...unitSumProblems(y, parsed, bulk));
    addSource(
      `census-aspp-units-${y}`,
      `Individual unit file ${y}: each system's figures, government type and sampling weight, whole dollars and persons`,
      url,
      y,
      f.entry.sha256,
      f.entry.retrieved,
    );
  }

  // The summary tables: equal to the time series in the reconciliation years, revised later.
  const published: PublishedSummary = {};
  const revisions = new Map<number, ReturnType<typeof summaryDifferences>>();
  for (const y of [...RECONCILIATION_YEARS, ...REVISED_YEARS]) {
    const url = must(SUMMARY_URLS[y], `SUMMARY_URLS[${y}]`);
    const f = await get(url, `${y} summary table`);
    const summary: SummaryYear = parseSummary(f.bytes);
    const diffs = summaryDifferences(y, summary, bulk);
    if (RECONCILIATION_YEARS.includes(y)) {
      published[String(y)] = summary;
      for (const d of diffs)
        problems.push(
          `${y} ${d.fips} ${d.level} ${d.measure}: summary ${d.summary} vs GS00PENSION ${d.bulk}`,
        );
    } else revisions.set(y, diffs);
    addSource(
      `census-aspp-summary-${y}`,
      `Summary table ${y} as first published: state and local figures by state, thousands of dollars and persons`,
      url,
      y,
      f.entry.sha256,
      f.entry.retrieved,
    );
  }
  if (problems.length > 0) {
    for (const p of problems.slice(0, 40)) console.error(`[pensions] MISMATCH ${p}`);
    throw new Error(`Reconciliation failed: ${problems.length} problems`);
  }
  log(
    `unit files equal the state totals in ${UNIT_YEARS.length} years; summary tables equal them in ${RECONCILIATION_YEARS.join(", ")}`,
  );

  // Every system across the years it appears in.
  const byPid = new Map<string, UnitSystem[]>();
  for (const y of UNIT_YEARS)
    for (const u of entryOf(units, y)) byPid.set(u.pid, [...(byPid.get(u.pid) ?? []), u]);
  const systems = new Map<string, BuiltSystem>(
    [...byPid].map(([pid, us]) => [pid, buildSystem(us)]),
  );

  // One fund listed twice (duplicates.ts): noted on both listings and on the state's year; the
  // second listing stays out of funded-status sums.
  const duplicateNotes = new Map<string, string[]>(); // "fips|year" -> notes
  for (const s of STATES) {
    const inState = [...systems.values()].filter((b) => b.system.state === s.postal);
    for (const d of findDuplicates(inState.map((b) => b.system))) {
      const note = duplicateNote(d);
      for (const sys of [d.a, d.b])
        must(
          sys.years.find((y) => y.surveyYear === d.year),
          `${sys.censusId}'s survey ${d.year}`,
        ).notes.push(note);
      entryOf(systems, d.b.censusId).duplicateOf.set(d.year, d.a.censusId);
      const key = `${s.fips}|${d.year}`;
      duplicateNotes.set(key, [...(duplicateNotes.get(key) ?? []), note]);
      log(`possible duplicate: ${d.year} ${s.postal} ${d.a.censusId} ${d.b.censusId}`);
    }
  }
  const unitSources = UNIT_YEARS.map((y) => `census-aspp-units-${y}`);
  const methodSources = ["census-aspp-methodology-2025", "census-aspp-layout-2022-2025"];

  // States.
  for (const s of STATES) {
    const stateSystems = [...systems.values()]
      .filter((b) => b.system.state === s.postal && b.system.administeredBy === "state")
      .sort((a, b) => a.system.censusId.localeCompare(b.system.censusId));
    const expected = new Map(
      stateSystems.map((b) => [b, expectedYears(b.system.years.map((y) => y.surveyYear))]),
    );
    const years = buildStateYears(
      bulk,
      s.fips,
      SURVEY_YEARS,
      (y) => `census-aspp-gs00pension-${y}`,
    );
    for (const y of years) {
      y.notes.push(...revisionNotes(y.surveyYear, s.fips, revisions.get(y.surveyYear) ?? []));
      y.notes.push(...(duplicateNotes.get(`${s.fips}|${y.surveyYear}`) ?? []));
    }
    const file: StatePensionFile = {
      schemaVersion: 1,
      place: {
        id: s.fips,
        kind: "state",
        name: s.name,
        slug: s.postal.toLowerCase(),
        stateId: null,
      },
      years,
      systems: stateSystems.map((b) => b.system),
      funded: UNIT_YEARS.map((y) =>
        fundedYear(
          y,
          stateSystems
            .filter((b) => entryOf(expected, b).includes(y))
            .map((b) =>
              b.system.years.some((x) => x.surveyYear === y)
                ? { built: b }
                : { built: b, missing: true as const },
            ),
        ),
      ),
      sourceIds: [
        ...SURVEY_YEARS.map((y) => `census-aspp-gs00pension-${y}`),
        ...unitSources,
        ...[...RECONCILIATION_YEARS, ...REVISED_YEARS].map((y) => `census-aspp-summary-${y}`),
        ...methodSources,
      ],
      notes: stateNotes(s.name, years),
    };
    validateStatePensionFile(file, `data/pensions/${s.fips}.json`);
    await writeJsonIfChanged(join(REPO, `data/pensions/${s.fips}.json`), file);
  }

  // Cities: Census's parent code from its 2016 directory, then the 2019 id file.
  const idsFile = await get(IDS_URL, "2019 pension id file");
  const parents = parseIdFile(idsFile.bytes);
  addSource(
    "census-aspp-ids-2019",
    "2019 pension id file: each system's government code (pre-2017 code system), whose first nine digits name the sponsoring government",
    IDS_URL,
    2019,
    idsFile.entry.sha256,
    idsFile.entry.retrieved,
  );
  const dirFile = await get(
    GOVERNMENT_DIRECTORY_URL,
    "2016 finance individual unit file (Fin_GID_2016.txt)",
  );
  const directory = parseGovernmentDirectory(dirFile.bytes);
  addSource(
    "census-aslgf-fin-gid-2016",
    "Fin_GID_2016.txt in the 2016 Individual Unit File: every government's name, code and FIPS place",
    GOVERNMENT_DIRECTORY_URL,
    2016,
    dirFile.entry.sha256,
    dirFile.entry.retrieved,
    "US Census Bureau, Annual Survey of State and Local Government Finances",
  );
  const names = new Map<string, string[]>(
    [...byPid].map(([pid, us]) => [pid, [...new Set(us.map((u) => u.name))]]),
  );
  const cities: CityEntry[] = readJson(join(REPO, "data/cities.json"), cityList).cities;
  let attributed = 0;
  for (const c of cities) {
    const gov = findCityGovernment(directory, c.id, c.financeUnit.name);
    const refs = citySystems(c.id, gov.parentId, parents, names);
    const built = refs.flatMap((r) => {
      const b = systems.get(r.pid);
      if (!b) return []; // in the 2019 id file only; never in a 2017-2025 unit file
      if (b.system.state !== c.state)
        throw new Error(`${r.pid} is in ${b.system.state}, not ${c.state}`);
      return [{ ...b, system: { ...b.system, attribution: r.attribution } }];
    });
    attributed += built.length;
    const file: CityPensionFile = {
      schemaVersion: 1,
      place: { id: c.id, kind: "city", name: c.name, slug: c.slug, stateId: c.id.slice(0, 2) },
      censusGovernment: { name: gov.name, parentId: gov.parentId },
      systems: built.map((b) => b.system),
      years: buildCityYears(built),
      sourceIds: [
        ...unitSources,
        "census-aspp-ids-2019",
        "census-aslgf-fin-gid-2016",
        ...methodSources,
      ],
      notes: cityNotes(c.name, built.length),
    };
    validateCityPensionFile(file, `data/pensions/${c.id}.json`);
    await writeJsonIfChanged(join(REPO, `data/pensions/${c.id}.json`), file);
  }
  log(`${cities.length} cities: ${attributed} systems attributed`);

  await writeJsonIfChanged(join(REPO, PUBLISHED_PATH), validatePublishedSummary(published));
  sources.sort((a, b) => a.id.localeCompare(b.id));
  await writeJsonIfChanged(
    join(REPO, "data/sources/pensions.json"),
    stampReceipts(sources, "data/sources/pensions.json"),
  );
  await writeJsonIfChanged(MANIFEST_PATH, sortedManifest(manifest));
  log(`wrote ${STATES.length} state files and ${cities.length} city files`);
}

function cityNotes(city: string, systemCount: number): string[] {
  const scope =
    "Only systems run by the city government itself (Census files them under the city) are here. City workers in a state-administered system are counted in the state's figures, and county, school district and transit systems are separate governments.";
  return systemCount === 0
    ? [
        `Census's 2017-2025 unit files list no pension system run by the ${city} city government. ${scope}`,
      ]
    : [scope];
}

await main();
