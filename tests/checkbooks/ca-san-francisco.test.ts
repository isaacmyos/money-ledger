// San Francisco's checkbook (data/checkbooks/0667000.json): coverage, the portal's own totals and
// totals summed by hand, the Census and ACFR bands, department names, category rules on reviewed
// cases, and totals recomputed from the cached query results with a reader of this test's own. The
// shared file checks (schema, sources, names, redaction log, sums, Census band, unmapped share) are
// in data.test.ts.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { SF_CATEGORY_RULES } from "../../pipeline/checkbooks/ca-san-francisco/categories.ts";
import {
  NO_DEPARTMENT,
  SF,
  SF_ACFR,
  payeeTypeOf,
  sfAgencyName,
} from "../../pipeline/checkbooks/ca-san-francisco/config.ts";
import {
  parseUnits,
  sfQueries,
  unitsToCents,
} from "../../pipeline/checkbooks/ca-san-francisco/fetch.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const sf = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0667000.json")));
const YEARS = Array.from({ length: 9 }, (_, i) => 2018 + i);

describe("San Francisco", () => {
  it("covers FY2018 to FY2026, July to June, exact to the published cents", () => {
    expect(sf.placeId).toBe("0667000");
    expect(sf.state).toBe("CA");
    expect(sf.fiscalYearStartMonth).toBe(7);
    expect(sf.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(sf.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2015, 2016, 2017]);
    for (const m of sf.coverage.missingYears) expect(m.reason).toMatch(/former accounting system/);
    expect(sf.coverage.latestCompleteYear).toBe(2026);
    for (const y of sf.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      // No payment dates are published: months are not reported, every year.
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.receipts.monthly).toBeUndefined();
    }
  });

  it("equals the portal's own total every year, and totals summed by hand", () => {
    const totals = sf.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = sf.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(3 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // Summed by hand on December 14, 2026 with a separate query (vouchers_paid by fiscal_year and
    // related_govt_units, the two groups added): FY2018 5,548,618,419.778 + 3,635,694,748.92;
    // FY2021 8,776,968,389.6824 + 4,568,563,922.17; FY2025 11,303,042,641.9829 + 5,455,815,669.70;
    // FY2026 11,114,481,384.4287 + 5,736,624,113.55.
    const byHand: Record<number, number> = {
      2018: 9_184_313_169,
      2021: 13_345_532_312,
      2025: 16_758_858_312,
      2026: 16_851_105_498,
    };
    for (const [fy, total] of Object.entries(byHand))
      expect(
        must(
          sf.years.find((y) => y.fiscalYear === Number(fy)),
          "sf.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
    const counts: Record<number, number> = { 2018: 433_442, 2025: 515_690 };
    for (const [fy, n] of Object.entries(counts))
      expect(
        must(
          sf.years.find((y) => y.fiscalYear === Number(fy)),
          "sf.years.find(…)",
        ).paymentCount,
        fy,
      ).toBe(n);
  });

  it("sits in its documented bands against Census and the ACFR's primary government expenses", () => {
    const census = sf.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    expect([sf.coverage.censusRatioBand.min, sf.coverage.censusRatioBand.max]).toEqual([0.7, 1.2]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.8);
      expect(r.ratio).toBeLessThan(1.05);
    }
    const acfr = sf.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(SF_ACFR.totalExpensesThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.85);
      expect(r.ratio).toBeLessThan(1.2);
    }
  });

  it("names departments without their code prefix and counts one-time payees as not itemized", () => {
    expect(sfAgencyName("AIR Airport Commission")).toBe("Airport Commission");
    expect(sfAgencyName("DT  GSA - Technology")).toBe("General Services Agency - Technology");
    expect(sfAgencyName("GEN General City - Unallocated")).toBe("General City Responsibilities");
    expect(sfAgencyName("CCD SF Communtiy College Dist")).toBe(
      "San Francisco Community College District",
    );
    expect(sfAgencyName("")).toBe(NO_DEPARTMENT);
    expect(payeeTypeOf("X")).not.toBeNull();
    expect(payeeTypeOf("")).toBeNull();
    for (const y of sf.years) {
      expect(y.byAgency.some((a) => a.name === "Public Utilities Commission")).toBe(true);
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toEqual(["Single Payment Payees"]);
      expect(y.payees.notItemized.amount).toBeGreaterThan(100_000_000);
      expect(y.payees.rows).toHaveLength(100);
      const log = must(
        sf.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "sf.redactionLog.years.find(…)",
      );
      expect(
        must(
          log.byReason.find((r) => r.reason === "person_like_name"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(500);
    }
  });

  it("queries one fiscal year at a time, completed payments only", () => {
    const q = sfQueries(2025);
    expect(q.ledger.where).toBe("fiscal_year = '2025'");
    expect(q.ledger.select.join(" ")).toMatch(/sum\(vouchers_paid\)/);
    expect(q.ledger.select.join(" ")).not.toMatch(/sum\(vouchers_pending\) AS paid/);
    expect(q.grants.where).toBe("fiscal_year = '2025' AND character_code = 'CITY_GR_PROG'");
    expect(q.total.group).toBeUndefined();
    expect(SF.domain).toBe("data.sf.gov");
  });

  it("reads amounts with four decimals exactly", () => {
    expect(parseUnits("16758858311.6829")).toBe(167_588_583_116_829);
    expect(parseUnits("-12.3456")).toBe(-123_456);
    expect(parseUnits("5")).toBe(50_000);
    expect(parseUnits("")).toBe(0);
    expect(() => parseUnits("1.23456")).toThrow();
    expect(unitsToCents(167_588_583_116_829)).toBe(1_675_885_831_168);
    expect(unitsToCents(-123_456)).toBe(-1235);
  });
});

describe("San Francisco categories", () => {
  it("has unique rule ids", () => checkRules(SF_CATEGORY_RULES));

  // [object code, "<character>: <object>", agency, program (character code, or payee for City
  // Grant Program rows), payeeType, expected], checked by hand against the City's type hierarchy
  // and each object's largest payees.
  const cases: [string, string, string, string, string, string][] = [
    [
      "230500",
      "Not Reported Liability Account: 230490CONFedIncomeTaxTaxUnIt1",
      "General City Responsibilities",
      "NOT_REPORTED_LIAB",
      "",
      "agency_operations",
    ],
    [
      "232850",
      "Not Reported Liability Account: 232840CONFederalIncomeTax,TaxU",
      "Retirement System",
      "NOT_REPORTED_LIAB",
      "",
      "pensions",
    ],
    [
      "232520",
      "Not Reported Liability Account: 230750RETM&DDeferredCompensati",
      "Retirement System",
      "NOT_REPORTED_LIAB",
      "",
      "agency_operations",
    ],
    [
      "HLTH_SVC_HOM_DNT_DIS",
      "Fiduciary-Benefit Payments: HlthSvcFnd-HMO/Dental/Disab",
      "Health Service System",
      "FID_BEN_PMT",
      "",
      "insurance_and_claims",
    ],
    [
      "RET_TRST_FUND",
      "Fiduciary-Benefit Payments: Retirement Trust Fund",
      "Retirement System",
      "FID_BEN_PMT",
      "",
      "pensions",
    ],
    [
      "RET_CONTRIB",
      "Contributions Ret/HSS/HlthCare: Retirement Contributions",
      "General City Responsibilities",
      "CONTRIB_RET_HSS_HLTH",
      "",
      "pensions",
    ],
    [
      "DEBT_REDEMP",
      "Debt Service: Debt Redemption",
      "Airport Commission",
      "DEBT_SERVICE",
      "",
      "debt_payments",
    ],
    [
      "539200",
      "Other Support/Care of Persons: Loans Issued By City",
      "Mayor",
      "OTH_SUP_CARE_PERS",
      "organization",
      "debt_payments",
    ],
    [
      "538010",
      "City Grant Program: Community Based Org Srvcs",
      "Children, Youth and Their Families",
      "SAN FRANCISCO UNIFIED SCHOOL DISTRICT",
      "government",
      "aid_to_schools",
    ],
    [
      "538010",
      "City Grant Program: Community Based Org Srvcs",
      "Public Health",
      "SAN FRANCISCO COUNTY TRANSPORTATION AUTH",
      "government",
      "aid_to_local_governments",
    ],
    [
      "538010",
      "City Grant Program: Community Based Org Srvcs",
      "Homelessness Services",
      "EPISCOPAL COMMUNITY SVCS OF S F INC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "538010",
      "City Grant Program: Community Based Org Srvcs",
      "Human Services Agency",
      "Single Payment Payees",
      "withheld",
      "aid_to_individuals",
    ],
    [
      "538200",
      "City Grant Program: Rebate Prog-Water Conservation",
      "Public Utilities Commission",
      "ACME PLUMBING INC",
      "organization",
      "other",
    ],
    [
      "537810",
      "Aid Payments: IHSS Ip Payments",
      "Human Services Agency",
      "AID_PMTS",
      "",
      "aid_to_individuals",
    ],
    [
      "BLD_STR_IMP",
      "Capital Outlay: Bldg: Structures/Improvements",
      "Public Utilities Commission",
      "CAP_OUTLAY",
      "",
      "construction",
    ],
    [
      "PROF_SPEC_SVC",
      "Non-Personnel Services: Professional/Specialized Svcs",
      "Public Health",
      "NON_PERS_SVCS",
      "",
      "contractors_and_it",
    ],
    [
      "POWER_RESALE",
      "Non-Personnel Services: Power for Resale",
      "Public Utilities Commission",
      "NON_PERS_SVCS",
      "",
      "agency_operations",
    ],
    [
      "TAX_LIC_PERM",
      "Non-Personnel Services: Taxes: Licenses/Permits",
      "Public Health",
      "NON_PERS_SVCS",
      "",
      "other",
    ],
    [
      "INSURANCE",
      "Non-Personnel Services: Insurance",
      "General Services Agency - City Administrator",
      "NON_PERS_SVCS",
      "",
      "insurance_and_claims",
    ],
    [
      "JUDG_CLAIMS",
      "Non-Personnel Services: Judgments & Claims",
      "Municipal Transportation Agency",
      "NON_PERS_SVCS",
      "",
      "other",
    ],
    [
      "UNEARN_REV_OTH_LIAB",
      "Current Liabilities: Unearned Rev and Other Liabs",
      "San Francisco Community College District",
      "CURR_LIAB",
      "",
      "other",
    ],
    [
      "OTH_NONOP_REV",
      "Other Revenues: Other Non-Operating Revenues",
      "Retirement System",
      "OTH_REV",
      "",
      "other",
    ],
    [
      "GROSS_REC_TAX",
      "Business Taxes: Gross Receipts Tax",
      "General City Responsibilities",
      "BUS_TAX",
      "",
      "other",
    ],
    [
      "HOSP_CLIN_LAB_SUPP",
      "Materials & Supplies: Hospital: Clinic/Lab Supplies",
      "Public Health",
      "MTL_SUPP",
      "",
      "agency_operations",
    ],
    [
      "581650",
      "Services Of Other Depts: Leases Paid To Real Estate",
      "Public Health",
      "SVCS_OTHER_DEPTS",
      "",
      "transfers_within_government",
    ],
  ];
  it.each(cases)("%s %s (%s) → %s", (code, name, agency, program, payeeType, expected) => {
    expect(
      mapCategory(SF_CATEGORY_RULES, { code, name, agency, program, payeeType }).category,
    ).toBe(expected);
  });

  it("maps every account, and the largest rules are what the accounts say", () => {
    for (const y of sf.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const unmapped = y.byCategory
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, c) => s + Math.abs(c.amount), 0);
      expect(unmapped, `FY${y.fiscalYear}`).toBe(0);
      const cats = y.byCategory;
      const amount = (cat: string) =>
        must(
          cats.find((c) => c.category === cat),
          "cats.find(…)",
        ).amount;
      expect(amount("debt_payments"), `FY${y.fiscalYear}`).toBeGreaterThan(1_000_000_000);
      expect(amount("contractors_and_it"), `FY${y.fiscalYear}`).toBeGreaterThan(1_000_000_000);
      expect(amount("insurance_and_claims"), `FY${y.fiscalYear}`).toBeGreaterThan(800_000_000);
    }
  });
});

/** Every record of a Socrata CSV file (fields quoted, quotes doubled, newlines allowed inside). */
function records(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = must(text[i], "character i of text");
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length > 0) rows.push([...row, field]);
  return rows;
}

