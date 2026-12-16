// UX review 2: an open exact-figure popover (its CSS-drawn close button) at 1280 and 375 px.
// Usage: npx tsx docs/review/scripts-ux2/pop.ts <baseURL> <outDir>
import { chromium } from "@playwright/test";
const [base = "http://localhost:4803", out = "/tmp/ux2-after"] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
for (const [w, scheme] of [[1280, "light"], [375, "dark"]] as const) {
  const p = await b.newPage({ viewport: { width: w, height: 800 }, colorScheme: scheme });
  await p.goto(`${base}/mn/agencies/`);
  await p.locator("#agency-table .fig--tap").first().click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/pop-${w}-${scheme}.jpg`, quality: 70 });
  await p.close();
}
await b.close();
