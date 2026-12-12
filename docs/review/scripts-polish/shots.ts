// Polish pass: screenshots of every tab of the reviewed places, at 390 and 1280, light and dark.
// Usage: npx tsx docs/review/scripts-polish/shots.ts <baseURL> <outDir> [full|top] [filter]
// Needs the site served (npx tsx e2e/serve.ts) and /usr/bin/google-chrome.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:4173";
const OUT = process.argv[3] ?? "/tmp/shots";
const MODE = process.argv[4] ?? "top";
const FILTER = process.argv[5] ?? "";
const PLACES = ["mn", "mn/minneapolis", "ny", "ca", "tx", "il/chicago", "dc", "federal", ""];

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  const urls: string[] = [];
  {
    const page = await browser.newPage();
    for (const p of PLACES) {
      const base = p === "" ? "/" : `/${p}/`;
      urls.push(base);
      if (p === "") continue;
      await page.goto(BASE + base);
      const hrefs = await page.$$eval(".tabs-list a, .tabs a", (as) =>
        as.map((a) => a.getAttribute("href") ?? ""),
      );
      for (const h of hrefs) if (!urls.includes(h)) urls.push(h);
    }
    await page.close();
  }
  const todo = urls.filter((u) => u.includes(FILTER));
  for (const width of [390, 1280]) {
    for (const scheme of ["light", "dark"] as const) {
      const ctx = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        colorScheme: scheme,
        deviceScaleFactor: 1,
      });
      const page = await ctx.newPage();
      for (const u of todo) {
        await page.goto(BASE + u, { waitUntil: "networkidle" });
        await page.waitForTimeout(150);
        const name = `${(u.replace(/^\/|\/$/g, "") || "home").replace(/\//g, "_")}-${width}-${scheme}.png`;
        await page.screenshot({ path: join(OUT, name), fullPage: MODE === "full", animations: "disabled" });
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(`${todo.length} pages x 4`);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
