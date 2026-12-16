// Every page has the same shell (the owner's request, December 2026: About, How we count and the
// other pages without a place's tab bar had a different header and no Ask AI). This is the main
// e2e build, which has no ANTHROPIC_API_KEY, so no page may show Ask; ask.spec.ts checks the same
// shell on a build with a key, where every page must. Then About and How we count are looked at
// in a browser: one header row with the sections' menu on a phone, the sections inline on a wide
// screen, and the current section marked the same way as on a place's pages.
import { expect, test } from "@playwright/test";
import { checkShell } from "./shell.ts";

test("every page in the build has the shared header, footer and nav, and no Ask without a key", async () => {
  test.setTimeout(180_000);
  const dist = process.env["ML_E2E_DIST"];
  if (dist === undefined) throw new Error("ML_E2E_DIST isn't set (playwright.config.ts sets it)");
  const r = await checkShell(dist, false);
  expect(r.pages).toBeGreaterThan(100);
  expect(r.problems.slice(0, 20)).toEqual([]);
  expect(r.headers).toBe(1);
  expect(r.footers).toBe(1);
});

for (const width of [375, 1280])
  test.describe(`the shell at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of ["/about/", "/methods/", "/mn/"])
      test(`${path} has the same header as every page`, async ({ page }) => {
        await page.goto(path);
        const nav = page.getByRole("navigation", { name: "Main" });
        const menu = page.locator(".menu > summary");
        if (width < 1024) {
          await expect(nav).toBeHidden();
          await expect(menu).toBeVisible();
          await menu.click();
          await expect(
            page.getByRole("navigation", { name: "Sections", exact: true }),
          ).toBeVisible();
        } else {
          await expect(nav).toBeVisible();
          await expect(menu).toBeHidden();
        }
        // One row: search sits level with the brand.
        const brand = await page.locator(".top .brand").boundingBox();
        const search = await page.locator(".top .search input").boundingBox();
        expect(
          Math.abs(
            (brand?.y ?? 0) +
              (brand?.height ?? 0) / 2 -
              ((search?.y ?? 0) + (search?.height ?? 0) / 2),
          ),
        ).toBeLessThan(4);
        const current = path === "/mn/" ? "Places" : "About";
        await expect(page.locator('.top a[aria-current="page"]').first()).toHaveText(current);
      });
  });