/** Ten-thousandths of a dollar of a decimal string, by string arithmetic. */
function units(text: string): bigint {
  if (text === "") return 0n;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = (negative ? text.slice(1) : text).split(".");
  const value = BigInt(whole || "0") * 10_000n + BigInt((frac + "0000").slice(0, 4));
  return negative ? -value : value;
}

const RAW = join(ROOT, SF.rawDir);

describe.runIf(hasRaw(RAW))("San Francisco raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "0667000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBeGreaterThanOrEqual(4 * YEARS.length + 1);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("add up to each year's total and record count, read with this test's own reader", () => {
    for (const fy of YEARS) {
      const dir = join(RAW, `fy${fy}`);
      const sums: Record<string, { units: bigint; records: number }> = {};
      for (const name of ["ledger", "payees", "total"]) {
        const s = { units: 0n, records: 0 };
        for (const file of readdirSync(dir).filter((f) => f.startsWith(`${name}-p`))) {
          const [header, ...rows] = records(readFileSync(join(dir, file), "utf8"));
          for (const r of rows) {
            s.units += units(itemAt(r, must(header, "header").indexOf("paid")));
            s.records += Number(r[must(header, "header").indexOf("records")]);
          }
        }
        sums[name] = s;
      }
      const y = must(
        sf.years.find((x) => x.fiscalYear === fy),
        "sf.years.find(…)",
      );
      for (const name of ["ledger", "payees", "total"]) {
        const u = recordEntry(sums, name).units;
        const dollars = Number((u + (u >= 0n ? 5_000n : -5_000n)) / 10_000n);
        expect(dollars, `FY${fy} ${name}`).toBe(y.total);
        expect(recordEntry(sums, name).records, `FY${fy} ${name} records`).toBe(y.paymentCount);
      }
    }
  }, 60_000);

  it.runIf(hasRaw(join(RAW, "acfr", SF_ACFR.file)))(
    "the cached ACFR prints every year's total primary government expenses",
    () => {
      const text = execFileSync("pdftotext", ["-layout", join(RAW, "acfr", SF_ACFR.file), "-"], {
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
      });
      const line = text
        .split("\n")
        .findIndex((l) => l.includes("Total primary government expenses"));
      expect(line).toBeGreaterThan(0);
      const figures = text
        .split("\n")
        .slice(line, line + 3)
        .join(" ");
      for (const thousands of Object.values(SF_ACFR.totalExpensesThousands))
        expect(figures).toContain(thousands.toLocaleString("en-US"));
    },
    60_000,
  );
});
