// Minnesota's checkbook: coverage, the category map, the cross-check against the Minnesota site's
// own figures, and the cached site files where they exist.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHECKBOOK_CATEGORIES, validateCheckbookFile } from "../../schema/checkbook.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { MN_CATEGORY_MAP } from "../../pipeline/checkbooks/mn/config.ts";
import { parsePageData } from "../../pipeline/checkbooks/mn/fetch.ts";
import { hasRaw } from "../support/raw.ts";
import { must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const mn = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "27.json")));

describe("Minnesota", () => {
  it("covers FY2015 to FY2026; categories and payees from FY2019", () => {
    expect(mn.years.map((y) => y.fiscalYear)).toEqual([...Array(12).keys()].map((i) => 2015 + i));
    for (const y of mn.years) {
      expect(Array.isArray(y.byCategory)).toBe(y.fiscalYear >= 2019);
      expect("rows" in y.payees).toBe(y.fiscalYear >= 2019);
      expect(y.monthly.kind).toBe("not_reported");
    }
  });

  it("agrees with the Minnesota site's own figures for the same years", () => {
    const cross = mn.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.length).toBeGreaterThanOrEqual(11);
    expect(cross.every((r) => r.status !== "fail")).toBe(true);
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "mn");
  it.runIf(hasRaw(join(raw, "index.html")))("matches the cached site files", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "27.json"),
      manifestSchema,
    );
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256).toBe(e.sha256);
    const page = parsePageData(readFileSync(join(raw, "index.html"), "utf8"));
    for (const y of mn.years)
      expect(y.total).toBe(Math.round(recordEntry(page.tot, String(y.fiscalYear)) * 10) * 100_000);
    // The Minnesota repository, when checked out beside this one, publishes the same bytes.
    const sibling = join(ROOT, "..", "minnesota-money-ledger", "public", "index.html");
    if (existsSync(sibling)) {
      const entry = must(
        manifest.entries.find((e) => e.path.endsWith("index.html")),
        "manifest.entries.find(…)",
      );
      expect((await hashFile(sibling)).sha256).toBe(entry.sha256);
    }
  });
});

describe("Minnesota categories", () => {
  it("map each of the site's twelve categories to a different shared category", () => {
    const targets = Object.values(MN_CATEGORY_MAP);
    expect(targets).toHaveLength(12);
    expect(new Set(targets).size).toBe(12);
    for (const t of targets) expect(CHECKBOOK_CATEGORIES).toContain(t);
  });
});
