// Washington's checkbook: coverage, category rules on reviewed cases, totals summed by hand, the
// ACFR comparison, the AFRS name forms, and totals recomputed from the cached vendor-payment
// workbooks with this file's own small reader (unzip and a regular expression on the Amount
// column, not the pipeline's .xlsx reader).
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { WA_CATEGORY_RULES, waPayeeType } from "../../pipeline/checkbooks/wa/categories.ts";
import { WA_ACFR_EXPENDITURES } from "../../pipeline/checkbooks/wa/acfr.ts";
import {
  afrsPersonForm,
  BIENNIA,
  bienniumCode,
  calendarMonth,
  fiscalYearOfMonth,
  waAgencyName,
  waCleanName,
  waDisplayName,
  workbookPath,
} from "../../pipeline/checkbooks/wa/config.ts";
import { amountCents } from "../../pipeline/checkbooks/wa/fetch.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const wa = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "53.json"), "utf8")),
);
const YEARS = Array.from({ length: 13 }, (_, i) => 2014 + i);

/**
 * Totals summed by hand on 2026-12-12 from the cached workbooks with a separate script (every row
 * of each fiscal year's sheet, Amount rounded to the cent and summed, then rounded to the dollar).
 */
const HAND_TOTALS: Record<number, number> = {
  2014: 15_706_773_288,
  2015: 18_142_180_047,
  2016: 18_419_780_570,
  2017: 20_086_138_242,
  2018: 20_431_537_993,
  2019: 21_701_079_323,
  2020: 23_381_861_247,
  2021: 28_615_073_000,
  2022: 29_535_369_460,
  2023: 33_711_812_451,
  2024: 34_960_860_262,
  2025: 40_879_535_891,
  2026: 41_745_707_965,
};

describe("Washington", () => {
  it("covers FY2014 to FY2026 to the dollar, by month, without payment counts", () => {
    expect(wa.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(wa.coverage.missingYears).toEqual([]);
    expect(wa.coverage.latestCompleteYear).toBe(2026);
    for (const y of wa.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(y.paymentCount).toBeNull();
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind === "value" && y.monthly.months.map((m) => m.month)).toEqual(
        [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map(
          (m) => `${m >= 7 ? y.fiscalYear - 1 : y.fiscalYear}-${String(m).padStart(2, "0")}`,
        ),
      );
      expect(y.byAgency.length).toBeGreaterThanOrEqual(90);
    }
  });

  it("has no independent total in the source, and matches totals summed by hand", () => {
    expect(wa.coverage.sourceTotal?.kind).toBe("none");
    expect(wa.reconciliation.some((r) => r.check === "source_total")).toBe(false);
    for (const y of wa.years) expect(y.total, `FY${y.fiscalYear}`).toBe(HAND_TOTALS[y.fiscalYear]);
  });

  it("compares FY2014-FY2024 with Census and FY2017-FY2026 with the ACFR, all explained", () => {
    const census = wa.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.35);
      expect(r.ratio).toBeLessThan(0.5);
    }
    const acfr = wa.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2017));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(WA_ACFR_EXPENDITURES[r.fiscalYear]! * 1_000_000);
    }
    for (const r of wa.reconciliation.filter((c) => c.ratio === null))
      expect(r.status, `${r.check} FY${r.fiscalYear}`).toBe("pass");
  });

  it("records the ACFR's ten totals, which equal the sum of their expenditure lines for FY2026", () => {
    expect(Object.keys(WA_ACFR_EXPENDITURES).map(Number)).toEqual(YEARS.filter((y) => y >= 2017));
    expect(4490 + 39881 + 2416 + 3411 + 29538 + 585 + 3210 + 1340 + 1213).toBe(
      WA_ACFR_EXPENDITURES[2026],
    );
  });

  it("withholds people every year, by the AFRS person form and by the name detector", () => {
    for (const y of wa.years) {
      if (!("rows" in y.payees)) throw new Error("payees missing");
      expect(y.payees.individuals.amount).toBeGreaterThan(500_000_000);
      expect(y.payees.notItemized.amount).toBe(0);
      const log = wa.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear)!;
      const reasons = log.byReason.map((r) => r.reason);
      expect(reasons).toContain("state_flag_individual");
      expect(reasons).toContain("person_like_name");
      expect(reasons).not.toContain("state_redacted");
    }
  });

  it("names every agency once, with relabeled agencies under their latest label", () => {
    for (const y of wa.years) {
      const names = y.byAgency.map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toContain("Health Care Authority");
      expect(names).toContain("Transportation");
      expect(names).toContain("Washington Technology Solutions");
      expect(names).not.toContain("Consolidated Technology Services");
    }
    expect(waAgencyName("Consolidated Technology Services")).toBe(
      "Washington Technology Solutions",
    );
    expect(waAgencyName("Liquor Control Board   ")).toBe("Liquor and Cannabis Board");
    expect(waAgencyName("Social and Health Services         ")).toBe("Social and Health Services");
  });
});

