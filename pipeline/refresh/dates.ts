// `npm run refresh -- dates [<dataset>...]`: when each publisher last updated what our receipts
// point to, and the publisher's page for it (docs/source-dates.md). Nothing is downloaded again:
//
//   - a portal dataset (Socrata, ArcGIS, CKAN): one metadata request per dataset, however many
//     receipts read it; Treasury's Fiscal Data and USAspending: their own metadata endpoints;
//   - any other file: a HEAD request for its Last-Modified header, where robots.txt allows;
//   - a PDF in data/raw/: a publication date printed on its first pages ("Released January
//     2025", or a date alone on a line of the title page), with the page it was read from.
//
// Every request goes through the fetch client (robots.txt, the honest User-Agent, a pause between
// requests to one host, a 403 stops requests to its host); answers are cached under
// data/raw/source-dates/. By default the metadata and headers are asked for again (this is a
// check); --cache reuses what an earlier run cached, --offline asks for nothing. Each receipt
// keeps the most authoritative date (source-dates.ts bestUpdated), or says it is not stated and
// where we looked. It rewrites data/sources/ only where something changed, and prints counts by
// basis for each dataset and the receipts whose publisher updated them after we retrieved them.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Source, SourceUpdated, StampedSource } from "../../schema/types.ts";
import { validateSourceDrafts, validateSources } from "../../schema/validate.ts";
import { checkJson, parseJsonText } from "../../shared/read-json.ts";
import { updatedSinceRetrieved } from "../../shared/source-updated.ts";
import {
  checkRobots,
  crawlDelayMs,
  fetchCached,
  headRequest,
  servedFromCache,
  type FetchContext,
  type HeadAnswer,
} from "../lib/fetch/index.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { readManifest, sortedManifest } from "../lib/manifest.ts";
import {
  choosePage,
  entriesOf,
  fileParts,
  loadStampContext,
  looksLikePage,
  manifestDates,
  portalKeysOf,
  type StampContext,
  type StampEntry,
} from "../lib/receipt-stamp.ts";
import {
  arcgisItemPage,
  bestUpdated,
  metadataUrl,
  portalKeyString,
  portalUpdated,
  readPortalDate,
  type PortalDate,
  type PortalKey,
} from "../lib/source-dates.ts";

interface DatesOptions {
  root: string;
  /** Receipts datasets to check (data/sources/<name>[.json]); all when empty. */
  datasets: readonly string[];
  offline: boolean;
  /** Skip HEAD requests (portal metadata and printed dates only). */
  heads: boolean;
  today: string;
  log: (line: string) => void;
}

/** One receipt being checked. */
interface Work {
  file: string;
  dataset: string;
  placeId: string | null;
  source: Source;
  entries: StampEntry[];
  keys: PortalKey[];
}

/** What a metadata request found for one portal dataset. */
interface PortalAnswer {
  found: PortalDate | null;
  checked: string;
  /** Why there is no date: "HTTP 404", "robots.txt disallows ...", "no date field". */
  note?: string;
}

const RAW = "data/raw/source-dates";
const PACE_MS = 1100;
const HOSTS_AT_ONCE = 6;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const hostOf = (url: string): string => new URL(url).host;

/** Runs `jobs` grouped by host: each host's one at a time, a few hosts at once. */
async function byHost<T>(
  items: readonly T[],
  host: (t: T) => string,
  job: (t: T, first: boolean) => Promise<void>,
): Promise<void> {
  const groups = new Map<string, T[]>();
  for (const t of items) {
    const h = host(t);
    groups.set(h, [...(groups.get(h) ?? []), t]);
  }
  const queue = [...groups.values()];
  const worker = async (): Promise<void> => {
    for (let g = queue.shift(); g !== undefined; g = queue.shift())
      for (const [i, t] of g.entries()) await job(t, i === 0);
  };
  await Promise.all(Array.from({ length: HOSTS_AT_ONCE }, worker));
}

const rawPath = (k: PortalKey): string => {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9.-]+/g, "_").slice(0, 120);
  switch (k.kind) {
    case "arcgis-layer":
      return `${RAW}/meta/arcgis-layer/${safe(k.url.replace(/^https:\/\//, ""))}.json`;
    case "arcgis-item":
      return `${RAW}/meta/arcgis-item/${k.id}.json`;
    default:
      return `${RAW}/meta/${k.kind}/${safe(k.host)}/${safe(k.id)}.json`;
  }
};

