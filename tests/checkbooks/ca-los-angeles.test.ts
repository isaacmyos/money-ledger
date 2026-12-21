// Los Angeles's checkbook (data/checkbooks/0644000.json): coverage, the portal's own totals, the
// Census and ACFR bands, name cleaning and withheld names, category rules on reviewed cases, and
// totals recomputed from the cached query results with a reader of this test's own. The shared file
// checks (schema, sources, names, redaction log, sums, Census band, unmapped share) are in
// data.test.ts.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { LA_CATEGORY_RULES } from "../../pipeline/checkbooks/ca-los-angeles/categories.ts";
import {
  LA,
  LA_ACFR,
  PRIVACY_LABEL,
  laCleanName,
} from "../../pipeline/checkbooks/ca-los-angeles/config.ts";
import { laQueries } from "../../pipeline/checkbooks/ca-los-angeles/fetch.ts";
import {
  NO_CLASS,
  agencyName,
  lineClass,
  payeeKind,
  periodMonth,
} from "../../pipeline/checkbooks/ca-los-angeles/run.ts";
import { hasRaw } from "../support/raw.ts";
import { must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const la = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0644000.json")));
const YEARS = Array.from({ length: 9 }, (_, i) => 2018 + i);

describe("Los Angeles", () => {
  it("covers FY2018 to FY2026, July to June, exact to the published cents", () => {
    expect(la.placeId).toBe("0644000");
    expect(la.state).toBe("CA");
    expect(la.fiscalYearStartMonth).toBe(7);
    expect(la.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(la.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2015, 2016, 2017]);
    expect(la.coverage.latestCompleteYear).toBe(2026);
    for (const y of la.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      // No section is not_reported: categories, payees and months every year.
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const expected = Array.from({ length: 12 }, (_, i) => periodMonth(y.fiscalYear, i + 1));
      expect(y.monthly.months.map((m) => m.month)).toEqual(expected);
    }
  });

  it("equals the portal's own total every year, and every sum adds up", () => {
    const totals = la.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = la.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // The portal's totals by fiscal_year, from a separate query on December 14, 2026 (every line,
    // paid and cancelled), rounded to the dollar.
    const portal: Record<number, number> = {
      2018: 10_723_097_442,
      2021: 11_134_173_304,
      2022: 9_933_770_635,
      2025: 13_223_890_843,
      2026: 14_214_487_556,
    };
    for (const [fy, total] of Object.entries(portal))
      expect(
        must(
          la.years.find((y) => y.fiscalYear === Number(fy)),
          "la.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
    expect(
      must(
        la.years.find((y) => y.fiscalYear === 2025),
        "la.years.find(…)",
      ).paymentCount,
    ).toBe(749_295);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = la.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    expect([la.coverage.censusRatioBand.min, la.coverage.censusRatioBand.max]).toEqual([0.6, 1.1]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.6);
      expect(r.ratio).toBeLessThan(1.1);
    }
    // FY2018 and FY2019 sit above the later years, before Census spending grew.
    for (const fy of [2018, 2019])
      expect(
        must(
          census.find((r) => r.fiscalYear === fy),
          "census.find(…)",
        ).note,
      ).toMatch(/full year of Airports/);
    const acfr = la.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2025));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(LA_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.9);
      expect(r.ratio).toBeLessThan(1.4);
    }
  });

  it("names departments and counts withheld names with payments to individuals", () => {
    expect(agencyName("")).toBe("Department not recorded");
    expect(agencyName("NON_DEPARTMENTAL")).toBe("Non-Departmental");
    expect(agencyName("PUBLIC WORKS - STREET SERVICES")).toBe("Public Works - Street Services");
    expect(agencyName("PENSION")).toBe("Fire and Police Pensions");
    for (const y of la.years) {
      expect(y.byAgency.some((a) => a.name === "Water and Power")).toBe(true);
      const log = must(
        la.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "la.redactionLog.years.find(…)",
      );
      const withheld = must(
        log.byReason.find((r) => r.reason === "state_redacted"),
        "log.byReason.find(…)",
      );
      expect(withheld.amount).toBeGreaterThan(38_000_000);
      expect(
        must(
          log.byReason.find((r) => r.reason === "person_like_name"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(1_500);
      if ("rows" in y.payees)
        for (const r of y.payees.rows)
          expect([r.name, ...r.originalNames].some((n) => /PRIVACY/i.test(n))).toBe(false);
    }
  });

  it("queries one fiscal year at a time and reads fiscal months from July", () => {
    const q = laQueries(2025);
    expect(q.ledger.where).toBe("fiscal_year = 2025");
    expect(q.total.group).toEqual(["data_source", "payment_status"]);
    expect(periodMonth(2025, 1)).toBe("2024-07");
    expect(periodMonth(2025, 12)).toBe("2025-06");
    expect(LA.crawlDelayMs).toBeGreaterThanOrEqual(1000);
  });
});

describe("Los Angeles payee names", () => {
  it("reads the City's privacy label as one withheld name and strips LADWP's additions", () => {
    expect(laCleanName("PRIVACY-LOS ANGELES HOUSING")).toBe(PRIVACY_LABEL);
    expect(laCleanName("PRIVACY-HARBOR")).toBe(PRIVACY_LABEL);
    expect(laCleanName("FUTURE OF PRIVACY FORUM")).toBe("FUTURE OF PRIVACY FORUM");
    expect(laCleanName("METRO WTR DIST OF SO CALIF C/O OFFICE OF THE TREASURER")).toBe(
      "METRO WTR DIST OF SO CALIF",
    );
    expect(laCleanName("HENKELS & MC COY WEST, LLC (47653-2)")).toBe("HENKELS & MC COY WEST, LLC");
    expect(laCleanName("IPA REV. FUND (3880480) C/O OFFICE OF THE TREASURER")).toBe(
      "IPA REV. FUND",
    );
  });

  it("tells people, governments and organizations apart for the category rules", () => {
    expect(payeeKind("PRIVACY-POLICE")).toBe("person");
    expect(payeeKind("LOS ANGELES HOMELESS SERVICES AUTHORITY")).toBe("government");
    expect(payeeKind("COUNTY OF LOS ANGELES")).toBe("government");
    expect(payeeKind("LACMTA")).toBe("government");
    expect(payeeKind("LEGAL AID FOUNDATION OF LOS ANGELES")).toBe("organization");
    expect(payeeKind("MV TRANSPORTATION INC")).toBe("organization");
  });
});

describe("Los Angeles category rules", () => {
  const map = (
    code: string,
    name: string,
    program: string,
    payeeType = "organization",
    agency = "",
  ) => mapCategory(LA_CATEGORY_RULES, { code, name, program, payeeType, agency });

  it("are well formed", () => {
    expect(() => checkRules(LA_CATEGORY_RULES)).not.toThrow();
  });

  // Each case checked by hand against the class's or account's largest payees.
  it.each([
    // Pension departments' transfers to The Northern Trust Company.
    [
      "FMS",
      "SHORT-TERM INVESTMENTS",
      "SHORT-TERM INVESTMENTS FUND",
      "organization",
      "transfers_within_government",
      "la-pension-custodian",
    ],
    // Federal tax withheld from pay, paid to Bank of America NTSA.
    [
      "FMS",
      "ACCRUED WAGES& RELATED LIA PAY",
      "FEDERAL TAXES PAYABLE",
      "organization",
      "agency_operations",
      "la-payroll-withholdings",
    ],
    // Kaiser Permanente, Blue Cross, Delta Dental: employee health plans.
    [
      "FMS",
      "SUPPLIES & OTHER SERVICES",
      "PAYMENTS - PROVIDERS",
      "organization",
      "insurance_and_claims",
      "la-health-plan-providers",
    ],
    [
      "LADWP",
      "HEALTH CARE PLAN",
      "W & P ACTIVE EMPLOYEE HEALTHCARE BENEFITS FUND",
      "organization",
      "insurance_and_claims",
      "la-insurance",
    ],
    // Settlements paid to claimants' lawyers.
    [
      "FMS",
      "SUPPLIES & OTHER SERVICES",
      "POLICE LIABILITY PAYOUTS",
      "organization",
      "other",
      "la-settlement-accounts",
    ],
    // Harbor bond payments to U.S. Bank as trustee.
    [
      "HARBOR-ERP",
      "2019A PRINCIPAL FUND",
      "2019A PRINCIPAL FUND",
      "organization",
      "debt_payments",
      "la-debt",
    ],
    [
      "LADWP",
      "BOND REDEMPTION AND INTEREST",
      "WATER REVENUE FUND",
      "organization",
      "debt_payments",
      "la-debt",
    ],
    [
      "FMS",
      "DEBT SERVICES",
      "REPAYMENT OF STATE REVOLVING FUND LOAN",
      "government",
      "debt_payments",
      "la-debt",
    ],
    // Sixth Street Viaduct, sewer and park construction.
    [
      "FMS",
      "IMPROVEMENTS OTHER THAN BUILDINGS",
      "CONSTRUCTION OF NEW 6TH ST VIADUCT-PACKAGE 5",
      "organization",
      "construction",
      "la-fms-construction",
    ],
    [
      "LADWP",
      "CONSTRUCTION SERVICES",
      "POWER REVENUE FUND",
      "organization",
      "construction",
      "la-construction",
    ],
    [
      "HARBOR-ERP",
      "54510 CAPITAL CONSTR SVC",
      "54510 CAPITAL CONSTR SVC",
      "organization",
      "construction",
      "la-construction",
    ],
    // LAHSA (a joint powers authority), Metro and the County.
    [
      "FMS",
      "CONTRIBUTIONS TO OTHER AGENCIES",
      "LAHSA INSIDE SAFE",
      "government",
      "aid_to_local_governments",
      "la-contributions-government",
    ],
    // Emergency rental assistance paid for tenants.
    [
      "FMS",
      "CONTRIBUTIONS TO OTHER AGENCIES",
      "RENTAL ASSISTANCE ERAP FED",
      "organization",
      "aid_to_individuals",
      "la-contributions-rent-aid",
    ],
    // DASH operators (MV Transportation).
    [
      "FMS",
      "CONTRIBUTIONS TO OTHER AGENCIES",
      "TRANSIT OPERATIONS",
      "organization",
      "contractors_and_it",
      "la-contributions-transit-operators",
    ],
    // Affordable housing developers and the tourism board.
    [
      "FMS",
      "CONTRIBUTIONS TO OTHER AGENCIES",
      "AFFORDABLE HOUSING MANAGED PIPELINE",
      "organization",
      "grants_to_organizations",
      "la-contributions-organization",
    ],
    [
      "FMS",
      "SUPPLIES & OTHER SERVICES",
      "CONTRACTUAL SERVICES",
      "organization",
      "contractors_and_it",
      "la-fms-contracted",
    ],
    [
      "FMS",
      "SUPPLIES & OTHER SERVICES",
      "HOMELESSNESS PREVENTION PROGRAMS",
      "organization",
      "grants_to_organizations",
      "la-fms-social-grants",
    ],
    [
      "FMS",
      "SUPPLIES & OTHER SERVICES",
      "PETROLEUM PRODUCTS",
      "organization",
      "agency_operations",
      "la-fms-operations",
    ],
    // Tourism marketing district assessments passed on.
    [
      "FMS",
      "SUPPLIES & OTHER SERVICES",
      "BID  GENERAL",
      "organization",
      "other",
      "la-bid-assessments",
    ],
    // School fees collected for the Los Angeles Unified School District.
    [
      "FMS",
      "DEPOSITS PAYABLE",
      "SCHOOLDISTRICT FEE-RESIDENTIAL",
      "government",
      "other",
      "la-passed-on",
    ],
    ["FMS", "BUSINESS TAX", "BUSINESS TAX", "person", "other", "la-revenue-refunds"],
    // SCPPA, the Metropolitan Water District, Southern California Gas.
    [
      "LADWP",
      "PURCHASED WATER/POWER",
      "POWER REVENUE FUND",
      "government",
      "agency_operations",
      "ladwp-power-water-purchases",
    ],
    [
      "LADWP",
      "FUEL FOR GENERATION",
      "POWER REVENUE FUND",
      "organization",
      "agency_operations",
      "ladwp-power-water-purchases",
    ],
    [
      "LADWP",
      "PROFESSIONAL SERVICES",
      "POWER REVENUE FUND",
      "organization",
      "contractors_and_it",
      "ladwp-contracted",
    ],
    [
      "LADWP",
      "OTHER DIRECTS AND REBATES",
      "POWER REVENUE FUND",
      "organization",
      "other",
      "ladwp-other-directs",
    ],
    [
      "LADWP",
      "MATERIALS AND SUPPLIES",
      "WATER REVENUE FUND",
      "organization",
      "agency_operations",
      "ladwp-operations",
    ],
    [
      "HARBOR-ERP",
      "Clean Truck Prg Subs",
      "Clean Truck Prg Subs",
      "organization",
      "grants_to_organizations",
      "harbor-subsidies",
    ],
    [
      "HARBOR-ERP",
      "Information Systems Consulting Services",
      "Information Systems Consulting Services",
      "organization",
      "contractors_and_it",
      "harbor-contracted",
    ],
    [
      "HARBOR-ERP",
      "55010 PARTS & MATERIALS",
      "55010 PARTS & MATERIALS",
      "organization",
      "agency_operations",
      "harbor-operations",
    ],
    [
      "LAWA-SAP",
      "SUPPLIES AND OTHER SERVICES",
      "SUPPLIES AND OTHER SERVICES",
      "organization",
      "other",
      "lawa-one-class",
    ],
  ])("%s %s / %s (%s) → %s", (code, name, program, payeeType, category, rule) => {
    expect(map(code, name, program, payeeType)).toEqual({ category, rule });
  });

  it("reads Harbor's account where the new system leaves the class blank", () => {
    expect(lineClass("HARBOR-ERP", "", "2019A Principal Fund")).toBe("2019A Principal Fund");
    expect(lineClass("FMS", "CAPITAL OUTLAYS", "FLEET REPLACEMENT")).toBe("CAPITAL OUTLAYS");
    expect(lineClass("", "", "")).toBe(NO_CLASS);
  });

  it("keep unmapped classes to a few dollars, and the categories' largest rules are the reviewed ones", () => {
    for (const y of la.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const unmapped = y.byCategory
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, r) => s + Math.abs(r.amount), 0);
      expect(unmapped, `FY${y.fiscalYear}`).toBeLessThanOrEqual(1);
      const transfers = must(
        y.byCategory.find((c) => c.category === "transfers_within_government"),
        "y.byCategory.find(…)",
      );
      expect(transfers.amount).toBeGreaterThan(1_300_000_000);
    }
  });
});

