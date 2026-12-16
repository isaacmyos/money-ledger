// The redesign's header (docs/redesign-2026-12.md §3.1, step 3): keyboard order, the search
// combobox, share and theme, the no-JavaScript fallbacks, and focus never hidden under the
// sticky bars (WCAG 2.2 2.4.11).
import { expect, test } from "@playwright/test";

test.describe("header at 1280px", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("tabs in order: brand, sections, search, share, theme", async ({ page }) => {
    await page.goto("/compare/");
    const order: string[] = [];
    for (let i = 0; i < 11; i++) {
      await page.keyboard.press("Tab");
      order.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          return (
            el.getAttribute("aria-label") ??
            el.getAttribute("placeholder") ??
            el.textContent?.trim() ??
            el.tagName
          );
        }),
      );
    }
    expect(order).toEqual([
      "Skip to content",
      "Every Tax Dollar",
      "Places",
      "Compare",
      "Federal",
      "Transparency",
      "About",
      "Search",
      "Share this page",
      "Light theme",
      "Match device",
    ]);
  });

  test("search shows places as you type; arrows, Enter and Escape work", async ({ page }) => {
    await page.goto("/compare/");
    const input = page.locator("#site-search");
    await input.focus();
    await input.pressSequentially("minne");
    const results = page.locator("#site-results");
    await expect(results).toBeVisible();
    await expect(input).toHaveAttribute("aria-expanded", "true");
    const names = await results.locator(".result-name").allTextContents();
    expect(names.slice(0, 2)).toEqual(["Minnesota", "Minneapolis"]);
    expect(names.at(-1)).toBe("Search all places for “minne”");
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", "r-0");
    await expect(results.locator("#r-0")).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(results).toBeHidden();
    await expect(input).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/mn\/$/);
  });

  test("every word must match: 'st paul' finds nothing but the search-all row", async ({
    page,
  }) => {
    await page.goto("/compare/");
    await page.locator("#site-search").focus();
    await page.locator("#site-search").pressSequentially("saint xyz");
    await expect(page.locator("#site-results .result")).toHaveCount(1);
  });

  test("theme buttons switch and remember the theme", async ({ page }) => {
    await page.goto("/compare/");
    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("button", { name: "Dark theme" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.goto("/places/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: "Match device" }).click();
    await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./);
  });

  test("share copies the address and says so", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => {
      // Desktop Chrome has no share sheet here; the copy path is the one to test.
      Object.defineProperty(navigator, "share", { value: undefined });
    });
    await page.goto("/compare/");
    await page.getByRole("button", { name: "Share this page" }).click();
    await expect(page.locator(".toast")).toHaveText("Link copied");
  });

  test("focus is never hidden under the sticky header", async ({ page }) => {
    await page.goto("/mn/");
    const hidden: string[] = [];
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const problem = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        // The skip link is drawn above the header, on purpose.
        if (el === null || el.closest(".top, .tabs, .skip") !== null) return null;
        const bars = [...document.querySelectorAll<HTMLElement>(".top, .tabs")]
          .filter((b) => getComputedStyle(b).position === "sticky")
          .map((b) => b.getBoundingClientRect().bottom);
        const below = Math.max(0, ...bars);
        const r = el.getBoundingClientRect();
        return r.top < below - 1 && r.bottom > 0
          ? `${el.tagName} "${(el.textContent ?? "").trim().slice(0, 30)}" at ${Math.round(r.top)} under ${Math.round(below)}`
          : null;
      });
      if (problem !== null) hidden.push(problem);
    }
    expect(hidden).toEqual([]);
  });
});

test.describe("header at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // The same header on every page, with or without a tab bar: one row of brand, search, share and
  // the sections' menu; on a narrow phone the theme moves into the menu so search keeps its room.
  for (const path of ["/compare/", "/mn/"])
    test(`keeps search, share and the menu in one row on ${path}`, async ({ page }) => {
      await page.goto(path);
      const row = async (sel: string) => (await page.locator(sel).first().boundingBox())?.y ?? -1;
      const search = await row(".top .search input");
      expect(Math.abs((await row(".top .share")) - search)).toBeLessThan(8);
      expect(Math.abs((await row(".menu > summary")) - search)).toBeLessThan(8);
      await expect(page.locator(".top .site-nav")).toBeHidden();
      await expect(page.locator(".top .tools > .theme")).toBeHidden();
      expect((await page.locator(".top .search input").boundingBox())?.width ?? 0).toBeGreaterThan(
        140,
      );
      await page.locator(".menu > summary").click();
      await expect(page.locator(".theme--menu")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
});

test.describe("header without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("search submits to the places page; share and theme are hidden", async ({ page }) => {
    await page.goto("/compare/");
    await expect(page.locator(".top .share")).toBeHidden();
    // Both theme controls: the header's and the sections menu's.
    for (const theme of await page.locator(".top .theme").all()) await expect(theme).toBeHidden();
    await page.locator("#site-search").fill("wyoming");
    await page.locator("#site-search").press("Enter");
    await expect(page).toHaveURL(/\/places\/\?q=wyoming$/);
  });
});