/** The date a cached answer was last asked for: today, or the cached file's time. */
async function checkedOn(
  fc: FetchContext,
  url: string,
  path: string,
  today: string,
): Promise<string> {
  const abs = join(fc.repoRoot, path);
  return (await servedFromCache(fc, url, path)) && existsSync(abs)
    ? statSync(abs).mtime.toISOString().slice(0, 10)
    : today;
}

async function fetchPortals(
  fc: FetchContext,
  keys: readonly PortalKey[],
  o: DatesOptions,
): Promise<Map<string, PortalAnswer>> {
  const out = new Map<string, PortalAnswer>();
  await byHost(
    keys,
    (k) => hostOf(metadataUrl(k)),
    async (k, first) => {
      const url = metadataUrl(k);
      const path = rawPath(k);
      const cached = await servedFromCache(fc, url, path);
      if (!cached && !o.offline) {
        await checkRobots(url).catch(() => undefined); // read now, so its Crawl-delay is known
        if (!first) await sleep(Math.max(PACE_MS, crawlDelayMs(url)));
      }
      const checked = await checkedOn(fc, url, path, o.today);
      try {
        const f = await fetchCached(fc, url, path, `metadata of ${portalKeyString(k)}`, {
          attempts: 2,
          timeoutMs: 60_000,
          maxBytes: 20 * 1024 * 1024,
        });
        const json = parseJsonText(f.bytes.toString("utf8"), url);
        const found = readPortalDate(k, json);
        out.set(portalKeyString(k), {
          found,
          checked,
          ...(found === null ? { note: "the metadata is an error answer" } : {}),
          ...(found !== null && found.date === null
            ? { note: "the metadata has no date field" }
            : {}),
        });
      } catch (e) {
        out.set(portalKeyString(k), {
          found: null,
          checked,
          note: message(e).split("\n")[0] ?? "",
        });
      }
    },
  );
  return out;
}

// Treasury's Fiscal Data metadata: one document listing every table's last update.
const FISCALDATA_META = "https://api.fiscaldata.treasury.gov/services/dtg/metadata/";
const fiscalData = z.array(
  z.looseObject({
    dataset_path: z.string().nullable().optional(),
    apis: z.array(
      z.looseObject({ endpoint_txt: z.string().nullable(), last_updated: z.string().nullable() }),
    ),
  }),
);
// USAspending's documented endpoint for when its award data was last updated.
const USASPENDING_META = "https://api.usaspending.gov/api/v2/awards/last_updated/";

interface Federal {
  /** Treasury table endpoint path to its last update and the dataset's page. */
  treasury: Map<string, { date: string; page: string | null; checked: string }>;
  usaspending: { date: string; checked: string } | null;
}

async function fetchFederal(
  fc: FetchContext,
  work: readonly Work[],
  o: DatesOptions,
): Promise<Federal> {
  const out: Federal = { treasury: new Map(), usaspending: null };
  const mentions = (host: string) =>
    work.some(
      (w) =>
        w.source.url.includes(host) ||
        w.source.dataset.includes(host) ||
        w.entries.some((e) => e.url.includes(host)),
    );
  if (mentions("api.fiscaldata.treasury.gov")) {
    const path = `${RAW}/meta/fiscaldata.json`;
    try {
      const checked = await checkedOn(fc, FISCALDATA_META, path, o.today);
      const f = await fetchCached(fc, FISCALDATA_META, path, "Fiscal Data dataset metadata");
      const list = checkJson(
        parseJsonText(f.bytes.toString("utf8"), FISCALDATA_META),
        fiscalData,
        FISCALDATA_META,
      );
      for (const d of list)
        for (const a of d.apis)
          if (
            a.endpoint_txt !== null &&
            a.last_updated !== null &&
            /^\d{4}-\d{2}-\d{2}$/.test(a.last_updated)
          )
            out.treasury.set(a.endpoint_txt, {
              date: a.last_updated,
              page: d.dataset_path
                ? `https://fiscaldata.treasury.gov/datasets/${d.dataset_path}/`
                : null,
              checked,
            });
    } catch (e) {
      o.log(`Fiscal Data metadata: ${message(e)}`);
    }
  }
  if (mentions("usaspending.gov")) {
    const path = `${RAW}/meta/usaspending-last-updated.json`;
    try {
      const checked = await checkedOn(fc, USASPENDING_META, path, o.today);
      const f = await fetchCached(fc, USASPENDING_META, path, "USAspending last updated");
      const j = checkJson(
        parseJsonText(f.bytes.toString("utf8"), USASPENDING_META),
        z.object({ last_updated: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/) }),
        USASPENDING_META,
      );
      const [m, d, y] = j.last_updated.split("/");
      out.usaspending = { date: `${y}-${m}-${d}`, checked };
    } catch (e) {
      o.log(`USAspending last_updated: ${message(e)}`);
    }
  }
  return out;
}

