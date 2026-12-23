// Fetches CPI-U from the BLS API (v1, no key: up to 10 years per request), caches each response
// under data/raw/prices/ with its sha256 in data/raw-manifests/prices.json, and writes
// data/prices/cpi-u.json plus data/sources/prices.json. Run: npm run refresh -- prices [--offline]
// A cached response is reused while its sha256 matches the manifest; the current year's chunk is
// fetched again when it is older than today, so new months arrive.
// While REFRESH_PAUSED (config.ts) is set, an online run makes no request: it keeps the committed
// data, prints one status line and exits 0. --offline still rebuilds from the local cache.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import { sha256Hex } from "../lib/hash.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { robotsFetch } from "../lib/fetch/robots.ts";
import { requestHeaders } from "../lib/useragent.ts";
import { readManifest, sortedManifest, type Manifest } from "../lib/manifest.ts";
import {
  chunks,
  ENDPOINT,
  FIRST_YEAR,
  MANIFEST_PATH,
  OUTPUT_PATH,
  RAW_DIR,
  REFRESH_PAUSED,
  SERIES,
  SERIES_PAGE,
  sourceId,
  SOURCES_PATH,
  TERMS,
  WORKER,
} from "./config.ts";
import { validateCpi, type CpiFile } from "../../schema/prices.ts";
import { isMain } from "../lib/cli.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const response = z.object({
  status: z.literal("REQUEST_SUCCEEDED"),
  Results: z.object({
    series: z
      .array(
        z.object({
          seriesID: z.literal(SERIES),
          data: z.array(
            z.object({
              year: z.string(),
              period: z.string(),
              value: z.string(),
              footnotes: z.array(z.object({ text: z.string().optional() })).optional(),
            }),
          ),
        }),
      )
      .length(1),
  }),
});

async function post(start: number, end: number): Promise<Buffer> {
  const body = JSON.stringify({
    seriesid: [SERIES],
    startyear: String(start),
    endyear: String(end),
  });
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await robotsFetch(ENDPOINT, {
        method: "POST",
        headers: requestHeaders({ "content-type": "application/json" }),
        body,
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${ENDPOINT}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((done) => setTimeout(done, 1000 * attempt));
    }
  }
}

const rawPath = (start: number, end: number): string => `${RAW_DIR}/${SERIES}-${start}-${end}.json`;

interface Fetched {
  start: number;
  end: number;
  bytes: Buffer;
  retrieved: string;
  sha256: string;
}

async function fetchChunk(
  manifest: Manifest,
  start: number,
  end: number,
  today: string,
  offline: boolean,
): Promise<Fetched> {
  const label = `CPI-U ${SERIES}, ${start}-${end} (POST startyear=${start}, endyear=${end})`;
  const path = rawPath(start, end);
  const known = manifest.entries.find((e) => e.label === label);
  const current = end >= Number(today.slice(0, 4));
  if (known !== undefined && existsSync(join(ROOT, path))) {
    const cached = readFileSync(join(ROOT, path));
    const fresh = !current || known.retrieved === today || offline;
    if (sha256Hex(cached) === known.sha256 && fresh)
      return { start, end, bytes: cached, retrieved: known.retrieved, sha256: known.sha256 };
  }
  if (offline) throw new Error(`Offline and no verified cached copy of ${label}`);
  const bytes = await post(start, end);
  const sha256 = sha256Hex(bytes);
  mkdirSync(dirname(join(ROOT, path)), { recursive: true });
  writeFileSync(join(ROOT, path), bytes);
  const entry = { url: ENDPOINT, label, path, retrieved: today, sha256, bytes: bytes.length };
  manifest.entries = [...manifest.entries.filter((e) => e.label !== label), entry];
  return { start, end, bytes, retrieved: today, sha256 };
}

export interface MonthValue {
  value: number | null;
  note?: string;
}

/**
 * Monthly values from one response, skipping BLS's annual averages (period M13). BLS marks a
 * month it never published with "-" and a footnote (October 2025, during the lapse in
 * appropriations); that month is kept as null with BLS's own words.
 */
export function parseMonths(bytes: Buffer): Map<string, MonthValue> {
  const parsed = response.parse(JSON.parse(bytes.toString("utf8")));
  const months = new Map<string, MonthValue>();
  for (const row of parsed.Results.series[0]?.data ?? []) {
    if (!/^M(0[1-9]|1[0-2])$/.test(row.period)) continue;
    const key = `${row.year}-${row.period.slice(1)}`;
    if (row.value.trim() === "-") {
      const note = row.footnotes?.map((f) => f.text).find((t) => t !== undefined);
      if (note === undefined) throw new Error(`CPI for ${key} is missing with no reason given`);
      months.set(key, { value: null, note: `BLS: ${note}.` });
      continue;
    }
    const value = Number(row.value);
    if (!Number.isFinite(value) || value <= 0) throw new Error(`Bad CPI value ${row.value}`);
    months.set(key, { value });
  }
  return months;
}

