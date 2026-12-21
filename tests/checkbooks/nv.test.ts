// Nevada's checkbook: coverage, yearly totals summed by hand and checked against Open Budget's own
// statewide summary, category cases checked against the state's object codes, the Census and ACFR
// comparisons, agency names, the vendor-code and generic-name privacy rules, and totals recomputed
// from the cached raw files with this file's own small CSV reader (not the pipeline's).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { NV_CATEGORY_RULES, nvPayeeKind } from "../../pipeline/checkbooks/nv/categories.ts";
import {
  NV_ACFR,
  NV_ACFR_EXPENDITURES,
  NV_BULK_LABELS,
  NV_KNOWN_GOVERNMENTS,
  NV_KNOWN_ORGANIZATIONS,
  NV_NO_VENDOR_LABEL,
  NV_PRIVACY,
  nvCsvPath,
  nvCsvUrl,
  nvSummaryPath,
  nvVendorType,
} from "../../pipeline/checkbooks/nv/config.ts";
import { nvAmountCents, nvCode, nvSummaryTotalCents } from "../../pipeline/checkbooks/nv/fetch.ts";
import { nvAgencyName } from "../../pipeline/checkbooks/nv/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const nv = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "32.json"), "utf8")),
);
const YEARS = Array.from({ length: 19 }, (_, i) => 2006 + i);
const manifest = readJson(
  join(ROOT, "data", "raw-manifests", "checkbooks", "32.json"),
  manifestSchema,
);

/**
 * Yearly totals summed by hand on December 14, 2026 with a separate Python script (csv module,
 * every row's "Amount" read as a float and rounded to cents, then summed), whole dollars. Each
 * equals, to the cent, the "expTotalAmount" total on Open Budget's Statewide Expenditure Summary
 * by Function for the same year.
 */
const HAND_TOTALS: Record<number, number> = {
  2006: 7_884_149_864,
  2007: 8_226_528_167,
  2008: 9_184_969_671,
  2009: 10_250_350_509,
  2010: 9_646_809_864,
  2011: 9_764_362_427,
  2012: 9_658_978_024,
  2013: 9_732_515_023,
  2014: 10_278_011_428,
  2015: 11_631_802_629,
  2016: 12_585_372_522,
  2017: 13_708_043_553,
  2018: 14_437_885_880,
  2019: 15_160_935_674,
  2020: 15_859_144_626,
  2021: 15_859_531_706,
  2022: 22_168_141_274,
  2023: 22_000_386_133,
  2024: 23_980_496_026,
};

/** One row as the files print it, mapped the way fetch.ts maps it. */
const category = (code: string, name: string, program: string, payee = "", vendorCode = "C") =>
  mapCategory(NV_CATEGORY_RULES, {
    code,
    name,
    program,
    payeeType: payee === "" ? "none" : nvPayeeKind(payee, nvVendorType(vendorCode, payee)),
  });

