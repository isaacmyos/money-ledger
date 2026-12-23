// Reads every data file the site needs, validates it, checks that every receipt points to a
// real source and mapping entry, and returns it as SiteData. Used by the build and by tests.
import { readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  validateFederalFunctions,
  validateFederalSummary,
  validateFederalYtd,
  type FunctionsFile,
  type SummaryFile,
  type YtdFile,
} from "../schema/federal.ts";
import {
  validateFlowsNationalFile,
  validateFlowsPlaceFile,
  validateFlowsTrendFile,
  type FlowsNationalFile,
  type FlowsPlaceFile,
  type FlowsTrendFile,
} from "../schema/flows.ts";
import {
  validateFindingsSummary,
  validatePlaceFindings,
  type FindingsSummary,
  type PlaceFindings,
} from "../schema/findings.ts";
import { validateMapping, type MappingFile } from "../schema/mappings.ts";
import { validateCpi, type CpiFile } from "../schema/prices.ts";
import { validatePlaceFile, validateSources } from "../schema/validate.ts";
import {
  validateBudgetCrosscheck,
  validateBudgetCycle,
  validateBudgetExecution,
} from "../schema/budgets.ts";
import { validateGapsFile, type Gap } from "../schema/gaps.ts";
import { layerById } from "../pipeline/layers.ts";
import { LAYERS, type SiteLayer } from "./layers.ts";
import { RereadFiles } from "./reread-files.ts";
import type { CheckbookLicense, ExtraData, PlaceBudgets } from "./pages/extras-data.ts";
import type { PlaceFile, StampedSource } from "../schema/types.ts";
import type { SiteData } from "./pages/data.ts";
import { parseJsonText } from "../shared/read-json.ts";
import { readChecked, saveChecked } from "./validated-cache.ts";

export const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );

/** A data file's JSON, not yet checked: each caller passes it to its schema's validator. */
async function readJson(path: string): Promise<unknown> {
  return parseJsonText(await readFile(path, "utf8"), path);
}

async function loadPlaces(DATA: string): Promise<PlaceFile[]> {
  const dir = join(DATA, "places");
  return Promise.all(
    (await jsonNames(dir)).map(async (name) =>
      readChecked(join(dir, name), `data/places/${name}`, validatePlaceFile),
    ),
  );
}