/**
 * The one line a paused refresh prints: why, and what the committed data covers and when it was
 * last updated (the newest retrieval among its sources).
 */
export function pausedStatus(reason: string, file: CpiFile, sources: readonly Source[]): string {
  const used = sources.filter((s) => file.sourceIds.includes(s.id));
  const updated =
    used
      .map((s) => s.retrieved)
      .sort()
      .at(-1) ?? "unknown";
  const first = file.months[0]?.month ?? "?";
  const latest = file.months.at(-1)?.month ?? "?";
  return (
    `prices: SKIPPED, refresh paused: ${reason}. Kept ${OUTPUT_PATH} unchanged ` +
    `(${file.series}, ${first} to ${latest}, last updated ${updated}). No request was made.`
  );
}

/** Skip the refresh: keep the committed data, say so in the log and the job summary, exit 0. */
function skipPaused(reason: string): void {
  const file = validateCpi(JSON.parse(readFileSync(join(ROOT, OUTPUT_PATH), "utf8")), OUTPUT_PATH);
  const sources = validateSources(
    JSON.parse(readFileSync(join(ROOT, SOURCES_PATH), "utf8")),
    SOURCES_PATH,
  );
  const line = pausedStatus(reason, file, sources);
  console.log(line);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `\n**${line}**\n`);
}

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  if (!offline && REFRESH_PAUSED !== null) {
    skipPaused(REFRESH_PAUSED);
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const manifest = readManifest(join(ROOT, MANIFEST_PATH), WORKER);
  const lastYear = Number(today.slice(0, 4));
  const fetched: Fetched[] = [];
  for (const [start, end] of chunks(FIRST_YEAR, lastYear))
    fetched.push(await fetchChunk(manifest, start, end, today, offline));

  // Chunk boundaries move when FIRST_YEAR does; keep only the downloads this run used.
  const used = new Set(fetched.map((f) => rawPath(f.start, f.end)));
  manifest.entries = manifest.entries.filter((e) => used.has(e.path));

  const all = new Map<string, MonthValue>();
  for (const f of fetched) for (const [m, v] of parseMonths(f.bytes)) all.set(m, v);
  const months = [...all.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, v]) => (v.note === undefined ? { month, value: v.value } : { month, ...v }));
  const gaps = months.filter((m) => m.value === null).map((m) => m.month);
  const latest = months.at(-1)?.month ?? "";

  const sources: Source[] = fetched.map((f) => ({
    id: sourceId(f.start, f.end),
    name: "US Bureau of Labor Statistics, Consumer Price Index",
    dataset: `CPI for All Urban Consumers (CPI-U), all items, US city average, not seasonally adjusted, series ${SERIES}, ${f.start} to ${f.end} (BLS Public Data API v1)`,
    url: SERIES_PAGE,
    coversYear: f.end,
    retrieved: f.retrieved,
    sha256: f.sha256,
    terms: TERMS,
  }));
  const file: CpiFile = validateCpi(
    {
      series: SERIES,
      title:
        "Consumer Price Index for All Urban Consumers (CPI-U), all items, US city average, 1982-84 = 100",
      sourceIds: sources.map((s) => s.id),
      months,
      notes: [
        `Monthly index values from January ${FIRST_YEAR} through ${latest}, not seasonally adjusted.`,
        "A fiscal year's price level is the average of its twelve months, so it matches each government's own fiscal year.",
        ...(gaps.length === 0
          ? []
          : [
              `BLS published no index for ${gaps.join(", ")}. A fiscal year that includes such a month averages its other eleven months.`,
            ]),
        "Amounts are adjusted by multiplying by the base year's price level and dividing by the figure's own year's.",
      ],
    },
    OUTPUT_PATH,
  );
  await writeJsonIfChanged(join(ROOT, OUTPUT_PATH), file);
  await writeJsonIfChanged(join(ROOT, SOURCES_PATH), stampReceipts(sources, SOURCES_PATH));
  await writeJsonIfChanged(join(ROOT, MANIFEST_PATH), sortedManifest(manifest));
  console.log(`CPI-U written: ${months.length} months, ${months[0]?.month} to ${latest}.`);
}

if (isMain(import.meta)) await main();
