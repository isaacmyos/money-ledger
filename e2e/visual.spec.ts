// The redesign's screenshot set and automatic checks (docs/redesign-2026-12.md §10, step 0).
// Every page in the set is loaded at 390 and 1280 px, light and dark, and photographed full page
// and first screen into test-results/visual/. Each load is checked: no horizontal overflow,
// nothing past the right edge, controls at least 44 px, no console or CSP errors. The built
// files are checked once: no style attributes, and under 50 KB of JavaScript per page.
//
// The pages come from the data where the spec names a kind rather than a place (a city mostly
// estimated by Census, one known to be understated), and from Minnesota's tab bar, so every new
// tab joins the set as it is built.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { readJson } from "../shared/read-json.ts";

const OUT = "test-results/visual";
const WIDTHS = [390, 1280] as const;
const THEMES = ["light", "dark"] as const;

/** The parts of a place file (schema/validate.ts) the picks read; the build checks the rest. */
const cityFile = z.looseObject({
  place: z.looseObject({ kind: z.string(), slug: z.string() }),
  records: z.array(
    z.looseObject({
      fiscalYear: z.number(),
      spending: z.looseObject({ total: z.looseObject({ kind: z.string() }) }),
      imputedShare: z.looseObject({ mostlyEstimated: z.boolean().optional() }).optional(),
      understates: z.array(z.unknown()).optional(),
    }),
  ),
});
type CityFile = z.infer<typeof cityFile>;

/** A city whose latest record is mostly Census's estimate, and one known to be understated. */
function cityPicks(): { estimated: string | undefined; understated: string | undefined } {
  const dir = "data/places";
  const latest = (f: CityFile) =>
    f.records
      .filter((r) => r.spending.total.kind === "value")
      .sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
  const cities = readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .map((n) => readJson(join(dir, n), cityFile))
    .filter((f) => f.place.kind === "city")
    .sort((a, b) => a.place.slug.localeCompare(b.place.slug));
  const estimated = cities.find((f) => latest(f)?.imputedShare?.mostlyEstimated === true);
  const understated = cities.find(
    (f) =>
      (latest(f)?.understates?.length ?? 0) > 0 &&
      latest(f)?.imputedShare?.mostlyEstimated !== true,
  );
  return { estimated: estimated?.place.slug, understated: understated?.place.slug };
}

const picks = cityPicks();
const BASE_PAGES: string[] = [
  "/",
  "/places/",
  "/mn/",
  "/mn/state-and-local/",
  "/wy/",
  "/dc/",
  "/mn/minneapolis/",
  ...(picks.estimated === undefined ? [] : [`/${picks.estimated}/`]),
  ...(picks.understated === undefined ? [] : [`/${picks.understated}/`]),
  "/federal/",
  "/compare/mn-wi/",
  "/transparency/",
  "/mn/audit-findings/",
  "/styleguide/",
];

