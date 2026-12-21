// Grants pipeline: npx tsx pipeline/grants/run.ts [--offline] [--place <place>]...
// Writes data/grants/<place id>.json for every state and city (schema/grants.ts), its sources
// data/sources/grants.json and the raw-file manifest data/raw-manifests/grants.json. Three
// feeders, kept apart (docs/grants-method.md): the place's checkbook under its own grant codes
// (checkbook.ts, from data/checkbooks/), federal subawards the government passed on (subawards.ts,
// USAspending), and the place's own grant-award datasets where one is built (portals.ts).
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateCheckbookFile, type CheckbookFile } from "../../schema/checkbook.ts";
import { validateGrantsFile, type GrantsFile } from "../../schema/grants.ts";
import type { Source } from "../../schema/types.ts";
import { validateSources } from "../../schema/validate.ts";
import { sha256Hex } from "../lib/hash.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest, type Manifest } from "../lib/manifest.ts";
import { parseJsonText } from "../../shared/read-json.ts";
import { readPlaces, type PlaceRef } from "../flows/places.ts";
import { checkbookFeeder, readGrantRows } from "./checkbook.ts";
import {
  CATEGORY_RECIPIENT_URL,
  GRANTS_DIR,
  MANIFEST_FILE,
  RAW_REL_DIR,
  ROOT,
  SEARCH_PAGE,
  SOURCES_FILE,
  SUBAWARD_FIRST_YEAR,
  SUBAWARD_LAST_YEAR,
  USASPENDING_TERMS,
} from "./config.ts";
import { paced, type RecordedContext } from "../lib/fetch/index.ts";
import { portalsFor, portalSources } from "./portals.ts";
import { citySubawards, stateSubawards } from "./subawards.ts";
import { placeArgs, isMain } from "../lib/cli.ts";
import { firstOf, lastOf } from "../../shared/must.ts";

/** A pause before each live request, to keep the load on USAspending's API light. */
const API_PAUSE_MS = 250;

function readCheckbook(id: string): CheckbookFile | null {
  const path = join(ROOT, "data", "checkbooks", `${id}.json`);
  if (!existsSync(path)) return null;
  return validateCheckbookFile(parseJsonText(readFileSync(path, "utf8"), path), path);
}

/** The checkbook's own source ids behind its category figures. */
function checkbookSourceIds(file: CheckbookFile): string[] {
  const ids = new Set<string>();
  for (const y of file.years) {
    const r = y.receipts.byCategory ?? y.receipts.total;
    ids.add(r.sourceId);
  }
  return [...ids].sort();
}

/** One fingerprint for a place's responses: the sha256 of each response's URL and sha256. */
function familyHash(manifest: Manifest, urls: ReadonlySet<string>): string {
  const lines = manifest.entries
    .filter((e) => urls.has(e.url))
    .map((e) => `${e.url} ${e.sha256}`)
    .sort();
  return sha256Hex(lines.join("\n"));
}

function subawardSource(
  id: string,
  who: string,
  manifest: Manifest,
  urls: ReadonlySet<string>,
): Source {
  const retrieved = lastOf(
    manifest.entries
      .filter((e) => urls.has(e.url))
      .map((e) => e.retrieved)
      .sort(),
  );
  return {
    id,
    name: "USAspending.gov (US Department of the Treasury), subaward data reported by prime recipients under FFATA",
    dataset: `Grant subawards of ${who}, federal fiscal years ${SUBAWARD_FIRST_YEAR} to ${SUBAWARD_LAST_YEAR}, by subaward date. The link opens Award Search; choose Sub-Awards and set the same filters to see the figures. Read through the API (POST ${CATEGORY_RECIPIENT_URL} and the other search endpoints; each request body is in data/raw-manifests/grants.json); sha256 is of the sorted list of every response's URL and sha256 there`,
    url: SEARCH_PAGE,
    coversYear: SUBAWARD_LAST_YEAR,
    retrieved,
    sha256: familyHash(manifest, urls),
    terms: USASPENDING_TERMS,
  };
}

