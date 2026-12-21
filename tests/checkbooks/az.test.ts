// Arizona's checkbook: coverage, the explorer totals, category rules on reviewed cases, the CSV
// reader, and totals recomputed from the cached aggregates where they exist.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { csvRows } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { AZ_CATEGORY_RULES } from "../../pipeline/checkbooks/az/categories.ts";
import { azCsvRows, splitLine } from "../../pipeline/checkbooks/az/csv.ts";
import {
  headerName,
  parseResourceName,
  readSidecar,
  wholeNumber,
} from "../../pipeline/checkbooks/az/fetch.ts";
import { hasRaw } from "../support/raw.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const az = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "04.json"), "utf8")),
);
const manifest = readJson(
  join(ROOT, "data", "raw-manifests", "checkbooks", "04.json"),
  manifestSchema,
);

/**
 * Each year's expenditure total in dollars, summed from the cached aggregates' sidecars by a
 * separate script (python, 2026-12-12) and rounded half up; the portal's explorer shows the same
 * totals to the cent except FY2017.
 */
const TOTALS: Record<number, number> = {
  2017: 34_243_587_145,
  2018: 35_525_488_845,
  2019: 36_814_429_322,
  2020: 41_378_987_373,
  2021: 47_203_599_797,
  2022: 54_440_061_947,
  2023: 58_237_038_811,
  2024: 59_644_984_268,
  2025: 59_122_813_763,
  2026: 63_648_646_969,
};

describe("Arizona", { timeout: 60_000 }, () => {
  it("covers FY2017 to FY2026, to the dollar, with every month", () => {
    expect(az.years.map((y) => y.fiscalYear)).toEqual([
      2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026,
    ]);
    for (const y of az.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.total).toBe(TOTALS[y.fiscalYear]);
    }
    expect(az.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2015, 2016, 2027]);
    expect(az.coverage.sourceTotal).toBeUndefined();
  });

  it("equals the explorer's expenditure totals to the dollar except FY2017, explained", () => {
    const totals = az.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual([
      2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026,
    ]);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const cross = az.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(cross.map((r) => [r.fiscalYear, r.status, r.ours - r.theirs])).toEqual([
      [2017, "explained", -1_055_115],
    ]);
  });

  it("is compared with Census for FY2017-FY2024 and the ACFR for FY2017-FY2024", () => {
    const census = az.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([
      2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
    ]);
    const acfr = az.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024]);
    expect([...census, ...acfr].every((r) => r.status === "explained")).toBe(true);
  });

  it("withholds NAME REDACTED payees and shows lines without a payee as not itemized", () => {
    for (const y of az.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toContain("MISCELLANEOUS VENDOR");
      // Lines without an outside payee: N/A, or an empty payee in the FY2017 and FY2018 files.
      expect(
        y.payees.notItemized.labels.some((l) => l === "N/A" || l === "(no payee recorded)"),
      ).toBe(true);
      expect(y.payees.rows.some((r) => /REDACTED|^N\/A$|MISCELLANEOUS VENDOR/.test(r.name))).toBe(
        false,
      );
      const log = must(
        az.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "az.redactionLog.years.find(…)",
      );
      expect(log.byReason.find((r) => r.reason === "state_redacted")?.payees).toBeGreaterThan(0);
      expect(log.byReason.find((r) => r.reason === "person_like_name")?.payees).toBeGreaterThan(0);
    }
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "04");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached aggregates, and each sidecar the manifest",
    () => {
      for (const y of az.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        const sidecars = readdirSync(dir).filter((n) => /^fy\d{4}-\d{3}\.json$/.test(n));
        expect(sidecars.length).toBeGreaterThan(0);
        let cents = 0;
        for (const s of sidecars) {
          const id = s.replace(/\.json$/, "");
          const side = must(readSidecar({ fiscalYear: y.fiscalYear, id }), s);
          // Own small reader: the cents column is the second last; names never hold a newline.
          const ledger = readFileSync(join(ROOT, side.aggregates.ledger.path), "utf8");
          let fileCents = 0;
          for (const line of ledger.trimEnd().split("\n").slice(1))
            fileCents += Number(line.split(",").at(-2));
          expect(fileCents).toBe(must(side.byType.EX, `${s} EX`).cents);
          for (const a of Object.values(side.aggregates)) {
            const sha = createHash("sha256")
              .update(readFileSync(join(ROOT, a.path)))
              .digest("hex");
            expect(sha, a.path).toBe(a.sha256);
          }
          const entry = must(
            manifest.entries.find((e) => e.url === side.url),
            "manifest.entries.find(…)",
          );
          expect(entry.sha256).toBe(side.sha256);
          expect(entry.bytes).toBe(side.bytes);
          cents += fileCents;
        }
        expect(Math.round(cents / 100)).toBe(y.total);
      }
    },
  );
});

