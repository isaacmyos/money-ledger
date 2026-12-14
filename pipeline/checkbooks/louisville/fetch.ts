// Louisville's downloads. Each year's CSV comes from the portal's Hub download API, which answers
// with a redirect to the file the feature service exports (services1.arcgis.com/.../
// replicafilescache/...), or with a JSON status while it is still generating the file. The CSV is
// streamed to data/raw/checkbooks/2148003/<year>/ through cacheFile (sha256 in the manifest). The
// table's own count and sum come from a separate statistics query of the feature service, cached
// as JSON. Everything is read back from the cache, so --offline reproduces a run.
//
// Pacing: data.louisvilleky.gov's robots.txt sets "Crawl-delay: 60". Every request to that host
// (robots.txt included) waits until 60 seconds have passed since the previous one, in this run or
// an earlier one (the time is kept in data/raw/checkbooks/2148003/.hub-last-request). Redirects are
// followed by hand (the Hub sends the download to services1.arcgis.com, which sends it to a signed
// URL on Esri's file storage, *.az.arcgis.com, whose robots.txt answers HTTP 409: none), each after
// the robots.txt check of the target. A 403 from any host stops
// the run: we never route around a block.
//
//   npx tsx pipeline/checkbooks/louisville/fetch.ts   (fetch every year without building)
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { assertRobotsAllowed, checkRobots } from "../../lib/robots.ts";
import { parseCents } from "../lib/normalize.ts";
import { REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { LOU, LOU_TABLES, csvFileName, csvUrl, totalUrl } from "./config.ts";

export const yearDir = (fy: number) => `${LOU.rawDir}/${fy}/`;

export interface TableTotal {
  lines: number;
  cents: number;
}

export interface LouYearFiles {
  fiscalYear: number;
  csvPath: string;
  csvUrl: string;
  tableTotal: TableTotal;
  totalUrl: string;
}

const stampPath = (repoRoot: string) => join(repoRoot, LOU.rawDir, ".hub-last-request");

/** Wait until the Hub's crawl delay has passed since the last request to it, then record now. */
async function hubPause(repoRoot: string): Promise<void> {
  const path = stampPath(repoRoot);
  const last = existsSync(path) ? Number(readFileSync(path, "utf8").trim()) : 0;
  const wait = last + LOU.hubCrawlDelaySeconds * 1000 - Date.now();
  if (Number.isFinite(wait) && wait > 0) await new Promise((r) => setTimeout(r, wait));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, String(Date.now()));
}

/** The Hub redirects to the feature service's export, which redirects to Esri's file storage. */
const MAX_REDIRECTS = 3;

const isHub = (url: string) => new URL(url).hostname.toLowerCase() === LOU.hub;

let blocked: string | null = null;

/**
 * fetch for cacheFile: paces the Hub, follows redirects by hand after checking each target's
 * robots.txt, and refuses every request after a 403.
 */
function pacedFetch(repoRoot: string): typeof fetch {
  const one = async (url: string, init?: RequestInit): Promise<Response> => {
    if (blocked) throw new Error(`Stopped after a 403 from ${blocked}`);
    if (isHub(url)) await hubPause(repoRoot);
    const response = await fetch(url, { ...init, redirect: "manual" });
    if (response.status === 403) {
      blocked = url;
      throw new Error(`HTTP 403 from ${url}: treated as a block; the run stops`);
    }
    return response;
  };
  return (async (input: string | URL | Request, init?: RequestInit) => {
    let url = String(input);
    for (let hop = 0; ; hop++) {
      const response = await one(url, init);
      if (response.status < 300 || response.status >= 400) return response;
      if (hop >= MAX_REDIRECTS)
        throw new Error(`More than ${MAX_REDIRECTS} redirects from ${input}`);
      const location = response.headers.get("location");
      if (!location) throw new Error(`Redirect without a location from ${url}`);
      url = new URL(location, url).toString();
      // Read the target's robots.txt (paced for the Hub) and obey it before following.
      await primeRobots(repoRoot, url);
      await assertRobotsAllowed(url);
    }
  }) as typeof fetch;
}

const robotsRead = new Set<string>();

/** Read a host's robots.txt (paced for the Hub) before the first request to it in this run. */
async function primeRobots(repoRoot: string, url: string): Promise<void> {
  const origin = new URL(url).origin;
  if (robotsRead.has(origin)) return;
  if (isHub(url)) await hubPause(repoRoot);
  await checkRobots(url);
  robotsRead.add(origin);
}

