// Local governments pipeline: every county, city and town, township, special district and school
// district Census lists in a state, with revenue, spending, debt, employees and (for schools)
// enrollment by year, reconciled against Census's own state totals for local governments.
//
//   npx tsx pipeline/local/run.ts --place MN               build Minnesota (fetch the F-33 files if missing)
//   npx tsx pipeline/local/run.ts --place MN --place WI --offline
//   npx tsx pipeline/local/run.ts --offline                every state already built (data/local/)
//
// Reads the finance and ASPEP unit files from the cities and workforce pipelines' caches (never
// downloading them again), and caches the F-33 files itself. Writes data/local/<fips>.json, which
// must validate (schema/local.ts), data/sources/local.json and data/raw-manifests/local.json.
// Idempotent: output is rewritten only when it changes. docs/agents/local-place.md is the recipe.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CENSUS_TYPE_CODE,
  E,
  F,
  LOCAL_REVENUE_KEYS,
  LOCAL_SCHEMA_VERSION,
  LOCAL_SPENDING_KEYS,
  LOCAL_TYPES,
  S,
  validateLocalFile,
  type LocalCheck,
  type LocalFile,
  type LocalType,
  type LocalUnit,
  type LocalYearTotals,
} from "../../schema/local.ts";
import type { Source } from "../../schema/types.ts";
import { validateWorkforceFile } from "../../schema/workforce.ts";
import { TOTAL_LINE } from "../../schema/workforce.ts";
import { STATES, type StateInfo } from "../census/states.ts";
import { parseStateType } from "../census/statetype.ts";
import { CENSUS_YEARS } from "../census/years.ts";
import { readSheetRecords } from "../cities/sheet.ts";
import {
  directoryFileFor,
  parseDirectory,
  parseUnitItems,
  type Government,
} from "../cities/units.ts";
import { fetchCached, type FetchContext } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest, type Manifest } from "../lib/manifest.ts";
import { findEntry, readZip } from "../lib/zip.ts";
import { rawPath, unitYear } from "../workforce/config.ts";
import { parseUnitDirectory, parseUnitLines } from "../workforce/units.ts";
import {
  CITY_LIST_PATH,
  EMPLOYEE_YEARS,
  f33Path,
  f33Url,
  FINANCE_YEARS,
  GOV_UNITS_URL,
  MANIFEST_PATH,
  OUT_DIR,
  SCHOOL_YEARS,
  SHARED,
  SOURCE_IDS,
  SOURCES_PATH,
  TERMS,
  WORKER,
} from "./config.ts";
import { parseF33 } from "./f33.ts";
import { listOf as listWords } from "../cities/names.ts";
import { Crosswalk, displayName } from "./identity.ts";
import { employeeCheck, netMeasures, yearChecks } from "./reconcile.ts";
import { financeRow } from "./rows.ts";
import { placeArgs } from "../lib/cli.ts";
import { entryOf, firstOf, itemAt, must } from "../../shared/must.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const log = (line: string) => console.log(`[local] ${line}`);
const TYPE_OF_DIGIT = new Map(LOCAL_TYPES.map((t) => [CENSUS_TYPE_CODE[t], t] as const));

interface Draft {
  id: string;
  /** FIPS state: a 14-digit ID starts with Census's alphabetical code instead. */
  state: string;
  name: string;
  type: LocalType;
  county: string;
  fyEnd: number | null;
  /** The latest year the name and county were taken from. */
  seen: number;
  function?: string;
  placeId?: string;
  ncesId?: string;
  f: number[][];
  e: number[][];
  s: number[][];
}

