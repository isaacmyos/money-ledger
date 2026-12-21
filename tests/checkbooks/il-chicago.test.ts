// Chicago's checkbook (data/checkbooks/1714000.json): coverage, the shared file checks that
// tests/checkbooks/data.test.ts applies to state files (it reads only two-digit FIPS files), category
// rules on reviewed cases, department resolution, and totals recomputed from the cached raw files.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CHECKBOOK_CATEGORIES,
  INDIVIDUALS_LABEL,
  validateCheckbookFile,
} from "../../schema/checkbook.ts";
import { validateSources } from "../../schema/validate.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { CHI_CATEGORY_RULES } from "../../pipeline/checkbooks/il-chicago/categories.ts";
import { CHI, CHI_ACFR, chiCleanName } from "../../pipeline/checkbooks/il-chicago/config.ts";
import {
  acfrRawPath,
  checkAcfrTotal,
  contractType,
  type ContractInfo,
} from "../../pipeline/checkbooks/il-chicago/fetch.ts";
import { resolveDepartment, voucherDepartment } from "../../pipeline/checkbooks/il-chicago/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { firstOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const chi = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "1714000.json")));
const allSourceIds = new Set(
  readdirSync(join(ROOT, "data", "sources"), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => validateSources(read(join(ROOT, "data", "sources", f)), f).map((s) => s.id)),
);