/** A file name for a path: "/mn/state-and-local/" is "mn-state-and-local". */
const slug = (path: string): string => path.replace(/^\/|\/$/g, "").replace(/\//g, "-") || "home";

/** Known misses on the current site, each with its reason; anything else fails. */
const KNOWN_SMALL_TARGETS: readonly RegExp[] = [
  // The audit findings filter chips are 42px tall; they become .jump chips with a 44px hit area
  // when the Audits tab is restyled (step 6).
  /^a\.af-f /,
];

async function checks(page: Page, path: string): Promise<string[]> {
  return page.evaluate(
    ({ path, known }) => {
      const problems: string[] = [];
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth)
        problems.push(`${path}: page scrolls sideways by ${doc.scrollWidth - doc.clientWidth}px`);
      // Nothing past the right edge, except inside something that scrolls or clips sideways.
      const clipped = (el: Element): boolean => {
        for (let a = el.parentElement; a !== null && a !== document.body; a = a.parentElement) {
          const o = getComputedStyle(a).overflowX;
          if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
        }
        return false;
      };
      const visible = (el: Element) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0;
      };
      for (const el of document.body.querySelectorAll("*")) {
        if (!visible(el) || el.closest("dialog:not([open]), [popover]:not(:popover-open)"))
          continue;
        const r = el.getBoundingClientRect();
        if (r.right > doc.clientWidth + 1 && !clipped(el)) {
          problems.push(
            `${path}: <${el.tagName.toLowerCase()} class="${el.getAttribute("class") ?? ""}"> ends at ${Math.round(r.right)}px`,
          );
          break;
        }
      }
      // Controls at least 44px, counting a ::before that grows the hit area. Links inside running
      // text are exempt (WCAG 2.5.8's inline exception).
      // A radio or checkbox drawn as a segment is invisible itself: its label is the target.
      const controls = [
        ...document.querySelectorAll(
          "button, select, input:not([type=hidden]):not([type=radio]):not([type=checkbox]), summary, [role=button], nav a, .chip, .seg a, .tabs a, label:has(> input[type=radio]), label:has(> input[type=checkbox])",
        ),
      ];
      // The hit area: the box, or a ::before on it or a child that is drawn larger.
      const hit = (el: Element): number => {
        let best = el.getBoundingClientRect().height;
        for (const part of [el, ...el.children]) {
          const before = getComputedStyle(part, "::before");
          if (before.content !== "none" && before.position === "absolute")
            best = Math.max(best, parseFloat(before.height || "0") || 0);
        }
        return best;
      };
      for (const el of controls) {
        if (!visible(el) || el.closest("dialog:not([open]), [popover]:not(:popover-open), svg"))
          continue;
        const r = el.getBoundingClientRect();
        const height = hit(el);
        if (height < 43.5 || r.width < 24) {
          const name = `${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").split(" ")[0]} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
          if (!known.some((k) => new RegExp(k).test(name)))
            problems.push(
              `${path}: ${name} is ${Math.round(r.width)}×${Math.round(height)}px (needs 44 tall)`,
            );
        }
      }
      return problems;
    },
    { path, known: KNOWN_SMALL_TARGETS.map((k) => k.source) },
  );
}

/** A page's tabs, read from the built page so new tabs join the set on their own. */
async function tabsOf(page: Page, path: string): Promise<string[]> {
  await page.goto(path);
  const hrefs = await page
    .locator("nav.tabs a")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return hrefs.filter((h) => h.startsWith(path) && h !== path);
}

test.describe.configure({ mode: "parallel" });
test.setTimeout(180_000);

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    test(`screenshot set at ${width}px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(`${page.url()}: ${m.text()}`);
      });
      page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
      const tabs = [...(await tabsOf(page, "/mn/")), ...(await tabsOf(page, "/federal/"))];
      const paths = [...new Set([...BASE_PAGES, ...tabs])];
      const problems: string[] = [];
      for (const path of paths) {
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        await page.waitForLoadState("networkidle");
        const name = `${OUT}/${slug(path)}-${width}-${theme}`;
        await page.screenshot({ path: `${name}-first.jpg`, type: "jpeg", quality: 70 });
        await page.screenshot({
          path: `${name}-full.jpg`,
          type: "jpeg",
          quality: 70,
          fullPage: true,
        });
        // Layout checks once per width: the theme changes colors, not geometry.
        if (theme === "light") problems.push(...(await checks(page, `${path} at ${width}px`)));
      }
      expect(errors).toEqual([]);
      expect(problems).toEqual([]);
    });
  }
}

test("built pages have no style attributes and under 50 KB of JavaScript", () => {
  const dist = process.env.ML_E2E_DIST;
  test.skip(dist === undefined, "no per-run build to read");
  const root = dist as string;
  const styled: string[] = [];
  const heavy: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".html")) {
        const html = readFileSync(path, "utf8");
        if (/\sstyle=/.test(html)) styled.push(path.slice(root.length));
        let bytes = 0;
        for (const m of html.matchAll(/<script\b[^>]*\bsrc="(\/[^"]+)"/g))
          bytes += statSync(join(root, m[1] ?? "")).size;
        if (bytes >= 50 * 1024) heavy.push(`${path.slice(root.length)}: ${bytes} bytes`);
      }
    }
  };
  walk(root);
  expect(styled).toEqual([]);
  expect(heavy).toEqual([]);
});
