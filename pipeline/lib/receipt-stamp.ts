// Every receipt written under data/sources/ carries the publisher's page and the date the publisher
// last updated it (schema/types.ts Source.page and SourceUpdated). A pipeline builds its receipts
// as before; stampReceipts fills in what it left out, from:
//   - the raw-file manifests: the portal date the Socrata, ArcGIS and CKAN readers recorded, and
//     the Last-Modified header the fetch client recorded with each download;
//   - the receipt as last written (same id): its page, and its date while its file is unchanged
//     (a date printed in a book, or one `npm run refresh -- dates` found);
//   - the place's inventory (data/inventory/), for the publisher's page listing a file.
// Of several dates it keeps the most authoritative (source-dates.ts bestUpdated). It never
// guesses: with none of these, the date is "not stated" and says where we looked.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { z } from "zod";
import {
  inventoryFileSchema,
  inventoryPlaceId,
  type InventoryFile,
} from "../../schema/inventory.ts";
import type { Source, SourceUpdated, StampedSource } from "../../schema/types.ts";
import { validateSourceDrafts, validateSources } from "../../schema/validate.ts";
import { parseJsonText, readJson } from "../../shared/read-json.ts";
import { rawFileEntrySchema } from "./manifest.ts";
import {
  arcgisItemPage,
  bestUpdated,
  entryUpdated,
  portalKeyOf,
  portalKeysInWords,
  portalKeyString,
  type PortalKey,
} from "./source-dates.ts";

const ROOT = join(import.meta.dirname, "..", "..");

/** A manifest entry as stamping reads it: Treasury's federal manifest records no cached path. */
const stampEntry = rawFileEntrySchema.partial({ path: true });
export type StampEntry = z.infer<typeof stampEntry>;
const stampManifest = z.object({ entries: z.array(stampEntry) });

