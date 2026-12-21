// Workforce pipeline: state and local government employees and March payroll from the Census
// Annual Survey of Public Employment & Payroll, for 51 states (state government; state and local)
// and 64 cities, 2012 to the latest year. Reconciles every record against Census's published
// tables and writes data/workforce/.
//
//   npx tsx pipeline/workforce/run.ts              fetch what is missing or changed, then build
//   npx tsx pipeline/workforce/run.ts --offline    build from cached raw files only
//
// Idempotent: cached files are reused while their sha256 matches the manifest, manifest dates only
// change when a file changes, and output files are rewritten only when their content changes.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import {
  NO_WORKFORCE_LINE,
  publishedTotals,
  TOTAL_LINE,
  validateWorkforceFile,
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  WORKFORCE_SCHEMA_VERSION,
  workforceFunctionTable,
  type PublishedTotals,
  type WorkforceFile,
  type WorkforceRecord,
} from "../../schema/workforce.ts";
import { STATES, DC_FIPS } from "../census/states.ts";
import { cityList, type CityEntry } from "../cities/list.ts";
import type { FetchContext } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { bulkKey } from "./bulk.ts";
import { fteGap, sumProblems } from "./checks.ts";
import {
  PUBLISHED_REVISIONS,
  revisionNote,
  UNIT_GAPS,
  unitGapNote,
  type PublishedRevision,
} from "./known.ts";
import { reconcileTable, stateRowProblems } from "./reconcile.ts";
import {
  CITY_LIST_PATH,
  LAST_YEAR,
  MANIFEST_PATH,
  OUT_DIR,
  popestSourceId,
  PUBLISHED_TABLES,
  SOURCE_IDS,
  SOURCES_PATH,
  WORKER,
  YEARS,
  type PublishedScope,
} from "./config.ts";
import { identityProblems, unitByNewId } from "./identity.ts";
import { publishedTableLines, unitLines } from "./lines.ts";
import {
  loadBulk,
  loadMethodology,
  loadPopulation,
  loadPublishedTables,
  loadUnitYear,
  type UnitYearData,
} from "./load.ts";
import { LABELS, NOTES } from "./notes.ts";
import { cityPopulation, placeRow, statePopulation } from "./population.ts";
import { buildRecord } from "./record.ts";
import { stateUnitId, type Unit } from "./units.ts";
import { entryOf, must } from "../../shared/must.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const STATE_SCOPES: readonly PublishedScope[] = ["state_government", "state_and_local"];
const log = (line: string) => console.log(`[workforce] ${line}`);

/** Census's alphabetical state code (01-51) for a FIPS code: our state list is in that order. */
const alphaCode = (fips: string) =>
  String(STATES.findIndex((s) => s.fips === fips) + 1).padStart(2, "0");

/** Function lines cite the column of data/workforce/functions.json that holds their codes. */
const functionItems = (key: "aggDesc" | "item") => [`data/workforce/functions.json ${key}`];

