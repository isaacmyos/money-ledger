// Baltimore's downloads. The table's CSV comes from the portal's Hub download API, which answers
// with a redirect to the file the feature service exports (services1.arcgis.com/.../
// replicafilescache/...), which redirects to a signed URL on Esri's file storage, or with a JSON
// status while it is still generating the file. The CSV is streamed to
// data/raw/checkbooks/2404000/ through cacheFile (sha256 in the manifest). Each fiscal year's own
// count and sum come from a separate statistics query of the feature service, cached as JSON. The
// FY2025 ACFR is cached as a PDF. Everything is read back from the cache, so --offline reproduces
// a run.
//
// Pacing: data.baltimorecity.gov's robots.txt sets "Crawl-delay: 60". Every request to that host
// (robots.txt included) waits until 60 seconds have passed since the previous one, in this run or
// an earlier one (the time is kept in data/raw/checkbooks/2404000/.hub-last-request). Redirects are
// followed by hand, each after the robots.txt check of the target. Requests to the feature service
// are spaced a second apart. A 403 from any host stops the run: we never route around a block.
//
//   npx tsx pipeline/checkbooks/baltimore/fetch.ts   (fetch everything without building)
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
import { BAL, BAL_ACFR, csvUrl, totalUrl } from "./config.ts";

export const csvRelPath = `${BAL.rawDir}/${BAL.csvFile}`;
export const totalRelPath = (fy: number) => `${BAL.rawDir}/totals/${fy}.json`;
export const acfrRelPath = `${BAL.rawDir}/${BAL_ACFR.file}`;

export interface TableTotal {
  lines: number;
  cents: number;
}

const stampPath = (repoRoot: string) => join(repoRoot, BAL.rawDir, ".hub-last-request");

/** Wait until the Hub's crawl delay has passed since the last request to it, then record now. */
async function hubPause(repoRoot: string): Promise<void> {
  const path = stampPath(repoRoot);
  const last = existsSync(path) ? Number(readFileSync(path, "utf8").trim()) : 0;
  // One second more than the delay, so clock rounding never makes it shorter.
  const wait = last + (BAL.hubCrawlDelaySeconds + 1) * 1000 - Date.now();
  if (Number.isFinite(wait) && wait > 0) await new Promise((r) => setTimeout(r, wait));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, String(Date.now()));
}

/** At least a second between requests to the feature service host. */
let lastServiceRequest = 0;
async function servicePause(): Promise<void> {
  const wait = lastServiceRequest + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastServiceRequest = Date.now();
}

/** The Hub redirects to the feature service's export, which redirects to Esri's file storage. */
const MAX_REDIRECTS = 3;

const isHub = (url: string) => new URL(url).hostname.toLowerCase() === BAL.hub;
const isService = (url: string) => new URL(url).hostname.toLowerCase() === "services1.arcgis.com";

let blocked: string | null = null;

/**
 * fetch for cacheFile: paces the Hub and the feature service, follows redirects by hand after
 * checking each target's robots.txt, and refuses every request after a 403.
 */
function pacedFetch(repoRoot: string): typeof fetch {
  const one = async (url: string, init?: RequestInit): Promise<Response> => {
    if (blocked) throw new Error(`Stopped after a 403 from ${blocked}`);
    if (isHub(url)) await hubPause(repoRoot);
    else if (isService(url)) await servicePause();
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

/** The statistics query's answer: one row, `lines` and `total`. */
export function readTableTotal(path: string): TableTotal {
  const json = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: { attributes: { lines: number; total: number | null } }[];
  };
  const a = json.features?.[0]?.attributes;
  if (json.error || !a) throw new Error(`${path}: statistics query failed`);
  // The service sums in floating point; its total is rounded to the cent here.
  return { lines: a.lines, cents: parseCents((a.total ?? 0).toFixed(2)) };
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

/** How many times to ask the Hub while it generates an export (a minute or more apart). */
const EXPORT_ATTEMPTS = 20;

/**
 * One try at the CSV: true when the verified file is cached, false when the Hub answered that it
 * is still generating the export (nothing is cached then).
 */
async function tryCsv(options: CacheOptions): Promise<boolean> {
  const opts: CacheOptions = { ...options, fetchImpl: pacedFetch(options.repoRoot) };
  const known = opts.manifest.entries.some((e) => e.url === csvUrl);
  if (!opts.offline && !(known && existsSync(join(opts.repoRoot, csvRelPath))))
    await primeRobots(opts.repoRoot, csvUrl);
  await cacheFile(
    opts,
    csvUrl,
    csvRelPath,
    "Open Baltimore, Open Checkbook FY2022 Through Present, CSV",
  );
  // While the Hub generates an export it answers with a JSON status instead of the CSV.
  const head = firstBytes(join(opts.repoRoot, csvRelPath), 300);
  if (!head.startsWith("{")) return true;
  const entries = opts.manifest.entries;
  entries.splice(
    entries.findIndex((e) => e.url === csvUrl),
    1,
  );
  rmSync(join(opts.repoRoot, csvRelPath));
  if (opts.offline) throw new Error("No cached CSV");
  opts.log?.(`The Hub is generating the CSV (${head.slice(0, 160)})`);
  return false;
}

export async function fetchCsv(options: CacheOptions): Promise<string> {
  for (let attempt = 1; !(await tryCsv(options)); attempt++)
    if (attempt >= EXPORT_ATTEMPTS)
      throw new Error("The Hub is still generating the CSV; run again later");
  return join(options.repoRoot, csvRelPath);
}

export async function fetchYearTotal(options: CacheOptions, fy: number): Promise<TableTotal> {
  const opts: CacheOptions = { ...options, fetchImpl: pacedFetch(options.repoRoot) };
  if (!opts.offline) await primeRobots(opts.repoRoot, totalUrl(fy));
  await cacheFile(opts, totalUrl(fy), totalRelPath(fy), `Open Checkbook FY${fy} count and sum`);
  return readTableTotal(join(opts.repoRoot, totalRelPath(fy)));
}

export async function fetchAcfr(options: CacheOptions): Promise<void> {
  const opts: CacheOptions = { ...options, fetchImpl: pacedFetch(options.repoRoot) };
  if (!opts.offline) await primeRobots(opts.repoRoot, BAL_ACFR.url);
  await cacheFile(opts, BAL_ACFR.url, acfrRelPath, `City of Baltimore ${BAL_ACFR.title}`);
}

export const saveManifest = (manifest: CacheOptions["manifest"]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${BAL.code}.json`),
    sortedManifest(manifest),
  );

/** Fetch everything without building. */
async function main(): Promise<void> {
  const options = runOptions(BAL.code);
  await fetchCsv(options);
  if (!options.offline) await saveManifest(options.manifest);
  for (let fy = BAL.firstYear; fy <= BAL.lastYear; fy++) {
    const t = await fetchYearTotal(options, fy);
    console.log(`FY${fy}: table ${t.lines} lines, $${(t.cents / 100).toFixed(2)}`);
  }
  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