describe("Washington rules", () => {
  checkRules(WA_CATEGORY_RULES);
  const map = (object: string, subobject: string, agency: string, vendor: string) =>
    mapCategory(WA_CATEGORY_RULES, {
      code: subobject,
      name: "",
      agency,
      program: object,
      payeeType: waPayeeType(vendor),
    }).category;

  it.each([
    ["N", "NB", "107", "MOLINA HEALTHCARE OF WASHINGTON", "medical_care"],
    ["N", "NB", "107", "HARBORVIEW MEDICAL CENTER", "medical_care"],
    ["N", "NB", "300", "CONSUMER DIRECT CARE NETWORK WAS", "aid_to_individuals"],
    ["N", "NB", "300", "BOOHER, CONNIE", "aid_to_individuals"],
    ["N", "NB", "307", "STEPPING STONES CHILDCARE & EDUC", "aid_to_individuals"],
    ["N", "NZ", "103", "METHOW VALLEY UNITED METHODIST C", "grants_to_organizations"],
    ["N", "NZ", "103", "KING COUNTY", "aid_to_local_governments"],
    ["N", "NZ", "103", "GIG HARBOR  CITY OF", "aid_to_local_governments"],
    ["N", "NZ", "350", "KENNEWICK SCHOOL DISTRICT 17", "aid_to_schools"],
    ["N", "NB", "307", "PUGET SOUND EDUC SVC DIST 121", "aid_to_schools"],
    ["N", "NZ", "350", "LUMMI INDIAN BUSINESS COUNCIL", "aid_to_schools"],
    ["N", "NZ", "245", "WASH STATE DEPT OF HEALTH", "transfers_within_government"],
    ["N", "NZ", "340", "UW-STUDENT FISCAL SERVICES", "aid_to_individuals"],
    ["N", "NZ", "245", "UNIV OF WA", "higher_education"],
    ["N", "NR", "461", "KING CO NATURAL RESOURCES", "debt_payments"],
    ["N", "NH", "107", "REGENCE BLUESHIELD", "insurance_and_claims"],
    ["E", "EP", "307", "DES RISK MGMT SELF INSUR CLAIM", "insurance_and_claims"],
    ["E", "EM", "307", "ATG LEGAL SVCS", "transfers_within_government"],
    ["E", "EL", "300", "CTS CTS ALLOCATIONS", "transfers_within_government"],
    ["G", "GN", "103", "DES MOTOR TRANS DIV", "transfers_within_government"],
    ["E", "ER", "310", "DOC CORRECTIONAL INDUSTRIES", "transfers_within_government"],
    ["J", "JG", "405", "CLARK CONSTRUCTION LLC", "construction"],
    ["J", "JK", "405", "HDR ENGINEERING INC", "construction"],
    ["J", "JA", "179", "DELL MARKETING LP", "agency_operations"],
    ["C", "CD", "300", "DELOITTE CONSULTING LLP", "contractors_and_it"],
    ["E", "ER", "107", "PUBLIC CONSULTING GROUP INC", "contractors_and_it"],
    ["E", "EY", "163", "INSIGHT PUBLIC SECTOR INC", "contractors_and_it"],
    ["E", "EC", "179", "PUGET SOUND ENERGY INC", "agency_operations"],
    ["E", "EA", "405", "US BANK PURCHASING CARD PROGRAM", "agency_operations"],
    ["G", "GA", "228", "NOVIELLO  JERRY", "agency_operations"],
    ["P", "PB", "163", "FYI PROPERTIES", "debt_payments"],
    ["T", "TZ", "300", "WA STATE CONSOLIDATED TECH SVCS", "transfers_within_government"],
  ])("maps %s %s (agency %s, %s) to %s", (object, subobject, agency, vendor, expected) => {
    expect(map(object, subobject, agency, vendor)).toBe(expected);
  });

  it.each([
    ["PARSONS  ANDREW JACOB", "person"],
    ["BOOHER, CONNIE", "person"],
    ["GIG HARBOR  CITY OF", "government"],
    ["SEATTLE  PORT OF", "government"],
    ["KING CO FINANCE", "government"],
    ["STILLAGUAMISH TRIBE OF INDIANS", "government"],
    ["UNIVERSITY OF WASHINGTON", "college"],
    ["SBCTC FUND 001", "college"],
    ["SPOKANE PUBLIC SCHOOL DIST  81", "school"],
    ["ESD GENERAL FUND ACCOUNT", "state_agency"],
    ["DES OFFICE FACILITIES", "state_agency"],
    ["DES MOINES  CITY OF", "government"],
    ["WSP USA INC", "organization"],
    ["US BANK PURCHASING CARD PROGRAM", "organization"],
    ["ARC OF KING COUNTY", "organization"],
    ["CATHOLIC COMMUNITY SERVICES OF W", "organization"],
  ])("reads %s as a %s payee", (vendor, kind) => {
    expect(waPayeeType(vendor)).toBe(kind);
  });

  it("reads AFRS names, months and amounts", () => {
    expect(afrsPersonForm("VREELAND  BRIAN")).toBe(true);
    expect(afrsPersonForm("LOVE, AARON")).toBe(true);
    expect(afrsPersonForm("GIG HARBOR  CITY OF")).toBe(false);
    expect(afrsPersonForm("SEC ARCHIVES SVCS  FD 006")).toBe(false);
    expect(afrsPersonForm("HOME CARE MASTERS LLC")).toBe(false);
    expect(waCleanName("*1ST* AMETHYST ADULT FAMILY HOME")).toBe("1ST AMETHYST ADULT FAMILY HOME");
    expect(waCleanName("CONFLUENCE HEALTH WENATCHEE   *")).toBe("CONFLUENCE HEALTH WENATCHEE");
    expect(waDisplayName("GIG HARBOR  CITY OF")).toBe("CITY OF GIG HARBOR");
    expect(waDisplayName("SEATTLE  CITY OF HUMAN SERVICES")).toBe("CITY OF SEATTLE HUMAN SERVICES");
    expect(waDisplayName("SPOKANE PUBLIC SCHOOL DIST  81")).toBe("SPOKANE PUBLIC SCHOOL DIST 81");
    expect(bienniumCode(2014)).toBe("1315");
    expect(bienniumCode(2026)).toBe("2527");
    expect(calendarMonth(2026, 1)).toBe("2025-07");
    expect(calendarMonth(2026, 12)).toBe("2026-06");
    expect(calendarMonth(2026, 13)).toBe("2026-07");
    expect(calendarMonth(2026, 24)).toBe("2027-06");
    expect(fiscalYearOfMonth(2026, 12)).toBe(2026);
    expect(fiscalYearOfMonth(2026, 13)).toBe(2027);
    expect(amountCents("4663.1499999999996")).toBe(466315);
    expect(amountCents("17963.419999999998")).toBe(1796342);
    expect(amountCents("-1234.5")).toBe(-123450);
  });
});