async function main() {
  const offline = process.argv.includes("--offline");
  const manifestPath = join(REPO, MANIFEST_PATH);
  const manifest = readManifest(manifestPath, WORKER);
  const options: FetchContext = {
    repoRoot: REPO,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline,
    log,
  };
  const sources: Source[] = [];
  const problems: string[] = [];

  await loadMethodology(options, sources);
  const bulk = await loadBulk(options, sources);
  const population = await loadPopulation(options, sources);
  const cities = cityList.parse(
    JSON.parse(readFileSync(join(REPO, CITY_LIST_PATH), "utf8")),
  ).cities;

  // 1. Unit files, newest year first: the newest directory names each city's 14-character ID.
  const stateIds = new Set(STATES.map((s) => stateUnitId(alphaCode(s.fips))));
  const units = new Map<number, UnitYearData>();
  const expected = new Map<string, Unit>();
  const wanted = new Set(stateIds);
  for (const year of [...YEARS].reverse()) {
    log(`reading ${year} unit files`);
    const data = await loadUnitYear(options, sources, year, (directory) => {
      if (year === LAST_YEAR) {
        for (const c of cities) expected.set(c.id, unitByNewId(directory, c));
        for (const u of expected.values()) wanted.add(u.id);
      }
      return wanted;
    });
    // Keep the zip only for years whose published estimate files are read below.
    const keepZip = PUBLISHED_TABLES.some((t) => t.kind === "estimates" && t.year === year);
    units.set(year, keepZip ? data : { ...data, zip: Buffer.alloc(0) });
  }

  // 2. State records from Census's published time-series tables.
  const files = new Map<string, WorkforceFile>();
  for (const s of STATES) {
    const records: WorkforceRecord[] = [];
    for (const year of YEARS) {
      const people = statePopulation(population, s.fips, year);
      const pop = people === null ? null : { count: people, year, area: s.name };
      for (const scope of STATE_SCOPES) {
        const rows = bulk[scope].get(bulkKey(year, s.fips));
        const where = `${s.postal} ${scope} ${year}`;
        const sourceId = SOURCE_IDS.bulk(scope);
        const receipts = {
          totals: { sourceId, items: [TOTAL_LINE.aggDesc] },
          byFunction: { sourceId, items: functionItems("aggDesc") },
          population: pop && { sourceId: popestSourceId(year), items: [`040 ${s.fips}`] },
        };
        if (scope === "state_government" && s.fips === DC_FIPS) {
          // Census lists DC's state government only in 2017-2019, and then as all zeros.
          const nonzero = [...(rows?.values() ?? [])].some((r) => r.totalEmployees > 0);
          if (nonzero) problems.push(`${where}: Census lists state government employees for DC`);
          records.push(
            buildRecord({
              placeId: s.fips,
              scope,
              year,
              lines: "not_applicable",
              population: null,
              receipts: { ...receipts, population: null },
              notes: [NOTES.dcStateGovernment],
            }),
          );
          continue;
        }
        if (!rows) {
          problems.push(`${where}: no lines in ${sourceId}`);
          continue;
        }
        const built = publishedTableLines(rows, where);
        problems.push(...built.problems);
        records.push(
          buildRecord({
            placeId: s.fips,
            scope,
            year,
            lines: built.lines,
            population: pop,
            receipts,
            notes: [],
          }),
        );
      }
    }
    files.set(s.fips, {
      schemaVersion: WORKFORCE_SCHEMA_VERSION,
      place: { id: s.fips, kind: "state", name: s.name, stateId: null },
      records,
    });
  }

  // 3. State governments: the unit files' state rows must equal the published table.
  for (const [year, data] of units) {
    for (const s of STATES.filter((x) => x.fips !== DC_FIPS)) {
      const own = data.lines.get(stateUnitId(alphaCode(s.fips)))?.get(TOTAL_LINE.item);
      const record = must(
        entryOf(files, s.fips).records.find(
          (r) => r.year === year && r.scope === "state_government",
        ),
        `${s.postal} ${year}: a state government record`,
      );
      if (!own) {
        problems.push(`${s.postal} ${year}: no state government row in the unit files`);
        continue;
      }
      problems.push(
        ...stateRowProblems(`${s.postal} ${year} unit-file state row`, year, own, record),
      );
    }
  }

  // 4. City records from the unit files.
  for (const city of cities) {
    files.set(city.id, buildCity(city, entryOf(expected, city.id), units, population, problems));
  }

  // 5. Every record: functions add up to the totals; note where Census's FTE total differs.
  for (const file of files.values()) {
    for (const record of file.records) {
      problems.push(...sumProblems(record));
      const gap = fteGap(record);
      const total = record.totals.fullTimeEquivalent;
      if (gap !== null && gap !== 0 && total.kind === "value")
        record.notes.push(NOTES.fteGap(gap, total.amount));
    }
  }

  // 6. Reconcile against Census's per-year published state tables, every line.
  const tables = await loadPublishedTables(options, sources, (year) => entryOf(units, year).zip);
  const extract: PublishedTotals = {
    description:
      "The total line of Census's per-year published ASPEP state tables, by state FIPS: 2012 and 2013 from the 'Total - Estimates' files in the downloadable-data zips, 2020 and 2021 from the state and state-and-local workbooks. The tests reconcile data/workforce records against these.",
    tables: [],
  };
  let compared = 0;
  const revised = new Map<WorkforceRecord, PublishedRevision[]>();
  for (const t of tables) {
    const result = reconcileTable(t.year, t.keyedBy, t.lines, (scope, fips) =>
      files.get(fips)?.records.find((r) => r.year === t.year && r.scope === scope),
    );
    problems.push(...result.problems.map((p) => `${p} (${t.sourceId})`));
    compared += result.compared;
    for (const { record, revision } of result.revisions) {
      revised.set(record, [...(revised.get(record) ?? []), revision]);
    }
    for (const [scope, totals] of result.totals) {
      if (totals.size < 50)
        problems.push(`${t.year} ${scope}: only ${totals.size} states published`);
      extract.tables.push({
        year: t.year,
        scope,
        sourceId: t.sourceId,
        totals: Object.fromEntries([...totals].sort(([a], [b]) => a.localeCompare(b))),
      });
    }
  }
  extract.tables.sort((a, b) => a.year - b.year || a.scope.localeCompare(b.scope));
  for (const [record, revisions] of revised) {
    record.notes.push(revisionNote(revisions, (f) => WORKFORCE_FUNCTION_INFO[f].label));
  }
  const seen = [...revised.values()].flat();
  for (const r of PUBLISHED_REVISIONS) {
    if (!seen.includes(r)) problems.push(`Known revision no longer seen: ${JSON.stringify(r)}`);
  }
  for (const g of UNIT_GAPS) {
    const record = files.get(g.placeId)?.records.find((r) => r.year === g.year);
    if (!record) problems.push(`Known unit gap has no record: ${JSON.stringify(g)}`);
    else record.notes.push(unitGapNote(g));
  }

  if (problems.length > 0) {
    for (const p of problems) console.error(`[workforce] MISMATCH ${p}`);
    throw new Error(`Reconciliation failed: ${problems.length} problems`);
  }
  log(
    `reconciled ${compared} published lines in ${tables.length} tables (exact, but for ${PUBLISHED_REVISIONS.length} figures of one known revision)`,
  );

  // 7. Write.
  for (const [id, file] of files) {
    validateWorkforceFile(file, `${OUT_DIR}/${id}.json`);
    await writeJsonIfChanged(join(REPO, OUT_DIR, `${id}.json`), file);
  }
  await writeJsonIfChanged(
    join(REPO, OUT_DIR, "functions.json"),
    workforceFunctionTable.parse({
      description:
        "Census ASPEP function lines in data/workforce records: Census's label, unit-file item code, published-table AGG_DESC code, and the site's spending function each belongs to (docs/workforce-method.md).",
      labels: LABELS,
      functions: WORKFORCE_FUNCTIONS.map((id) => ({ id, ...WORKFORCE_FUNCTION_INFO[id] })),
      noWorkforceLine: NO_WORKFORCE_LINE,
    }),
  );
  await writeJsonIfChanged(
    join(REPO, OUT_DIR, "published-totals.json"),
    publishedTotals.parse(extract),
  );
  sources.sort((a, b) => a.id.localeCompare(b.id));
  validateSources(sources, "workforce sources");
  await writeJsonIfChanged(join(REPO, SOURCES_PATH), sources);
  await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  log(`wrote ${files.size} place files for ${YEARS[0]}-${LAST_YEAR}`);
}

