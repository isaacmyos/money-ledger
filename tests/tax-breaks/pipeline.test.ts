// The tax breaks pipeline's readers (pipeline/tax-breaks/): figures read exactly from the
// report's printed text, and, where the raw files are cached (data/raw/tax-breaks/), every state
// rebuilt offline equal to its committed file, with its checks against the report's own totals.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cellOf, scaledDollars, sumFigures } from "../../pipeline/tax-breaks/lib/cells.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { TAX_BREAK_PLACES } from "../../pipeline/tax-breaks/places.ts";
import { validateTaxBreaksFile } from "../../schema/tax-breaks.ts";
import { hasRaw } from "../support/raw.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const MANIFEST = join(ROOT, "data", "raw-manifests", "tax-breaks.json");

describe("printed figures", () => {
  it("scales a figure in millions to whole dollars exactly", () => {
    expect(scaledDollars("1,460.0", 1_000_000)).toBe(1_460_000_000);
    expect(scaledDollars("$51,160.4", 1_000_000)).toBe(51_160_400_000);
    expect(scaledDollars("0.3", 1_000_000)).toBe(300_000);
    expect(scaledDollars("(2.5)", 1_000_000)).toBe(-2_500_000);
    expect(scaledDollars("cbe", 1_000_000)).toBeNull();
    expect(() => scaledDollars("1.2345", 1_000)).toThrow(/more decimals/);
  });

  it("keeps the report's marks as marks", () => {
    const marks = { "*": "small", "--": "none", "N/A": "na" } as const;
    expect(cellOf("*", 1_000_000, marks)).toBe("small");
    expect(cellOf(" -- ", 1_000_000, marks)).toBe("none");
    expect(cellOf("0.0", 1_000_000, marks)).toBe(0);
    expect(() => cellOf("D/", 1_000_000, marks)).toThrow(/known mark/);
    expect(sumFigures([1, "small", 2, "na"])).toBe(3);
  });
});

describe.each(TAX_BREAK_PLACES.map((p) => [p.name, p] as const))("%s", (_, place) => {
  const committed = join(ROOT, "data", "tax-breaks", `${place.placeId}.json`);
  const cached = hasRaw(join(ROOT, "data", "raw", "tax-breaks", place.folder));
  it.runIf(cached)(
    "rebuilds offline equal to the committed file",
    async () => {
      const ctx = {
        repoRoot: ROOT,
        rawDir: "data/raw/tax-breaks",
        manifest: readManifest(MANIFEST, "tax-breaks"),
        today: "2026-12-17",
        offline: true,
      };
      const built = await place.build(ctx);
      const file = validateTaxBreaksFile(JSON.parse(readFileSync(committed, "utf8")));
      expect(built.body.tables).toEqual(file.tables);
      expect(built.body.checks).toEqual(file.checks);
      expect(built.body.report).toEqual(file.report);
    },
    120_000,
  );
});
