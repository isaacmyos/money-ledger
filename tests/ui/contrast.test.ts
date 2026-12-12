// Non-text contrast of the chart and map colors, computed from site/ui/tokens.css (axe doesn't
// check fills). Reviews I8 and M21.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "..", "..", "site", "ui", "tokens.css"), "utf8");

/** [light, dark] for a token written as light-dark(#xxxxxx, #xxxxxx). */
function pair(name: string): [string, string] {
  const m = new RegExp(`--${name}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`).exec(css);
  if (m === null) throw new Error(`No light-dark token --${name}`);
  return [m[1] ?? "", m[2] ?? ""];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

const ratio = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

const steps = [1, 2, 3, 4, 5];

describe("map ramp", () => {
  for (const [mode, side, bg] of [
    ["light", 0, "#ffffff"],
    // The dark page is MN's #09090b (redesign §2.1), no longer black.
    ["dark", 1, "#09090b"],
  ] as const) {
    it(`keeps neighboring steps apart and labels readable (${mode})`, () => {
      const ramp = steps.map((n) => pair(`map-${n}`)[side]);
      for (let i = 1; i < ramp.length; i++)
        expect(
          ratio(ramp[i - 1] ?? "", ramp[i] ?? ""),
          `${mode} steps ${i}/${i + 1}`,
        ).toBeGreaterThanOrEqual(1.4);
      for (const n of steps)
        expect(
          ratio(pair(`map-${n}`)[side], pair(`map-ink-${n}`)[side]),
          `${mode} ink on step ${n}`,
        ).toBeGreaterThanOrEqual(4.5);
      // Higher steps stand further from the page.
      for (let i = 1; i < ramp.length; i++)
        expect(ratio(ramp[i] ?? "", bg)).toBeGreaterThan(ratio(ramp[i - 1] ?? "", bg));
    });
  }

  it("keeps the lowest dark step visible on the dark page", () => {
    expect(ratio(pair("map-1")[1], "#09090b")).toBeGreaterThanOrEqual(3);
  });
});

describe("bars", () => {
  it("are at least 3:1 on the light card", () => {
    for (const name of [
      "bar-neutral",
      "seg-rest",
      "seg-1",
      "seg-2",
      "seg-3",
      "seg-4",
      "seg-5",
      "seg-6",
    ])
      expect(ratio(pair(name)[0], "#fbfbfc"), name).toBeGreaterThanOrEqual(3);
  });
});
