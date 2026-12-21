// The grants pipeline's rules on real inputs: which of a checkbook's own codes count as grants
// (names as the sources publish them), which subrecipients may be named, how a year's recipients
// add up, and, where the raw cache exists, the cached USAspending and grant-dataset answers read
// back to the figures in data/grants/.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateGrantsFile } from "../../schema/grants.ts";
import { grantCodeVerdict } from "../../pipeline/grants/checkbook.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { recipientsOf, subrecipientKind } from "../../pipeline/grants/subawards.ts";
import { hasRaw } from "../support/raw.ts";
import { z } from "zod";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");

describe("grant codes, as the sources name them", () => {
  it.each([
    ["Grants & Subventions - Non-Gov", true], // California
    ["Pass thru Grant Non-State", true], // Connecticut
    ["City Grant Program: Community Based Org Srvcs", true], // San Francisco
    ["GRANTS TO NON-PUBLIC ENTITIES", true], // Massachusetts
    ["AID TO NON-PROFIT ORGS", true], // Nevada
    ["DISTRIBUTION TO NON-GOVERNMENTS", true], // Oregon
    ["PAYMENTS TO NON-GOVERNMENTS", true], // Oregon
    ["Subrecipients > 25,000", true], // North Dakota
    ["Contract type DELEGATE AGENCY", true], // Chicago
    ["Chp380 - Sales Tax Refund", true], // Houston
    ["Grants, Benefits & Claims: Extended Coverage Losses", false], // North Dakota
    ["PROGRAM DISTRIBUTIONS: AID TO LOCAL GOVERNMENTS", false], // Missouri
    ["Pmts-Local Gov't-Hlth,Soc Svc", false], // Oklahoma
    ["DEPT OF HOUSING & COMMUNITY DEVELOPMENT", false], // Maryland: an agency, not a code
    ["Other Professional Services", false], // Mesa
    ["Miscellaneous Support Services", false], // Houston
    ["49th Distribution Nongrant", false], // Anchorage
  ] as const)("%s: %s", (name, included) => {
    expect(grantCodeVerdict(name).included).toBe(included);
  });

  it("gives a reason for every code it leaves out", () => {
    expect(grantCodeVerdict("Other Professional Services").reason).toMatch(/doesn't say grant/);
    expect(grantCodeVerdict("PROGRAM DISTRIBUTIONS: AID TO LOCAL GOVERNMENTS").reason).toMatch(
      /local governments/,
    );
  });
});

describe("subrecipients", () => {
  it("names organizations only", () => {
    expect(subrecipientKind("BURLINGTON SCHOOL DISTRICT")).toBe("g");
    expect(subrecipientKind("CHAMPLAIN HOUSING TRUST INC")).toBe("o");
    expect(subrecipientKind("SMITH JOHN")).toBeNull();
    expect(subrecipientKind(null)).toBeNull();
  });

  it("adds a year's recipients up to its total, with the unnamed and the rest as lines", () => {
    const r = recipientsOf(
      [
        { name: "CHAMPLAIN HOUSING TRUST INC", cents: 500_00 },
        { name: "Champlain Housing Trust, Inc.", cents: 100_00 },
        { name: "SMITH JOHN", cents: 50_00 },
        { name: null, cents: 25_00 },
      ],
      1_000_00,
    );
    expect(r.rows).toEqual([{ name: "CHAMPLAIN HOUSING TRUST INC", amount: 600, kind: "o" }]);
    expect(r.notNamed).toBe(75);
    expect(r.otherNamed).toBe(325);
  });
});

const manifestPath = join(ROOT, "data", "raw-manifests", "grants.json");
const cached = hasRaw(join(ROOT, "data", "raw", "grants")) && existsSync(manifestPath);

describe.runIf(cached)("the raw cache, read back", () => {
  const manifest = readManifest(manifestPath, "grants");
  const vt = validateGrantsFile(
    JSON.parse(readFileSync(join(ROOT, "data", "grants", "50.json"), "utf8")),
  );

  it("Vermont's subaward totals are the API's own sums by year", () => {
    const entry = manifest.entries.find(
      (e) =>
        e.label.startsWith("VT subawards by fiscal year") && e.url.includes("spending_over_time"),
    )!;
    const body = readJson(
      join(ROOT, entry.path),
      z.looseObject({
        results: z.array(
          z.looseObject({
            aggregated_amount: z.number(),
            time_period: z.looseObject({ fiscal_year: z.string() }),
          }),
        ),
      }),
    );
    for (const y of vt.subawards!.years) {
      const r = body.results.find((x) => Number(x.time_period.fiscal_year) === y.fiscalYear);
      expect(y.total).toBe(r === undefined ? 0 : Math.round(r.aggregated_amount));
    }
  });

  it("Vermont's grants dataset sums to the file's years", () => {
    const entry = manifest.entries.find((e) => e.path.endsWith("portals/vt-grants-issued.json"))!;
    const rows = readJson(join(ROOT, entry.path), z.array(z.record(z.string(), z.string())));
    const portal = vt.portals.find((p) => p.id === "vt-grants-issued")!;
    for (const y of portal.years) {
      const cents = rows
        .filter((r) => Number(r.year) === y.sortKey)
        .reduce((s, r) => s + Math.round(Number(r.amount) * 100), 0);
      expect(Math.abs(y.total - Math.round(cents / 100))).toBeLessThanOrEqual(1);
    }
  });
});
