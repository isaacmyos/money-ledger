// Austin's checkbook (data/checkbooks/4805000.json): coverage, the portal's own totals, the Census and
// ACFR bands, payee names written for a named person, the spaced legal forms, category rules on
// reviewed cases, and totals recomputed from the cached query results with a reader of this test's
// own. The shared file checks (schema, sources, names, redaction log, sums, Census band, unmapped
// share) are in data.test.ts.
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { AUSTIN_CATEGORY_RULES } from "../../pipeline/checkbooks/tx-austin/categories.ts";
import {
  AUSTIN,
  AUSTIN_ACFR,
  austinCleanName,
  austinOnBehalfOfPerson,
} from "../../pipeline/checkbooks/tx-austin/config.ts";
import { austinQueries } from "../../pipeline/checkbooks/tx-austin/fetch.ts";
import {
  NO_DEPARTMENT,
  agencyName,
  payeeKind,
  periodMonth,
} from "../../pipeline/checkbooks/tx-austin/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, must, recordEntry } from "../../shared/must.ts";
import { acfrReportFor } from "../../pipeline/checkbooks/lib/acfr.ts";
import { dateInWords } from "../../shared/months.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const austin = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "4805000.json")));
const YEARS = Array.from({ length: 18 }, (_, i) => 2009 + i);