/** A Socrata CSV line: every field quoted, quotes doubled inside. */
function fields(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '"') {
      let value = "";
      i++;
      for (;;) {
        const q = line.indexOf('"', i);
        if (q < 0) throw new Error(`unterminated field: ${line}`);
        value += line.slice(i, q);
        if (line[q + 1] === '"') {
          value += '"';
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
      out.push(value);
    } else {
      const c = line.indexOf(",", i);
      out.push(line.slice(i, c < 0 ? line.length : c));
      i = c < 0 ? line.length : c;
    }
    if (line[i] === ",") {
      i++;
      if (i === line.length) out.push("");
    }
  }
  return out;
}

/** Thousandths of a dollar of a decimal string, by string arithmetic. */
function mills(text: string): bigint {
  if (text === "") return 0n;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = (negative ? text.slice(1) : text).split(".");
  const value = BigInt(must(whole, "whole")) * 1000n + BigInt((frac + "000").slice(0, 3));
  return negative ? -value : value;
}

const dollars = (m: bigint) => Number((m >= 0n ? m + 500n : m - 500n) / 1000n);

const RAW = join(ROOT, LA.rawDir);

describe.runIf(hasRaw(RAW))("Los Angeles raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "0644000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBe(4 * YEARS.length + 1);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("add up to each year's total and line count, read with this test's own reader", async () => {
    for (const fy of YEARS) {
      const sums: Record<string, { mills: bigint; records: number }> = {};
      for (const name of ["ledger", "payees", "monthly", "total"]) {
        const path = join(RAW, `fy${fy}`, `${name}-p0.csv`);
        let header: string[] | null = null;
        const s = { mills: 0n, records: 0 };
        for await (const line of createInterface({ input: createReadStream(path) })) {
          if (line === "") continue;
          const f = fields(line);
          if (!header) {
            header = f;
            continue;
          }
          s.mills += mills(f[header.indexOf("total_amount")] ?? "");
          s.records += Number(f[header.indexOf("records")]);
        }
        sums[name] = s;
      }
      const y = must(
        la.years.find((x) => x.fiscalYear === fy),
        "la.years.find(…)",
      );
      for (const name of ["ledger", "payees", "monthly", "total"]) {
        expect(
          Math.abs(dollars(recordEntry(sums, name).mills) - y.total),
          `FY${fy} ${name}`,
        ).toBeLessThanOrEqual(1);
        expect(recordEntry(sums, name).records, `FY${fy} ${name} records`).toBe(y.paymentCount);
      }
    }
  }, 60_000);
});