/** Every .json file name in a data folder, sorted; empty when the folder does not exist yet. */
async function jsonNames(dir: string): Promise<string[]> {
  if (!(await exists(dir))) return [];
  return (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
}

/** Validates and loads the federal-only files in data/federal/. */
async function loadFederal(DATA: string): Promise<SiteData["federal"]> {
  const dir = join(DATA, "federal");
  let summary: SummaryFile | null = null;
  let ytd: YtdFile | null = null;
  const functions = new Map<number, FunctionsFile>();
  await Promise.all(
    (await jsonNames(dir)).map(async (name) => {
      const label = `data/federal/${name}`;
      const json = await readJson(join(dir, name));
      if (name === "summary.json") summary = validateFederalSummary(json, label);
      else if (name === "ytd.json") ytd = validateFederalYtd(json, label);
      else if (/^functions-\d{4}\.json$/.test(name)) {
        const file = validateFederalFunctions(json, label);
        functions.set(file.fiscalYear, file);
      } else throw new Error(`${label}: unexpected file in data/federal/`);
    }),
  );
  return { summary, ytd, functions };
}

/** Validates and loads data/flows/: one file per place, national.json and trend.json. */
async function loadFlows(DATA: string): Promise<SiteData["flows"]> {
  const dir = join(DATA, "flows");
  const byPlace = new Map<string, FlowsPlaceFile>();
  let national: FlowsNationalFile | null = null;
  let trend: FlowsTrendFile | null = null;
  await Promise.all(
    (await jsonNames(dir)).map(async (name) => {
      const label = `data/flows/${name}`;
      const json = await readJson(join(dir, name));
      if (name === "national.json") national = validateFlowsNationalFile(json, label);
      else if (name === "trend.json") trend = validateFlowsTrendFile(json, label);
      else {
        const file = validateFlowsPlaceFile(json, label);
        byPlace.set(file.placeId, file);
      }
    }),
  );
  return { byPlace, national, trend };
}

/** Validates and loads data/findings/: one file per place plus summary.json. */
async function loadFindings(DATA: string): Promise<SiteData["findings"]> {
  const dir = join(DATA, "findings");
  const byPlace = new Map<string, PlaceFindings>();
  let summary: FindingsSummary | null = null;
  await Promise.all(
    (await jsonNames(dir)).map(async (name) => {
      const label = `data/findings/${name}`;
      const json = await readJson(join(dir, name));
      if (name === "summary.json") summary = validateFindingsSummary(json, label);
      else {
        const file = validatePlaceFindings(json, label);
        byPlace.set(file.placeId, file);
      }
    }),
  );
  return { byPlace, summary };
}

/** Validates and loads the mapping tables receipts point to: data/mappings/<id>.json. */
async function loadMappings(DATA: string): Promise<Map<string, MappingFile>> {
  const dir = join(DATA, "mappings");
  const entries = await Promise.all(
    (await jsonNames(dir)).map(
      async (name) =>
        [
          name.replace(/\.json$/, ""),
          validateMapping(await readJson(join(dir, name)), `data/mappings/${name}`),
        ] as const,
    ),
  );
  return new Map(entries);
}

/**
 * Merges every receipts file: data/sources/<layer>.json, and data/sources/<layer>/<id>.json for
 * the layers that keep one per place. A duplicate id across files is an error.
 */
async function loadSources(DATA: string): Promise<Map<string, StampedSource>> {
  const dir = join(DATA, "sources");
  const merged = new Map<string, StampedSource>();
  const names = (await exists(dir))
    ? await readdir(dir, { recursive: true, encoding: "utf8" })
    : [];
  for (const name of names.filter((n) => n.endsWith(".json")).sort()) {
    const label = `data/sources/${name}`;
    for (const source of validateSources(await readJson(join(dir, name)), label)) {
      const first = merged.get(source.id);
      if (first)
        throw new Error(`Duplicate source id "${source.id}" in ${label} (also defined earlier)`);
      merged.set(source.id, source);
    }
  }
  return merged;
}

/**
 * Fails if a SourceRef points at an unknown source. When no source has been published yet
 * (its pipeline has not run), that place file is skipped with a warning, not silently.
 */
function checkSourceRefs(
  files: PlaceFile[],
  sources: Map<string, StampedSource>,
  mappings: Map<string, MappingFile>,
  extra: { label: string; sourceIds: readonly string[] }[],
): void {
  const problems: string[] = [];
  for (const file of files) {
    const refs = file.records.flatMap((record) =>
      Object.entries(record.receipts).map(([field, ref]) => ({
        year: record.fiscalYear,
        field,
        ref,
      })),
    );
    const responsibilityRefs = Object.entries(file.responsibilities?.receipts ?? {}).flatMap(
      ([service, ref]) => (ref ? [{ year: null, field: `responsibilities.${service}`, ref }] : []),
    );
    const all = [...refs, ...responsibilityRefs];
    if (all.length > 0 && sources.size === 0) {
      console.warn(
        `Warning: data/sources/ has no sources, so source ids in ${file.place.id} were not checked (has its pipeline run?)`,
      );
      continue;
    }
    for (const { year, field, ref } of all) {
      const where = `${file.place.id}${year === null ? "" : ` FY${year}`} ${field}`;
      if (!sources.has(ref.sourceId)) problems.push(`${where}: unknown source "${ref.sourceId}"`);
      if (ref.mapping !== undefined) {
        const table = mappings.get(ref.mapping);
        if (table === undefined) problems.push(`${where}: unknown mapping "${ref.mapping}"`);
        else if (ref.items.length === 0 && table[field] === undefined)
          problems.push(`${where}: mapping "${ref.mapping}" has no entry for this field`);
      }
    }
  }
  for (const { label, sourceIds } of extra) {
    for (const id of sourceIds)
      if (!sources.has(id)) problems.push(`${label}: unknown source "${id}"`);
  }
  if (problems.length > 0)
    throw new Error(`Source ids with no source:\n  ${problems.join("\n  ")}`);
}

/** Every JSON source (sources are retrieved on many days); the newest is when data last changed. */
function newestRetrieval(sources: Map<string, StampedSource>): string {
  let newest = "";
  for (const source of sources.values()) if (source.retrieved > newest) newest = source.retrieved;
  return newest;
}

/** data/prices/cpi-u.json, or null before the prices pipeline has run. */
async function loadCpi(DATA: string): Promise<CpiFile | null> {
  const path = join(DATA, "prices", "cpi-u.json");
  if (!(await exists(path))) return null;
  return validateCpi(await readJson(path), "data/prices/cpi-u.json");
}

/** Names in a folder (files or folders), or none when it doesn't exist. */
async function names(dir: string): Promise<string[]> {
  return (await exists(dir)) ? readdir(dir) : [];
}

/**
 * What exists beyond what the pages read yet: the place ids with a checkbook, workforce, pension
 * or budget file, and the places the checkbook and budget pipelines cover (the registry's
 * `places`, pipeline/layers.ts). The Sources tab says "Coming" from these, and "Not available"
 * for the rest (redesign §4.1).
 */
async function loadAvailability(DATA: string): Promise<NonNullable<SiteData["availability"]>> {
  const ids = async (dir: string) =>
    new Set(
      (await names(join(DATA, dir)))
        .map((n) => n.replace(/\.json$/, ""))
        .filter((n) => /^\d{2}$|^\d{7}$/.test(n)),
    );
  const [checkbooks, workforce, pensions, budgets] = await Promise.all([
    ids("checkbooks"),
    ids("workforce"),
    ids("pensions"),
    ids("budgets"),
  ]);
  const covered = (layer: string) => new Set(layerById(layer)?.places?.() ?? []);
  return {
    files: { checkbooks, workforce, pensions, budgets },
    checkbookPipelines: covered("checkbooks"),
    budgetPipelines: covered("budgets"),
  };
}

/** data/gaps.json, keyed "<place id> <dataset>"; empty when the file doesn't exist. */
async function loadGaps(DATA: string): Promise<Map<string, Gap>> {
  const path = join(DATA, "gaps.json");
  if (!(await exists(path))) return new Map();
  const file = validateGapsFile(await readJson(path), "data/gaps.json");
  return new Map(file.gaps.map((g) => [`${g.placeId} ${g.dataset}`, g]));
}

/** One file per place in a folder: "27.json", "2743000.json". */
async function placeFiles(dir: string): Promise<string[]> {
  return (await jsonNames(dir)).filter((n) => /^(\d{2}|\d{7})\.json$/.test(n));
}

/**
 * A site layer's files (site/layers.ts), each checked against its schema, by place id. A layer
 * read again on each use is checked one file at a time and then let go.
 */
async function loadLayer(
  DATA: string,
  layer: SiteLayer<unknown> & { dir: string },
): Promise<ReadonlyMap<string, unknown>> {
  const { dir } = layer;
  const names = await placeFiles(join(DATA, dir));
  const read = (name: string) =>
    readChecked(join(DATA, dir, name), `data/${dir}/${name}`, layer.validate);
  const placeId = (name: string) => name.replace(/\.json$/, "");
  if (layer.reread === true) {
    const paths = new Map<string, string>();
    for (const name of names) {
      await read(name);
      paths.set(placeId(name), join(DATA, dir, name));
    }
    return new RereadFiles(paths);
  }
  return new Map(
    await Promise.all(names.map(async (name) => [placeId(name), await read(name)] as const)),
  );
}

/** Each place's budget cycles (data/budgets/<id>/fy*.json), Census crosscheck and execution. */
async function loadBudgets(DATA: string): Promise<Map<string, PlaceBudgets>> {
  const ids = (await names(join(DATA, "budgets"))).filter((d) => /^(\d{2}|\d{7})$/.test(d));
  const budgets = await Promise.all(
    ids.map(async (id): Promise<[string, PlaceBudgets]> => {
      const dir = join(DATA, "budgets", id);
      const files = await jsonNames(dir);
      const cycles = await Promise.all(
        files
          .filter((n) => /^fy\d{4}(-\d{4})?\.json$/.test(n))
          .map(async (n) =>
            readChecked(join(dir, n), `data/budgets/${id}/${n}`, validateBudgetCycle),
          ),
      );
      const crosscheck = files.includes("census-crosscheck.json")
        ? validateBudgetCrosscheck(
            await readJson(join(dir, "census-crosscheck.json")),
            `data/budgets/${id}/census-crosscheck.json`,
          )
        : null;
      // Budget against actual spending, where the place publishes it (run-execution.ts).
      const execution = files.includes("execution.json")
        ? await readChecked(
            join(dir, "execution.json"),
            `data/budgets/${id}/execution.json`,
            validateBudgetExecution,
          )
        : null;
      return [
        id,
        { cycles: cycles.sort((a, b) => a.cycle.localeCompare(b.cycle)), crosscheck, execution },
      ];
    }),
  );
  return new Map(budgets.filter(([, b]) => b.cycles.length > 0));
}

/** Everything beyond Census finances: the site layers, the budgets and the checkbook licenses. */
async function loadExtras(DATA: string): Promise<ExtraData> {
  const [layers, budgets, licenses] = await Promise.all([
    Promise.all(LAYERS.map(async (l) => [l.id, await loadLayer(DATA, l)] as const)),
    loadBudgets(DATA),
    readLicenses(join(DATA, "checkbooks", "LICENSES.md")),
  ]);
  return { layers: new Map(layers), budgets, licenses };
}

/** LICENSES.md's table: "| `50.json` | source | [License](url) | Attribution |". */
async function readLicenses(path: string): Promise<Map<string, CheckbookLicense>> {
  const out = new Map<string, CheckbookLicense>();
  if (!(await exists(path))) return out;
  for (const line of (await readFile(path, "utf8")).split("\n")) {
    const m =
      /^\|\s*`(\d{2}|\d{7})\.json`\s*\|[^|]*\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*([^|]+?)\s*\|/.exec(
        line,
      );
    if (m !== null)
      out.set(m[1] ?? "", { name: m[2] ?? "", url: m[3] ?? "", attribution: m[4] ?? "" });
  }
  return out;
}

/** Loads and checks everything under data/. Throws on any invalid file or dangling receipt. */
export async function loadSiteData(DATA: string): Promise<SiteData> {
  const [places, sources, mappings, federal, flows, findings, cpi, availability, extras, gaps] =
    await Promise.all([
      loadPlaces(DATA),
      loadSources(DATA),
      loadMappings(DATA),
      loadFederal(DATA),
      loadFlows(DATA),
      loadFindings(DATA),
      loadCpi(DATA),
      loadAvailability(DATA),
      loadExtras(DATA),
      loadGaps(DATA),
    ]);
  saveChecked();
  checkSourceRefs(places, sources, mappings, [
    ...[...flows.byPlace.values()].map((f) => ({
      label: `data/flows/${f.placeId}.json`,
      sourceIds: f.sourceIds,
    })),
    ...(flows.national === null
      ? []
      : [{ label: "data/flows/national.json", sourceIds: flows.national.sourceIds }]),
    ...(flows.trend == null
      ? []
      : [{ label: "data/flows/trend.json", sourceIds: flows.trend.sourceIds }]),
    ...(cpi === null ? [] : [{ label: "data/prices/cpi-u.json", sourceIds: cpi.sourceIds }]),
    ...(federal.ytd?.sourceIds === undefined
      ? []
      : [{ label: "data/federal/ytd.json", sourceIds: federal.ytd.sourceIds }]),
    ...[...federal.functions.values()].map((f) => ({
      label: `data/federal/functions-${f.fiscalYear}.json`,
      sourceIds: [f.sourceId],
    })),
    ...[...findings.byPlace.values()].map((f) => ({
      label: `data/findings/${f.placeId}.json`,
      sourceIds: f.sourceIds,
    })),
    ...(findings.summary === null
      ? []
      : [{ label: "data/findings/summary.json", sourceIds: findings.summary.sourceIds }]),
    ...LAYERS.flatMap((l) =>
      l.sourceIds === undefined
        ? []
        : [...(extras.layers.get(l.id) ?? new Map<string, unknown>())].map(([id, f]) => ({
            label: `data/${l.dir}/${id}.json`,
            sourceIds: l.sourceIds?.(f) ?? [],
          })),
    ),
  ]);
  return {
    places,
    sources,
    mappings,
    federal,
    flows,
    findings,
    cpi,
    availability,
    extras,
    gaps,
    updated: newestRetrieval(sources),
  };
}
