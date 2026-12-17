// Reads data/, validates it, renders pages and writes dist/. Fails on any error.
import { appendFile, cp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build as bundle, transform } from "esbuild";
import { validateIndex } from "../schema/validate.ts";
import { exists, loadSiteData } from "./load.ts";
import { buildInfo, inputsVerdict, provenance } from "./provenance.ts";
import { deriveIndex } from "./pages/index-data.ts";
import { extraFiles, renderSite, type RenderedPage } from "./pages/site.ts";
import { placeSearchProblems } from "./pages/place-search.ts";
import { cssPart, styleguideCss, UI_CSS_BUDGET, uiCss, uiJs } from "./ui/assets.ts";
import { PART_SHEETS, STYLEGUIDE_CSS_PATH } from "./ui/components/frame.ts";
import { renderStyleguide } from "./ui/styleguide.ts";
import { PAYROLL_JS_PATH } from "./pages/payroll.ts";
import { PAYEES_JS_PATH } from "./pages/payees.ts";
import { LOCAL_JS_PATH } from "./pages/local.ts";
import { loadTransparency, type WithTransparency } from "./pages/transparency-data.ts";
import { TRANSPARENCY_CSS_PATH, transparencyStyles } from "./pages/transparency-parts.ts";
import { renderTransparency } from "./pages/transparency.ts";
import { FINDINGS_CSS_PATH, findingsStyles } from "./pages/findings-parts.ts";
import { finishSite } from "./seo/index.ts";
import { writeAsk } from "./ask/build.ts";
import { writeFeedback } from "./feedback/build.ts";
import { INBOX_PATH } from "./feedback/config.ts";
import { renderInbox } from "./feedback/inbox-page.ts";
import { buildTimeLines, buildTimeReport } from "./build-time.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = resolve(process.env["ML_DATA"] ?? join(ROOT, "data"));
// ML_DIST builds somewhere else, so a screenshot run can't collide with another build of dist/.
const DIST = resolve(process.env["ML_DIST"] ?? join(ROOT, "dist"));
const STATIC = join(ROOT, "site", "static");

export const MAX_JS_BYTES_PER_PAGE = 50 * 1024;

async function writePage({ path, html }: RenderedPage): Promise<string> {
  const dir = path === "" ? DIST : join(DIST, path);
  await mkdir(dir, { recursive: true });
  const file = join(dir, "index.html");
  await writeFile(file, html);
  return file;
}

/**
 * Bytes of JavaScript a page ships: inline scripts plus local script files it references. Read
 * from the page as written, without reading it back from disk; each script file's size once.
 */
async function pageJsBytes(
  file: string,
  html: string,
  sizes: Map<string, Promise<number>>,
): Promise<number> {
  let bytes = 0;
  // Each <script> tag, found by indexOf: a regex over a megabyte page costs more than the rest.
  const tags: { attrs: string; body: string }[] = [];
  for (let at = html.indexOf("<script"); at >= 0; at = html.indexOf("<script", at + 7)) {
    const open = html.indexOf(">", at);
    const close = html.indexOf("</script>", open);
    if (open < 0 || close < 0) break;
    tags.push({ attrs: html.slice(at + 7, open), body: html.slice(open + 1, close) });
  }
  for (const tag of tags) {
    const src = /\bsrc=["']([^"']+)["']/i.exec(tag.attrs)?.[1];
    if (src === undefined) {
      bytes += Buffer.byteLength(tag.body);
    } else if (!/^[a-z]+:\/\//i.test(src)) {
      const target = src.startsWith("/") ? join(DIST, src) : join(dirname(file), src);
      let size = sizes.get(target);
      if (size === undefined) {
        size = stat(target).then((s) => s.size);
        sizes.set(target, size);
      }
      bytes += await size;
    } else {
      throw new Error(
        `${file} loads an external script (${src}); external scripts are not allowed`,
      );
    }
  }
  return bytes;
}

async function checkPageWeight(pages: readonly { file: string; html: string }[]): Promise<void> {
  const over: string[] = [];
  const sizes = new Map<string, Promise<number>>();
  for (const { file, html } of pages) {
    const bytes = await pageJsBytes(file, html, sizes);
    if (bytes > MAX_JS_BYTES_PER_PAGE) {
      over.push(`${file.slice(DIST.length + 1)}: ${(bytes / 1024).toFixed(1)} KB of JS`);
    }
  }
  if (over.length > 0) {
    throw new Error(
      `Pages over the ${MAX_JS_BYTES_PER_PAGE / 1024} KB JS budget:\n  ${over.join("\n  ")}`,
    );
  }
}