function federalDates(w: Work, fed: Federal): { dates: SourceUpdated[]; pages: string[] } {
  const dates: SourceUpdated[] = [];
  const pages: string[] = [];
  for (const url of [w.source.url, ...w.entries.map((e) => e.url)]) {
    if (!url.startsWith("https://api.fiscaldata.treasury.gov/")) continue;
    const path = new URL(url.split("#")[0] ?? url).pathname;
    const t = fed.treasury.get(path);
    if (t === undefined) continue;
    dates.push({
      date: t.date,
      basis: "portal-metadata",
      detail: `Fiscal Data's last_updated for ${path} (${FISCALDATA_META})`,
      checked: t.checked,
    });
    if (t.page !== null) pages.push(t.page);
  }
  const usa = [w.source.url, w.source.dataset, ...w.entries.map((e) => e.url)].some((u) =>
    u.includes("api.usaspending.gov"),
  );
  if (usa && fed.usaspending !== null)
    dates.push({
      date: fed.usaspending.date,
      basis: "portal-metadata",
      detail: `USAspending's award data last_updated (${USASPENDING_META})`,
      checked: fed.usaspending.checked,
    });
  return { dates, pages };
}

// ---- Printed dates -----------------------------------------------------------------------------

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const MONTH = `(January|February|March|April|May|June|July|August|September|October|November|December)`;
const DATE_WORDS = `${MONTH}\\s+(?:(\\d{1,2}),?\\s+)?(\\d{4})`;
const CUE = new RegExp(
  `\\b(Released|Published|Issued|Printed|Submitted|Transmitted|Revised|Updated|Dated|Publication date|Release date)\\b[ :]*(?:on|in)?[ :]*${DATE_WORDS}`,
  "gi",
);
const ALONE = new RegExp(`^\\s*${DATE_WORDS}\\s*$`, "i");

const pad = (n: number) => String(n).padStart(2, "0");
function isoOf(month: string, day: string | undefined, year: string): string | null {
  const m = MONTHS.indexOf(month.toLowerCase()) + 1;
  if (m === 0) return null;
  if (day === undefined) return `${year}-${pad(m)}`;
  const d = Number(day);
  if (d < 1 || d > 31) return null;
  return `${year}-${pad(m)}-${pad(d)}`;
}

/** A date printed on a PDF's first pages: after a cue word, or alone on a line of page 1. */
export function printedDate(
  pages: readonly string[],
  retrieved: string,
  coversYear: number,
): { date: string; page: number; text: string } | null {
  const ok = (iso: string) =>
    iso.slice(0, iso.length) <= retrieved.slice(0, iso.length) &&
    Number(iso.slice(0, 4)) >= coversYear - 3;
  let best: { date: string; page: number; text: string } | null = null;
  for (const [i, text] of pages.entries())
    for (const m of text.matchAll(CUE)) {
      const iso = m[2] !== undefined && m[4] !== undefined ? isoOf(m[2], m[3], m[4]) : null;
      if (iso !== null && ok(iso) && (best === null || iso > best.date))
        best = { date: iso, page: i + 1, text: m[0].replace(/\s+/g, " ").trim() };
    }
  if (best !== null) return best;
  for (const line of (pages[0] ?? "").split("\n")) {
    const m = ALONE.exec(line);
    const iso = m?.[1] !== undefined && m[3] !== undefined ? isoOf(m[1], m[2], m[3]) : null;
    if (iso !== null && ok(iso)) return { date: iso, page: 1, text: line.trim() };
  }
  return null;
}

const PRINTED_PAGES = 3;