function buildCity(
  city: CityEntry,
  expected: Unit,
  units: ReadonlyMap<number, UnitYearData>,
  population: Awaited<ReturnType<typeof loadPopulation>>,
  problems: string[],
): WorkforceFile {
  const records: WorkforceRecord[] = [];
  for (const year of YEARS) {
    const data = entryOf(units, year);
    const unit = data.directory.get(expected.id);
    const items = data.lines.get(expected.id);
    const people = cityPopulation(population, city, year);
    const pop = people === null ? null : { count: people, year, area: city.population.area };
    const sourceId = SOURCE_IDS.units(year);
    const receipts = {
      totals: { sourceId, items: [expected.id, TOTAL_LINE.item] },
      byFunction: { sourceId, items: functionItems("item") },
      population: pop && {
        sourceId: popestSourceId(year),
        items: city.population.fips.map(
          (f) => `${city.population.basis === "counties" ? "050" : "162/170"} ${f}`,
        ),
      },
    };
    const notes = [NOTES.unitDisclaimer];
    if (!unit || !items) {
      if (year % 5 === 2)
        problems.push(`${city.name}: no ${year} record in a Census of Governments year`);
      records.push(
        buildRecord({
          placeId: city.id,
          scope: "city_government",
          year,
          lines: "not_reported",
          population: pop,
          receipts,
          notes: [...notes, NOTES.notInFile(year)],
        }),
      );
      continue;
    }
    // Census's listed population year is stale in some files (2019 and 2020 say 2010 beside
    // later counts), so the estimates for the two years before the survey count too.
    const listedYear = Math.min(Math.max(unit.population?.year ?? year, 2010), LAST_YEAR);
    const estimates = [...new Set([listedYear, year - 1, year - 2])].flatMap((y) => {
      const rows = population.rowsFor(y);
      const at = (id: string) => placeRow(rows, id)?.population.get(y) ?? 0;
      return [at(city.id), at(city.qualifying.placeId), cityPopulation(population, city, y) ?? 0];
    });
    problems.push(...identityProblems({ city, year, unit, expected, estimates }));
    const built = unitLines(items, year, `${city.name} ${year}`);
    if (built.lines.total.fullTimeEquivalent === null) notes.push(NOTES.noFteInUnitFiles);
    const k12 =
      built.lines.byFunction.k12_instruction.fullTimeEmployees +
      built.lines.byFunction.k12_other.fullTimeEmployees;
    // A school system, not a small program: a tenth or more of the city's full-time employees.
    const k12Share = k12 / Math.max(built.lines.total.fullTimeEmployees, 1);
    if (k12Share >= 0.1) notes.push(NOTES.dependentSchools(k12Share));
    if (built.imputedFullTimeShare >= 0.5)
      notes.push(NOTES.mostlyImputed(built.imputedFullTimeShare));
    records.push(
      buildRecord({
        placeId: city.id,
        scope: "city_government",
        year,
        lines: built.lines,
        population: pop,
        receipts,
        notes,
        censusUnit: {
          id: unit.id,
          newId: unit.newId,
          name: unit.name,
          imputedFullTimeShare: built.imputedFullTimeShare,
        },
      }),
    );
  }
  return {
    schemaVersion: WORKFORCE_SCHEMA_VERSION,
    place: { id: city.id, kind: "city", name: city.name, stateId: city.id.slice(0, 2) },
    records,
  };
}

await main();
