// Reads data/, validates it, renders pages and writes dist/. Fails on any error.
import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle, transform } from "esbuild";
import { validateIndex } from "../schema/validate.ts";
import { exists, loadSiteData } from "./load.ts";
import { buildInfo, inputsVerdict, provenance } from "./provenance.ts";
import { deriveIndex } from "./pages/index-data.ts";
import { extraFiles, renderSite, type RenderedPage } from "./pages/site.ts";
import { uiCss, uiJs } from "./ui/assets.ts";
import { renderStyleguide } from "./ui/styleguide.ts";
import { loadTransparency, type WithTransparency } from "./pages/transparency-data.ts";
import { TRANSPARENCY_CSS_PATH, transparencyStyles } from "./pages/transparency-parts.ts";
import { renderTransparency } from "./pages/transparency.ts";
import { FINDINGS_CSS_PATH, findingsStyles } from "./pages/findings-parts.ts";
import { finishSite } from "./seo/index.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = resolve(process.env["ML_DATA"] ?? join(ROOT, "data"));
// ML_DIST builds somewhere else, so a screenshot run can't collide with another build of dist/.
const DIST = resolve(process.env["ML_DIST"] ?? join(ROOT, "dist"));
const STATIC = join(ROOT, "site", "static");

export const MAX_JS_BYTES_PER_PAGE = 50 * 1024;
// The build budget. PROJECT.md's target is a full build under 5 s; it takes about 2.5 s on a
// 2-core machine. Past 5 s it warns. It fails only past 8 s, so a slow or busy CI runner doesn't
// turn the check red, while a regression like review M23 (a formatter rebuilt per number, which
// doubled the time) still does. Drawing preview images that aren't cached yet (about 3 s for all
// 168 on a fresh runner, then cached by content) is reported apart and left out of the budget.
const BUILD_WARN_MS = 5000;
const BUILD_FAIL_MS = 8000;

async function writePage({ path, html }: RenderedPage): Promise<string> {
  const dir = path === "" ? DIST : join(DIST, path);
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

async function writeCss(path: string, css: string): Promise<void> {
  const min = await transform(css, { loader: "css", minify: true, target: "chrome120" });
  await writeFile(join(DIST, path.replace(/^\//, "")), min.code);
}

/** The design system's stylesheet, minified, and its one script. */
async function writeAssets(): Promise<void> {
  await writeCss("ui.css", uiCss());
  // The transparency and findings pages' stylesheets: the design system's plus their own rules.
  await writeCss(TRANSPARENCY_CSS_PATH, `${uiCss()}\n${transparencyStyles()}`);
  await writeCss(FINDINGS_CSS_PATH, `${uiCss()}\n${findingsStyles()}`);
  await writeFile(join(DIST, "ui.js"), uiJs());
  // The compare page's own script: the same renderer the build uses, bundled for the browser.
  await bundle({
    entryPoints: [join(ROOT, "site", "pages", "compare-client.ts")],
    outfile: join(DIST, "compare.js"),
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2022",
    logLevel: "silent",
  });
}

async function build(): Promise<void> {
  const started = performance.now();
  const origin = provenance(ROOT);
  const verdict = inputsVerdict(origin, process.env);
  if (verdict.error !== undefined) throw new Error(verdict.error);
  if (verdict.warning !== undefined) console.warn(verdict.warning);
  const transparency = await loadTransparency(DATA);
  const data: WithTransparency = { ...(await loadSiteData(DATA)), transparency };

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  if (await exists(STATIC)) await cp(STATIC, DIST, { recursive: true });
  await writeAssets();

  // The national index is derived here from the place files; no pipeline writes it.
  const index = validateIndex(deriveIndex(data.places), "derived index");
  await mkdir(join(DIST, "data"), { recursive: true });
  await writeFile(join(DIST, "data", "index.json"), `${JSON.stringify(index, null, 2)}\n`);

  const rendered = [
    ...renderSite(data, index),
    ...(transparency === null ? [] : renderTransparency(data, transparency)),
    { path: "styleguide", html: renderStyleguide() },
  ];
  const seen = new Set<string>();
  for (const p of rendered) {
    if (seen.has(p.path)) throw new Error(`Two pages share the path "/${p.path}/"`);
    seen.add(p.path);
  }
  // Link previews, sitemap, robots.txt, manifest, icons and the 404 page.
  const finished = await finishSite(rendered, data, STATIC);
  const pages = await Promise.all(finished.pages.map(writePage));
  for (const extra of [...extraFiles(data), ...finished.files]) {
    await mkdir(dirname(join(DIST, extra.path)), { recursive: true });
    await writeFile(join(DIST, extra.path), extra.body);
  }
  await checkPageWeight(pages);
  await writeFile(
    join(DIST, "build-info.json"),
    `${JSON.stringify(buildInfo(origin, verdict.allowedUncommitted), null, 2)}\n`,
  );

  const total = performance.now() - started;
  const { rendered: drawn, cached, ms: imageMs } = finished.images;
  const ms = total - (drawn > 0 ? imageMs : 0);
  console.log(
    `Built ${pages.length} pages in ${(total / 1000).toFixed(2)} s, of which preview images took ${(imageMs / 1000).toFixed(2)} s (${drawn} drawn, ${cached} cached)`,
  );
  const s = (n: number): string => `${(n / 1000).toFixed(2)} s`;
  // Time is a guard for regressions, not for publishing: a busy deploy server must never block a
  // deploy. Only a run that asks for it (ML_STRICT_BUILD_TIME=1, e.g. locally) fails on time.
  if (ms > BUILD_FAIL_MS && process.env["ML_STRICT_BUILD_TIME"] === "1")
    throw new Error(
      `The build took ${s(ms)} without drawing preview images, over the ${BUILD_FAIL_MS / 1000} s limit (site/build.ts)`,
    );
  else if (ms > BUILD_WARN_MS)
    console.warn(
      `Warning: the build took ${s(ms)} without drawing preview images, over the ${BUILD_WARN_MS / 1000} s target`,
    );
}

build().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