/** The text of a PDF's first pages, one string each; none when pdftotext can't read it. */
function firstPages(path: string): string[] {
  try {
    const text = execFileSync(
      "pdftotext",
      ["-layout", "-f", "1", "-l", String(PRINTED_PAGES), path, "-"],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
    );
    return text.split("\f").slice(0, PRINTED_PAGES);
  } catch {
    return []; // a file pdftotext can't read has no printed date we can see
  }
}

function documentDate(
  root: string,
  w: Work,
  memo: Map<string, SourceUpdated | string>,
): SourceUpdated | string {
  const pdfs = w.entries.flatMap((e) =>
    e.path !== undefined && /\.pdf$/i.test(e.path) && existsSync(join(root, e.path))
      ? [{ ...e, path: e.path }]
      : [],
  );
  if (pdfs.length === 0)
    return w.entries.some((e) => e.path !== undefined && /\.pdf$/i.test(e.path))
      ? "the cached PDF was not at hand to read"
      : "not a PDF";
  const found: SourceUpdated[] = [];
  for (const e of pdfs) {
    const before = memo.get(e.sha256);
    if (before !== undefined) {
      if (typeof before !== "string") found.push(before);
      continue;
    }
    const pages = firstPages(join(root, e.path));
    const d = printedDate(pages, e.retrieved, w.source.coversYear);
    const result: SourceUpdated | string =
      d === null
        ? `no publication date printed on pages 1 to ${PRINTED_PAGES}`
        : {
            date: d.date,
            basis: "document-date",
            detail: `"${d.text}", printed on page ${d.page} of ${e.url}`,
          };
    memo.set(e.sha256, result);
    if (typeof result !== "string") found.push(result);
  }
  return bestUpdated(found) ?? `no publication date printed on pages 1 to ${PRINTED_PAGES}`;
}

// ---- HEAD --------------------------------------------------------------------------------------

/** Hosts whose answers carry no file dates, or that we never send HEAD to. */
const NO_HEAD =
  /^(api\.usaspending\.gov|api\.fac\.gov|api\.bls\.gov|api\.fiscaldata\.treasury\.gov)$/;

/** The files a HEAD request can date: each GET answer of the receipt that isn't a portal query. */
function headTargets(w: Work): string[] {
  const urls = w.entries.map((e) => e.url).filter((u) => !u.includes("#request="));
  if (urls.length === 0 && !looksLikePage(w.source.url)) urls.push(w.source.url);
  return [...new Set(urls)].filter((u) => {
    try {
      const host = new URL(u).hostname;
      return !NO_HEAD.test(host) && portalKeysOf({ url: u, dataset: "" }, []).length === 0;
    } catch {
      return false;
    }
  });
}

/** At most this many files of one receipt get a HEAD request: a receipt summing hundreds of files
 *  is dated by its portal, or its newest files' headers would mean little. */
const HEADS_PER_RECEIPT = 12;

function headDates(answers: readonly HeadAnswer[]): { dates: SourceUpdated[]; notes: string[] } {
  const dates: SourceUpdated[] = [];
  const notes: string[] = [];
  for (const a of answers) {
    // A server that stamps every answer with the time it sends it says nothing about the file.
    if (a.lastModified !== null && a.lastModified.slice(0, 10) === a.checked)
      notes.push(`${hostOf(a.url)} sent the time of its answer as Last-Modified`);
    else if (a.lastModified !== null)
      dates.push({
        date: a.lastModified.slice(0, 10),
        basis: "http-last-modified",
        detail: `Last-Modified header of ${a.url}`,
        checked: a.checked,
      });
    else if (a.status >= 200 && a.status < 300)
      notes.push(`${hostOf(a.url)} sent no Last-Modified header`);
    else if (a.status === 0)
      notes.push(`no HEAD request to ${hostOf(a.url)}: ${a.note ?? "not asked"}`);
    else notes.push(`${hostOf(a.url)} answered HEAD with HTTP ${a.status}`);
  }
  return { dates, notes };
}

// ---- The check ---------------------------------------------------------------------------------

function receiptsFiles(root: string, datasets: readonly string[]): string[] {
  const dir = join(root, "data", "sources");
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((n) => n.endsWith(".json"))
    .map((n) => `data/sources/${n.replace(/\\/g, "/")}`)
    .filter((p) => datasets.length === 0 || datasets.includes(fileParts(p, root).dataset))
    .sort();
}

