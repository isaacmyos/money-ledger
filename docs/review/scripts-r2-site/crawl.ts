// Review round 2: crawl every built page in a real browser and report what a reader would trip on.
// Usage: npx tsx docs/review/scripts-r2-site/crawl.ts [baseURL] [distDir] > /tmp/crawl.json
// Needs the site served (npx tsx e2e/serve.ts, which sends the production CSP) and /usr/bin/google-chrome.
// The in-page checks are in inspect.browser.js (evaluated as text, so no build helpers leak in).
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:4173";
const DIST = process.argv[3] ?? join(process.cwd(), "dist");
const JS_BUDGET = 50 * 1024;
const WORKERS = 4;
const INSPECT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "inspect.browser.js"), "utf8");

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p));
    else if (name === "index.html") out.push(p);
  }
  return out;
}

function jsBytes(html: string): number {
  let bytes = 0;
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = /\bsrc=["']([^"']+)["']/i.exec(m[1] ?? "")?.[1];
    if (src === undefined) bytes += Buffer.byteLength(m[2] ?? "");
    else if (src.startsWith("/")) bytes += statSync(join(DIST, src)).size;
    else bytes += 1e9; // an external script is always over budget
  }
  return bytes;
}

interface InPage {
  title: string;
  links: string[];
  ids: string[];
  badTokens: string[];
  zeros: string[];
  emptySections: string[];
  figures: number;
  receipts: number;
  figuresWithoutReceipt: string[];
  overflowX: number;
  h1: number;
}

interface PageReport extends InPage {
  path: string;
  status: number;
  console: string[];
  external: string[];
  failed: string[];
  jsBytes: number;
  inlineStyleAttrs: number;
  inlineScripts: number;
  inlineHandlers: number;
}

async function visit(context: BrowserContext, file: string): Promise<PageReport> {
  const path = `/${relative(DIST, file).replace(/index\.html$/, "")}`;
  const page = await context.newPage();
  const consoleMsgs: string[] = [];
  const external: string[] = [];
  const failed: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") consoleMsgs.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => consoleMsgs.push(`pageerror: ${e.message}`));
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.protocol !== "data:" && u.host !== new URL(BASE).host) external.push(r.url());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });
  page.on("requestfailed", (r) => failed.push(`failed ${r.url()} ${r.failure()?.errorText ?? ""}`));
  try {
    const res = await page.goto(BASE + path, { waitUntil: "load" });
    const info = (await page.evaluate(INSPECT)) as InPage;
    const html = readFileSync(file, "utf8");
    return {
      path,
      status: res?.status() ?? 0,
      console: consoleMsgs,
      external,
      failed,
      jsBytes: jsBytes(html),
      ...info,
      inlineStyleAttrs: (html.match(/<[^>]+\sstyle=/g) ?? []).length,
      inlineScripts: [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>/gi)].length,
      inlineHandlers: (html.match(/<[^>]+\son[a-z]+=/g) ?? []).length,
    };
  } finally {
    await page.close();
  }
}

async function main(): Promise<void> {
  const files = htmlFiles(DIST).sort();
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  const reports: PageReport[] = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    let next = 0;
    await Promise.all(
      Array.from({ length: WORKERS }, async () => {
        while (next < files.length) {
          const file = files[next++] as string;
          reports.push(await visit(context, file));
        }
      }),
    );
  } finally {
    await browser.close();
  }
  reports.sort((a, b) => a.path.localeCompare(b.path));

  // Internal links and fragments, checked against the built files and the ids each page has.
  const idsByPath = new Map(reports.map((r) => [r.path, new Set(r.ids)]));
  const broken = new Set<string>();
  const externalDomains = new Map<string, number>();
  const origin = new URL(BASE).origin;
  for (const r of reports) {
    for (const href of r.links) {
      if (/^(mailto:|tel:)/.test(href)) continue;
      const u = new URL(href, BASE + r.path);
      if (u.origin !== origin) {
        externalDomains.set(u.host, (externalDomains.get(u.host) ?? 0) + 1);
        continue;
      }
      let p = u.pathname;
      const asFile = join(DIST, p);
      const asDir = join(DIST, p, "index.html");
      if (existsSync(asFile) && statSync(asFile).isFile()) {
        // a file such as /data/mn.json
      } else if (existsSync(asDir)) {
        if (!p.endsWith("/")) p = `${p}/`;
      } else {
        broken.add(`${r.path} -> ${href}`);
        continue;
      }
      if (u.hash.length > 1) {
        const ids = idsByPath.get(p);
        const id = decodeURIComponent(u.hash.slice(1));
        if (ids !== undefined && !ids.has(id)) broken.add(`${r.path} -> ${href} (no #${id})`);
      }
    }
  }
  const titles = new Map<string, string[]>();
  for (const r of reports) titles.set(r.title, [...(titles.get(r.title) ?? []), r.path]);
  const pick = <K extends keyof PageReport>(k: K) =>
    reports
      .filter((r) => {
        const v = r[k];
        return Array.isArray(v) ? v.length > 0 : Boolean(v);
      })
      .map((r) => ({ path: r.path, [k]: r[k] }));
  const summary = {
    pages: reports.length,
    brokenLinks: [...broken],
    duplicateTitles: [...titles].filter(([, ps]) => ps.length > 1),
    nonOk: reports.filter((r) => r.status !== 200).map((r) => `${r.status} ${r.path}`),
    notOneH1: reports.filter((r) => r.h1 !== 1).map((r) => `${r.path} h1=${r.h1}`),
    console: pick("console"),
    externalRequests: pick("external"),
    failedRequests: pick("failed"),
    badTokens: pick("badTokens"),
    zeros: pick("zeros"),
    emptySections: pick("emptySections"),
    figuresWithoutReceipt: pick("figuresWithoutReceipt"),
    pagesWithFiguresButNoReceipts: reports.filter((r) => r.figures > 0 && r.receipts === 0).map((r) => r.path),
    overBudget: reports.filter((r) => r.jsBytes > JS_BUDGET).map((r) => `${r.path} ${r.jsBytes}`),
    maxJsBytes: Math.max(...reports.map((r) => r.jsBytes)),
    overflowX: reports.filter((r) => r.overflowX > 0).map((r) => `${r.path} +${r.overflowX}px`),
    inlineStyleAttrs: reports.filter((r) => r.inlineStyleAttrs > 0).map((r) => `${r.path} ${r.inlineStyleAttrs}`),
    inlineScripts: reports.filter((r) => r.inlineScripts > 0).map((r) => `${r.path} ${r.inlineScripts}`),
    inlineHandlers: reports.filter((r) => r.inlineHandlers > 0).map((r) => `${r.path} ${r.inlineHandlers}`),
    externalLinkDomains: Object.fromEntries([...externalDomains].sort((a, b) => b[1] - a[1])),
  };
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
