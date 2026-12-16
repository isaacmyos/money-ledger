// The whole site's pages for the site tests, without holding them in memory. Rendering every page
// (over 10,000, about 350 MB of HTML) and keeping them pushed each site test file past 2 GB, and
// with several running at once the machine killed them. Here the pages are rendered one group at a
// time (site/pages/site.ts, sitePageGroups), each page gzipped to a file, and read back one page
// at a time when a test asks for it. The first test file in a run that needs a set writes it,
// under a lock, into the run's folder (tests/setup/site-pages-dir.ts); the others read it.
//
// A test reads exactly the HTML renderSite returns, so every assertion is as strong as before.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { inject } from "vitest";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { deriveIndex } from "../../site/pages/index-data.ts";
import { sitePageGroups, type RenderedPage } from "../../site/pages/site.ts";
import { renderTransparency } from "../../site/pages/transparency.ts";
import {
  loadTransparency,
  type TransparencyData,
  type WithTransparency,
} from "../../site/pages/transparency-data.ts";

const DATA = join(import.meta.dirname, "..", "..", "data");

/** Pages read from disk on demand, in renderSite's order. */
export class SitePages implements Iterable<RenderedPage> {
  readonly paths: readonly string[];
  readonly #dir: string;
  readonly #index: ReadonlyMap<string, number>;

  constructor(dir: string, paths: readonly string[]) {
    this.#dir = dir;
    this.paths = paths;
    this.#index = new Map(paths.map((p, i) => [p, i]));
  }

  get size(): number {
    return this.paths.length;
  }

  has(path: string): boolean {
    return this.#index.has(path);
  }

  /** A page's HTML, or undefined when there is no page at the path. */
  get(path: string): string | undefined {
    const i = this.#index.get(path);
    return i === undefined ? undefined : this.#read(i);
  }

  /** A page's HTML; throws when there is no page at the path. */
  html(path: string): string {
    const found = this.get(path);
    if (found === undefined) throw new Error(`No page at /${path}/`);
    return found;
  }

  /** The pages whose path passes `keep`, read now (only those are held). */
  where(keep: (path: string) => boolean): RenderedPage[] {
    return this.paths.filter(keep).map((path) => ({ path, html: this.html(path) }));
  }

