// Builds the site into a private folder, serves it with the production Content-Security-Policy,
// and screenshots the main pages at phone and desktop widths into docs/screenshots/pages/.
// Run: npx tsx tests/site/page-shots.ts [name ...]   (uses /usr/bin/google-chrome unless CI is set)
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import { PRODUCTION_HEADERS } from "../../e2e/headers.ts";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const OUT = join(ROOT, "docs", "screenshots", "pages");
const SITE = join(tmpdir(), "money-ledger-shots");

export const SHOT_PAGES: Record<string, string> = {
  home: "/",
  minnesota: "/mn/",
  "minnesota-state-and-local": "/mn/state-and-local/",
  california: "/ca/",
  dc: "/dc/",
  federal: "/federal/",
  compare: "/compare/ia-mn/",
  "compare-picker": "/compare/?s=ca&s=tx&s=ny&s=fl",
  minneapolis: "/mn/minneapolis/",
  // Records Census mostly estimated: the notice sits right under the headline (review B2, I1).
  "salt-lake-city": "/ut/salt-lake-city/",
  austin: "/tx/austin/",
  methods: "/methods/",
  "findings-national": "/audit-findings/",
  "findings-national-sorted": "/audit-findings/",
  "findings-minnesota": "/mn/audit-findings/",
  "findings-montana": "/mt/audit-findings/",
  "findings-montana-filtered": "/mt/audit-findings/#material-weakness",
  "findings-minneapolis": "/mn/minneapolis/audit-findings/",
};

/** One section of a page, shot on its own: "What auditors found" on place pages. */
export const SECTION_SHOTS: Record<string, { path: string; selector: string }> = {
  "findings-section-minnesota": { path: "/mn/", selector: "#audit-findings" },
  "findings-section-minneapolis": { path: "/mn/minneapolis/", selector: "#audit-findings" },
  "findings-section-phoenix": { path: "/az/phoenix/", selector: "#audit-findings" },
  "findings-section-new-mexico": { path: "/nm/", selector: "#audit-findings" },
};

/** Steps a shot takes after the page loads, such as choosing a sort order. */
const BEFORE: Record<string, (page: Page) => Promise<void>> = {
  "findings-national-sorted": async (page) => {
    await page
      .locator("#state-findings .st-sort label", { hasText: "Material weaknesses" })
      .click();
  },
};

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

function serve(): Promise<{ url: string; close: () => void }> {
  const server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    const target = join(SITE, path);
    stat(target)
      .then((s) => (s.isDirectory() ? join(target, "index.html") : target))
      .then((file) => readFile(file).then((body) => ({ file, body })))
      .then(
        ({ file, body }) => {
          res.writeHead(200, {
            ...PRODUCTION_HEADERS,
            "content-type": TYPES[extname(file)] ?? "application/octet-stream",
          });
          res.end(body);
        },
        () => {
          res.writeHead(404);
          res.end();
        },
      );
  });
  return new Promise((done) => {
    server.listen(0, () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      done({ url: `http://localhost:${port}`, close: () => server.close() });
    });
  });
}

async function main(): Promise<void> {
  execFileSync("npx", ["tsx", "site/build.ts"], {
    cwd: ROOT,
    env: { ...process.env, ML_DIST: SITE },
    stdio: "inherit",
  });
  await mkdir(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const { url, close } = await serve();
  const browser = await chromium.launch(
    process.env["CI"] ? {} : { executablePath: "/usr/bin/google-chrome" },
  );
  const violations: string[] = [];
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: "light" });
    page.on("console", (m) => {
      if (m.type() === "error") violations.push(`${page.url()}: ${m.text()}`);
    });
    for (const [name, path] of Object.entries(SHOT_PAGES)) {
      if (only.length > 0 && !only.includes(name)) continue;
      await page.goto(`${url}${path}`, { waitUntil: "networkidle" });
      await BEFORE[name]?.(page);
      await page.screenshot({ path: join(OUT, `${name}-${width}-top.png`) });
      await page.screenshot({ path: join(OUT, `${name}-${width}-full.png`), fullPage: true });
    }
    for (const [name, { path, selector }] of Object.entries(SECTION_SHOTS)) {
      if (only.length > 0 && !only.includes(name)) continue;
      await page.goto(`${url}${path}`, { waitUntil: "networkidle" });
      await page.locator(selector).screenshot({ path: join(OUT, `${name}-${width}.png`) });
    }
    await page.close();
  }
  await browser.close();
  close();
  if (violations.length > 0) {
    console.error(violations.join("\n"));
    process.exitCode = 1;
  }
}

await main();