describe("Austin", () => {
  it("covers FY2009 to FY2026, October to September, exact to the published cents", () => {
    expect(austin.placeId).toBe("4805000");
    expect(austin.state).toBe("TX");
    expect(austin.fiscalYearStartMonth).toBe(10);
    expect(austin.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(austin.coverage.missingYears).toEqual([]);
    expect(austin.coverage.latestCompleteYear).toBe(2026);
    for (const y of austin.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (October ${y.fiscalYear - 1} to September ${y.fiscalYear})`,
      );
      // No section is not_reported: categories, payees and months every year.
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const expected = Array.from({ length: 12 }, (_, i) => periodMonth(y.fiscalYear, i + 1));
      expect(y.monthly.months.map((m) => m.month)).toEqual(expected);
      // Notes a reader sees write dates in words.
      for (const n of y.notes) expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
    for (const n of austin.notes) expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("equals the portal's own total every year, and every sum adds up", () => {
    const totals = austin.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = austin.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // The portal's totals on December 14, 2026 (fy_dc groups of 8c6z-qnmj), to the dollar.
    const portal: Record<number, number> = {
      2009: 1_275_063_526,
      2016: 1_539_708_973,
      2024: 3_531_772_367,
      2026: 4_024_967_415,
    };
    for (const [fy, total] of Object.entries(portal))
      expect(
        must(
          austin.years.find((y) => y.fiscalYear === Number(fy)),
          "austin.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
    expect(
      must(
        austin.years.find((y) => y.fiscalYear === 2025),
        "austin.years.find(…)",
      ).paymentCount,
    ).toBe(117_560);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = austin.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2011 && y <= 2023));
    expect([austin.coverage.censusRatioBand.min, austin.coverage.censusRatioBand.max]).toEqual([
      0.6, 1.1,
    ]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.75);
      expect(r.ratio).toBeLessThan(0.95);
    }
    const acfr = austin.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(
        recordEntry(AUSTIN_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000,
      );
      expect(r.sourceId).toBe(must(acfrReportFor(AUSTIN_ACFR, r.fiscalYear), "report").id);
      expect(r.ratio).toBeGreaterThan(1.1);
      expect(r.ratio).toBeLessThan(1.45);
    }
    expect(acfrReportFor(AUSTIN_ACFR, 2014)?.id).toBe("austin-acfr-fy2014");
    expect(acfrReportFor(AUSTIN_ACFR, 2015)?.id).toBe("austin-acfr-fy2024");
    expect(acfrReportFor(AUSTIN_ACFR, 2025)).toBeUndefined();
  });

  it("names departments and counts people only as payments to individuals", () => {
    expect(agencyName("")).toBe(NO_DEPARTMENT);
    expect(agencyName(" Austin  Energy ")).toBe("Austin Energy");
    for (const y of austin.years) {
      expect(y.byAgency.some((a) => a.name === "Austin Energy")).toBe(true);
      const log = must(
        austin.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "austin.redactionLog.years.find(…)",
      );
      expect(
        must(
          log.byReason.find((r) => r.reason === "person_like_name"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(3_000);
      expect(
        must(
          log.byReason.find((r) => r.reason === "state_flag_individual"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(30);
      if (!("rows" in y.payees)) continue;
      for (const r of y.payees.rows)
        for (const n of [r.name, ...r.originalNames]) {
          expect(classifyName(n).kind, n).not.toBe("person");
          expect(austinOnBehalfOfPerson(n), n).toBe(false);
        }
    }
  });

  it("queries one fiscal year at a time, by fy_dc", () => {
    const q = austinQueries(2025);
    expect(q.ledger.where).toBe("fy_dc = '2025'");
    expect(q.total.group).toEqual(["fy_dc", "cvl_chk_sta_dv"]);
    expect(periodMonth(2025, 1)).toBe("2024-10");
    expect(periodMonth(2025, 3)).toBe("2024-12");
    expect(periodMonth(2025, 12)).toBe("2025-09");
    expect(dateInWords("2024-10-01")).toBe("October 1, 2024");
  });
});

describe("Austin payee names", () => {
  it("joins a legal form written with spaces, but not after a given name", () => {
    expect(austinCleanName("AUSTIN COMMERCIAL L P")).toBe("AUSTIN COMMERCIAL LP");
    expect(austinCleanName("DENUCCI CONSTRUCTORS L L C")).toBe("DENUCCI CONSTRUCTORS LLC");
    expect(austinCleanName("EXCEL  CONSTRUCTION SVCS L L C")).toBe("EXCEL CONSTRUCTION SVCS LLC");
    expect(austinCleanName("U S BANK TRUST N A")).toBe("U S BANK TRUST N A");
    expect(classifyName(austinCleanName("AUSTIN COMMERCIAL L P")).kind).toBe("organization");
    // invented: a person's middle initials stay initials
    expect(austinCleanName("QUIMBY JANE L P")).toBe("QUIMBY JANE L P");
    expect(classifyName(austinCleanName("QUIMBY JANE L P")).kind).toBe("person");
  });

  it("counts payments made for, or jointly with, a named person as individuals (invented)", () => {
    expect(austinOnBehalfOfPerson("Quimby Law, PC in trust for Jane Doe, a minor")).toBe(true);
    expect(austinOnBehalfOfPerson("QUIMBY LAW FOR THE BENEFIT OF JANE DOE")).toBe(true);
    expect(austinOnBehalfOfPerson("Acme Subrogation Services for claimant, John Doe")).toBe(true);
    expect(austinOnBehalfOfPerson("JANE DOE C/O QUIMBY LAW FIRM")).toBe(true);
    expect(austinOnBehalfOfPerson("Jane Quimby and Doe Law Group")).toBe(true);
    expect(austinOnBehalfOfPerson("QUIMBY, JOHN AND")).toBe(true);
    expect(austinOnBehalfOfPerson("John Doe; Quimby & Doe LLP; &")).toBe(true);
    expect(austinOnBehalfOfPerson("UNITED HERITAGE FCU FOR       CHERYL")).toBe(true);
    expect(austinOnBehalfOfPerson("CHASE BANK TEXAS N A   FOR")).toBe(true);
    // organizations with "for", "and" or "&" in their names
    expect(austinOnBehalfOfPerson("AUSTIN HABITAT FOR HUMANITY INC")).toBe(false);
    expect(austinOnBehalfOfPerson("UNITED WAY FOR GREATER AUSTIN")).toBe(false);
    expect(austinOnBehalfOfPerson("CENTER FOR CHILD PROTECTION")).toBe(false);
    expect(austinOnBehalfOfPerson("FREESE AND NICHOLS INC")).toBe(false);
    expect(austinOnBehalfOfPerson("UNITED DENTAL CARE OF TEXAS INC")).toBe(false);
    expect(austinOnBehalfOfPerson("BLACK & VEATCH CORP")).toBe(false);
    expect(payeeKind("Quimby Law, PC in trust for Jane Doe")).toBe("person");
    expect(payeeKind("QUIMBY, JANE")).toBe("person");
    expect(payeeKind("TRAVIS COUNTY")).toBe("government");
    expect(payeeKind("HENSEL PHELPS CONSTRUCTION CO")).toBe("organization");
  });
});

describe("Austin categories", () => {
  checkRules(AUSTIN_CATEGORY_RULES);
  // [code, name, department, payee (pattern input only), payee type, expected category]
  const cases: [string, string, string, string, string, string][] = [
    [
      "5560",
      "Services-construction contr",
      "Aviation",
      "Whiting-Turner Contracting Company",
      "organization",
      "construction",
    ],
    [
      "8351",
      "Interest payment D/S funds",
      "Enterprise Debt Service",
      "U S BANK TRUST N A",
      "organization",
      "debt_payments",
    ],
    [
      "8110",
      "Redemption of principal-gen",
      "General Obligation Debt Service",
      "U S BANK TRUST N A",
      "organization",
      "debt_payments",
    ],
    [
      "9892",
      "TRF CRF to Debt Defeasance",
      "Enterprise Debt Service",
      "U S BANK TRUST N A",
      "organization",
      "debt_payments",
    ],
    [
      "6830",
      "Loan Proceeds Disbursements",
      "Neighborhood Housing & Community Development",
      "STEWART TITLE GUARANTY COMPANY",
      "organization",
      "debt_payments",
    ],
    [
      "9001",
      "Land",
      "Financial Services",
      "HERITAGE TITLE CO OF AUSTIN INC",
      "organization",
      "construction",
    ],
    [
      "9031",
      "Vehicle/Motored Equipment",
      "Fleet Services",
      "SILSBEE FORD INC",
      "organization",
      "construction",
    ],
    [
      "69AB",
      "CIP appr-Cert. of Obligation",
      "Financial Services",
      "HERITAGE TITLE CO OF AUSTIN INC",
      "organization",
      "construction",
    ],
    [
      "7100",
      "Purch.card costs to reclassify",
      "Nondepartmental",
      "BANK OF AMERICA-EFT",
      "organization",
      "agency_operations",
    ],
    [
      "7730",
      "Inventory purchases",
      "Fleet Services",
      "Pinnacle Petroleum Incorporated",
      "organization",
      "agency_operations",
    ],
    [
      "5590",
      "Services-engineering",
      "Austin Water",
      "AECOM TECHNICAL SERVICES INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "5860",
      "Services-other",
      "Austin Energy",
      "LANDIS+GYR TECHNOLOGY INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "5860",
      "Services-other",
      "Nondepartmental",
      "Austin Transit Partnership Local Government Corporation",
      "government",
      "aid_to_local_governments",
    ],
    [
      "6825",
      "Grants to subrecipients",
      "Economic Development",
      "GREATER AUSTIN PERFORMING ARTS CENTER INC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "6825",
      "Grants to others/subrecipients",
      "Economic Development",
      "SAMSUNG AUSTIN SEMICONDUCTOR LLC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "6825",
      "Grants to subrecipients",
      "Neighborhood Housing & Community Development",
      "HOUSING AUTHORITY OF THE CITY OF AUSTIN",
      "government",
      "aid_to_local_governments",
    ],
    [
      "6825",
      "Grants to subrecipients",
      "Austin Public Health",
      "AUSTIN INDEPENDENT SCHOOL DISTRICT",
      "government",
      "aid_to_schools",
    ],
    [
      "6825",
      "Grants to subrecipients",
      "Economic Development",
      "AUSTIN COMMUNITY COLLEGE",
      "government",
      "higher_education",
    ],
    [
      "6825",
      "Grants to subrecipients",
      "Austin Public Health",
      "QUIMBY, JANE",
      "person",
      "aid_to_individuals",
    ],
    ["6818", "Toilet Rebate-AWU", "Austin Water", "QUIMBY, JANE", "person", "aid_to_individuals"],
    [
      "6811",
      "Commercial Incentives-AWU",
      "Austin Water",
      "ACME APARTMENTS LLC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "6824",
      "Customer Assistance Prog Costs",
      "Neighborhood Housing & Community Development",
      "Mr Cooper Group Inc",
      "organization",
      "aid_to_individuals",
    ],
    [
      "6388",
      "Maintenance-computer software",
      "Communications & Technology Management",
      "SHI-GOVERNMENT SOLUTIONS INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "6340",
      "Supplemental life ins premiums",
      "Human Resources",
      "Metropolitan Life Insurance Company",
      "organization",
      "insurance_and_claims",
    ],
    [
      "5550",
      "Services-benefits management",
      "Human Resources",
      "UNITED HEALTHCARE INSURANCE COMPANY",
      "organization",
      "insurance_and_claims",
    ],
    [
      "5645",
      "State Medicaid tax",
      "Austin Public Health",
      "TEXAS COMPTROLLER OF PUBLIC ACCOUNTS",
      "government",
      "medical_care",
    ],
    [
      "6359",
      "Compromise settlement agrmts",
      "Aviation",
      "LoneStar Airport Holdings LLC",
      "organization",
      "other",
    ],
    [
      "6121",
      "Rental-real estate-office",
      "Municipal Court",
      "Austin TX III SGF LLC",
      "organization",
      "agency_operations",
    ],
    [
      "7134",
      "Chemicals",
      "Austin Water",
      "AUSTIN WHITE LIME CO",
      "organization",
      "agency_operations",
    ],
    [
      "9999",
      "Residual equity transfers out",
      "Community Care",
      "TRAVIS COUNTY HEALTHCARE DISTRICT",
      "government",
      "aid_to_local_governments",
    ],
    [
      "8505",
      "Expense refunds",
      "Building Services",
      "CVCS Management Corp",
      "organization",
      "other",
    ],
  ];
  it.each(cases)("%s %s (%s) → %s", (code, name, agency, program, payeeType, expected) => {
    expect(
      mapCategory(AUSTIN_CATEGORY_RULES, { code, name, agency, program, payeeType }).category,
    ).toBe(expected);
  });

  it("maps every object, and the largest categories are what the objects say", () => {
    for (const y of austin.years) {
      const cats = y.byCategory;
      if (!Array.isArray(cats)) continue;
      const unmapped = cats
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, c) => s + Math.abs(c.amount), 0);
      expect(unmapped, `FY${y.fiscalYear}`).toBe(0);
      const share = (c: string) =>
        must(
          cats.find((x) => x.category === c),
          "cats.find(…)",
        ).amount / y.total;
      expect(share("debt_payments"), `FY${y.fiscalYear}`).toBeGreaterThan(0.2);
      expect(share("construction"), `FY${y.fiscalYear}`).toBeGreaterThan(0.18);
      if (y.fiscalYear >= 2021)
        expect(share("aid_to_local_governments"), `FY${y.fiscalYear}`).toBeGreaterThan(0.04);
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

/** Whole cents of a decimal string, by string arithmetic. */
function cents(text: string): bigint {
  if (text === "") return 0n;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = (negative ? text.slice(1) : text).split(".");
  const value = BigInt(must(whole, "whole")) * 100n + BigInt((frac + "00").slice(0, 2));
  return negative ? -value : value;
}

const RAW = join(ROOT, AUSTIN.rawDir);
const QUERIES = ["ledger", "payees", "monthly", "total"];

describe.runIf(hasRaw(RAW))("Austin raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "4805000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBe(QUERIES.length * YEARS.length + 2);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("add up to each year's total and line count, read with this test's own reader", async () => {
    for (const fy of YEARS) {
      const dir = join(RAW, `fy${fy}`);
      const files = readdirSync(dir);
      const y = must(
        austin.years.find((x) => x.fiscalYear === fy),
        "austin.years.find(…)",
      );
      for (const name of QUERIES) {
        const s = { cents: 0n, records: 0 };
        for (const file of files.filter((f) => f.startsWith(`${name}-p`)).sort()) {
          let header: string[] | null = null;
          for await (const line of createInterface({ input: createReadStream(join(dir, file)) })) {
            if (line === "") continue;
            const f = fields(line);
            if (!header) {
              header = f;
              continue;
            }
            s.cents += cents(itemAt(f, header.indexOf("total_amount")));
            s.records += Number(f[header.indexOf("records")]);
          }
        }
        expect(Number((s.cents + 50n) / 100n), `FY${fy} ${name}`).toBe(y.total);
        expect(s.records, `FY${fy} ${name} lines`).toBe(y.paymentCount);
      }
    }
  }, 60_000);
});