/** What a receipt is stamped from: every manifest entry, the receipts as written, inventories. */
export interface StampContext {
  byUrl: Map<string, StampEntry[]>;
  bySha: Map<string, StampEntry[]>;
  byPortal: Map<string, StampEntry[]>;
  previous: Map<string, Source>;
  inventories: InventoryFile[];
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => {
  const list = m.get(k);
  if (list === undefined) m.set(k, [v]);
  else list.push(v);
};

const jsonFiles = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((n) => n.endsWith(".json"))
        .sort()
        .map((n) => join(dir, n))
    : [];

/** Reads every manifest, receipts file and inventory under `root`. */
export function loadStampContext(root: string = ROOT): StampContext {
  const ctx: StampContext = {
    byUrl: new Map(),
    bySha: new Map(),
    byPortal: new Map(),
    previous: new Map(),
    inventories: [],
  };
  for (const path of jsonFiles(join(root, "data", "raw-manifests")))
    for (const e of readJson(path, stampManifest).entries) {
      push(ctx.byUrl, e.url, e);
      push(ctx.bySha, e.sha256, e);
      const k = portalKeyOf(e.url);
      if (k !== null) push(ctx.byPortal, portalKeyString(k), e);
    }
  for (const path of jsonFiles(join(root, "data", "sources"))) {
    for (const s of validateSourceDrafts(parseJsonText(readFileSync(path, "utf8"), path), path))
      ctx.previous.set(s.id, s);
  }
  for (const path of jsonFiles(join(root, "data", "inventory")))
    ctx.inventories.push(readJson(path, inventoryFileSchema));
  return ctx;
}

const contexts = new Map<string, StampContext>();
const contextFor = (root: string): StampContext => {
  let c = contexts.get(root);
  if (c === undefined) {
    c = loadStampContext(root);
    contexts.set(root, c);
  }
  return c;
};

/** URLs a receipt names: its own, and any in its words. */
const urlsOf = (s: Pick<Source, "url" | "dataset">): string[] => [
  s.url,
  ...[...s.dataset.matchAll(/https:\/\/[^\s),;"']+/g)].map((m) => m[0].replace(/[.:]+$/, "")),
];

/** The portal datasets a receipt reads, by its URLs, its words and its files' URLs. */
export function portalKeysOf(
  s: Pick<Source, "url" | "dataset">,
  entries: readonly StampEntry[],
): PortalKey[] {
  const keys = [
    ...urlsOf(s).map(portalKeyOf),
    ...portalKeysInWords(s.dataset),
    ...entries.map((e) => portalKeyOf(e.url)),
  ].filter((k): k is PortalKey => k !== null);
  return [...new Map(keys.map((k) => [portalKeyString(k), k])).values()];
}

/** The manifest entries of a receipt's file or files: by its URL, or by its sha256. */
export function entriesOf(ctx: StampContext, s: Pick<Source, "url" | "sha256">): StampEntry[] {
  const byUrl = ctx.byUrl.get(s.url) ?? [];
  const bySha = s.sha256 === null ? [] : (ctx.bySha.get(s.sha256) ?? []);
  return [...new Set([...byUrl, ...bySha])];
}

/** A page a reader can open, by its address: not a file, a query or an API. */
export function looksLikePage(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.hostname.startsWith("api.")) return false;
  const path = u.pathname.toLowerCase();
  if (/\.(pdf|xlsx?|xlsm|csv|zip|json|txt|xml|docx?|pptx?|dat|tsv|geojson|gz)$/.test(path))
    return false;
  if (/\/(api|resource|wp-json|sharing\/rest|rest\/services|datastore|download)(\/|$)/.test(path))
    return false;
  if (/\/(featureserver|mapserver)\b/.test(path)) return false;
  return !/[?&](\$|%24)|[?&](format|f|outputformat)=(csv|json|pjson|xlsx?)\b/i.test(u.search);
}

/** A portal dataset's page, where its key alone gives it. */
export function derivedPortalPage(k: PortalKey): string | null {
  switch (k.kind) {
    case "socrata":
      return `https://${k.host}/d/${k.id}`;
    case "ckan-package":
      return `https://${k.host}/dataset/${k.id}`;
    case "arcgis-item":
      return arcgisItemPage(k.id);
    default:
      return null;
  }
}

/** The inventory items that may list a dataset's files, most likely first. */
const INVENTORY_KINDS: Record<string, readonly string[]> = {
  budgets: ["budget_proposed", "budget_enacted", "budget_execution"],
  "budget-execution": ["budget_execution", "budget_enacted", "open_data_portal"],
  checkbooks: ["checkbook", "acfr", "open_data_portal"],
  payroll: ["payroll", "open_data_portal"],
  contracts: ["contracts", "open_data_portal"],
  capital: ["capital_debt", "open_data_portal"],
  "tax-breaks": ["revenue_detail", "other_notable"],
  grants: ["grants", "open_data_portal"],
  "auditor-reports": ["auditor_reports"],
};

/** A site's home page says nothing about one file: not a page for it. */
const homePage = (url: string): boolean =>
  new URL(url).pathname.replace(/\/(index\.\w+)?$/, "") === "";

const bareHost = (url: string): string | null => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** Words in a budget document's title that say it is the enacted budget, not the proposal. */
const ENACTED =
  /\b(enacted|appropriations? (act|bill|law)|general appropriation|adopted|approved|act\b|chapter|session law|public act|line[- ]item veto|conference)/i;

/**
 * The inventory's page for a receipt's file: an item of the dataset's kinds, on the same host as
 * the file, that is itself a page. For a budget book, the proposed or enacted item by its title.
 */
function inventoryPage(
  ctx: StampContext,
  s: Pick<Source, "url" | "dataset">,
  dataset: string,
  placeId: string | null,
): string | null {
  const kinds = INVENTORY_KINDS[dataset];
  if (kinds === undefined) return null;
  const host = bareHost(s.url);
  if (host === null) return null;
  const order =
    dataset === "budgets" && ENACTED.test(s.dataset)
      ? ["budget_enacted", ...kinds.filter((k) => k !== "budget_enacted")]
      : kinds;
  const files = ctx.inventories.filter((f) => placeId === null || inventoryPlaceId(f) === placeId);
  for (const kind of order)
    for (const f of files) {
      const item: unknown = Object.entries(f.items).find(([k]) => k === kind)?.[1];
      const url = inventoryUrl.safeParse(item).data?.url ?? null;
      if (
        url !== null &&
        bareHost(url) === host &&
        looksLikePage(url) &&
        !homePage(url) &&
        url !== s.url
      )
        return url;
    }
  return null;
}

const inventoryUrl = z.object({ url: z.string().nullable() });

/**
 * National publishers' pages for the files they publish, by the file's address: the program
 * pages our method notes cite (site/pages/info.ts, docs/census-spot-checks.md).
 */
const PROGRAM_PAGES: readonly [prefix: string, page: string][] = [
  [
    "https://www2.census.gov/programs-surveys/gov-finances/",
    "https://www.census.gov/programs-surveys/gov-finances.html",
  ],
  [
    "https://www2.census.gov/programs-surveys/apes/",
    "https://www.census.gov/programs-surveys/apes.html",
  ],
  [
    "https://www2.census.gov/programs-surveys/aspp/",
    "https://www.census.gov/programs-surveys/aspp.html",
  ],
  [
    "https://www2.census.gov/programs-surveys/popest/",
    "https://www.census.gov/programs-surveys/popest.html",
  ],
  [
    "https://www2.census.gov/programs-surveys/school-finances/",
    "https://www.census.gov/programs-surveys/school-finances.html",
  ],
  [
    "https://www2.census.gov/programs-surveys/state/",
    "https://www.census.gov/programs-surveys/state.html",
  ],
  [
    "https://www2.census.gov/geo/tiger/GENZ",
    "https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html",
  ],
];

/** The program page for a national publisher's file, if we keep one. */
const programPage = (url: string): string | null =>
  PROGRAM_PAGES.find(([prefix]) => url.startsWith(prefix))?.[1] ?? null;

const NO_PAGE =
  "No page of the publisher's that lists this file was found; the file's own address is the source.";

interface PageChoice {
  page: string | null;
  pageWhy?: string;
}

/**
 * A receipt's page: one it already has; the portal's, as its metadata gives it now; the one it
 * had when last written; the portal's from the dataset's id alone; its own address or one in its
 * words when that is a page; or the inventory's page listing the file. Otherwise none, and why.
 */
export function choosePage(
  ctx: StampContext,
  s: Source,
  o: {
    dataset: string;
    placeId: string | null;
    /** Pages portal metadata gives now (a fresh check, or a reader's in the manifest). */
    fresh: readonly (string | null)[];
    /** Pages a portal dataset's id gives (derivedPortalPage). */
    derived: readonly (string | null)[];
  },
): PageChoice {
  if (s.page !== undefined)
    return s.page === null ? { page: null, pageWhy: s.pageWhy ?? NO_PAGE } : { page: s.page };
  const fresh = o.fresh.find((p): p is string => p !== null);
  if (fresh !== undefined) return { page: fresh };
  const before = ctx.previous.get(s.id);
  if (before?.page !== undefined && before.page !== null) return { page: before.page };
  const derived = o.derived.find((p): p is string => p !== null);
  if (derived !== undefined) return { page: derived };
  const named = urlsOf(s).find(looksLikePage);
  if (named !== undefined) return { page: named };
  const listed = inventoryPage(ctx, s, o.dataset, o.placeId) ?? programPage(s.url);
  if (listed !== null) return { page: listed };
  if (before?.page === null) return { page: null, pageWhy: before.pageWhy ?? NO_PAGE };
  return { page: null, pageWhy: NO_PAGE };
}

const NOT_STATED: SourceUpdated = {
  date: null,
  basis: "not-stated",
  detail:
    "No portal metadata, Last-Modified header or printed date was recorded for this file when it was retrieved.",
};

/** Dates a receipt's files and datasets carry in the manifests. */
export function manifestDates(
  ctx: StampContext,
  s: Source,
): {
  dates: (SourceUpdated | null)[];
  /** Pages the readers' portal metadata gave. */
  pages: (string | null)[];
  /** Pages the portal datasets' ids give. */
  derived: (string | null)[];
  keys: PortalKey[];
} {
  const entries = entriesOf(ctx, s);
  const keys = portalKeysOf(s, entries);
  const portalEntries = keys.flatMap((k) => ctx.byPortal.get(portalKeyString(k)) ?? []);
  const withPortal = portalEntries.filter((e) => e.published !== undefined);
  return {
    dates: [...entries, ...withPortal].map(entryUpdated),
    pages: withPortal.map((e) => e.published?.page ?? null),
    derived: keys.map(derivedPortalPage),
    keys,
  };
}

/**
 * The previous receipt's date, while it still holds: a portal's date describes the dataset; any
 * other describes the file, so it holds only while the file's sha256 is the same.
 */
function carriedDate(ctx: StampContext, s: Source): SourceUpdated | null {
  const before = ctx.previous.get(s.id);
  const u = before?.sourceUpdated;
  if (before === undefined || u === undefined) return null;
  if (u.basis === "portal-metadata" || before.sha256 === s.sha256) return u;
  return null;
}

/** `s` with its page and publisher's date, keys in a fixed order after the receipt's own. */
function stampOne(
  ctx: StampContext,
  s: Source,
  o: { dataset: string; placeId: string | null },
): StampedSource {
  const m = manifestDates(ctx, s);
  const updated = bestUpdated([s.sourceUpdated, ...m.dates, carriedDate(ctx, s)]) ?? NOT_STATED;
  const page = choosePage(ctx, s, { ...o, fresh: m.pages, derived: m.derived });
  const { page: _p, pageWhy: _w, sourceUpdated: _u, ...rest } = s;
  return {
    ...rest,
    page: page.page,
    ...(page.pageWhy === undefined ? {} : { pageWhy: page.pageWhy }),
    sourceUpdated: updated,
  };
}

/** The dataset and place a receipts file belongs to: data/sources/<dataset>[/<place id>].json. */
export function fileParts(
  path: string,
  root: string = ROOT,
): { dataset: string; placeId: string | null } {
  const rel = relative(root, resolve(root, path)).replace(/\\/g, "/");
  const m = /data\/sources\/([^/]+?)(?:\/([^/]+))?\.json$/.exec(rel);
  if (m?.[1] === undefined) throw new Error(`${path} is not a receipts file under data/sources/`);
  return { dataset: m[1], placeId: m[2] ?? null };
}

/**
 * The receipts for `file` (a path under data/sources/), each with its page and the publisher's
 * date, validated: what every pipeline writes.
 */
export function stampReceipts(
  drafts: readonly Source[],
  file: string,
  root: string = ROOT,
): StampedSource[] {
  const ctx = contextFor(root);
  const parts = fileParts(file, root);
  return validateSources(
    drafts.map((s) => stampOne(ctx, s, parts)),
    relative(root, resolve(root, file)),
  );
}