describe("Washington raw files", () => {
  const raw = join(ROOT, "data", "raw", "checkbooks", "53");
  let hasUnzip = true;
  try {
    execFileSync("unzip", ["-v"], { stdio: "ignore" });
  } catch {
    hasUnzip = false;
  }
  const manifestPath = join(ROOT, "data", "raw-manifests", "checkbooks", "53.json");
  const manifest = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, "utf8")) as {
        entries: { path: string; sha256: string }[];
      })
    : { entries: [] };
  const hashes = new Map(manifest.entries.map((e) => [e.path, e.sha256]));

  /** Sum the Amount cells (column K, numbers only: the header is a shared string) of one sheet. */
  async function sheetCents(file: string, part: string): Promise<number> {
    const child = spawn("unzip", ["-p", file, part]);
    child.stdout.setEncoding("utf8");
    const cell = /<c r="K(\d+)"(?: s="\d+")?><v>([^<]*)<\/v><\/c>/g;
    let cents = 0;
    let rest = "";
    for await (const chunk of child.stdout as AsyncIterable<string>) {
      rest += chunk;
      const cut = rest.lastIndexOf("<c ");
      const text = cut > 0 ? rest.slice(0, cut) : "";
      for (const m of text.matchAll(cell)) cents += Math.round(Number(m[2]) * 100);
      rest = cut > 0 ? rest.slice(cut) : rest;
    }
    for (const m of rest.matchAll(cell)) cents += Math.round(Number(m[2]) * 100);
    return cents;
  }

  it.skipIf(!existsSync(raw) || !hasUnzip).each([...BIENNIA])(
    "biennium starting FY%i: the cached workbook matches the manifest, and its sheets add up to the years' totals",
    async (firstFy) => {
      const rel = workbookPath(firstFy);
      const file = join(ROOT, rel);
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
      expect(hash.digest("hex"), rel).toBe(hashes.get(rel));

      // The first sheet tab (r:id rId1) is the biennium's first fiscal year, in sheet1.xml.
      const workbook = execFileSync("unzip", ["-p", file, "xl/workbook.xml"], { encoding: "utf8" });
      const rels = execFileSync("unzip", ["-p", file, "xl/_rels/workbook.xml.rels"], {
        encoding: "utf8",
      });
      const tabs = [...workbook.matchAll(/<sheet [^>]*r:id="(rId\d+)"/g)].map((m) => m[1]);
      expect(tabs).toEqual(["rId1", "rId2"]);
      expect(rels).toMatch(/Id="rId1"[^>]*Target="worksheets\/sheet1\.xml"/);
      expect(rels).toMatch(/Id="rId2"[^>]*Target="worksheets\/sheet2\.xml"/);

      for (const [i, fy] of [firstFy, firstFy + 1].entries()) {
        if (fy > 2026) continue;
        const cents = await sheetCents(file, `xl/worksheets/sheet${i + 1}.xml`);
        expect(Math.round(cents / 100), `FY${fy}`).toBe(HAND_TOTALS[fy]);
      }
    },
    60_000,
  );
});
