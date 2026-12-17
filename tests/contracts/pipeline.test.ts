// The contracts pipeline's own logic (pipeline/contracts/lib/), and, where the raw answers are
// cached (data/raw/contracts/), every place rebuilt offline equal to its committed file.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateContractsFile } from "../../schema/contracts.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { periodsOf, vendorKind, type ContractRow } from "../../pipeline/contracts/lib/aggregate.ts";
import { checkTotals, totalsOf } from "../../pipeline/contracts/lib/build.ts";
import { toCents } from "../../pipeline/contracts/lib/fetch.ts";
import { CONTRACT_PLACES } from "../../pipeline/contracts/places.ts";
import {
  activeLabel,
  yearComplete,
  yearLabel,
  yearOf,
} from "../../pipeline/contracts/lib/years.ts";

const ROOT = join(import.meta.dirname, "..", "..");

const row = (o: Partial<ContractRow>): ContractRow => ({
  year: 2025,
  cents: 0,
  count: 1,
  agency: "Streets",
  vendor: null,
  method: null,
  ...o,
});

describe("amounts and years", () => {
  it("reads amounts as cents without drift", () => {
    expect(toCents("5397507982.01")).toBe(539750798201);
    expect(toCents("-12.5")).toBe(-1250);
    expect(toCents(1234.56)).toBe(123456);
    expect(toCents("23088512.289999999")).toBe(2308851229);
    expect(toCents(null)).toBe(0);
    expect(() => toCents("n/a")).toThrow();
  });

  it("places dates in fiscal years and says them in words", () => {
    expect(yearOf("2026-07-01", 7)).toBe(2027);
    expect(yearOf("2026-06-30", 7)).toBe(2026);
    expect(yearOf("2026-12-31", 1)).toBe(2026);
    expect(yearLabel(2026, 7)).toBe("Fiscal year 2026 (July 2025 to June 2026)");
    expect(yearLabel(2026, 1)).toBe("Calendar year 2026");
    expect(yearComplete(2026, 7, "2026-07-01")).toBe(true);
    expect(yearComplete(2027, 7, "2026-12-17")).toBe(false);
    expect(activeLabel("2026-12-07")).toBe("Active on December 7, 2026");
  });
});

describe("periods", () => {
  const rows = [
    row({ cents: 100_00, vendor: "Acme Paving Inc", method: "Bid" }),
    row({ cents: 50_00, vendor: "JOHN SMITH", method: "Bid" }),
    row({ cents: 25_50, vendor: "Acme Paving, Inc.", method: null, agency: null }),
    row({ year: 2010, cents: 7_00 }),
    row({ year: 2030, cents: 9_00 }),
    row({ year: null, cents: 3_00 }),
  ];
  const { periods, leftOut } = periodsOf(rows, {
    lastYear: 2026,
    label: (y) => yearLabel(y, 1),
    complete: (y) => y < 2026,
  });

  it("names organizations only, joining their spellings, and adds up to the dollar", () => {
    const p = periods[0]!;
    expect(p.total).toBe(176);
    expect(p.vendors.rows).toEqual([{ name: "Acme Paving Inc", amount: 126, count: 2, kind: "o" }]);
    expect(p.vendors.notNamed).toBe(50);
    expect(p.vendors.notNamedCount).toBe(1);
    expect(p.byAgency).toEqual([
      { name: "Streets", amount: 150, count: 2 },
      { name: "Not recorded", amount: 26, count: 1 },
    ]);
    expect(p.byMethod?.rows.map((m) => m.name)).toEqual(["Bid", "Not recorded"]);
  });

  it("keeps rows outside the years in the notes, not the totals", () => {
    expect(periods.map((p) => p.year)).toEqual([2025]);
    expect(leftOut.before.count).toBe(1);
    expect(leftOut.after.cents).toBe(9_00);
    expect(leftOut.undated.count).toBe(1);
  });

  it("never names a person", () => {
    expect(vendorKind("JOHN SMITH")).toBeNull();
    expect(vendorKind("City of Chicago Department of Water")).toBe("g");
    expect(vendorKind(" ")).toBeNull();
  });

  it("stops when the rows don't match the publisher's totals", () => {
    const want = totalsOf([row({ cents: 100_00 })]);
    expect(() => checkTotals("x", [row({ cents: 100_00 })], want)).not.toThrow();
    expect(() => checkTotals("x", [row({ cents: 102_00 })], want)).toThrow(/totals/);
    expect(() => checkTotals("x", [row({ cents: 100_00, count: 2 })], want)).toThrow(/totals/);
  });
});

const MANIFEST = join(ROOT, "data", "raw-manifests", "contracts.json");
const cached = existsSync(join(ROOT, "data", "raw", "contracts"));

describe("every place rebuilt from the cached answers", () => {
  it.skipIf(!cached).each(CONTRACT_PLACES.map((p) => [p.name, p] as const))(
    "%s equals its committed file",
    async (_name, place) => {
      const ctx = {
        manifest: readManifest(MANIFEST, "contracts"),
        today: "2026-12-17",
        offline: true,
      };
      const built = await place.build(ctx);
      const committed = validateContractsFile(
        JSON.parse(readFileSync(join(ROOT, "data", "contracts", `${place.placeId}.json`), "utf8")),
      );
      expect(built.map((b) => b.dataset)).toEqual(committed.datasets);
    },
    60_000,
  );
});
