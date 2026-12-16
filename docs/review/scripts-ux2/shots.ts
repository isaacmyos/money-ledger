// UX review 2: screenshots and quick measurements of the workforce, payee and gap pages.
// Usage: npx tsx docs/review/scripts-ux2/shots.ts <baseURL> <outDir> [name-filter]
// Needs the site served with the production headers (ML_DIST=... ML_PORT=... npx tsx e2e/serve.ts)
// and /usr/bin/google-chrome. Writes <name>-<width>-<scheme>.jpg (the first screen) and
// <name>-375-light-full.jpg, plus metrics.json: HTML bytes, horizontal overflow, small tap
// targets and the height of the page at each width.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:4173";
const OUT = process.argv[3] ?? "/tmp/ux2-shots";
const FILTER = process.argv[4];

/** Tabs by file type; the agency, division and job pages are found from each tab's own links. */
const TABS: Record<string, string> = {
  "full-mn": "/mn/workforce/",
  "full-nyc": "/ny/new-york-city/workforce/",
  "salaries-or": "/or/workforce/",
  "gross-baltimore": "/md/baltimore/workforce/",
  "positions-md": "/md/workforce/",
  "roster-vb": "/va/virginia-beach/workforce/",
  "roster-seattle": "/wa/seattle/workforce/",
  "ytd-il": "/il/workforce/",
  "headcount-austin": "/tx/austin/workforce/",
  "headcount-kc": "/mo/kansas-city/workforce/",
  "positions-ny": "/ny/workforce/",
  "fte-tx": "/tx/workforce/",
};

const EXTRA: Record<string, string> = {
  "payees-mn": "/mn/agencies/",
  "payees-list-mn": "/mn/agencies/payees/",
  "payee-mn": "/mn/agencies/payee/blue-cross-blue-shield/",
  "payees-kc": "/mo/kansas-city/agencies/",
  "gap-milwaukee": "/wi/milwaukee/workforce/",
  "gap-co": "/co/workforce/",
  "gap-wy": "/wy/workforce/",
};

async function linkTo(page: Page, pattern: RegExp): Promise<string | undefined> {
  const hrefs = await page.$$eval("main a[href]", (as) => as.map((a) => a.getAttribute("href") ?? ""));
  return hrefs.find((h) => pattern.test(h));
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main a, main button, main summary, main input, main select")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Inline links in running text are exempt from the 44 px rule (WCAG 2.5.8 inline exception).
      const inline = el.tagName === "A" && getComputedStyle(el).display === "inline" && el.closest("p, li, td, figcaption, dd") !== null;
      if (!inline && (r.height < 44 || r.width < 24)) small.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 40)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return {
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      height: document.documentElement.scrollHeight,
      small: small.slice(0, 15),
      smallCount: small.length,
    };
  });
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  const metrics: Record<string, unknown> = {};
  const pages: Record<string, string> = { ...EXTRA };
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    for (const [name, path] of Object.entries(TABS)) {
      pages[name] = path;
      if (FILTER !== undefined && !name.includes(FILTER)) continue;
      await page.goto(BASE + path);
      const agency = await linkTo(page, /\/workforce\/agency\/[^/]+\/$/);
      const job = await linkTo(page, /\/workforce\/job\/[^/]+\/$/);
      const jobs = await linkTo(page, /\/workforce\/jobs\/$/);
      if (agency) {
        pages[`${name}-agency`] = agency;
        await page.goto(BASE + agency);
        const division = await linkTo(page, /\/workforce\/agency\/[^/]+\/[^/]+\/$/);
        if (division) pages[`${name}-division`] = division;
      }
      if (job) pages[`${name}-job`] = job;
      if (jobs) pages[`${name}-jobs`] = jobs;
    }
    await ctx.close();
  }
  for (const [name, path] of Object.entries(pages)) {
    if (FILTER !== undefined && !name.includes(FILTER)) continue;
    const entry: Record<string, unknown> = { path };
    for (const width of [1280, 375]) {
      for (const scheme of ["light", "dark"] as const) {
        const ctx = await browser.newContext({
          viewport: { width, height: width === 1280 ? 800 : 812 },
          colorScheme: scheme,
          deviceScaleFactor: 1,
        });
        const page = await ctx.newPage();
        const errors: string[] = [];
        page.on("console", (m) => {
          if (m.type() === "error") errors.push(m.text());
        });
        const res = await page.goto(BASE + path, { waitUntil: "load" });
        if (scheme === "light") {
          const body = (await res?.body()) ?? Buffer.alloc(0);
          entry["bytes"] = body.length;
          entry[`m${width}`] = await measure(page);
          if (errors.length > 0) entry[`errors${width}`] = errors;
        }
        await page.screenshot({ path: join(OUT, `${name}-${width}-${scheme}.jpg`), quality: 70 });
        if (scheme === "light" && width === 375) {
          // Very long pages can't be encoded whole: the first 12,000 px is enough to read.
          const height = Math.min(12000, await page.evaluate(() => document.documentElement.scrollHeight));
          await page.setViewportSize({ width, height });
          await page.screenshot({ path: join(OUT, `${name}-375-light-full.jpg`), quality: 50 });
        }
        await ctx.close();
      }
    }
    metrics[name] = entry;
    process.stderr.write(`${name} ${path}\n`);
  }
  await browser.close();
  writeFileSync(join(OUT, "metrics.json"), JSON.stringify(metrics, null, 1));
}

await main();
