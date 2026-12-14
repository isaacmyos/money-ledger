// The segmented control's sliding thumb (kit.css .seg and .toggle) sits on the pressed option:
// its box centers on the pressed button within 1px, for every option, at phone and desktop
// widths. The thumb is the control's ::before, so its box is read from computed styles.
import { expect, test, type Page } from "@playwright/test";

const PAGES = [
  "/mn/", // the hero's three views, the scope switch, the chart/table toggles
  "/federal/",
  "/federal/revenue/",
  "/tx/houston/agencies/", // the by-month chart/table toggle
] as const;

interface Miss {
  control: string;
  option: string;
  offset: number;
  widthDiff: number;
}

/** For every visible control on the page, the pressed option against the thumb's box. */
async function misses(page: Page): Promise<Miss[]> {
  return page.evaluate(() => {
    const out: Miss[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(".seg, .toggle")) {
      const box = el.getBoundingClientRect();
      if (box.width === 0) continue;
      const pressed = el.querySelector<HTMLElement>(
        ':scope > [aria-pressed="true"], :scope > [aria-current]',
      );
      const thumb = getComputedStyle(el, "::before");
      if (pressed === null || thumb.display === "none" || thumb.content === "none") continue;
      const m = new DOMMatrixReadOnly(thumb.transform === "none" ? undefined : thumb.transform);
      const left = box.left + el.clientLeft + parseFloat(thumb.left) + m.m41;
      const width = parseFloat(thumb.width);
      const b = pressed.getBoundingClientRect();
      out.push({
        control: el.className,
        option: (pressed.textContent ?? "").trim(),
        offset: Math.abs(left + width / 2 - (b.left + b.width / 2)),
        widthDiff: Math.abs(width - b.width),
      });
    }
    return out;
  }) as Promise<Miss[]>;
}

// 1100px: the hero's text column is narrower than its control's natural width.
for (const width of [375, 820, 1100, 1280]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    for (const path of PAGES) {
      test(`the thumb sits on the pressed option on ${path}`, async ({ page }) => {
        await page.goto(path);
        const before = await misses(page);
        expect(before.length).toBeGreaterThan(0);
        // Press every option of every button control in turn, and check each.
        const controls = page.locator(".seg:visible, .toggle:visible");
        for (let i = 0; i < (await controls.count()); i++) {
          const buttons = controls.nth(i).locator(":scope > button");
          for (let j = 0; j < (await buttons.count()); j++) {
            await buttons.nth(j).click();
            for (const m of await misses(page)) {
              expect(m.offset, `${m.control} "${m.option}" off center`).toBeLessThanOrEqual(1);
              expect(m.widthDiff, `${m.control} "${m.option}" width`).toBeLessThanOrEqual(1);
            }
          }
        }
        for (const m of before) {
          expect(m.offset, `${m.control} "${m.option}" off center`).toBeLessThanOrEqual(1);
        }
      });
    }
  });
}