/** The sum query's answer: one row, `lines` and `total`. */
export function readTableTotal(path: string): TableTotal {
  const json = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: { attributes: { lines: number; total: number } }[];
  };
  const a = json.features?.[0]?.attributes;
  if (json.error || !a) throw new Error(`${path}: statistics query failed`);
  // The service sums in floating point; its total is rounded to the cent here.
  return { lines: a.lines, cents: parseCents(a.total.toFixed(2)) };
}

function firstBytes(path: string, n: number): string {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(n);
    const read = readSync(fd, buf, 0, n, 0);
    return buf.subarray(0, read).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/** How many times to ask the Hub while it generates an export (60 seconds apart). */
const EXPORT_ATTEMPTS = 20;

/**
 * One try at a year's CSV: true when the verified file is cached, false when the Hub answered
 * that it is still generating the export (nothing is cached then).
 */
export async function tryLouCsv(options: CacheOptions, fy: number): Promise<boolean> {
  const opts: CacheOptions = { ...options, fetchImpl: pacedFetch(options.repoRoot) };
  const csvRel = `${yearDir(fy)}${csvFileName(fy)}`;
  const known = opts.manifest.entries.some((e) => e.url === csvUrl(fy));
  if (!opts.offline && !(known && existsSync(join(opts.repoRoot, csvRel))))
    await primeRobots(opts.repoRoot, csvUrl(fy));
  await cacheFile(opts, csvUrl(fy), csvRel, `Louisville Metro FY${fy} expenditures CSV`);
  // While the Hub generates an export it answers with a JSON status instead of the CSV.
  const head = firstBytes(join(opts.repoRoot, csvRel), 300);
  if (!head.startsWith("{")) return true;
  const entries = opts.manifest.entries;
  entries.splice(
    entries.findIndex((e) => e.url === csvUrl(fy)),
    1,
  );
  rmSync(join(opts.repoRoot, csvRel));
  if (opts.offline) throw new Error(`FY${fy}: no cached CSV`);
  opts.log?.(`FY${fy}: the Hub is generating the CSV (${head.slice(0, 160)})`);
  return false;
}

export async function fetchLouYear(options: CacheOptions, fy: number): Promise<LouYearFiles> {
  if (!LOU_TABLES[fy]) throw new Error(`No table for FY${fy}`);
  for (let attempt = 1; !(await tryLouCsv(options, fy)); attempt++)
    if (attempt >= EXPORT_ATTEMPTS)
      throw new Error(`FY${fy}: the Hub is still generating the CSV; run again later`);
  const opts: CacheOptions = { ...options, fetchImpl: pacedFetch(options.repoRoot) };
  const totalRel = `${yearDir(fy)}table-total.json`;
  if (!opts.offline) await primeRobots(opts.repoRoot, totalUrl(fy));
  await cacheFile(opts, totalUrl(fy), totalRel, `Louisville Metro FY${fy} expenditures total`);
  return {
    fiscalYear: fy,
    csvPath: join(opts.repoRoot, `${yearDir(fy)}${csvFileName(fy)}`),
    csvUrl: csvUrl(fy),
    tableTotal: readTableTotal(join(opts.repoRoot, totalRel)),
    totalUrl: totalUrl(fy),
  };
}

export const saveManifest = (manifest: CacheOptions["manifest"]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${LOU.code}.json`),
    sortedManifest(manifest),
  );

/**
 * Fetch every year without building. The Hub generates exports slowly, so years are asked in
 * turn (one request a minute to the Hub), letting several exports generate at once.
 */
async function main(): Promise<void> {
  const options = runOptions(LOU.code);
  const only = process.argv
    .slice(2)
    .filter((a) => /^\d{4}$/.test(a))
    .map(Number);
  const pending: number[] = [];
  for (let fy = LOU.firstYear; fy <= LOU.lastYear; fy++)
    if (only.length === 0 || only.includes(fy)) pending.push(fy);
  for (let round = 1; pending.length > 0; round++) {
    if (round > EXPORT_ATTEMPTS) throw new Error(`Still generating: ${pending.join(", ")}`);
    for (const fy of [...pending]) {
      if (!(await tryLouCsv(options, fy))) continue;
      const files = await fetchLouYear(options, fy);
      if (!options.offline) await saveManifest(options.manifest);
      pending.splice(pending.indexOf(fy), 1);
      console.log(
        `FY${fy}: cached; table ${files.tableTotal.lines} lines, $${(files.tableTotal.cents / 100).toFixed(2)}`,
      );
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
