// The self-hosted fonts load under the production CSP (font-src 'self') and the swap from the
// fallback face moves nothing: no layout shift on Minnesota's page (redesign step 2).
import { expect, test } from "@playwright/test";

test("fonts load from the site and shift no layout", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
      })[])
        if (!entry.hadRecentInput) w.__cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  const fonts: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/fonts/")) fonts.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  await page.goto("/mn/");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight}`),
  );
  expect(loaded).toEqual(expect.arrayContaining(["Inter 400", "Inter Tight 600"]));
  expect(fonts.every((f) => f.startsWith("200 "))).toBe(true);
  const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
  // The fallback face's metrics match the web font closely, but sub-pixel rounding can still
  // move a line by a hair depending on when the font arrives (CI measured 0.00004). Anything a
  // reader could notice is far above this; Google's "good" threshold is 0.1.
  expect(cls).toBeLessThan(0.001);
  expect(errors).toEqual([]);
});
