// The self-hosted fonts (redesign D2): the committed files are the pinned ones, they stay under
// the 100 KB budget, the stylesheet declares each with fallback metrics, and pages preload two.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { uiCss } from "../../site/ui/assets.ts";
import { FONT_FILES } from "../../site/ui/fonts.ts";
import { page } from "../../site/ui/components/frame.ts";

const DIR = join(import.meta.dirname, "..", "..", "site", "static", "fonts");

describe("fonts", () => {
  it("are the pinned files, and nothing else", () => {
    const woff2 = readdirSync(DIR).filter((n) => n.endsWith(".woff2"));
    expect(woff2.sort()).toEqual(FONT_FILES.map((f) => f.file).sort());
    for (const f of FONT_FILES) {
      const hash = createHash("sha256")
        .update(readFileSync(join(DIR, f.file)))
        .digest("hex");
      expect(hash, f.file).toBe(f.sha256);
    }
    expect(readFileSync(join(DIR, "OFL.txt"), "utf8")).toContain("SIL Open Font License");
  });

  it("stay under 100 KB together", () => {
    const bytes = FONT_FILES.reduce((sum, f) => sum + statSync(join(DIR, f.file)).size, 0);
    expect(bytes).toBeLessThanOrEqual(100 * 1024);
  });

  it("are declared with swap, plus metric-matched fallbacks", () => {
    const css = uiCss();
    for (const f of FONT_FILES) expect(css).toContain(`url("/fonts/${f.file}")`);
    expect(css.match(/font-display: swap/g)?.length).toBe(FONT_FILES.length);
    expect(css).toContain('font-family: "Inter Tight Fallback"');
    expect(css).toContain("size-adjust: 96%");
  });

  // Three, not the spec's two: the tab bar and controls are Inter 500, and without its preload the
  // swap moved them (layout shift on /mn/ once the tab bar arrived, step 6).
  it("preload the body, controls' and figures' faces on every page", () => {
    const html = page({ title: "T", description: "D", body: "<h1>T</h1>" });
    expect(html).toContain(
      '<link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/Inter-400.woff2">',
    );
    expect(html).toContain('href="/fonts/InterTight-600.woff2"');
    expect(html).toContain('href="/fonts/Inter-500.woff2"');
    expect(html.match(/rel="preload" as="font"/g)?.length).toBe(3);
  });
});