async function buildPlace(
  ctx: RecordedContext,
  place: PlaceRef,
  sources: Source[],
): Promise<GrantsFile> {
  const book = readCheckbook(place.id);
  const checkbook =
    book === null ? null : checkbookFeeder(book, readGrantRows(place.id), checkbookSourceIds(book));

  ctx.used = new Set();
  const sub =
    place.kind === "state"
      ? await stateSubawards(ctx, place.stateCode)
      : await citySubawards(ctx, place.id, place.name);
  if (sub !== null)
    sources.push(
      subawardSource(
        firstOf(sub.sourceIds),
        place.kind === "state"
          ? `state-government primes, to subrecipients in ${place.name}`
          : `the City of ${place.name}'s own prime grants`,
        ctx.manifest,
        ctx.used,
      ),
    );

  const portals = await portalsFor(place.id, ctx);
  const file: GrantsFile = {
    schemaVersion: 1,
    placeId: place.id,
    name: place.name,
    kind: place.kind,
    checkbook,
    subawards: sub?.feeder ?? null,
    portals,
    notes: [
      "The feeders cover different money and can overlap: a federal subaward a state passes to a nonprofit is also a payment in the state's checkbook, and a state grant program can appear in its own grant dataset and in the checkbook. They are shown side by side and never added together.",
    ],
  };
  return validateGrantsFile(file, `grants ${place.id}`);
}

async function main(): Promise<void> {
  const argv = process.argv;
  const wanted = placeArgs(argv);
  const manifest = readManifest(MANIFEST_FILE, "grants");
  const ctx: RecordedContext & { used: Set<string> } = {
    repoRoot: ROOT,
    rawDir: RAW_REL_DIR,
    transport: paced(API_PAUSE_MS),
    manifest,
    today: new Date().toISOString().slice(0, 10),
    offline: argv.includes("--offline"),
    used: new Set(),
  };
  const kind = argv.includes("--kind") ? argv[argv.indexOf("--kind") + 1] : undefined;
  const places = [...readPlaces("state"), ...readPlaces("city")].filter(
    (p) =>
      (wanted.length === 0 || wanted.includes(p.id)) && (kind === undefined || p.kind === kind),
  );
  const sources: Source[] = [];
  const allUsed = new Set<string>();
  mkdirSync(GRANTS_DIR, { recursive: true });
  for (const place of places) {
    const file = await buildPlace(ctx, place, sources);
    for (const u of ctx.used) allUsed.add(u);
    await writeJsonIfChanged(join(GRANTS_DIR, `${place.id}.json`), file);
    // Keep what is downloaded so far: a lost connection later costs one place.
    if (!ctx.offline) await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
    const s = file.subawards?.years.find((y) => y.fiscalYear === 2025);
    const c = file.checkbook?.status === "built" ? file.checkbook.years.at(-1) : undefined;
    console.log(
      `${place.id} ${place.name}: checkbook ${file.checkbook?.status ?? "none"}${c ? ` FY${c.fiscalYear} $${c.total.toLocaleString("en-US")}` : ""}; subawards FY2025 ${s ? `$${s.total.toLocaleString("en-US")} (${s.count ?? "?"})` : "none"}; portals ${file.portals.length}`,
    );
  }
  if (wanted.length > 0 || kind !== undefined) return;
  sources.push(...(await portalSources(ctx)));
  // Drop manifest entries no request of this run used.
  manifest.entries = manifest.entries.filter(
    (e) => allUsed.has(e.url) || !e.url.includes("api.usaspending.gov"),
  );
  await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
  const sorted = validateSources(
    [...sources].sort((a, b) => a.id.localeCompare(b.id)),
    "grants sources",
  );
  await writeJsonIfChanged(SOURCES_FILE, sorted);
}

if (isMain(import.meta)) await main();
