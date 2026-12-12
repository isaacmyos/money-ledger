// Reads data/, validates it, renders pages and writes dist/. Fails on any error.
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateIndex, validatePlaceFile } from "../schema/validate.ts";
import type { IndexEntry, PlaceFile } from "../schema/types.ts";
import { renderHome, renderPlace } from "./pages/placeholder.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "data");
const DIST = join(ROOT, "dist");
const STATIC = join(ROOT, "site", "static");

export const MAX_JS_BYTES_PER_PAGE = 50 * 1024;
const BUILD_TARGET_MS = 5000;

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

async function loadIndex(): Promise<IndexEntry[]> {
  const path = join(DATA, "index.json");
  if (!(await exists(path))) return [];
  return validateIndex(await readJson(path), "data/index.json");
}

async function loadPlaces(): Promise<PlaceFile[]> {
  const dir = join(DATA, "places");
  if (!(await exists(dir))) return [];
  const names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  return Promise.all(
    names.map(async (name) =>
      validatePlaceFile(await readJson(join(dir, name)), `data/places/${name}`),
    ),
  );
}

async function writePage(slug: string, html: string): Promise<string> {
  const dir = slug === "" ? DIST : join(DIST, slug);
  await mkdir(dir, { recursive: true });
  const file = join(dir, "index.html");
  await writeFile(file, html);
  return file;
}

/** Bytes of JavaScript a page ships: inline scripts plus local script files it references. */
async function pageJsBytes(htmlPath: string): Promise<number> {
  const html = await readFile(htmlPath, "utf8");
  let bytes = 0;
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] ?? "";
    const src = /\bsrc=["']([^"']+)["']/i.exec(attrs)?.[1];
    if (src === undefined) {
      bytes += Buffer.byteLength(match[2] ?? "");
    } else if (!/^[a-z]+:\/\//i.test(src)) {
      const target = src.startsWith("/") ? join(DIST, src) : join(dirname(htmlPath), src);
      bytes += (await stat(target)).size;
    } else {
      throw new Error(
        `${htmlPath} loads an external script (${src}); external scripts are not allowed`,
      );
    }
  }
  return bytes;
}

async function checkPageWeight(pages: string[]): Promise<void> {
  const over: string[] = [];
  for (const page of pages) {
    const bytes = await pageJsBytes(page);
    if (bytes > MAX_JS_BYTES_PER_PAGE) {
      over.push(`${page.slice(DIST.length + 1)}: ${(bytes / 1024).toFixed(1)} KB of JS`);
    }
  }
  if (over.length > 0) {
    throw new Error(
      `Pages over the ${MAX_JS_BYTES_PER_PAGE / 1024} KB JS budget:\n  ${over.join("\n  ")}`,
    );
  }
}

async function build(): Promise<void> {
  const started = performance.now();
  const [index, places] = await Promise.all([loadIndex(), loadPlaces()]);

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  if (await exists(STATIC)) await cp(STATIC, DIST, { recursive: true });

  const pages = [await writePage("", renderHome(index))];
  for (const file of places) pages.push(await writePage(file.place.slug, renderPlace(file)));
  await checkPageWeight(pages);

  const ms = performance.now() - started;
  console.log(`Built ${pages.length} pages in ${(ms / 1000).toFixed(2)} s`);
  if (ms > BUILD_TARGET_MS) {
    console.warn(`Warning: build took longer than the ${BUILD_TARGET_MS / 1000} s target`);
  }
}

build().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
