import { describe, expect, it } from "vitest";
import { parseApiPage } from "../../pipeline/federal/fetcher.ts";
import { type ManifestEntry, recordEntry } from "../../pipeline/federal/manifest.ts";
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
  const entry = (retrieved: string, sha256: string): ManifestEntry => ({
    url: "u",
    label: "l",
    retrieved,
    sha256,
    bytes: 1,
  });

  it("keeps the first retrieved date when the response is unchanged", () => {
    const manifest = new Map<string, ManifestEntry>();
    recordEntry(manifest, entry("2026-12-01", "aa"));
    recordEntry(manifest, entry("2026-12-12", "aa"));
    expect(manifest.get("u")?.retrieved).toBe("2026-12-01");
  });

  it("takes the new date when the response changed", () => {
    const manifest = new Map<string, ManifestEntry>();
    recordEntry(manifest, entry("2026-12-01", "aa"));
    recordEntry(manifest, entry("2026-12-12", "bb"));
    expect(manifest.get("u")).toMatchObject({ retrieved: "2026-12-12", sha256: "bb" });
  });
});
