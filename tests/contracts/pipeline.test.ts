// The contracts pipeline's own logic (pipeline/contracts/lib/), and, where the raw answers are
// cached (data/raw/contracts/), every place rebuilt offline equal to its committed file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateContractsFile } from "../../schema/contracts.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { periodsOf, vendorKind, type ContractRow } from "../../pipeline/contracts/lib/aggregate.ts";
import { checkTotals, totalsOf } from "../../pipeline/contracts/lib/build.ts";
import { toCents } from "../../pipeline/lib/money.ts";
import { CONTRACT_PLACES } from "../../pipeline/contracts/places.ts";
import { reportTotals, sourceRows } from "../../pipeline/contracts/la/place.ts";
import { contractRows } from "../../pipeline/contracts/tx-austin/place.ts";
import type { SheetRow } from "../../pipeline/lib/xlsx.ts";
import {
  activeLabel,
  yearComplete,
  yearLabel,
  yearOf,
} from "../../pipeline/contracts/lib/years.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf } from "../../shared/must.ts";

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
    const p = firstOf(periods);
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

const sheetRow = (row: number, cells: Record<string, string>): SheetRow => ({
  row,
  cells: new Map(Object.entries(cells)),
});

describe("Louisiana", () => {
  it("reads the annual report's Overview totals for the right year", () => {
    const text =
      "Cover\fDuring the period 07/01/2023 through 06/30/2024, 3,207 contracts and amendments\n" +
      "             Professional      708     $264,637,917\n" +
      "             Totals                                3207               $7,848,242,149\n";
    expect(reportTotals(text, 2024)).toEqual({ count: 3207, cents: 784824214900, page: 2 });
    expect(() => reportTotals(text, 2023)).toThrow(/no Overview/);
  });

  it("reads the rows between the header and the Sum row", () => {
    const sheet = [
      sheetRow(1, { A: "FY 24 Annual Report Source Data, per Act 589 of 2016" }),
      sheetRow(4, {
        A: "PO Number",
        B: "Contract Num",
        D: "Service Type Name",
        F: "Department Name",
        I: "Full Vendor Name",
        K: "Total Amount",
        L: "Total Count",
      }),
      sheetRow(5, {
        A: "1",
        D: "Consulting Contract",
        F: "DEPT OF HEALTH",
        I: "ACME LLC",
        K: "100.25",
        L: "2",
      }),
      sheetRow(6, {
        B: "44",
        D: "Professional Contract",
        F: "EXECUTIVE DEPT",
        I: "X INC",
        K: "-0.25",
        L: "1",
      }),
      sheetRow(7, { A: "2", C: "2", D: "PO & Contract Count", J: "Sum:", K: "100", L: "3" }),
    ];
    const { rows, sum } = sourceRows(sheet, 2024);
    expect(rows.map((r) => [r.cents, r.count, r.agency, r.vendor, r.method])).toEqual([
      [10025, 2, "DEPT OF HEALTH", "ACME LLC", "Consulting Contract"],
      [-25, 1, "EXECUTIVE DEPT", "X INC", "Professional Contract"],
    ]);
    expect(sum).toEqual({ cents: 10000, count: 3 });
    expect(() => sourceRows(sheet.slice(0, 4), 2024)).toThrow(/no Sum row/);
  });
});

describe("Austin", () => {
  const line = (doc_id: string, lgl_nm: string, limit: string) => ({
    doc_id,
    lgl_nm,
    rpt_dscr: "Competitive Acquisition",
    ma_prch_lmt_am: limit,
  });

  it("counts a contract's limit once, and names a vendor only when it has one", () => {
    const { rows, shared } = contractRows([
      line("MA1", "ACME LLC", "100"),
      line("MA2", "A INC", "50"),
      line("MA2", "B INC", "50"),
    ]);
    expect(rows.map((r) => [r.cents, r.vendor])).toEqual([
      [10000, "ACME LLC"],
      [5000, null],
    ]);
    expect(shared).toEqual({ count: 1, cents: 5000 });
  });

  it("stops when one contract's lines carry different limits", () => {
    expect(() => contractRows([line("MA2", "A INC", "50"), line("MA2", "B INC", "60")])).toThrow(
      /different limits/,
    );
  });
});

const MANIFEST = join(ROOT, "data", "raw-manifests", "contracts.json");
const cached = hasRaw(join(ROOT, "data", "raw", "contracts"));

describe("every place rebuilt from the cached answers", () => {
  it.runIf(cached).each(CONTRACT_PLACES.map((p) => [p.name, p] as const))(
    "%s equals its committed file",
    async (_name, place) => {
      const ctx = {
        repoRoot: ROOT,
        rawDir: "data/raw/contracts",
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
