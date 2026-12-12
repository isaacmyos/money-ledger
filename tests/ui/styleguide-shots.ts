// Renders the style guide with the real CSS and JS, serves it locally, and takes screenshots at
// phone and desktop widths in both themes, plus open popover and drawer states.
// Run: npx tsx tests/ui/styleguide-shots.ts   (uses /usr/bin/google-chrome unless CI is set)
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { uiCss, uiJs } from "../../site/ui/assets.ts";
import { renderStyleguide } from "../../site/ui/styleguide.ts";

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const OUT = join(ROOT, "docs", "screenshots", "styleguide");
const SITE = join(tmpdir(), "money-ledger-styleguide");

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
};

async function writeSite(): Promise<void> {
  await mkdir(join(SITE, "styleguide"), { recursive: true });
  await writeFile(join(SITE, "styleguide", "index.html"), renderStyleguide());
  await writeFile(join(SITE, "ui.css"), uiCss());
  await writeFile(join(SITE, "ui.js"), uiJs());
  await writeFile(
    join(SITE, "favicon.svg"),
    await readFile(join(ROOT, "site", "static", "favicon.svg")),
  );
}

function serve(): Promise<{ url: string; close: () => void }> {
  const server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    const file = join(SITE, path.endsWith("/") ? `${path}index.html` : path);
    readFile(file).then(
      (body) => {
        const ext = file.split(".").pop() ?? "";
        // The production Content-Security-Policy, so a violation shows up here first.
        res.writeHead(200, {
          "content-type": TYPES[ext] ?? "application/octet-stream",
          "content-security-policy":
            "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:",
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
  await writeSite();
  await mkdir(OUT, { recursive: true });
  await mkdir(join(SITE, "sections"), { recursive: true });
  const { url, close } = await serve();
  const browser = await chromium.launch(
    process.env["CI"] ? {} : { executablePath: "/usr/bin/google-chrome" },
  );
  const problems: string[] = [];
  try {
    for (const width of [390, 1280]) {
      for (const scheme of ["light", "dark"] as const) {
        const page = await browser.newPage({
          viewport: { width, height: width === 390 ? 844 : 900 },
          colorScheme: scheme,
          deviceScaleFactor: width === 390 ? 2 : 1,
        });
        page.on("console", (m) => {
          if (m.type() === "error" || m.type() === "warning")
            problems.push(`${width}/${scheme}: ${m.text()}`);
        });
        page.on("pageerror", (e) => problems.push(`${width}/${scheme}: ${e.message}`));
        await page.goto(`${url}/styleguide/`);
        const name = `${width}-${scheme}`;
        await page.screenshot({ path: join(OUT, `${name}-top.png`) });
        await page.screenshot({ path: join(OUT, `${name}-full.png`), fullPage: true });

        // Per-section shots for close review; kept out of the repo.
        for (const id of ["first-screen", "cards", "charts", "lists", "states", "detail"]) {
          await page
            .locator(`#${id}`)
            .screenshot({ path: join(SITE, "sections", `${name}-${id}.png`) });
        }

        // The map, closed and with its list open (the list comes first on a phone).
        await page.locator("#map").screenshot({ path: join(OUT, `${name}-map.png`) });
        await page.locator("#map .map-list-summary").click();
        await page.locator("#map").screenshot({ path: join(OUT, `${name}-map-list.png`) });
        await page.locator("#map .map-list-summary").click();

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        if (overflow > 0) problems.push(`${name}: page scrolls sideways by ${overflow}px`);

        // Open states: an exact figure, a receipt, and the "Everything else" drawer.
        await page.locator("#cards .fig--tap").first().click();
        await page.waitForTimeout(250);
        await page.screenshot({ path: join(OUT, `${name}-figure-popover.png`) });
        await page.keyboard.press("Escape");
        await page.locator("#cards .fig--outside").first().click();
        await page.waitForTimeout(250);
        await page.screenshot({ path: join(OUT, `${name}-not-counted.png`) });
        await page.keyboard.press("Escape");
        await page.locator("#detail .chip").first().click();
        await page.waitForTimeout(250);
        await page.screenshot({ path: join(OUT, `${name}-receipt.png`) });
        await page.keyboard.press("Escape");
        await page.locator("#lists .cat-link").click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: join(OUT, `${name}-drawer.png`) });
        await page.keyboard.press("Escape");
        // The chart readout, driven by the keyboard.
        await page.locator("#sg-first-trend .chart").focus();
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.press("ArrowLeft");
        await page
          .locator("#sg-first-trend")
          .screenshot({ path: join(OUT, `${name}-chart-readout.png`) });
        // The same numbers as a table.
        await page.locator('#sg-first-trend [data-show="table"]').click();
        await page
          .locator("#sg-first-trend")
          .screenshot({ path: join(SITE, "sections", `${name}-table.png`) });
        await page.close();
      }
    }
  } finally {
    await browser.close();
    close();
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  }
  console.log(`Screenshots in ${OUT}; section close-ups in ${join(SITE, "sections")}`);
}

await main();