  *[Symbol.iterator](): Iterator<RenderedPage> {
    for (const [i, path] of this.paths.entries()) yield { path, html: this.#read(i) };
  }

  /** [path, html] pairs, like a Map's entries. */
  *entries(): IterableIterator<[string, string]> {
    for (const p of this) yield [p.path, p.html];
  }

  #read(i: number): string {
    return gunzipSync(readFileSync(join(this.#dir, `${i}.html.gz`))).toString("utf8");
  }
}

/** Which pages: the site as tests/site renders it from data/ alone, or as the build renders it. */
export type PageSet = "site" | "with-transparency";

let data: Promise<SiteData> | undefined;
let transparency: Promise<Transparent> | undefined;
const sets = new Map<PageSet, Promise<SitePages>>();

/** data/, loaded and checked once per test file. */
export function siteData(): Promise<SiteData> {
  data ??= loadSiteData(DATA);
  return data;
}

type Transparent = WithTransparency & { transparency: TransparencyData };

/** data/ with the transparency data, as the build renders it. */
export function siteDataWithTransparency(): Promise<Transparent> {
  transparency ??= (async () => {
    const t = await loadTransparency(DATA);
    if (t === null) throw new Error("no transparency data");
    return { ...(await siteData()), transparency: t };
  })();
  return transparency;
}

/** The pages of a set, written by the first test file of the run that asks for them. */
export function sitePages(set: PageSet): Promise<SitePages> {
  let found = sets.get(set);
  if (found === undefined) {
    found = openOrWrite(set);
    sets.set(set, found);
  }
  return found;
}

function runDir(): string {
  try {
    return inject("sitePagesDir");
  } catch {
    // Run without the global setup (another config): a folder of this process's own.
    return mkdtempSync(join(tmpdir(), "etd-site-pages-"));
  }
}

async function openOrWrite(set: PageSet): Promise<SitePages> {
  const dir = join(runDir(), set);
  const done = join(dir, "paths.json");
  const lock = `${dir}.lock`;
  if (!existsSync(done)) {
    let mine = false;
    try {
      mkdirSync(lock);
      mine = true;
    } catch {
      // Another test file is writing this set: wait for it below.
    }
    if (mine) await write(set, dir, done);
    else await waitFor(done);
  }
  const paths = JSON.parse(readFileSync(done, "utf8")) as unknown;
  if (!Array.isArray(paths) || !paths.every((p) => typeof p === "string"))
    throw new Error(`${done} is not a list of paths`);
  return new SitePages(dir, paths);
}

async function write(set: PageSet, dir: string, done: string): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const groups =
    set === "site"
      ? await (async () => {
          const site = await siteData();
          return sitePageGroups(site, deriveIndex(site.places));
        })()
      : await (async () => {
          const site = await siteDataWithTransparency();
          return [
            ...sitePageGroups(site, deriveIndex(site.places)),
            () => renderTransparency(site, site.transparency),
          ];
        })();
  const paths: string[] = [];
  for (const group of groups)
    for (const page of group()) {
      writeFileSync(join(dir, `${paths.length}.html.gz`), gzipSync(page.html, { level: 1 }));
      paths.push(page.path);
    }
  // Written last, and renamed into place: its presence says the set is complete.
  writeFileSync(`${done}.tmp`, JSON.stringify(paths));
  renameSync(`${done}.tmp`, done);
}

async function waitFor(done: string): Promise<void> {
  const until = Date.now() + 10 * 60_000;
  while (!existsSync(done)) {
    if (Date.now() > until) throw new Error(`Gave up waiting for ${done}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** The tabs of a place's pages, after its address (redesign §4.1). */
const TAB_KEYS = [
  "revenue",
  "spending",
  "agencies",
  "workforce",
  "debt",
  "federal-money",
  "audit-findings",
  "transparency",
  "cities",
  "budget",
  "sources",
  // The federal government's own tabs.
  "this-year",
  "states",
];

/**
 * A place's pages in one scope, joined: the Overview and every tab. The redesign moved the
 * sections of the old single place page into tabs, so what a test read on /mn/ it now reads
 * across /mn/, /mn/spending/, /mn/debt/ and the rest.
 */
export function joinPlace(pages: SitePages, path: string): string {
  const paths = joinedPaths(pages, path);
  if (paths.length === 0) throw new Error(`No pages for /${path}/`);
  return paths.map((p) => pages.html(p)).join("\n");
}

/** The paths joinPlace joins for a place, in order; found once per set and place. */
export function joinedPaths(pages: SitePages, path: string): readonly string[] {
  let byPlace = joined.get(pages);
  if (byPlace === undefined) {
    byPlace = new Map();
    joined.set(pages, byPlace);
  }
  let paths = byPlace.get(path);
  if (paths === undefined) {
    const slug = path.replace(/\/state-and-local$/, "");
    const scoped = new Set(["revenue", "spending", "workforce", "debt"]);
    const mine = (p: string) =>
      p === path ||
      TAB_KEYS.some(
        (k) =>
          p === `${scoped.has(k) ? path : slug}/${k}` || (!scoped.has(k) && p === `${slug}/${k}`),
      );
    paths = pages.paths.filter(mine);
    byPlace.set(path, paths);
  }
  return paths;
}

/** Which pages make up each place's joined page, found once per set. */
const joined = new WeakMap<SitePages, Map<string, string[]>>();

/** The first page, in renderSite's order, that passes `keep`; reads one page at a time. */
export function firstPage(
  pages: SitePages,
  keep: (page: RenderedPage) => boolean,
): RenderedPage | undefined {
  for (const p of pages) if (keep(p)) return p;
  return undefined;
}
