// The redesign's color pairs (docs/redesign-2026-12.md §2.2 and §2.3), computed from
// site/ui/tokens.css in both themes. Text pairs need 4.5:1 (WCAG 1.4.3), marks and control borders
// 3:1 (1.4.11). MN's own misses are fixed here: its green is never small text, its --faint is
// never text, and inputs have a 3:1 border.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "..", "..", "site", "ui", "tokens.css"), "utf8");
const components = readFileSync(
  join(import.meta.dirname, "..", "..", "site", "ui", "components.css"),
  "utf8",
);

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

const THEMES = [
  ["light", 0],
  ["dark", 1],
] as const;

describe("neutrals", () => {
  it("use MN's zinc, with the near-black dark page", () => {
    expect(pair("bg")).toEqual(["#ffffff", "#09090b"]);
    expect(pair("surface")).toEqual(["#fbfbfc", "#111114"]);
  });

  for (const [mode, side] of THEMES) {
    it(`keep text readable on every surface (${mode})`, () => {
      for (const surface of ["bg", "surface", "chip", "surface-raised"]) {
        expect(ratio(pair("ink")[side], pair(surface)[side]), `ink on ${surface}`).toBeGreaterThan(
          12,
        );
        expect(
          ratio(pair("ink-2")[side], pair(surface)[side]),
          `ink-2 on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`give controls a 3:1 border (${mode})`, () => {
      for (const surface of ["bg", "surface", "chip"])
        expect(
          ratio(pair("line-strong")[side], pair(surface)[side]),
          `line-strong on ${surface}`,
        ).toBeGreaterThanOrEqual(3);
    });
  }

  it("never use --ink-3 (MN's --faint) as a text color", () => {
    for (const rule of components.split("}")) {
      if (/(?:^|[\s;{])color:\s*var\(--ink-3\)/.test(rule))
        throw new Error(`--ink-3 used as text: ${rule.trim().slice(0, 80)}`);
    }
  });
});

describe("accent", () => {
  it("is MN's green, with a darker green for small text", () => {
    expect(pair("accent")).toEqual(["#0c8a54", "#34d399"]);
    expect(pair("accent-text")).toEqual(["#0a6e44", "#34d399"]);
  });

  for (const [mode, side] of THEMES) {
    it(`marks stand 3:1 from the page and the card (${mode})`, () => {
      for (const surface of ["bg", "surface"])
        expect(ratio(pair("accent")[side], pair(surface)[side])).toBeGreaterThanOrEqual(3);
    });

    it(`small accent text reads at 4.5:1, on the page, card and wash (${mode})`, () => {
      for (const surface of ["bg", "surface", "accent-wash"])
        expect(
          ratio(pair("accent-text")[side], pair(surface)[side]),
          `accent-text on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
    });

    it(`attention text reads at 4.5:1 on the card and its wash (${mode})`, () => {
      for (const surface of ["surface", "attention-wash"])
        expect(
          ratio(pair("attention")[side], pair(surface)[side]),
          `attention on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("puts ink on a solid accent only where it reads", () => {
    expect(ratio(pair("accent-ink")[0], pair("accent-text")[0])).toBeGreaterThanOrEqual(4.5);
    expect(ratio(pair("accent-ink")[1], pair("accent")[1])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("the $100 ramp", () => {
  const steps = ["seg-1", "seg-2", "seg-3", "seg-4", "seg-5", "seg-6"];
  for (const [mode, side] of THEMES) {
    it(`is 3:1 on the card at every step, with clear steps between (${mode})`, () => {
      for (const s of [...steps, "seg-rest"])
        expect(ratio(pair(s)[side], pair("surface")[side]), s).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < steps.length; i++) {
        const r = ratio(pair(steps[i - 1] ?? "")[side], pair(steps[i] ?? "")[side]);
        expect(r, `${steps[i - 1]}/${steps[i]}`).toBeGreaterThanOrEqual(1.3);
      }
    });
  }
});
