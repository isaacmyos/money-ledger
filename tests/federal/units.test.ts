import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseApiPage } from "../../pipeline/federal/fetcher.ts";
import {
  cachePathOf,
  readFederalManifest,
  saveFederalManifest,
} from "../../pipeline/federal/manifest.ts";
import { centsToDollars, millionsToDollars, parseCents } from "../../pipeline/federal/money.ts";
import { parseCensusNational, parseTable9 } from "../../pipeline/federal/parse.ts";
import {
  fiscalMonthsThrough,
  fiscalYearOf,
  sameMonthLastYear,
} from "../../pipeline/federal/requests.ts";
import { apportionDollars } from "../../pipeline/federal/rounding.ts";

describe("money", () => {
  it("parses decimal strings exactly", () => {
    expect(parseCents("-28620513919.81")).toBe(-2862051391981);
    expect(parseCents("7009973667049.30")).toBe(700997366704930);
    expect(parseCents("null")).toBeNull();
    expect(() => parseCents("12abc")).toThrow();
  });

  it("rounds half away from zero and converts millions", () => {
    expect(centsToDollars(150)).toBe(2);
    expect(centsToDollars(-150)).toBe(-2);
    expect(millionsToDollars("13123847.1631286")).toBe(13123847163129);
  });

  it("apportions so parts add to the rounded total", () => {
    const parts = [150, 150, 150];
    const dollars = apportionDollars(parts, 450);
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(centsToDollars(450));
    expect(() => apportionDollars([100], 200)).toThrow();
  });
});

describe("fiscal calendar", () => {
  it("starts the fiscal year in October", () => {
    expect(fiscalYearOf("2026-09-30")).toBe(2026);
    expect(fiscalYearOf("2026-10-31")).toBe(2027);
    expect(fiscalMonthsThrough(11)).toEqual([10, 11]);
    expect(fiscalMonthsThrough(9)).toHaveLength(12);
    expect(sameMonthLastYear("2024-02-29")).toBe("2023-02-28");
  });
});

describe("response checks", () => {
  it("rejects HTML error pages and partial pages", () => {
    expect(() => parseApiPage("<html>Request Rejected</html>", "u")).toThrow("not JSON");
    const partial = JSON.stringify({ data: [{}], meta: { "total-count": 2 } });
    expect(() => parseApiPage(partial, "u")).toThrow("Incomplete");
    expect(parseApiPage(partial, "u", true).data).toHaveLength(1);
  });

  it("rejects a Treasury table whose line names changed", () => {
    expect(() => parseTable9([{ record_date: "2026-09-30", sequence_number_cd: "1.1" }])).toThrow();
  });

  it("reads the national row of a Census file and rejects a non-CSV page", () => {
    const csv = "SUMLEV,NAME,POPESTIMATE2019\n010,United States,328239523\n040,Alabama,4903185\n";
    expect(parseCensusNational(csv).get(2019)).toBe(328239523);
    expect(() => parseCensusNational("<html>Request Rejected</html>")).toThrow();
  });
});

describe("manifest", () => {
  it("reads entries without cached paths, and writes them back byte for byte", () => {
    const dir = mkdtempSync(join(tmpdir(), "federal-manifest-"));
    try {
      const path = join(dir, "federal.json");
      const url = "https://api.fiscaldata.treasury.gov/x";
      const text = `${JSON.stringify(
        {
          worker: "federal",
          entries: [{ url, label: "l", retrieved: "2026-12-01", sha256: "a".repeat(64), bytes: 1 }],
        },
        null,
        2,
      )}\n`;
      writeFileSync(path, text);
      const manifest = readFederalManifest(path);
      expect(manifest.entries[0]?.path).toBe(cachePathOf(url));
      expect(cachePathOf(url)).toMatch(/^data\/raw\/federal\/[0-9a-f]{16}\.raw$/);
      rmSync(path);
      saveFederalManifest(path, manifest);
      expect(readFileSync(path, "utf8")).toBe(text);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