interface DatesReport {
  /** Dataset to basis to receipts. */
  byBasis: Map<string, Map<string, number>>;
  /** Dataset to [receipts with a page, receipts]. */
  pages: Map<string, [number, number]>;
  /** Receipts the publisher updated after we retrieved them. */
  since: { file: string; id: string; retrieved: string; updated: string; basis: string }[];
  changedFiles: string[];
}

export async function checkDates(o: DatesOptions): Promise<DatesReport> {
  const ctx: StampContext = loadStampContext(o.root);
  const files = receiptsFiles(o.root, o.datasets);
  const work: Work[] = [];
  const raw = new Map<string, Source[]>();
  for (const file of files) {
    const path = join(o.root, file);
    const list = validateSourceDrafts(parseJsonText(readFileSync(path, "utf8"), path), file);
    raw.set(file, list);
    const parts = fileParts(file, o.root);
    for (const source of list) {
      const entries = entriesOf(ctx, source);
      work.push({ file, ...parts, source, entries, keys: portalKeysOf(source, entries) });
    }
  }
  o.log(`${work.length} receipts in ${files.length} files`);

  const manifestPath = join(o.root, RAW, "manifest.json");
  const fc: FetchContext = {
    repoRoot: o.root,
    manifest: readManifest(manifestPath, "source-dates"),
    today: o.today,
    offline: o.offline,
    log: o.log,
  };
  const keys = [
    ...new Map(work.flatMap((w) => w.keys).map((k) => [portalKeyString(k), k])).values(),
  ];
  o.log(`${keys.length} portal datasets: one metadata request each`);
  const portals = await fetchPortals(fc, keys, o);
  const federal = await fetchFederal(fc, work, o);
  await writeJsonIfChanged(manifestPath, sortedManifest(fc.manifest));

  // Printed dates, then HEAD requests for whatever portal metadata didn't date.
  const memo = new Map<string, SourceUpdated | string>();
  const portalOf = (w: Work) =>
    w.keys.map((k) => {
      const a = portals.get(portalKeyString(k));
      const found = a?.found ?? null;
      return {
        k,
        a,
        updated: found === null || a === undefined ? null : portalUpdated(k, found, a.checked),
        page: found?.page ?? (found?.itemId !== undefined ? arcgisItemPage(found.itemId) : null),
      };
    });
  const needHead = new Map<Work, string[]>();
  for (const w of work) {
    const p = portalOf(w);
    const fed = federalDates(w, federal);
    if (p.some((x) => x.updated !== null) || fed.dates.length > 0) continue;
    const targets = headTargets(w);
    if (targets.length > 0 && o.heads) needHead.set(w, targets.slice(-HEADS_PER_RECEIPT));
  }
  const headUrls = [...new Set([...needHead.values()].flat())];
  o.log(`${headUrls.length} files without portal metadata: a HEAD request each`);
  const heads = new Map<string, HeadAnswer>();
  await byHost(headUrls, hostOf, async (url) => {
    heads.set(
      url,
      await headRequest({ repoRoot: o.root, today: o.today, paceMs: PACE_MS, log: o.log }, url),
    );
  });

  const report: DatesReport = { byBasis: new Map(), pages: new Map(), since: [], changedFiles: [] };
  const stamped = new Map<string, StampedSource[]>();
  for (const w of work) {
    const p = portalOf(w);
    const fed = federalDates(w, federal);
    const doc = documentDate(o.root, w, memo);
    const h = headDates((needHead.get(w) ?? []).flatMap((u) => heads.get(u) ?? []));
    const m = manifestDates(ctx, w.source);
    const updated =
      bestUpdated([
        ...p.map((x) => x.updated),
        ...fed.dates,
        typeof doc === "string" ? null : doc,
        ...h.dates,
        ...m.dates,
        kept(w.source.sourceUpdated),
      ]) ?? notStated(w, p, doc, h.notes);
    const { page: _p, pageWhy: _w, sourceUpdated: _u, ...rest } = w.source;
    const page = choosePage(ctx, rest, {
      dataset: w.dataset,
      placeId: w.placeId,
      fresh: [...p.map((x) => x.page), ...fed.pages, ...m.pages],
      derived: m.derived,
    });
    const out: StampedSource = {
      ...rest,
      page: page.page,
      ...(page.pageWhy === undefined ? {} : { pageWhy: page.pageWhy }),
      sourceUpdated: updated,
    };
    stamped.set(w.file, [...(stamped.get(w.file) ?? []), out]);
    const counts = report.byBasis.get(w.dataset) ?? new Map<string, number>();
    counts.set(updated.basis, (counts.get(updated.basis) ?? 0) + 1);
    report.byBasis.set(w.dataset, counts);
    const [withPage, all] = report.pages.get(w.dataset) ?? [0, 0];
    report.pages.set(w.dataset, [withPage + (page.page === null ? 0 : 1), all + 1]);
    if (updatedSinceRetrieved(updated, w.source.retrieved) && updated.date !== null)
      report.since.push({
        file: w.file,
        id: w.source.id,
        retrieved: w.source.retrieved,
        updated: updated.date,
        basis: updated.basis,
      });
  }
  for (const [file, list] of stamped) {
    const valid = validateSources(list, file);
    if (await writeJsonIfChanged(join(o.root, file), valid)) report.changedFiles.push(file);
  }
  return report;
}

