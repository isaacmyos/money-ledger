// Every committed tax breaks file (data/tax-breaks/<fips>.json, schema/tax-breaks.ts): valid, its
// receipts in data/sources/tax-breaks.json, its report's definitions and its words on adding
// estimates quoted, and its reading checked where it can be.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateTaxBreaksFile, type TaxBreaksFile } from "../../schema/tax-breaks.ts";
import { validateSources } from "../../schema/validate.ts";
import { validateGapsFile } from "../../schema/gaps.ts";
import { readValidated } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const DIR = join(ROOT, "data", "tax-breaks");
const files: TaxBreaksFile[] = existsSync(DIR)
  ? readdirSync(DIR)
      .filter((n) => /^\d{2}\.json$/.test(n))
      .map((n) => validateTaxBreaksFile(JSON.parse(readFileSync(join(DIR, n), "utf8")), n))
  : [];
const sources = validateSources(
  JSON.parse(readFileSync(join(ROOT, "data", "sources", "tax-breaks.json"), "utf8")),
);

describe("tax breaks files", () => {
  it("exist for the states the pipeline builds", () => {
    expect(files.map((f) => f.placeId).sort()).toEqual(["06", "25", "27", "36", "37", "39", "48"]);
  });

  it("have receipts for every source they name", () => {
    const ids = new Set(sources.map((s) => s.id));
    for (const f of files) for (const id of f.sourceIds) expect(ids.has(id), id).toBe(true);
  });

  it("quote the report's definition of a tax expenditure and its words on adding", () => {
    for (const f of files) {
      expect(
        f.report.definitions.some((d) => /tax expenditure/i.test(d.term)),
        f.name,
      ).toBe(true);
      expect(f.report.totals.quote.length).toBeGreaterThan(30);
    }
  });

  it("check every report read from a PDF or with printed totals against them", () => {
    const nc = files.find((f) => f.placeId === "37")!;
    expect(nc.checks.length).toBeGreaterThanOrEqual(30);
    const ny = files.find((f) => f.placeId === "36")!;
    expect(ny.checks.length).toBeGreaterThanOrEqual(100);
    // Texas: every subtotal and total of its ten tables, Tables 1 and 5, and the overview's sums.
    expect(files.find((f) => f.placeId === "48")!.checks.length).toBeGreaterThanOrEqual(180);
    // Ohio: each tax's total for four years, the grand total and the count of 177 provisions.
    expect(files.find((f) => f.placeId === "39")!.checks.length).toBe(41);
    expect(files.find((f) => f.placeId === "06")!.checks.length).toBeGreaterThanOrEqual(25);
    expect(files.find((f) => f.placeId === "25")!.checks.length).toBeGreaterThanOrEqual(50);
    // The report's own discrepancies are few and each is said.
    for (const f of files)
      expect(f.checks.filter((c) => c.differs !== null).length).toBeLessThanOrEqual(2);
  });

  it("list each tax break once per heading, with its report's reference", () => {
    for (const f of files)
      for (const t of f.tables) {
        const keys = t.rows.map((r) => `${r.group} ${r.ref} ${r.name}`);
        expect(new Set(keys).size, `${f.name} ${t.id}`).toBe(keys.length);
      }
  });
});

describe("tax breaks gaps", () => {
  it("are the entries pipeline/tax-breaks/gaps.ts writes, for states not built", async () => {
    const { TAX_BREAK_GAPS } = await import("../../pipeline/tax-breaks/gaps.ts");
    const gaps = readValidated(join(ROOT, "data", "gaps.json"), validateGapsFile);
    expect(gaps.gaps.filter((g) => g.dataset === "tax_breaks")).toEqual(TAX_BREAK_GAPS);
    const built = new Set(files.map((f) => f.placeId));
    for (const g of TAX_BREAK_GAPS) expect(built.has(g.placeId), g.placeId).toBe(false);
  });
});