/** "63 - FLOOD CONTROL" -> "Flood control". */
const functionName = (s: string): string => {
  const t = s
    .replace(/^\d+\s*-\s*/, "")
    .trim()
    .toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function shared(which: keyof typeof SHARED, today: string): FetchContext {
  return {
    repoRoot: REPO,
    manifest: readManifest(join(REPO, SHARED[which].manifest), SHARED[which].worker),
    today,
    offline: true,
    log,
  };
}

const sumRows = (rows: readonly number[][], at: number) =>
  rows.reduce((a, r) => a + itemAt(r, at), 0);

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const offline = args.includes("--offline");
  const wanted = placeArgs(process.argv);
  // Without --place: every state already built, or Minnesota on a first run.
  const builtDir = join(REPO, "data", "local");
  const built = existsSync(builtDir)
    ? readdirSync(builtDir).flatMap((n) => /^(\d{2})\.json$/.exec(n)?.slice(1) ?? [])
    : [];
  const ids = wanted.length > 0 ? wanted : built.length > 0 ? built : ["27"];
  const states: StateInfo[] = ids.map((id) => {
    const s = STATES.find((x) => x.fips === id);
    if (s === undefined) throw new Error(`local builds states only; ${id} is not a state`);
    return s;
  });
  const fips = new Set(states.map((s) => s.fips));
  const today = new Date().toISOString().slice(0, 10);
  const financeOpts = shared("finance", today);
  const employeeOpts = shared("employees", today);
  const manifest: Manifest = readManifest(join(REPO, MANIFEST_PATH), WORKER);
  const localOpts: FetchContext = { repoRoot: REPO, manifest, today, offline, log };
  const sources: Source[] = [];
  const problems: string[] = [];

  const drafts = new Map<string, Draft>();
  const unitsOf = (state: string) => [...drafts.values()].filter((d) => d.state === state);

  // 1. Every finance year's directory: who exists, by which ID.
  // Zips are read twice (directories, then items) rather than held: memory is shared.
  const dirs = new Map<number, Government[]>();
  const loadFinance = async (year: number) => {
    const y = CENSUS_YEARS.find((c) => c.year === year)!;
    const file = await fetchCached(
      financeOpts,
      y.unitZipUrl,
      `data/raw/cities/${decodeURIComponent(basename(new URL(y.unitZipUrl).pathname))}`,
      `${year} Individual Unit File`,
    );
    const entries = readZip(file.bytes);
    const dir = [
      ...parseDirectory(
        findEntry(entries, directoryFileFor(year)).read().toString("latin1"),
        year,
      ).values(),
    ].filter((g) => fips.has(g.fipsState) && g.id[2] !== "0");
    return { entries, dir };
  };
  for (const year of [...FINANCE_YEARS].reverse()) dirs.set(year, (await loadFinance(year)).dir);
  // New IDs first, newest year first, so names and counties are the latest Census gives.
  for (const year of [...FINANCE_YEARS].reverse()) {
    if (year < 2017) continue;
    for (const g of entryOf(dirs, year)) {
      if (drafts.has(g.id)) continue;
      const type = TYPE_OF_DIGIT.get(g.id[2]!);
      if (type === undefined) throw new Error(`${g.id}: unknown type`);
      drafts.set(g.id, {
        id: g.id,
        state: g.fipsState,
        name: displayName(g.name),
        type,
        county: g.countyName,
        fyEnd: g.fiscalYearEnd?.month ?? null,
        seen: year,
        f: [],
        e: [],
        s: [],
      });
    }
  }
  log(`${drafts.size} governments listed 2017 on`);

  // 2. The crosswalk from 14-digit IDs, from ASPEP's 2021-2025 directories.
  const xw = new Crosswalk(
    [...drafts.values()].map((d) => ({ id: d.id, name: d.name, countyName: d.county })),
  );
  const aspepEntries = async (year: number) => {
    const y = unitYear(year);
    const raw = await fetchCached(
      employeeOpts,
      y.url,
      rawPath(y.url, "units"),
      `${year} ASPEP Individual Unit Files`,
    );
    return readZip(raw.bytes);
  };
  for (const year of EMPLOYEE_YEARS) {
    if (year < 2021) continue;
    const y = unitYear(year);
    const dir = parseUnitDirectory(
      findEntry(await aspepEntries(year), y.idFile)
        .read()
        .toString("latin1"),
      year,
    );
    for (const u of dir.values())
      if (fips.has(u.fipsState) && u.newId !== null) xw.learn(u.id, u.fipsState, u.newId);
  }
  /** 14-digit IDs the finance files of 2012-2016 used, and the government each turned out to be. */
  const financeOld = new Map<string, string>();
  const resolveOld = (
    oldId: string,
    state: string,
    name: string,
    county: string,
  ): string | undefined =>
    xw.resolve(oldId, state, displayName(name), county) ??
    financeOld.get(oldId) ??
    (drafts.has(oldId) ? oldId : undefined);

  // 3. Finance rows, every year; 14-digit IDs mapped to 12 where the government still exists.
  const levelsByYear = new Map<number, Map<string, Map<string, Map<string, number>>>>();
  const unmapped = new Set<string>();
  for (const year of FINANCE_YEARS) {
    const { entries, dir } = await loadFinance(year);
    const ids = new Map<string, string>();
    const used = new Set<string>();
    for (const g of dir) {
      let id = g.id;
      if (g.id.length === 14) {
        id = resolveOld(g.id, g.fipsState, g.name, g.countyName) ?? g.id;
        // Two governments of one year can't be one government: the second keeps its own ID.
        if (used.has(id)) id = g.id;
        if (id === g.id && !drafts.has(id)) {
          drafts.set(id, {
            id,
            state: g.fipsState,
            name: displayName(g.name),
            type: entryOf(TYPE_OF_DIGIT, g.id[2]!),
            county: g.countyName,
            fyEnd: g.fiscalYearEnd?.month ?? null,
            seen: year,
            f: [],
            e: [],
            s: [],
          });
        }
      }
      ids.set(g.id, id);
      used.add(id);
      if (g.id.length === 14) financeOld.set(g.id, id);
    }
    const text = findEntry(entries, new RegExp(`^${year}FinEstDAT.*\\.txt$`))
      .read()
      .toString("latin1");
    const items = parseUnitItems(text, year, new Set(ids.keys()));
    const byGov = new Map(dir.map((g) => [g.id, g]));
    for (const [rawId, unitItems] of items) {
      const id = entryOf(ids, rawId);
      const d = entryOf(drafts, id);
      const g = entryOf(byGov, rawId);
      const { row, unmapped: missing } = financeRow(year, g.population?.count ?? 0, unitItems);
      for (const c of missing) unmapped.add(`${c} (${d.name}, ${year})`);
      if (d.f.some((r) => r[F.year] === year)) {
        problems.push(`${d.name}: two ${year} finance rows (IDs ${rawId} and another)`);
        continue;
      }
      d.f.push(row);
    }
    // Census's own totals for the state's local governments, by level.
    const cy = CENSUS_YEARS.find((c) => c.year === year)!;
    const table = parseStateType(
      findEntry(entries, cy.stateTypeFile).read().toString("latin1"),
      year,
      cy.stateCodes,
    );
    const levels = new Map<string, Map<string, Map<string, number>>>();
    for (const [key, m] of table) {
      const [st, level] = key.split("|") as [string, string];
      if (!fips.has(st)) continue;
      const byLevel = levels.get(st) ?? new Map<string, Map<string, number>>();
      byLevel.set(level, m);
      levels.set(st, byLevel);
    }
    levelsByYear.set(year, levels);
    log(`${year}: ${items.size} governments with finances`);
  }
  if (unmapped.size > 0)
    throw new Error(
      `General items with no local field:\n  ${[...unmapped].slice(0, 40).join("\n  ")}`,
    );

  // 4. Employees: ASPEP's total line for each government, March of each year.
  const unmatchedEmployees = new Map<string, number>();
  for (const year of EMPLOYEE_YEARS) {
    const y = unitYear(year);
    const entries = await aspepEntries(year);
    const dir = parseUnitDirectory(findEntry(entries, y.idFile).read().toString("latin1"), year);
    const mine = new Set(
      [...dir.values()].filter((u) => fips.has(u.fipsState) && u.id[2] !== "0").map((u) => u.id),
    );
    const lines = parseUnitLines(
      findEntry(entries, y.dataFile).read().toString("latin1"),
      year,
      (id) => mine.has(id),
    );
    for (const [oldId, items] of lines) {
      const u = entryOf(dir, oldId);
      const total = items.get(TOTAL_LINE.item);
      if (total === undefined) throw new Error(`${year} ASPEP ${oldId}: no total line`);
      // A line with a supplement or sub code is an agency of its parent government.
      const parentOld = `${oldId.slice(0, 9)}00000`;
      const id =
        (u.newId !== null ? xw.fromSix(u.fipsState, oldId[2]!, u.newId) : undefined) ??
        resolveOld(parentOld, u.fipsState, dir.get(parentOld)?.name ?? u.name, u.countyName);
      const people = total.fullTimeEmployees + total.partTimeEmployees;
      let d = id === undefined ? undefined : drafts.get(id);
      // A government with employees and no finances of its own in these files (New Hampshire's
      // school administrative units, which share a superintendent among districts) is still a
      // local government in Census's employment totals: it is listed, under its 14-digit ID.
      const type = TYPE_OF_DIGIT.get(oldId[2]!);
      if (d === undefined && type !== undefined) {
        d = drafts.get(parentOld) ?? {
          id: parentOld,
          state: u.fipsState,
          name: displayName(dir.get(parentOld)?.name ?? u.name),
          type,
          county: u.countyName,
          fyEnd: null,
          seen: year,
          f: [],
          e: [],
          s: [],
        };
        drafts.set(parentOld, d);
      }
      if (d === undefined) {
        const k = `${u.fipsState} ${year}`;
        unmatchedEmployees.set(k, (unmatchedEmployees.get(k) ?? 0) + people);
        continue;
      }
      const pay = total.fullTimeMarchPayroll + total.partTimeMarchPayroll;
      const had = d.e.find((r) => r[E.year] === year);
      if (had !== undefined) {
        had[E.fullTime]! += total.fullTimeEmployees;
        had[E.partTime]! += total.partTimeEmployees;
        had[E.marchPayroll]! += pay;
      } else d.e.push([year, total.fullTimeEmployees, total.partTimeEmployees, pay]);
    }
    log(`${year}: ASPEP lines for ${lines.size} governments`);
  }

  // 5. Schools: F-33, every district every year.
  const dependent = new Map<string, Set<string>>();
  const unmatchedSchools: string[] = [];
  // Newest first: the 6-digit IDs from 2022 on give each district its NCES ID, which then finds
  // it in the years the 14-digit ID doesn't.
  for (const year of [...SCHOOL_YEARS].reverse()) {
    const file = await fetchCached(
      localOpts,
      f33Url(year),
      f33Path(year),
      `F-33 school system finances, fiscal ${year}`,
    );
    sources.push({
      id: SOURCE_IDS.schools(year),
      name: "US Census Bureau, Annual Survey of School System Finances",
      dataset: `Fiscal ${year} (the ${year - 1}-${String(year).slice(2)} school year) summary file elsec${String(year).slice(2)}t.txt: enrollment, revenue by source, spending, salaries, benefits and debt for every public school system, in thousands of dollars`,
      url: file.entry.url,
      coversYear: year,
      retrieved: file.entry.retrieved,
      sha256: file.entry.sha256,
      terms: TERMS,
    });
    const nces = new Map<string, string>();
    for (const d of drafts.values()) if (d.ncesId !== undefined) nces.set(d.ncesId, d.id);
    for (const sys of parseF33(file.bytes.toString("latin1"), year)) {
      if (!fips.has(sys.state)) continue;
      if (sys.unitType !== CENSUS_TYPE_CODE.school_district) {
        const set = dependent.get(sys.state) ?? new Set<string>();
        set.add(sys.name);
        dependent.set(sys.state, set);
        continue;
      }
      const id =
        (sys.pid6 !== null ? xw.fromSix(sys.state, "5", sys.pid6) : undefined) ??
        (sys.gid !== null ? resolveOld(sys.gid, sys.state, sys.name, "") : undefined) ??
        (sys.ncesId !== null ? nces.get(sys.ncesId) : undefined);
      const d = id === undefined ? undefined : drafts.get(id);
      if (d === undefined || d.type !== "school_district") {
        unmatchedSchools.push(`${sys.state} ${sys.name} (${year})`);
        continue;
      }
      if (sys.ncesId !== null) d.ncesId = sys.ncesId;
      if (d.s.some((r) => r[S.year] === year)) {
        problems.push(`${d.name}: two F-33 rows in ${year}`);
        continue;
      }
      d.s.push(sys.row);
    }
    log(`F-33 ${year} read`);
  }

  // 6. Links: the site's own city pages, and special districts' functions.
  const cityList = readJson(
    join(REPO, CITY_LIST_PATH),
    z.looseObject({
      cities: z.array(
        z.looseObject({ id: z.string(), financeUnit: z.looseObject({ censusId: z.string() }) }),
      ),
    }),
  );
  for (const c of cityList.cities) {
    const d = drafts.get(c.financeUnit.censusId);
    if (d !== undefined) d.placeId = c.id;
  }
  const govUnits = await fetchCached(
    financeOpts,
    GOV_UNITS_URL,
    "data/raw/cities/gov_units_2024.zip",
    "Government units list, 2024",
  );
  const xlsx = findEntry(readZip(govUnits.bytes), /^Govt_Units_2024_Final\.xlsx$/).read();
  for (const r of readSheetRecords(xlsx, "Special District")) {
    if (!fips.has(r.FIPS_STATE ?? "")) continue;
    const id = xw.fromSix(must(r.FIPS_STATE, "r.FIPS_STATE"), "4", r.CENSUS_ID_PID6 ?? "");
    const d = id === undefined ? undefined : drafts.get(id);
    if (d !== undefined && r.FUNCTION_NAME) d.function = functionName(r.FUNCTION_NAME);
  }

  if (problems.length > 0) throw new Error(`Problems:\n  ${problems.join("\n  ")}`);
  const held: string[] = [];
  // 7. Each state's file: totals, checks, notes.
  for (const s of states) {
    const units: LocalUnit[] = unitsOf(s.fips)
      .filter((d) => d.f.length > 0 || d.e.length > 0 || d.s.length > 0)
      .map((d) => {
        const sort = (rows: number[][]) => rows.sort((a, b) => firstOf(a) - firstOf(b));
        return {
          id: d.id,
          name: d.name,
          type: d.type,
          county: d.county,
          fyEnd: d.fyEnd,
          ...(d.function === undefined ? {} : { function: d.function }),
          ...(d.placeId === undefined ? {} : { placeId: d.placeId }),
          ...(d.ncesId === undefined ? {} : { ncesId: d.ncesId }),
          f: sort(d.f),
          e: sort(d.e),
          s: sort(d.s),
        };
      })
      .sort(
        (a, b) =>
          LOCAL_TYPES.indexOf(a.type) - LOCAL_TYPES.indexOf(b.type) ||
          a.name.localeCompare(b.name) ||
          a.id.localeCompare(b.id),
      );
    const years = FINANCE_YEARS.filter((y) => units.some((u) => u.f.some((r) => r[0] === y)));
    const censusYears = years.filter(
      (y) => CENSUS_YEARS.find((c) => c.year === y)!.censusOfGovernments,
    );
    const totals: LocalYearTotals[] = years.map((year) => {
      const byType = Object.fromEntries(
        LOCAL_TYPES.map((t) => {
          const rows = units
            .filter((u) => u.type === t)
            .flatMap((u) => u.f.filter((r) => r[0] === year));
          return [
            t,
            [
              rows.length,
              sumRows(rows, F.revenue),
              sumRows(rows, F.spending),
              sumRows(rows, F.debt),
              sumRows(rows, F.fromLocal),
              sumRows(rows, F.toLocal),
            ],
          ];
        }),
      ) as Record<LocalType, number[]>;
      const level3 = entryOf(entryOf(entryOf(levelsByYear, year), s.fips), "3");
      return {
        year,
        complete: censusYears.includes(year),
        byType,
        published: netMeasures(level3),
      };
    });
    const checks: LocalCheck[] = totals.flatMap((t) =>
      yearChecks(t, entryOf(entryOf(levelsByYear, t.year), s.fips)),
    );
    // Employees against the site's Workforce figures, in complete years.
    const wf = validateWorkforceFile(
      JSON.parse(readFileSync(join(REPO, "data", "workforce", `${s.fips}.json`), "utf8")),
      `data/workforce/${s.fips}.json`,
    );
    const employeeYears = EMPLOYEE_YEARS.filter((y) =>
      units.some((u) => u.e.some((r) => r[0] === y)),
    );
    for (const year of employeeYears.filter((y) => y % 5 === 2)) {
      const people = (scope: string) => {
        const r = wf.records.find((x) => x.year === year && x.scope === scope);
        const t = r?.totals.totalEmployees;
        return t?.kind === "value" ? t.amount : null;
      };
      const sl = people("state_and_local");
      const st = people("state_government");
      if (sl === null || st === null) continue;
      const ours = units.reduce((a, u) => {
        const r = u.e.find((x) => x[0] === year);
        return a + (r === undefined ? 0 : itemAt(r, E.fullTime) + itemAt(r, E.partTime));
      }, 0);
      checks.push(employeeCheck(year, ours, sl - st));
    }
    const failed = checks
      .filter((c) => !c.ok)
      .map(
        (c) =>
          `${s.postal} ${c.year} ${c.kind} ${c.what}: ours ${c.ours}, Census ${c.theirs} (${c.ratio})`,
      );
    const schoolYears = SCHOOL_YEARS.filter((y) => units.some((u) => u.s.some((r) => r[0] === y)));
    const deps = dependent.get(s.fips)?.size ?? 0;
    const lost = [...unmatchedEmployees].filter(([k]) => k.startsWith(`${s.fips} `));
    const folded = new Set(
      unmatchedSchools
        .filter((x) => x.startsWith(`${s.fips} `))
        .map((x) => x.replace(/ \(\d{4}\)$/, "")),
    ).size;
    const notes = [
      `Census lists every local government in its Census of Governments years (${listWords(censusYears.map(String))}). The years between list a sample: every school district, and the larger counties, cities, townships and special districts.`,
      "Revenue and spending are Census's general revenue and spending, in the site's categories. Utilities, liquor stores and pension funds run by a local government are outside them, as on the site's city pages.",
      "A government's own totals include money it passes to other local governments, such as a county's payments to its school districts. Census's total for all of the state's local governments counts that money once, so it is smaller than the sum of the units.",
      ...(deps > 0
        ? [
            `${deps} school system${deps === 1 ? " is" : "s are"} part of a county, city or township government; ${deps === 1 ? "its" : "their"} finances are in that government's.`,
          ]
        : []),
      ...(folded > 0
        ? [
            `Census's school finance survey lists ${folded.toLocaleString("en-US")} school system${folded === 1 ? "" : "s"} that its government finance files count as part of another district or government (an elementary and a high school district under one board, a vocational center run by its member districts); ${folded === 1 ? "it isn't" : "they aren't"} listed separately.`,
          ]
        : []),
      ...(lost.length > 0
        ? [
            (([k, n]) =>
              `Census's employment survey lists a few governments with no finances in these files, most of them dissolved or merged; they are left out, at most ${n.toLocaleString("en-US")} employees in a year (March ${k.split(" ")[1]}).`)(
              lost.reduce((a, b) => (b[1] > a[1] ? b : a)),
            ),
          ]
        : []),
    ];
    const file: LocalFile = {
      schemaVersion: LOCAL_SCHEMA_VERSION,
      stateId: s.fips,
      state: s.postal,
      name: s.name,
      financeYears: years,
      censusYears,
      schoolYears,
      employeeYears,
      revenueKeys: [...LOCAL_REVENUE_KEYS],
      spendingKeys: [...LOCAL_SPENDING_KEYS],
      units,
      totals,
      checks,
      sourceIds: [
        ...years.map(SOURCE_IDS.finance),
        ...employeeYears.map(SOURCE_IDS.employees),
        ...schoolYears.map(SOURCE_IDS.schools),
        SOURCE_IDS.govUnits,
      ],
      notes,
    };
    const counts = LOCAL_TYPES.map((t) => `${t} ${units.filter((u) => u.type === t).length}`).join(
      ", ",
    );
    const lostSchools = unmatchedSchools.filter((x) => x.startsWith(`${s.fips} `));
    log(
      `${s.postal}: ${units.length} units (${counts}); ${lostSchools.length} F-33 rows unmatched`,
    );
    if (lostSchools.length > 0) log(`  unmatched schools: ${lostSchools.slice(0, 40).join("; ")}`);
    for (const c of checks)
      log(`  ${c.ok ? "ok  " : "FAIL"} ${c.year} ${c.kind} ${c.what}: ${c.ratio}`);
    // A state that doesn't reconcile isn't written: it stays off the site until the gap is found.
    if (failed.length > 0) {
      held.push(...failed);
      log(`  ${s.postal} held back: it doesn't reconcile with Census's published totals`);
      continue;
    }
    validateLocalFile(file, `data/local/${s.fips}.json`);
    await writeLocal(join(REPO, OUT_DIR, `${s.fips}.json`), file);
  }

  await writeJsonIfChanged(join(REPO, SOURCES_PATH), sources);
  await writeJsonIfChanged(join(REPO, MANIFEST_PATH), sortedManifest(manifest));
  if (held.length > 0) {
    console.error(`Held back, not reconciled:\n  ${held.join("\n  ")}`);
    process.exitCode = 1;
  }
}

/** One unit to a line, so a year's update reads as a short diff. */
async function writeLocal(path: string, file: LocalFile): Promise<void> {
  const { units, ...head } = file;
  const top = JSON.stringify({ ...head, units: "__UNITS__" }, null, 1);
  const body = `[\n${units.map((u) => JSON.stringify(u)).join(",\n")}\n]`;
  const text = `${top.replace('"__UNITS__"', body)}\n`;
  const { existsSync, mkdirSync, writeFileSync } = await import("node:fs");
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  log(`wrote ${path.slice(REPO.length + 1)} (${(text.length / 1e6).toFixed(2)} MB)`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