/**
 * What an earlier check found that this one keeps: a portal's date (when the portal can't be
 * asked now), and a printed or release date (the file is the same; data/raw/ may not be here). A
 * header or "not stated" is asked again.
 */
const kept = (u: SourceUpdated | undefined): SourceUpdated | null =>
  u !== undefined &&
  (u.basis === "portal-metadata" || u.basis === "document-date" || u.basis === "release")
    ? u
    : null;

function notStated(
  w: Work,
  portal: readonly { k: PortalKey; a: PortalAnswer | undefined }[],
  doc: SourceUpdated | string,
  headNotes: readonly string[],
): SourceUpdated {
  const looked: string[] = [];
  if (portal.length === 0) looked.push("portal metadata (not an open-data portal dataset)");
  else
    looked.push(
      `portal metadata (${portal.map((x) => `${metadataUrl(x.k)}: ${x.a?.note ?? "no date"}`).join("; ")})`,
    );
  looked.push(
    headNotes.length > 0
      ? `a Last-Modified header (${[...new Set(headNotes)].join("; ")})`
      : w.entries.length === 0 && looksLikePage(w.source.url)
        ? "a Last-Modified header (the source is a web page read in a browser, with no file recorded)"
        : headTargets(w).length === 0
          ? "a Last-Modified header (the source is an API's answer, which carries no file date)"
          : "a Last-Modified header (none recorded)",
  );
  looked.push(
    `a printed date (${typeof doc === "string" ? doc.replace(" in data/raw/", "") : "none"})`,
  );
  return { date: null, basis: "not-stated", detail: `Looked for ${looked.join(", ")}.` };
}

/** The report's lines: counts by basis per dataset, pages, and what changed since we retrieved. */
export function renderDates(r: DatesReport): string {
  const bases = ["portal-metadata", "release", "document-date", "http-last-modified", "not-stated"];
  const lines = [
    `dataset                  ${bases.map((b) => b.padStart(18)).join("")}  with a page`,
  ];
  const total = new Map<string, number>();
  let pages = 0;
  let all = 0;
  for (const [dataset, counts] of [...r.byBasis].sort(([a], [b]) => a.localeCompare(b))) {
    const [p, n] = r.pages.get(dataset) ?? [0, 0];
    pages += p;
    all += n;
    for (const b of bases) total.set(b, (total.get(b) ?? 0) + (counts.get(b) ?? 0));
    lines.push(
      `${dataset.padEnd(25)}${bases.map((b) => String(counts.get(b) ?? 0).padStart(18)).join("")}  ${p} of ${n}`,
    );
  }
  lines.push(
    `${"all".padEnd(25)}${bases.map((b) => String(total.get(b) ?? 0).padStart(18)).join("")}  ${pages} of ${all}`,
  );
  if (r.since.length > 0) {
    lines.push("", `Source updated since we retrieved (${r.since.length}):`);
    for (const s of r.since)
      lines.push(
        `  ${s.id}: retrieved ${s.retrieved}, updated ${s.updated} (${s.basis}) in ${s.file}`,
      );
  }
  if (r.changedFiles.length > 0) lines.push("", `Rewrote ${r.changedFiles.length} receipts files.`);
  return lines.join("\n");
}
