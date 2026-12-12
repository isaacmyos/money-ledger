// Builds the site into a private folder, serves it with the production Content-Security-Policy,
// and screenshots the main pages at phone and desktop widths into docs/screenshots/pages/.
// Run: npx tsx tests/site/page-shots.ts [name ...]   (uses /usr/bin/google-chrome unless CI is set)
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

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
  methods: "/methods/",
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
            "content-type": TYPES[extname(file)] ?? "application/octet-stream",
            "content-security-policy":
              "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'",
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
      await page.screenshot({ path: join(OUT, `${name}-${width}-top.png`) });
      await page.screenshot({ path: join(OUT, `${name}-${width}-full.png`), fullPage: true });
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