async function writeCss(path: string, css: string): Promise<number> {
  const min = await transform(css, { loader: "css", minify: true, target: "chrome120" });
  await writeFile(join(DIST, path.replace(/^\//, "")), min.code);
  return Buffer.byteLength(min.code);
}

/** The design system's stylesheet, minified, and its one script. */
async function writeAssets(): Promise<void> {
  const ui = uiCss();
  const bytes = await writeCss("ui.css", ui);
  if (bytes > UI_CSS_BUDGET)
    throw new Error(
      `ui.css is ${(bytes / 1000).toFixed(1)} KB minified, over its ${UI_CSS_BUDGET / 1000} KB budget (site/ui/assets.ts)`,
    );
  // Pages with rules of their own: the design system's stylesheet plus theirs.
  await Promise.all([
    writeCss(TRANSPARENCY_CSS_PATH, `${ui}\n${cssPart("go-deeper")}\n${transparencyStyles()}`),
    writeCss(FINDINGS_CSS_PATH, `${ui}\n${cssPart("go-deeper")}\n${findingsStyles()}`),
    ...PART_SHEETS.map((s) => writeCss(s.href, cssPart(s.part))),
    writeCss(STYLEGUIDE_CSS_PATH, styleguideCss()),
  ]);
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
  // The script that sorts and filters a place's list of every job title (pages/payroll.ts).
  await bundle({
    entryPoints: [join(ROOT, "site", "pages", "payroll-client.ts")],
    outfile: join(DIST, PAYROLL_JS_PATH.slice(1)),
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2022",
    logLevel: "silent",
  });
  // The script that runs a state's table of every local government (pages/local.ts).
  await bundle({
    entryPoints: [join(ROOT, "site", "pages", "local-client.ts")],
    outfile: join(DIST, LOCAL_JS_PATH.slice(1)),
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2022",
    logLevel: "silent",
  });
  // The script that runs a place's table of every payee (pages/payees.ts).
  await bundle({
    entryPoints: [join(ROOT, "site", "pages", "payees-client.ts")],
    outfile: join(DIST, PAYEES_JS_PATH.slice(1)),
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
  // Clearing dist/ and writing the stylesheets and scripts is disk and esbuild work: it runs
  // while the data is read and checked, rather than after.
  const prepared = (async () => {
    await rm(DIST, { recursive: true, force: true });
    await mkdir(DIST, { recursive: true });
    if (await exists(STATIC)) await cp(STATIC, DIST, { recursive: true });
    await writeAssets();
  })();
  // If loading fails first, that error is the one reported; this one is still awaited below.
  prepared.catch(() => undefined);
  const [transparency, loaded] = await Promise.all([loadTransparency(DATA), loadSiteData(DATA)]);
  const data: WithTransparency = { ...loaded, transparency };
  await prepared;
  // Ask AI's files (site/ask/build.ts): its stylesheet and script, and the function's data.
  const ask = writeAsk(data, DIST);
  ask.catch(() => undefined);
  // The feedback functions and the inbox's script (site/feedback/build.ts).
  const feedback = writeFeedback(DIST);
  feedback.catch(() => undefined);

  // The national index is derived here from the place files; no pipeline writes it.
  const index = validateIndex(deriveIndex(data.places), "derived index");
  await mkdir(join(DIST, "data"), { recursive: true });
  await writeFile(join(DIST, "data", "index.json"), `${JSON.stringify(index, null, 2)}\n`);

  const rendered = [
    ...renderSite(data, index),
    ...(transparency === null ? [] : renderTransparency(data, transparency)),
    { path: "styleguide", html: renderStyleguide() },
    { path: INBOX_PATH, html: renderInbox() },
  ];
  const seen = new Set<string>();
  for (const p of rendered) {
    if (seen.has(p.path)) throw new Error(`Two pages share the path "/${p.path}/"`);
    seen.add(p.path);
  }
  // Every row of a place's search index leads to a page this build writes.
  const unlinked = placeSearchProblems(data, seen);
  if (unlinked.length > 0)
    throw new Error(`Search rows that lead nowhere:\n  ${unlinked.slice(0, 20).join("\n  ")}`);
  // Link previews, sitemap, robots.txt, manifest, icons and the 404 page.
  const finished = await finishSite(rendered, data, STATIC);
  const pages = await Promise.all(finished.pages.map(writePage));
  for (const extra of [...extraFiles(data), ...finished.files]) {
    await mkdir(dirname(join(DIST, extra.path)), { recursive: true });
    await writeFile(join(DIST, extra.path), extra.body);
  }
  await ask;
  await feedback;
  await checkPageWeight(pages.map((file, i) => ({ file, html: finished.pages[i]?.html ?? "" })));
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
  // The budget is per page and only warns (site/build-time.ts); CI annotates the run, and the
  // main build (not e2e's copy, which sets ML_DIST) adds its time to the run's summary.
  const report = buildTimeReport(ms, pages.length, process.env);
  if (report.error !== null) throw new Error(report.error);
  for (const line of buildTimeLines(report, process.env)) console.warn(line);
  const summaryFile = process.env["GITHUB_STEP_SUMMARY"];
  if (summaryFile !== undefined && process.env["ML_DIST"] === undefined)
    await appendFile(summaryFile, `Build: ${report.summary}\n`);
}

build().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