describe("Nevada", () => {
  it("covers FY2006-FY2024 to the dollar, holding FY2025 and FY2026 back", () => {
    expect(nv.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(nv.coverage.lastYear).toBe(2024);
    expect(nv.coverage.latestCompleteYear).toBe(2024);
    // FY2025 and FY2026 are published but held back (lead ruling, December 14, 2026): their
    // totals jump by about $7 billion, mostly in rows coded "ADJ".
    const held =
      /FY2025 .* and FY2026 .* are published but held back.*"ADJ".*audited annual financial report for FY2025/;
    expect(nv.coverage.scope.excludes.join(" ")).toMatch(held);
    expect(nv.notes.join(" ")).toMatch(held);
    expect(nv.coverage.missingYears).toEqual([]);
    // Open Budget's statewide summary is an independent published total: no "none" declaration.
    expect(nv.coverage.sourceTotal).toBeUndefined();
    expect(nv.coverage.scope.includes.join(" ")).toMatch(/by vendor \(payee name\) and account/);
    expect(nv.coverage.scope.includes.join(" ")).toMatch(/not individual payments/);
    expect(nv.coverage.scope.excludes.join(" ")).toMatch(/FY2027 .* year to date/);
    for (const y of nv.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      // Rows are yearly totals per vendor, budget account, category and object code.
      expect(y.paymentCount).toBeNull();
      expect(y.byAgency.length).toBeGreaterThanOrEqual(36);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.receipts.monthly).toBeUndefined();
    }
  });

  it("matches the yearly totals summed by hand and Open Budget's own statewide totals", () => {
    for (const y of nv.years) expect(y.total, `FY${y.fiscalYear}`).toBe(HAND_TOTALS[y.fiscalYear]);
    const st = nv.reconciliation.filter((r) => r.check === "source_total");
    expect(st.map((r) => r.fiscalYear)).toEqual(YEARS);
    for (const r of st) {
      expect(r.status, `FY${r.fiscalYear}`).toBe("pass");
      expect(r.theirs).toBe(HAND_TOTALS[r.fiscalYear]);
      expect(r.sourceId).toBe(`nv-openbudget-summary-fy${r.fiscalYear}`);
    }
  });

  it("maps the state's object codes by what was bought (cases checked by hand)", () => {
    const MEDICAID = "13 NEWLY ELIGIBLE / 3243 NVHA - NEVADA MEDICAID, TITLE XIX";
    const cases: [string, string, string, string, string, string][] = [
      // [object code, object name, "<category> / <budget account>", payee, category, rule]
      ["7419", "CLIENT MEDICAL PROVIDER PMTS-I", MEDICAID, "", "medical_care", "nv-medicaid"],
      [
        "7400",
        "CLIENT SERVICE PROVIDER PMTS",
        "14 MAABD / 3243 HHS-HCF&P - NEVADA MEDICAID, TITLE XIX",
        "",
        "medical_care",
        "nv-medicaid",
      ],
      [
        "7400",
        "CLIENT SERVICE PROVIDER PMTS",
        "11 RESIDENT PLACEMENT (SLA) / 3279 DHS-ADSD - DESERT REGIONAL CENTER",
        "",
        "aid_to_individuals",
        "nv-client-care",
      ],
      [
        "7180",
        "MED/DENT SVCS - NON-CONTRACT",
        "10 STATE EMPLOYEE INSURANCE COST / 1338 PEBP - PUBLIC EMPLOYEES BENEFITS PROGRAM",
        "",
        "insurance_and_claims",
        "nv-pebp-claims",
      ],
      [
        "7180",
        "MED/DENT SVCS - NON-CONTRACT",
        "04 OPERATING / 3706 NDOC - PRISON MEDICAL CARE",
        "",
        "medical_care",
        "nv-client-medical",
      ],
      [
        "9186",
        "DISB OF ACTIVE EMPLOYEE INS",
        "10 ACTIVE EMP GROUP INSURANCE / 1390 PEBP - ACTIVE EMPLOYEES GROUP INSURANCE",
        "",
        "transfers_within_government",
        "nv-employee-insurance-transfers",
      ],
      [
        "5500",
        "GROUP INSURANCE",
        "01 PERSONNEL SERVICES / 1000 OFFICE OF THE GOVERNOR",
        "",
        "insurance_and_claims",
        "nv-insurance",
      ],
      [
        "5100",
        "SALARIES",
        "01 PERSONNEL SERVICES / 1000 OFFICE OF THE GOVERNOR",
        "",
        "agency_operations",
        "nv-personnel",
      ],
      [
        "8603",
        "CLARK CO SCHOOL DISTRICT",
        "11 LOCAL SPECIAL EDUCATION FUNDING / 2610 NDE - STATE EDUCATION FUND",
        "CLARK COUNTY SCHOOL DISTRICT",
        "aid_to_schools",
        "nv-schools",
      ],
      [
        "8677",
        "CHARTER-SOMERSET ACADEMY",
        "10 ADJUSTED BASE PUPIL FUNDING / 2610 NDE - STATE EDUCATION FUND",
        "SOMERSET ACADEMY OF LAS VEGAS",
        "aid_to_schools",
        "nv-schools",
      ],
      [
        "9807",
        "PRINCIPAL REDEEMED",
        "04 OPERATING / 1093 TREASURER - COLL SAV PROGRAM ACCT-NON-EX",
        "",
        "other",
        "nv-college-savings-trust",
      ],
      [
        "9807",
        "PRINCIPAL REDEEMED",
        "04 OPERATING / 1074 TREASURER - BOND INTEREST & REDEMPTION",
        "",
        "debt_payments",
        "nv-debt-service",
      ],
      [
        "7832",
        "BOND PRINCIPAL REDEMPTION",
        "10 CAPITAL IMPROVEMENT BONDS / 1074 TREASURER - BOND INTEREST & REDEMPTION",
        "US BANK NATIONAL ASSOCIATION",
        "debt_payments",
        "nv-debt-service",
      ],
      [
        "7360",
        "UNIVERSITY OPERATIONS",
        "10 NSHE OPERATIONS / 2987 NSHE - UNIVERSITY OF NEVADA, LAS VEGAS",
        "",
        "higher_education",
        "nv-higher-education",
      ],
      [
        "813P",
        "STATE CONTRACT PAYMENTS",
        "06 LAND & BUILDING IMPROVEMENTS / 4660 NDOT - TRANSPORTATION ADMINISTRATION",
        "GRANITE CONSTRUCTION CO",
        "construction",
        "nv-highway-capital",
      ],
      [
        "8191",
        "CIP CONSTRUCTION CONTRACTS-A",
        "25-C11 REC YRD ENCLO REPL HDSP / 1563 SPWD - CAPITAL IMPROVEMENT PROJECTS",
        "PENTA BUILDING GROUP LLC",
        "construction",
        "nv-construction",
      ],
      [
        "9037",
        "TRANS DHR-HEALTH CARE FIN & POLICY",
        "10 TRANSFER TO MEDICAID / 3145 DHHS - DIRECTOR'S OFFICE",
        "",
        "transfers_within_government",
        "nv-transfers",
      ],
      [
        "7060",
        "CONTRACTS",
        "04 OPERATING / 1340 ADMIN - BUDGET AND PLANNING",
        "DELOITTE CONSULTING LLP",
        "contractors_and_it",
        "nv-contractors",
      ],
      [
        "8503",
        "EXPENDITURES CLARK CO",
        "12 CLARK COUNTY ONGOING / 4663 NDOT - BOND CONSTRUCTION",
        "CLARK, COUNTY OF",
        "aid_to_local_governments",
        "nv-local-governments",
      ],
      [
        "8780",
        "AID TO NON-PROFIT ORGS",
        "09 GRANTS / 3266 DHS-ADSD - HOME AND COMMUNITY BASED SERVICES",
        "THREE SQUARE",
        "grants_to_organizations",
        "nv-grants-to-organizations",
      ],
      [
        "8795",
        "GRANTS",
        "11 OPIOID ALLOCATION / 3195 DHHS - GRANTS MANAGEMENT UNIT",
        "WASHOE, COUNTY OF",
        "aid_to_local_governments",
        "nv-grants-local-governments",
      ],
      [
        "8795",
        "GRANTS",
        "10 ARPA - PUBLIC HEALTH / 1327 GOVERNOR'S FINANCE OFFICE",
        "BOARD OF REGENTS-UNR",
        "higher_education",
        "nv-grants-colleges",
      ],
      [
        "8795",
        "GRANTS",
        "10 ARPA - PROJECTS / 1327 GOVERNOR'S FINANCE OFFICE",
        "SHAQUILLE ONEAL FOUNDATION",
        "grants_to_organizations",
        "nv-grants-other",
      ],
      [
        "8701",
        "AID TO INDIVIDUALS-A",
        "09 CASH ASSISTANCE / 3230 HHS-WELFARE - TANF",
        "",
        "aid_to_individuals",
        "nv-aid-to-individuals",
      ],
      [
        "787X",
        "LIQUID ASPHALT",
        "04 OPERATING / 4660 NDOT - TRANSPORTATION ADMINISTRATION",
        "IDAHO ASPHALT SUPPLY INC",
        "agency_operations",
        "nv-road-materials-and-supplies",
      ],
      [
        "8371",
        "COMPUTER HARDWARE <$5,000 - A",
        "26 INFORMATION SERVICES / 3228 HHS-WELFARE - ADMINISTRATION",
        "CDW GOVERNMENT INC",
        "agency_operations",
        "nv-equipment-small",
      ],
      [
        "8280",
        "HEAVY DUTY TRUCKS - NEW",
        "05 EQUIPMENT / 4660 NDOT - TRANSPORTATION ADMINISTRATION",
        "LOS ANGELES TRUCK CENTERS LLC",
        "construction",
        "nv-capital-equipment",
      ],
      [
        "7132",
        "ELECTRIC UTILITIES",
        "04 OPERATING / 3706 NDOC - HIGH DESERT STATE PRISON",
        "NEVADA POWER COMPANY",
        "agency_operations",
        "nv-operating",
      ],
      [
        "7449",
        "PREPAID TUITION PAYMENTS",
        "13 TUITION PAYMENTS / 1083 TREASURER - HIGHER ED TUITION TRUST - NO",
        "BOARD OF REGENTS-UNLV",
        "other",
        "nv-prepaid-tuition-trust",
      ],
    ];
    for (const [code, name, program, payee, cat, rule] of cases)
      expect(category(code, name, program, payee), `${code} ${program}`).toEqual({
        category: cat,
        rule,
      });
    // A grant paid to one of the state's employees goes to individuals.
    expect(
      category("8795", "GRANTS", "09 GRANTS / 1003 GOVERNOR", "SMITH, JOHN Q", "A1B2"),
    ).toEqual({ category: "aid_to_individuals", rule: "nv-grants-individuals" });
    // Unmapped codes stay far below 0.1% of every year (veterans home trust codes, a few dollars).
    for (const y of nv.years)
      if (Array.isArray(y.byCategory)) {
        const unmapped = y.byCategory
          .flatMap((c) => c.stateCategories)
          .filter((s) => s.rule === "unmapped")
          .reduce((s, c) => s + Math.abs(c.amount), 0);
        expect(unmapped, `FY${y.fiscalYear}`).toBeLessThan(y.total * 0.0001);
      }
  });

  it("explains every comparison with Census and the ACFR", () => {
    const of = (check: string) => nv.reconciliation.filter((r) => r.check === check);
    const census = of("census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2012 && y <= 2024));
    for (const r of census) {
      expect(r.status, `FY${r.fiscalYear}`).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(nv.coverage.censusRatioBand.min);
      expect(r.ratio).toBeLessThanOrEqual(nv.coverage.censusRatioBand.max);
    }
    expect(
      must(
        census.find((r) => r.fiscalYear === 2022),
        "census.find(…)",
      ).note,
    ).toMatch(/Census series, not the/);
    const acfr = of("state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2015 && y <= 2024));
    for (const r of acfr) {
      expect(r.status, `FY${r.fiscalYear}`).toBe("explained");
      expect(r.theirs).toBe(recordEntry(NV_ACFR_EXPENDITURES, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(1.1);
      expect(r.ratio).toBeLessThan(1.35);
    }
    expect(nv.reconciliation.some((r) => r.status === "fail")).toBe(false);
  });

  it("names agencies for their department, combining the state's spellings", () => {
    expect(nvAgencyName("DEPARTMENT OF HEALTH AND HUMAN SERVICES")).toBe(
      "Department of Health and Human Services",
    );
    expect(nvAgencyName("UCCSN")).toBe("Nevada System of Higher Education");
    expect(nvAgencyName("NEVADA SYSTEM OF HIGHER EDUCATION (NSHE)")).toBe(
      "Nevada System of Higher Education",
    );
    expect(nvAgencyName("PUBLIC EMPLOYEES BENEFITS")).toBe("Public Employees' Benefits Program");
    expect(nvAgencyName("DEPARTMENT OF EMPLOYMENT, TRAINING & REHAB")).toBe(
      "Department of Employment, Training and Rehabilitation",
    );
    const names = new Set(nv.years.flatMap((y) => y.byAgency.map((a) => a.name)));
    expect(names.has("Uccsn")).toBe(false);
    const fy2024 = must(
      nv.years.find((y) => y.fiscalYear === 2024),
      "nv.years.find(…)",
    );
    expect(firstOf(fy2024.byAgency).name).toBe("Department of Health and Human Services");
  });

  it("reads amounts, codes and the statewide summary total", () => {
    expect(nvAmountCents("5878.53")).toBe(587853);
    expect(nvAmountCents("-6419.0")).toBe(-641900);
    expect(nvAmountCents("1.768323801E7")).toBe(1768323801);
    expect(nvAmountCents("2.4131670152E8")).toBe(24131670152);
    expect(nvAmountCents("-4.5E-14")).toBe(0);
    expect(nvAmountCents("1.0E9")).toBe(100000000000);
    expect(nvCode("=5100")).toBe("5100");
    expect(nvCode("=813P")).toBe("813P");
    const html =
      '{"code":"035","expTotalAmount":1.308900634196E10,"totals":{"code":"","expTotalAmount":3.145171166383E10,"x":0}},{"code":"020","totals":{"expTotalAmount":3.145171166383E10}}';
    expect(nvSummaryTotalCents(html)).toBe(3145171166383);
    expect(() =>
      nvSummaryTotalCents('"totals":{"expTotalAmount":1.0E2},"totals":{"expTotalAmount":2.0E2}'),
    ).toThrow(/disagree/);
  });

  it("withholds employees and people, and pools lines with no vendor named", () => {
    // Vendor codes starting with "A" are the state's employees, unless the name is a public body.
    expect(nvVendorType("A935E9DC24", "AMBER STIDHAM")).toBe("employee");
    expect(nvVendorType("A030E8D9250A", "MISCELLANEOUS CUST AGRICULTURE")).toBe("employee");
    expect(nvVendorType("A135EFD827", "STATE OF NEVADA SUPREME COURT")).toBe("A-public");
    expect(nvVendorType("C532E1DB2307513DB7", "BART RICHARD WOODWARD CORP")).toBe("C");
    expect(nvVendorType("ADJ", "CLARK COUNTY SCHOOL DISTRICT")).toBe("ADJ");
    expect(classifyPayee("MISCELLANEOUS CUST AGRICULTURE", ["employee"], NV_PRIVACY)).toMatchObject(
      { bucket: "individual", reason: "state_flag_individual" },
    );
    expect(classifyPayee("STATE EMPLOYEE", [], NV_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "state_redacted",
    });
    for (const label of NV_BULK_LABELS)
      expect(classifyPayee(label, [""], NV_PRIVACY).bucket, label).toBe("not_itemized");
    // The reviewed names never read as a person's.
    for (const k of [...NV_KNOWN_ORGANIZATIONS, ...NV_KNOWN_GOVERNMENTS])
      expect(classifyName(k).kind, k).not.toBe("person");
    for (const y of nv.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toContain(NV_NO_VENDOR_LABEL);
      // Most of each year's dollars carry no vendor name: payroll, Medicaid claims, transfers.
      expect(y.payees.notItemized.amount / y.total, `FY${y.fiscalYear}`).toBeGreaterThan(0.4);
      const names = y.payees.rows.flatMap((r) => r.originalNames);
      for (const label of NV_BULK_LABELS) expect(names).not.toContain(label);
      expect(names).not.toContain("STATE EMPLOYEE");
    }
    for (const log of nv.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(3000);
      if (log.fiscalYear <= 2008)
        expect(log.byReason.find((r) => r.reason === "state_redacted")?.payees).toBe(1);
      else
        expect(
          log.byReason.find((r) => r.reason === "state_flag_individual")?.payees ?? 0,
          `FY${log.fiscalYear}`,
        ).toBeGreaterThan(3000);
    }
  });

  const pdf = join(ROOT, NV_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's total expenditures from the cached PDF",
    () => {
      const text = execFileSync(
        "pdftotext",
        ["-layout", "-f", String(NV_ACFR.pdfPage), "-l", String(NV_ACFR.pdfPage), pdf, "-"],
        { encoding: "utf8" },
      );
      expect(text).toMatch(/Table 4 - Changes in Fund Balances of Governmental Funds/);
      expect(text).toMatch(/2015\s+2016\s+2017\s+2018\s+2019\s+2020\s+2021\s+2022\s+2023\s+2024/);
      const row = /^Total expenditures\s+\$?(.*)$/m.exec(text);
      expect(row).not.toBeNull();
      const values = capture(must(row, "row"), 1)
        .split(/\s+\$?\s*/)
        .filter((v) => v !== "" && v !== "$")
        .map((v) => Number(v.replace(/,/g, "")));
      expect(values).toEqual(Object.values(NV_ACFR_EXPENDITURES));
    },
  );

  /** Fields of one CSV line (quotes doubled inside quoted fields): this test's own reader. */
  const fields = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = must(line[i], "character i of line");
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out;
  };

  it.for(YEARS)(
    "FY%i: matches totals recomputed from the cached raw files, whose hashes match the manifest",
    { timeout: 60_000 },
    async (fy, { skip }) => {
      const rel = nvCsvPath(fy);
      if (!hasRaw(join(ROOT, rel))) skip();
      const y = must(
        nv.years.find((x) => x.fiscalYear === fy),
        "nv.years.find(…)",
      );
      const entry = must(
        manifest.entries.find((e) => e.path === rel),
        "manifest.entries.find(…)",
      );
      expect(entry.url).toBe(nvCsvUrl(fy));
      expect((await hashFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);
      const summary = must(
        manifest.entries.find((e) => e.path === nvSummaryPath(fy)),
        "manifest.entries.find(…)",
      );
      const summaryHtml = readFileSync(join(ROOT, summary.path));
      expect(createHash("sha256").update(summaryHtml).digest("hex")).toBe(summary.sha256);

      let total = 0;
      const byAgency = new Map<string, number>();
      let header = false;
      let lineNo = 0;
      let rest = "";
      const take = (raw: string) => {
        const line = raw.replace(/\r$/, "");
        lineNo += 1;
        if (lineNo === 3) expect(line).toBe(`Fiscal Year: ${fy}`);
        if (!header) {
          header = line.startsWith("Function Description,");
          return;
        }
        if (line === "") return;
        const f = fields(line);
        expect(f.length, line).toBe(12);
        // Amounts are plain decimals or Java scientific notation; both read as numbers here.
        const c = Math.round(Number(f[11]) * 100);
        expect(Number.isFinite(c), line).toBe(true);
        total += c;
        const name = nvAgencyName(itemAt(f, 1).trim());
        byAgency.set(name, (byAgency.get(name) ?? 0) + c);
      };
      for await (const chunk of createReadStream(join(ROOT, rel), { encoding: "utf8" })) {
        const lines = (rest + (chunk as string)).split("\n");
        rest = must(lines.pop(), "lines.pop(…)");
        lines.forEach(take);
      }
      take(rest);

      expect(Math.round(total / 100)).toBe(y.total);
      expect(Math.round(total / 100)).toBe(HAND_TOTALS[fy]);
      for (const a of y.byAgency)
        expect(Math.abs((byAgency.get(a.name) ?? 0) / 100 - a.amount), a.name).toBeLessThanOrEqual(
          1,
        );
      expect(byAgency.size).toBe(y.byAgency.length);
    },
  );
});