describe("Chicago", () => {
  it("covers fiscal 2022 to 2025, to the dollar; 2015-2021 are missing with the reason", () => {
    expect(chi.placeId).toBe("1714000");
    expect(chi.fiscalYearStartMonth).toBe(1);
    expect(chi.years.map((y) => y.fiscalYear)).toEqual([2022, 2023, 2024, 2025]);
    expect(chi.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020, 2021,
    ]);
    for (const y of chi.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (January to December ${y.fiscalYear})`,
      );
      // Contract payments before 2025 are yearly rollups: no months, no payment counts.
      const itemized = y.fiscalYear === 2025;
      expect(y.monthly.kind).toBe(itemized ? "value" : "not_reported");
      if (y.monthly.kind === "value") expect(y.monthly.months).toHaveLength(12);
      expect(y.paymentCount === null).toBe(!itemized);
      expect(Array.isArray(y.byCategory) && "rows" in y.payees).toBe(true);
    }
  });

  it("equals the dataset's own total every year, and every sum adds up", () => {
    const total = chi.reconciliation.filter((r) => r.check === "source_total");
    expect(total).toHaveLength(4);
    const sums = chi.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum", "source_total"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * 4 + 1);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = chi.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([2022, 2023]);
    const acfr = chi.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    for (const r of [...census, ...acfr]) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.6);
      expect(r.ratio).toBeLessThan(0.9);
    }
    for (const r of acfr)
      expect(r.theirs).toBe(recordEntry(CHI_ACFR, r.fiscalYear).totalExpendituresThousands * 1000);
    // A year without the comparison says why in the notes.
    const missing = Object.keys(CHI_ACFR)
      .map(Number)
      .filter((fy) => !acfr.some((r) => r.fiscalYear === fy));
    if (missing.length > 0)
      expect(chi.notes.some((n) => n.includes(`ACFR) for ${missing.join(", ")}:`))).toBe(true);
  });

  it("takes the ACFR only from the City's own site", () => {
    for (const r of Object.values(CHI_ACFR)) {
      expect(new URL(r.url).host).toBe("www.chicago.gov");
      expect(new URL(r.page).host).toBe("www.chicago.gov");
    }
    const sources = read(join(ROOT, "data", "sources", "checkbooks", "1714000.json")) as {
      url: string;
    }[];
    for (const s of sources) expect(new URL(s.url).host).not.toBe("app.fac.gov");
  });

  it("points every receipt and check at a published source", () => {
    for (const y of chi.years)
      for (const r of Object.values(y.receipts))
        if (r) expect(allSourceIds, r.sourceId).toContain(r.sourceId);
    for (const r of chi.reconciliation) expect(allSourceIds, r.sourceId).toContain(r.sourceId);
  });

  it("names no one: every listed payee is an organization by its name or the reviewed list", () => {
    for (const y of chi.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.individuals.label).toBe(INDIVIDUALS_LABEL);
      expect(y.payees.rows).toHaveLength(CHI.topPayees);
      for (const r of y.payees.rows) {
        expect(classifyName(r.name).kind, r.name).not.toBe("person");
        for (const n of r.originalNames) expect(classifyName(n).kind, n).not.toBe("person");
      }
    }
  });

  it("logs withheld payees for every year, matching the individuals total", () => {
    expect(chi.redactionLog.years.map((y) => y.fiscalYear)).toEqual([2022, 2023, 2024, 2025]);
    for (const y of chi.years) {
      if (!("rows" in y.payees)) continue;
      const log = must(
        chi.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "chi.redactionLog.years.find(…)",
      );
      const people = log.byReason.filter((r) => r.reason === "person_like_name");
      // Chicago pays refunds and settlements to people by name every year.
      expect(firstOf(people).payees).toBeGreaterThan(5000);
      const withheld = log.byReason
        .filter((r) => r.reason !== "unverified_name_held")
        .reduce((s, r) => s + r.amount, 0);
      expect(Math.abs(withheld - y.payees.individuals.amount)).toBeLessThanOrEqual(
        log.byReason.length,
      );
    }
  });

  it("keeps the categories it maps, with no unmapped dollars", () => {
    for (const y of chi.years) {
      if (!Array.isArray(y.byCategory)) continue;
      expect(y.byCategory.map((c) => c.category)).toEqual([...CHECKBOOK_CATEGORIES]);
      const unmapped = y.byCategory
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, c) => s + Math.abs(c.amount), 0);
      expect(unmapped).toBeLessThanOrEqual(y.total * 0.001);
    }
  });

  const raw = join(ROOT, CHI.rawDir);
  it.runIf(hasRaw(raw))("matches totals recomputed from the cached raw pages", async () => {
    for (const y of chi.years) {
      const dir = join(raw, `fy${y.fiscalYear}`);
      for (const prefix of ["ledger-", "payees-", "total-"]) {
        let cents = 0n;
        for (const f of readdirSync(dir).filter((n) => n.startsWith(prefix)))
          for await (const r of csvFileRecords(join(dir, f))) {
            const [whole, frac = ""] = (r.total_amount ?? "0").split(".");
            const sign = must(whole, "whole").startsWith("-") ? -1n : 1n;
            cents +=
              sign *
              (BigInt(must(whole, "whole").replace("-", "")) * 100n +
                BigInt(frac.padEnd(2, "0").slice(0, 2)));
          }
        expect(Number((cents + 50n) / 100n), `${y.fiscalYear} ${prefix}`).toBe(y.total);
      }
    }
  });

  it.runIf(hasRaw(raw))("has cached files that match the manifest", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "1714000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBeGreaterThan(20);
    for (const e of manifest.entries) {
      expect(e.path.startsWith(`${CHI.rawDir}/`)).toBe(true);
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
    }
  });

  it.runIf(hasRaw(raw) && hasCommand("pdftotext"))(
    "reads each compared audited total from the City's cached ACFR",
    () => {
      for (const r of chi.reconciliation.filter((c) => c.check === "state_ledger_ratio"))
        expect(() =>
          checkAcfrTotal(r.fiscalYear, join(ROOT, acfrRawPath(r.fiscalYear))),
        ).not.toThrow();
    },
  );
});

describe("Chicago departments", () => {
  const contracts = new Map<string, ContractInfo>([
    ["100", { departments: new Map([["DEPARTMENT OF HOUSING", 3]]), types: new Map() }],
    [
      "200",
      {
        departments: new Map([
          ["DEPARTMENT OF HOUSING", 1],
          ["DEPARTMENT OF FINANCE", 1],
        ]),
        types: new Map(),
      },
    ],
  ]);
  const budget = new Map([
    ["27", "Department of Finance"],
    ["84", "Chicago Department of Transportation"],
  ]);
  it.each([
    [{ dept: "CHICAGO FIRE DEPARTMENT", contract: "100", voucherPrefix: "PV84" }, "payment"],
    [{ dept: "", contract: "100", voucherPrefix: "PV84" }, "contract"],
    [{ dept: "", contract: "200", voucherPrefix: "PV84" }, "voucher"],
    [{ dept: "", contract: "DV", voucherPrefix: "PV27" }, "voucher"],
    [{ dept: "", contract: "DV", voucherPrefix: "PVPR" }, "none"],
    [{ dept: "", contract: "DV", voucherPrefix: "PV55" }, "none"],
  ])("resolves %o from the %s", (row, from) => {
    expect(resolveDepartment(row, contracts, budget).from).toBe(from);
  });
  it("reads department numbers only from PV and two digits", () => {
    expect(voucherDepartment("PV27")).toBe("27");
    expect(voucherDepartment("PVCI")).toBe("");
    expect(voucherDepartment("CVIP")).toBe("");
  });
  it("takes a contract's type from its records, not its revision labels", () => {
    const info: ContractInfo = {
      departments: new Map(),
      types: new Map([
        ["Modification", 5],
        ["", 2],
        ["DELEGATE AGENCY", 1],
      ]),
    };
    expect(contractType(info)).toBe("DELEGATE AGENCY");
    expect(contractType(undefined)).toBe("");
  });
  it("strips the vendor location suffix", () => {
    expect(chiCleanName("AMERICAN AIRLINES 01")).toBe("AMERICAN AIRLINES");
    expect(chiCleanName("U.S. BANK01 NATIONAL.ASSOCIATION")).toBe(
      "U.S. BANK01 NATIONAL.ASSOCIATION",
    );
  });
});

describe("Chicago rules", () => {
  checkRules(CHI_CATEGORY_RULES);
  const map = (code: string, agency: string, payee: string, payeeType = "organization") =>
    mapCategory(CHI_CATEGORY_RULES, { code, name: code, agency, program: payee, payeeType })
      .category;

  // Checked by hand against the largest payees of fiscal 2022-2025 (run.ts --rules lists them).
  it.each([
    ["DV", "Department of Finance", "MUNICIPAL EMPLOYEE PENSION FD", "government", "pensions"],
    ["DV", "Department of Finance", "POLICEMENS A & B FUND", "organization", "pensions"],
    ["DV", "Department of Finance", "LABORERS & RETIREMENT BOARD", "government", "pensions"],
    ["DV", "Department of Finance", "AMALGAMATED BANK OF CHICAGO", "organization", "debt_payments"],
    ["DV", "Department of Finance", "U S BANK N A", "organization", "debt_payments"],
    [
      "DV",
      "Department not recorded",
      "NATIONWIDE RETIREMENT SOLUTION",
      "organization",
      "agency_operations",
    ],
    ["DV", "Department not recorded", "CHICAGO PATROLMEN'S FCU", "unknown", "agency_operations"],
    [
      "DV",
      "Department of Finance",
      "COOK COUNTY TREASURER",
      "government",
      "aid_to_local_governments",
    ],
    [
      "DV",
      "Department of Finance",
      "CHICAGO TRANSITY AUTHORITY.",
      "government",
      "aid_to_local_governments",
    ],
    ["DV", "Department of Finance", "LOEVY & LOEVY ATTORNEYS AT LAW", "organization", "other"],
    ["DV", "Department of Finance", "STATE OF ILLINOIS TREASURER'S OFFICE", "government", "other"],
    [
      "DV",
      "Department of Finance",
      "DEPARTMENT OF FINANCE",
      "government",
      "transfers_within_government",
    ],
    [
      "DV",
      "Department of Finance",
      "USI INSURANCE SERVICES LLC.",
      "organization",
      "insurance_and_claims",
    ],
    [
      "DV",
      "Chicago Public Library",
      "INGRAM LIBRARY SERVICES, INC",
      "organization",
      "agency_operations",
    ],
    ["DV", "Department of Finance", "COMMONWEALTH. EDISON CO.", "unknown", "agency_operations"],
    ["DV", "Department of Finance", "A PERSON", "person", "other"],
    [
      "DV",
      "Department of Finance",
      "PUBLIC BUILDING COMMISSION CHICAGO",
      "government",
      "construction",
    ],
    [
      "COMPTROLLER-OTHER",
      "Department of Finance",
      "BLUE CROSS & BLUE SHIELD",
      "unknown",
      "insurance_and_claims",
    ],
    [
      "COMPTROLLER-OTHER",
      "Department of Finance",
      "CAREMARK INC",
      "organization",
      "insurance_and_claims",
    ],
    [
      "COMPTROLLER-OTHER",
      "Department of Planning and Development",
      "BOARD OF EDUCATION OF THE CITY OF CHICAGO",
      "government",
      "aid_to_schools",
    ],
    [
      "COMPTROLLER-OTHER",
      "Department of Planning and Development",
      "CHICAGO PARK DISTRICT",
      "government",
      "aid_to_local_governments",
    ],
    [
      "COMPTROLLER-OTHER",
      "Department of Planning and Development",
      "CASA DURANGO LP",
      "organization",
      "grants_to_organizations",
    ],
    [
      "COMPTROLLER-OTHER",
      "Department of Assets Information and Services",
      "CONSTELLATION NEWENERGY INC",
      "organization",
      "agency_operations",
    ],
    [
      "COMPTROLLER-OTHER",
      "Chicago Department of Aviation",
      "CHICAGO AIRLINES TERMINAL CONSORTIUM",
      "organization",
      "other",
    ],
    [
      "COMPTROLLER-OTHER",
      "Office of Emergency Management and Communications",
      "MOTOROLA SOLUTIONS INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "DELEGATE AGENCY",
      "Department of Family and Support Services",
      "METROPOLITAN FAMILY SERVICES",
      "organization",
      "grants_to_organizations",
    ],
    [
      "CONSTRUCTION-LARGE $3MILLIONORABOVE",
      "Chicago Department of Transportation",
      "F.H. PASCHEN, S.N. NIELSEN & ASSOCIATES, LLC",
      "organization",
      "construction",
    ],
    [
      "PRO SERV-AVIATION",
      "Chicago Department of Aviation",
      "TURNER PASCHEN AVIATION PARTNERS",
      "organization",
      "construction",
    ],
    [
      "PRO SERV-AVIATION",
      "Chicago Department of Aviation",
      "SKIDMORE,OWINGS & MERRILL LLP",
      "organization",
      "contractors_and_it",
    ],
    [
      "PRO SERV CONSULTING $250,000ORABOVE",
      "Department of Finance",
      "SDI PRESENCE LLC",
      "organization",
      "contractors_and_it",
    ],
    [
      "WORK SERVICES / FACILITIES MAINT.",
      "Department of Streets and Sanitation",
      "LAKESHORE RECYCLING SYSTEMS",
      "organization",
      "contractors_and_it",
    ],
    [
      "COMMODITIES",
      "Department of Fleet and Facility Management",
      "COLONIAL OIL INDUSTRIES, INC.",
      "organization",
      "agency_operations",
    ],
    [
      "VEHICLES/HEAVY EQUIPMENT (CAPITAL)",
      "Department of Fleet and Facility Management",
      "ROMEOVILLE FORD",
      "unknown",
      "construction",
    ],
    [
      "ARCH/ENGINEERING",
      "Chicago Department of Transportation",
      "AECOM TECHNICAL SERVICES INC",
      "organization",
      "contractors_and_it",
    ],
    ["CONTRACT NOT LISTED", "Department not recorded", "SOME COMPANY INC", "organization", "other"],
  ])("maps %s (%s, %s, %s) to %s", (code, agency, payee, type, expected) => {
    expect(map(code, agency, payee, type)).toBe(expected);
  });
});
