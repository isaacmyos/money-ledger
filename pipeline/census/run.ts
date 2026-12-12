// Census state finance pipeline: download (or reuse verified cached) raw files, build a record per
// state, year and scope, reconcile against Census's published totals, and write data/.
//
//   npm run pipeline:census              fetch what is missing or changed, then build
//   npm run pipeline:census -- --offline  build from cached raw files only
//
// Idempotent: cached files are reused while their sha256 matches the manifest, manifest dates only
// change when a file changes, and output files are rewritten only when their content changes.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { IndexEntry, PlaceFile, Source } from "../../schema/types.ts";
import { SCHEMA_VERSION } from "../../schema/types.ts";
import { validateIndex, validatePlaceFile, validateSources } from "../../schema/validate.ts";
import { fetchRaw, type FetchOptions } from "../lib/download.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import { buildRecord, failedChecks, type Check, type YearData } from "./build.ts";
import { checkRecordInvariants } from "./invariants.ts";
import { gs00Loader, loadPopulation, loadYear, rawPath, TERMS } from "./load.ts";
import type { CensusScope } from "./mapping.ts";
import { type PublishedExtract, publishedExtractEntry } from "./published.ts";
import { DC_FISCAL_YEAR_SOURCE, FISCAL_YEAR_SOURCE, STATES } from "./states.ts";
import { CENSUS_YEARS, LATEST_YEAR } from "./years.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MANIFEST_PATH = join(REPO, "data/raw-manifests/census.json");
/** Date the DC Code page was read; it is a web page, so it has no fixed fingerprint. */
const DC_CODE_CHECKED = "2026-12-12";
const SCOPES: readonly CensusScope[] = ["state_government", "state_and_local"];

const log = (line: string) => console.log(`[census] ${line}`);

async function main() {
  const offline = process.argv.includes("--offline");
  const manifest = readManifest(MANIFEST_PATH, "census");
  const options: FetchOptions = {
    repoRoot: REPO,
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline,
    log,
  };
  const sources: Source[] = [];

  const methodology = await fetchRaw(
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
  for (const y of CENSUS_YEARS) {
    log(`building ${y.year}`);
    const pop = population.get(y.year);
    if (!pop) throw new Error(`No population source for ${y.year}`);
    const data: YearData = {
      ...(await loadYear(options, y, gs00Text, sources)),
      populationSourceId: pop.sourceId,
    };
    for (const s of STATES) {
      const file = places.get(s.fips)!;
      const people = pop.population.get(s.fips)?.get(y.year);
      if (people !== undefined) file.place.population[String(y.year)] = people;
      for (const scope of SCOPES) {
        const built = buildRecord(data, s.fips, scope);
        file.records.push(built.record);
        checks.push(...built.checks);
        publishedExtractEntry(extract, data, s.fips, scope, built.totals);
      }
    }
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
  validateSources(sources, "census sources");
  await writeJsonIfChanged(join(REPO, "data/sources/census.json"), sources);
  await writeJsonIfChanged(join(REPO, "data/census/published-lines.json"), extract);
  await writeJsonIfChanged(join(REPO, "data/index.json"), mergeIndex([...places.values()]));
  await writeJsonIfChanged(MANIFEST_PATH, sortedManifest(manifest));
  log(`wrote ${places.size} place files for ${CENSUS_YEARS[0]!.year}-${LATEST_YEAR}`);
}

/** Replace the state entries of data/index.json, keeping entries other pipelines wrote. */
function mergeIndex(files: PlaceFile[]): IndexEntry[] {
  const path = join(REPO, "data/index.json");
  const existing = existsSync(path) ? validateIndex(JSON.parse(readFileSync(path, "utf8"))) : [];
  const states: IndexEntry[] = files.map((f) => {
    const record = f.records.find(
      (r) => r.fiscalYear === LATEST_YEAR && r.scope === "state_and_local",
    );
    const people = f.place.population[String(LATEST_YEAR)];
    const total = record?.spending.total;
    return {
      id: f.place.id,
      kind: "state",
      name: f.place.name,
      slug: f.place.slug,
      latestYear: record ? LATEST_YEAR : null,
      // Same-year population only; otherwise null (docs/ARCHITECTURE.md, Conventions).
      spendingPerResident:
        total?.kind === "value" && people ? Math.round(total.amount / people) : null,
    };
  });
  const order = { federal: 0, state: 1, city: 2 } as const;
  return validateIndex(
    [...existing.filter((e) => e.kind !== "state"), ...states].sort(
      (a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name),
    ),
  );
}

await main();