describe("Arizona's CSV reader", () => {
  it("splits lines as RFC 4180 does, and reads the files' two other quote forms", () => {
    expect(splitLine('"a","b,c",,d', "rfc")).toEqual(["a", "b,c", "", "d"]);
    expect(splitLine('"open', "rfc")).toBeNull();
    expect(splitLine('"1/2\\" RING","x"', "rfc")).toBe("bad");
    expect(splitLine('"1/2\\" RING","x"', "backslash")).toEqual(['1/2" RING', "x"]);
    expect(splitLine('"IU NB"?","56199"', "bare")).toEqual(['IU NB"?', "56199"]);
  });

  it("gives the same rows as the shared reader on RFC text, whatever the chunking", async () => {
    const text = '﻿a,b,c\r\n"1","x, y",""\r\n2,"say ""hi""",\n"3","two\nlines","z"\n\n4,,"end"';
    const shared: string[][] = [];
    for await (const r of csvRows(
      (async function* () {
        yield text;
      })(),
    ))
      shared.push(r);
    for (const size of [1, 3, 7, 1000]) {
      const chunks = (async function* () {
        const bytes = new TextEncoder().encode(text);
        for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
      })();
      const rows: string[][] = [];
      for await (const r of azCsvRows(chunks)) rows.push(r);
      expect(rows).toEqual(shared);
    }
  });

  it("refuses a line that no reading splits into the header's width", async () => {
    const run = async () => {
      const rows: string[][] = [];
      for await (const row of azCsvRows(
        (async function* () {
          yield 'a,b\n1,"x"y",3\n';
        })(),
      ))
        rows.push(row);
      return rows;
    };
    await expect(run()).rejects.toThrow(/does not split/);
  });

  it("names columns and resources the way the files spell them", () => {
    expect(headerName(' "FISCAL YEAR"')).toBe("fiscal_year");
    expect(headerName('"ORGANIZATION 1 NAME"')).toBe("organization_level_1_name");
    expect(headerName('"PAYEE/CUSTOMER/VENDOR NAME"')).toBe("payee_customer_vendor_name");
    expect(headerName('"FISCAL MONTH"')).toBe("fiscal_period");
    expect(wholeNumber("2026.0000")).toBe("2026");
    expect(() => wholeNumber("12.5")).toThrow();
    expect(parseResourceName("State_of_Arizona_FY22_001.zip")).toEqual({
      fiscalYear: 2022,
      part: 1,
    });
    expect(parseResourceName("State of Arizona FY2017.zip")).toEqual({ fiscalYear: 2017, part: 0 });
  });
});

describe("Arizona rules", () => {
  checkRules(AZ_CATEGORY_RULES);
  const map = (code: string, agency: string, program = "x | y", name = "x") =>
    mapCategory(AZ_CATEGORY_RULES, { code, name, agency, program }).category;

  // Checked by hand against AFIS's object names (category level 3) and the paying agencies.
  it.each([
    ["6855", "AHCCCS", "medical_care"], // payments to providers for medical and health services
    ["6857", "AHCCCS", "medical_care"], // drug expenditure rebates (negative)
    ["6859", "DEPT OF CHILD SAFETY", "medical_care"], // other medical and health services
    ["6860", "AHCCCS", "medical_care"], // expenditure recovery
    ["6860", "DEPT OF ECONOMIC SECURITY", "aid_to_individuals"],
    ["6832", "DEPT OF EDUCATION", "aid_to_schools"], // aid to public schools and districts
    ["6842", "DEPT OF EDUCATION", "aid_to_schools"], // aid to charter schools
    ["6811", "DEPT OF TRANSPORTATION", "aid_to_local_governments"], // aid to counties
    ["6821", "DEPT OF TRANSPORTATION", "aid_to_local_governments"], // aid to municipalities
    ["6831", "DEPT OF ECONOMIC SECURITY", "aid_to_local_governments"], // other governments
    ["6831", "BOARD OF REGENTS", "higher_education"],
    ["6833", "STATEWIDE SYSTEMS PROCESSING", "higher_education"], // aid to community colleges
    ["7491", "ARIZONA STATE UNIVERSITY", "higher_education"], // distribution to universities
    ["6841", "DEPT OF EMERGENCY AND MILITARY AFFAIRS", "grants_to_organizations"],
    ["6861", "DEPT OF CHILD SAFETY", "aid_to_individuals"], // direct public assistance
    ["6865", "DEPT OF ECONOMIC SECURITY", "aid_to_individuals"], // social services
    ["6011", "DEPT OF CORRECTIONS", "agency_operations"], // regular base salary
    ["6111", "DEPT OF CORRECTIONS", "agency_operations"], // FICA taxes
    ["6113", "DEPT OF CORRECTIONS", "insurance_and_claims"], // medical insurance
    ["6155", "DEPT OF ECONOMIC SECURITY", "pensions"], // ASRS employer contributions
    ["7143", "DEPT OF ADMINISTRATION", "insurance_and_claims"], // self insurance claims
    ["7572", "INDUSTRIAL COMMISSION", "insurance_and_claims"], // claimants
    ["6299", "DEPT OF EDUCATION", "contractors_and_it"], // other professional services
    ["6261", "DEPT OF CORRECTIONS", "contractors_and_it"], // institutional care (contracted)
    ["7270", "AHCCCS", "contractors_and_it"], // software support
    ["8141", "DEPT OF TRANSPORTATION", "construction"], // infrastructure
    ["8611", "DEPT OF TRANSPORTATION", "debt_payments"], // principal
    ["8621", "SCHOOL FACILITIES BOARD", "debt_payments"], // interest
    ["9101", "DEPT OF ECONOMIC SECURITY", "transfers_within_government"], // transfers out
    ["9011", "DEPT OF ECONOMIC SECURITY", "transfers_within_government"], // cost allocation
    ["7422", "LOTTERY COMMISSION", "other"], // lottery prizes
    ["7221", "DEPT OF ECONOMIC SECURITY", "agency_operations"], // rent
  ])("%s at %s is %s", (code, agency, category) => {
    expect(map(code, agency)).toBe(category);
  });

  it("maps rows without a code by their category names", () => {
    expect(map("", "DEPT OF CORRECTIONS", "PERSONAL SERVICES | BASIC COMPENSATION")).toBe(
      "agency_operations",
    );
    expect(map("", "DEPT OF ADMINISTRATION", "DEBT SERVICE | PRINCIPAL")).toBe("debt_payments");
  });
});
