// Census state finance pipeline: download (or reuse verified cached) raw files, build a record per
// state, year and scope, reconcile against Census's published totals, and write data/.
//
//   npm run refresh -- census             fetch what is missing or changed, build, check and test
//   npm run refresh -- census --offline   build from cached raw files only
//   npx tsx pipeline/census/run.ts [--offline]   this script alone
//
// Idempotent: cached files are reused while their sha256 matches the manifest, manifest dates only
// change when a file changes, and output files are rewritten only when their content changes.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PlaceFile, Source } from "../../schema/types.ts";
import { SCHEMA_VERSION } from "../../schema/types.ts";
import { validateMapping } from "../../schema/mappings.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { fetchCached, type FetchContext } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { buildRecord, failedChecks, type Check, type YearData } from "./build.ts";
import { annotateSeries, stateSeries } from "./data-notes.ts";
import { checkRecordInvariants } from "./invariants.ts";
import { applyMissingRule, type Built, type MissingChange } from "./missing.ts";
import { gs00Loader, loadOtherRelease, loadPopulation, loadYear, rawPath, TERMS } from "./load.ts";
import { MAPPING_ID, mappingTable, type CensusScope } from "./mapping.ts";
import { itemKey } from "./statetype.ts";
import { type PublishedExtract, publishedExtractEntry } from "./published.ts";
import { DC_FISCAL_YEAR_SOURCE, FISCAL_YEAR_SOURCE, STATES } from "./states.ts";
import { CENSUS_YEARS, LATEST_YEAR } from "./years.ts";
import { entryOf, firstOf } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MANIFEST_PATH = join(REPO, "data/raw-manifests/census.json");
/** Date the DC Code page was read; it is a web page, so it has no fixed fingerprint. */
const DC_CODE_CHECKED = "2026-12-12";
const SCOPES: readonly CensusScope[] = ["state_government", "state_and_local"];

const log = (line: string) => console.log(`[census] ${line}`);

async function main() {
  const offline = process.argv.includes("--offline");
  const manifest = readManifest(MANIFEST_PATH, "census");
  const options: FetchContext = {
    repoRoot: REPO,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline,
    log,
  };
  const sources: Source[] = [];

  const methodology = await fetchCached(
    options,
    FISCAL_YEAR_SOURCE,
    rawPath(FISCAL_YEAR_SOURCE, "docs"),
    "2018 state finance methodology (state fiscal years)",
  );
  sources.push(
    {
      id: "census-asfin-methodology-2018",
      name: "US Census Bureau, Annual Survey of State Government Finances",
      dataset: "2018 methodology: state fiscal-year ending dates",
      url: FISCAL_YEAR_SOURCE,
      coversYear: 2018,
      retrieved: methodology.entry.retrieved,
      sha256: methodology.entry.sha256,
      terms: TERMS,
    },
    {
      id: "dc-code-1-204-41",
      name: "Council of the District of Columbia, D.C. Code",
      dataset: "§ 1-204.41. Fiscal year (October 1 to September 30)",
      url: DC_FISCAL_YEAR_SOURCE,
      coversYear: 2024,
      retrieved: DC_CODE_CHECKED,
      sha256: null,
      terms: "Public domain (government edict)",
    },
  );

  const gs00Text = gs00Loader(options);

  const population = await loadPopulation(options, sources);
  const places = new Map<string, PlaceFile>();
  for (const s of STATES) {
    places.set(s.fips, {
      schemaVersion: SCHEMA_VERSION,
      place: {
        id: s.fips,
        kind: "state",
        name: s.name,
        stateId: null,
        slug: s.postal.toLowerCase(),
        population: {},
        fiscalYear: { ...s.fiscalYear },
      },
      records: [],
      responsibilities: null,
    });
  }

  const checks: Check[] = [];
  const extract: PublishedExtract = {};
  const builtBySeries = new Map<string, Built[]>();
  /** "fips scope year" -> debt issued for private borrowers (44T), thousands. */
  const rawItems = new Map<string, ReadonlyMap<string, number>>();
  for (const y of CENSUS_YEARS) {
    log(`building ${y.year}`);
    const pop = population.get(y.year);
    if (!pop) throw new Error(`No population source for ${y.year}`);
    const data: YearData = {
      ...(await loadYear(options, y, gs00Text, sources)),
      populationSourceId: pop.sourceId,
      otherRelease: await loadOtherRelease(options, y, gs00Text, sources),
    };
    for (const s of STATES) {
      const file = entryOf(places, s.fips);
      const people = pop.population.get(s.fips)?.get(y.year);
      if (people !== undefined) file.place.population[String(y.year)] = people;
      for (const scope of SCOPES) {
        const built = buildRecord(data, s.fips, scope);
        file.records.push(built.record);
        checks.push(...built.checks);
        const key = `${s.fips} ${scope}`;
        builtBySeries.set(key, [...(builtBySeries.get(key) ?? []), built]);
        rawItems.set(`${key} ${y.year}`, data.items.get(itemKey(s.fips, scope)) ?? new Map());
        publishedExtractEntry(extract, data, s.fips, scope, built.totals);
      }
    }
  }

  // Missing is never zero: fields a government plainly didn't report (lib/missing.ts).
  const changed: MissingChange[] = [];
  for (const [key, built] of builtBySeries) {
    const file = entryOf(places, firstOf(key.split(" ")));
    changed.push(...applyMissingRule(built, file.place.population, (y) => `Census's ${y} figures`));
  }
  for (const c of changed) log(`not reported: ${c.year} ${c.placeId} ${c.scope} ${c.path}`);
  log(`${changed.length} fields not reported rather than zero`);

  // Notes from the anomaly review (data-notes.ts, docs/data-anomalies.md).
  for (const [key, built] of builtBySeries) {
    const records = built.map((b) => b.record);
    annotateSeries(
      "state",
      stateSeries(records, (year) => rawItems.get(`${key} ${year}`)),
    );
  }

  const failed = failedChecks(checks);
  const problems = [...places.values()].flatMap((p) => p.records.flatMap(checkRecordInvariants));
  for (const c of failed) {
    problems.push(
      `${c.year} ${c.fips} ${c.scope} ${c.label}: items ${c.ours} vs published ${c.published} (thousands; rounding allows ${c.bound})`,
    );
  }
  if (problems.length > 0) {
    for (const p of problems.slice(0, 50)) console.error(`[census] MISMATCH ${p}`);
    throw new Error(`Reconciliation failed: ${problems.length} problems`);
  }
  const exact = checks.filter((c) => c.ours === c.published).length;
  log(`reconciled ${checks.length} published lines (${exact} exact, the rest within rounding)`);

  for (const [fips, file] of places) {
    validatePlaceFile(file, `data/places/${fips}.json`);
    await writeJsonIfChanged(join(REPO, `data/places/${fips}.json`), file);
  }

  sources.sort((a, b) => a.id.localeCompare(b.id));
  await writeJsonIfChanged(
    join(REPO, "data/sources/census.json"),
    stampReceipts(sources, "data/sources/census.json"),
  );
  await writeJsonIfChanged(join(REPO, "data/census/published-lines.json"), extract);
  await writeJsonIfChanged(
    join(REPO, `data/mappings/${MAPPING_ID}.json`),
    validateMapping(mappingTable(), MAPPING_ID),
  );
  await writeJsonIfChanged(MANIFEST_PATH, sortedManifest(manifest));
  log(`wrote ${places.size} place files for ${firstOf(CENSUS_YEARS).year}-${LATEST_YEAR}`);
}

await main();
