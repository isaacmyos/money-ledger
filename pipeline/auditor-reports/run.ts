// Writes data/auditor-reports/<fips>.json for each state whose auditor's report list a program
// may read (offices.ts), and data/sources/auditor-reports.json. Every response is cached under
// data/raw/auditor-reports/ with its sha256 in data/raw-manifests/auditor-reports.json.
//
//   NODE_USE_ENV_PROXY=1 npx tsx pipeline/auditor-reports/run.ts [--offline] [--place 27]...
import { join } from "node:path";
import { validateAuditorReportsFile } from "../../schema/auditor-reports.ts";
import type { Source } from "../../schema/types.ts";
import { stateByFips } from "../census/states.ts";
import { fetchCached } from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest, type Manifest } from "../lib/manifest.ts";
import { OFFICES, type Office } from "./offices.ts";
import { READERS, type Get } from "./readers.ts";
import { placeArgs, isMain } from "../lib/cli.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const WORKER = "auditor-reports";
const MANIFEST = join(ROOT, `data/raw-manifests/${WORKER}.json`);
const OUT_DIR = join(ROOT, `data/${WORKER}`);
const SOURCES = join(ROOT, `data/sources/${WORKER}.json`);

/** What each office's site says about reuse, for the source receipts. */
const TERMS: Readonly<Record<string, string>> = {
  "06": 'Public domain unless marked otherwise (the State Auditor\'s privacy policy, "Ownership"); titles, dates and links only',
  "11": "Copyright the Office of the D.C. Auditor, all rights reserved; titles, dates and links only, as an index",
  "27": 'The Legislative Auditor encourages linking with the source identified (Website Policies, "Linking Policy"); titles, dates and links only',
  "48": '"Texas State Auditor\'s Office reports are not copyrighted" (SAO Web Site Terms & Policies); titles, dates and links only',
};

/** At least this long between two requests to one site. */
const PAUSE_MS = 2000;

function getter(manifest: Manifest, offline: boolean, sourceIds: string[]): Get {
  let last = 0;
  return async (url, file) => {
    const wait = last + PAUSE_MS - Date.now();
    if (!offline && wait > 0) await new Promise((r) => setTimeout(r, wait));
    const raw = await fetchCached(
      { repoRoot: ROOT, manifest, today: new Date().toISOString().slice(0, 10), offline },
      url,
      `data/raw/${WORKER}/${file}`,
      `State auditor report list: ${file}`,
    );
    last = Date.now();
    sourceIds.push(sourceId(file));
    return raw.bytes.toString("utf8");
  };
}

const sourceId = (file: string): string =>
  `${WORKER}-${file
    .replace(/\.(json|html?|xml)$/, "")
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase()}`;

async function build(office: Office, manifest: Manifest, offline: boolean): Promise<Source[]> {
  const reader = READERS[must(office.reader, "office.reader")];
  const used: string[] = [];
  const result = await reader(getter(manifest, offline, used));
  const state = stateByFips(office.fips);
  const entries = manifest.entries.filter((e) =>
    used.includes(sourceId(itemAt(e.path.split(`${WORKER}/`), 1))),
  );
  const sources: Source[] = entries.map((e) => ({
    id: sourceId(itemAt(e.path.split(`${WORKER}/`), 1)),
    name: `${office.office}, report list`,
    dataset: `${e.label} (${e.url})`,
    url: e.url,
    coversYear: Number(e.retrieved.slice(0, 4)),
    retrieved: e.retrieved,
    sha256: e.sha256,
    terms: TERMS[office.fips] ?? "Not recorded",
  }));
  const file = validateAuditorReportsFile(
    {
      schemaVersion: 1,
      placeId: office.fips,
      name: state.name,
      office: office.office,
      officeUrl: office.url,
      listUrl: result.listUrl,
      covers: result.covers,
      sourceIds: sources.map((s) => s.id).sort(),
      retrieved: lastOf(entries.map((e) => e.retrieved).sort()),
      reports: result.reports,
    },
    `data/${WORKER}/${office.fips}.json`,
  );
  await writeJsonIfChanged(join(OUT_DIR, `${office.fips}.json`), file);
  console.log(
    `${state.name}: ${file.reports.length} reports, newest ${firstOf(file.reports).date}`,
  );
  return sources;
}

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  const wanted = placeArgs(process.argv);
  const manifest = readManifest(MANIFEST, WORKER);
  const sources: Source[] = [];
  for (const office of OFFICES.filter((o) => o.reader !== undefined)) {
    if (wanted.length > 0 && !wanted.includes(office.fips)) continue;
    sources.push(...(await build(office, manifest, offline)));
    await writeJsonIfChanged(MANIFEST, sortedManifest(manifest));
  }
  if (wanted.length === 0)
    await writeJsonIfChanged(
      SOURCES,
      stampReceipts(
        sources.sort((a, b) => a.id.localeCompare(b.id)),
        SOURCES,
      ),
    );
}

if (isMain(import.meta)) await main();
