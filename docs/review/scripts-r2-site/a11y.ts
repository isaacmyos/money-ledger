// Review round 2: axe (WCAG 2.2 AA) on 30 pages picked at random with a fixed seed, in light and
// dark at 390px and dark at 1280px, plus one open popover per page (receipts and definitions are
// hidden until opened, so a page-level run never sees their contrast).
// Usage: npx tsx docs/review/scripts-r2-site/a11y.ts [baseURL] [distDir] [seed] > /tmp/a11y.json
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:4173";
const DIST = process.argv[3] ?? join(process.cwd(), "dist");
let seed = Number(process.argv[4] ?? 20261212);
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function rand(): number {
  // mulberry32
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pages(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (name === "index.html") out.push(`/${relative(DIST, p).replace(/index\.html$/, "")}`);
  }
  return out;
}

async function main(): Promise<void> {
  const all = pages(DIST).sort();
  const picked = new Set<string>();
  while (picked.size < 30) picked.add(all[Math.floor(rand() * all.length)] as string);
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  const results: { path: string; mode: string; violations: string[] }[] = [];
  try {
    for (const [mode, width, scheme] of [
      ["light-390", 390, "light"],
      ["dark-390", 390, "dark"],
      ["dark-1280", 1280, "dark"],
    ] as const) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
      for (const path of picked) {
        const page = await context.newPage();
        await page.goto(BASE + path, { waitUntil: "load" });
        await page.waitForLoadState("networkidle");
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
        const found = violations.map(
          (v) =>
            `${v.id} (${v.impact ?? ""}): ${v.nodes.length} × ${v.help} e.g. ${v.nodes[0]?.target.join(" ") ?? ""} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 200) ?? ""}`,
        );
        // Open the first receipt or figure popover and check it alone.
        const opener = page.locator("button.chip[popovertarget], button.fig--tap[popovertarget]").first();
        if ((await opener.count()) > 0 && (await opener.isVisible())) {
          const id = await opener.getAttribute("popovertarget");
          await opener.click();
          // Popovers fade in; wait for the transition to end so axe reads the final colors.
          await page.waitForTimeout(800);
          const pop = await new AxeBuilder({ page }).include(`#${id ?? ""}`).withTags(WCAG).analyze();
          for (const v of pop.violations)
            found.push(`[popover] ${v.id}: ${v.nodes.length} × ${v.help} ${v.nodes[0]?.failureSummary?.replace(/\s+/g, " ").slice(0, 160) ?? ""}`);
        }
        results.push({ path, mode, violations: found });
        await page.close();
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  console.log(
    JSON.stringify(
      { pages: [...picked], withViolations: results.filter((r) => r.violations.length > 0) },
      null,
      2,
    ),
  );
}

main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
