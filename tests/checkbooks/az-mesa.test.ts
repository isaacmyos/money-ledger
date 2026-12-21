// Mesa's checkbook (data/checkbooks/0446000.json): coverage, the portal's own totals, the Census and
// ACFR bands, the name cleaning that restores word breaks, category rules on reviewed cases, and
// totals recomputed from the cached query results with a reader of this test's own. The shared file
// checks (schema, sources, names, redaction log, sums, Census band, unmapped share) are in
// data.test.ts.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { MESA_CATEGORY_RULES } from "../../pipeline/checkbooks/az-mesa/categories.ts";
import {
  MESA,
  MESA_ACFR,
  fiscalYearText,
  mesaCleanName,
  mesaOnBehalfOfPerson,
} from "../../pipeline/checkbooks/az-mesa/config.ts";
import { mesaQueries } from "../../pipeline/checkbooks/az-mesa/fetch.ts";
import {
  NO_DEPARTMENT,
  agencyName,
  payeeKind,
  periodMonth,
} from "../../pipeline/checkbooks/az-mesa/run.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const mesa = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0446000.json")));
const YEARS = Array.from({ length: 11 }, (_, i) => 2016 + i);

describe("Mesa", () => {
  it("covers FY2016 to FY2026, July to June, exact to the published cents", () => {
    expect(mesa.placeId).toBe("0446000");
    expect(mesa.state).toBe("AZ");
    expect(mesa.fiscalYearStartMonth).toBe(7);
    expect(mesa.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(mesa.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2015]);
    expect(mesa.coverage.latestCompleteYear).toBe(2026);
    for (const y of mesa.years) {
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
    const totals = mesa.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = mesa.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // The portal's totals on 2026-12-12 (fiscal_year groups of j7s9-qiuq), to the dollar.
    const portal: Record<number, number> = {
      2016: 718_501_027,
      2019: 620_058_776,
      2024: 1_051_801_871,
      2026: 1_314_778_369,
    };
    for (const [fy, total] of Object.entries(portal))
      expect(
        must(
          mesa.years.find((y) => y.fiscalYear === Number(fy)),
          "mesa.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
    expect(
      must(
        mesa.years.find((y) => y.fiscalYear === 2025),
        "mesa.years.find(…)",
      ).paymentCount,
    ).toBe(90_917);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = mesa.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    expect([mesa.coverage.censusRatioBand.min, mesa.coverage.censusRatioBand.max]).toEqual([
      0.75, 1.25,
    ]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.8);
      expect(r.ratio).toBeLessThan(1.13);
      // FY2019 lacks the July 1, 2019 bond installments, paid in July 2019 (FY2020).
      if (r.fiscalYear === 2019) expect(r.note).toMatch(/July 1, 2019/);
    }
    const acfr = mesa.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2025));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(MESA_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.9);
      expect(r.ratio).toBeLessThan(1.3);
    }
    expect(
      must(
        acfr.find((r) => r.fiscalYear === 2020),
        "acfr.find(…)",
      ).note,
    ).toMatch(/two July bond installments/);
  });

  it("names departments and counts withheld names with payments to individuals", () => {
    expect(agencyName("")).toBe(NO_DEPARTMENT);
    expect(agencyName(" Water  Resources ")).toBe("Water Resources");
    for (const y of mesa.years) {
      expect(y.byAgency.some((a) => a.name === "Centralized Appropriations II")).toBe(true);
      const log = must(
        mesa.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "mesa.redactionLog.years.find(…)",
      );
      const withheld = must(
        log.byReason.find((r) => r.reason === "state_redacted"),
        "log.byReason.find(…)",
      );
      expect(withheld.amount).toBeGreaterThan(36_000_000);
      expect(
        must(
          log.byReason.find((r) => r.reason === "person_like_name"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(1_500);
    }
    for (const y of mesa.years)
      if ("rows" in y.payees)
        for (const r of y.payees.rows)
          expect([r.name, ...r.originalNames].some((n) => /REDACTED/i.test(n))).toBe(false);
  });

  it("queries one fiscal year at a time, by the portal's label", () => {
    expect(fiscalYearText(2016)).toBe("FY15-16");
    expect(fiscalYearText(2025)).toBe("FY24-25");
    const q = mesaQueries(2025);
    expect(q.ledger.where).toBe("fiscal_year = 'FY24-25'");
    expect(q.total.group).toEqual(["fiscal_year", "accounting_fiscal_year"]);
    expect(periodMonth(2025, 1)).toBe("2024-07");
    expect(periodMonth(2025, 12)).toBe("2025-06");
    expect(periodMonth(2025, 13)).toBe("2025-06");
  });
});

describe("Mesa vendor names", () => {
  it("restores word breaks where the letter case shows them", () => {
    expect(mesaCleanName(" UMBBankNA")).toBe("UMB Bank NA");
    expect(mesaCleanName("CignaHealthandLifeInsuranceCompany")).toBe(
      "Cigna Health and Life Insurance Company",
    );
    expect(mesaCleanName("McCarthyBuildingCompaniesInc")).toBe("McCarthy Building Companies Inc");
    expect(mesaCleanName("Cityof Tempe")).toBe("City of Tempe");
    expect(mesaCleanName("KitchellContractorsIncofArizona")).toBe(
      "Kitchell Contractors Inc of Arizona",
    );
    expect(mesaCleanName("HighlandParkLLC")).toBe("Highland Park LLC");
    expect(mesaCleanName("LENNARARIZONACONSTRUCTIONINC")).toBe("LENNARARIZONACONSTRUCTIONINC");
    expect(mesaCleanName("REDACTED Workers Comp Claims")).toBe("REDACTED");
  });

  it("keeps people's names readable as people's (invented examples)", () => {
    expect(classifyName(mesaCleanName("JaneQuimby")).kind).toBe("person");
    expect(classifyName(mesaCleanName("QUIMBY,JANE")).kind).toBe("person");
    expect(classifyName(mesaCleanName("QUIMBY,ROBERT,JR")).kind).toBe("person");
    // a given name that ends like a joining word is not split
    expect(mesaCleanName("FernandQuimby")).toBe("Fernand Quimby");
    expect(mesaCleanName("RolandQuimby")).toBe("Roland Quimby");
  });

  it("counts settlements paid for a named person with payments to individuals", () => {
    expect(mesaOnBehalfOfPerson("QuimbyLawGroupPLLCintrustforJaneDoe")).toBe(true);
    expect(mesaOnBehalfOfPerson("QuimbyLawGroupPLLCo/b/oJohnDoe")).toBe(true);
    expect(mesaOnBehalfOfPerson("QuimbyLawOffice,PLLCandJohnDoe")).toBe(true);
    expect(mesaOnBehalfOfPerson("QuimbyLawGroup,PLC")).toBe(false);
    expect(mesaOnBehalfOfPerson("CignaHealthandLifeInsuranceCompany")).toBe(false);
    expect(payeeKind("QuimbyLawGroupPLLCintrustforJaneDoe")).toBe("person");
    expect(payeeKind("REDACTED Housing Assistance Payments")).toBe("person");
    expect(payeeKind("PhoenixCity")).toBe("government");
    expect(payeeKind("UMBBankNA")).toBe("organization");
  });
});

describe("Mesa categories", () => {
  checkRules(MESA_CATEGORY_RULES);
  // [code, name, department, payee (pattern input only), payee type, expected category]
  const cases: [string, string, string, string, string, string][] = [
    [
      "4330",
      "Construction - Other",
      "Project Management Program",
      "Garney Companies",
      "organization",
      "construction",
    ],
    [
      "4505",
      "Water Systems",
      "Project Management Program",
      "Garney Companies",
      "organization",
      "construction",
    ],
    [
      "4510",
      "Joint Equity Multi-City Assets",
      "Project Management Program",
      "Phoenix City",
      "government",
      "construction",
    ],
    [
      "4405",
      "Vehicles",
      "Fleet Services",
      "Rush Truck Centers of Arizona Inc",
      "organization",
      "construction",
    ],
    [
      "5202",
      "Bonds - Utility Revenue Interest",
      "Centralized Appropriations II",
      "UMB Bank NA",
      "organization",
      "debt_payments",
    ],
    [
      "5101",
      "Bonds - General Obligation Principal",
      "Centralized Appropriations II",
      "US Bank",
      "organization",
      "debt_payments",
    ],
    [
      "5904",
      "Refunding Advance",
      "Centralized Appropriations II",
      "UMB Bank NA",
      "organization",
      "debt_payments",
    ],
    [
      "1174",
      "Advances Due From Other Agencies",
      "Centralized Appropriations II",
      "Valley Metro Rail Inc",
      "organization",
      "debt_payments",
    ],
    [
      "2181",
      "Other Contractual Services",
      "Water Resources",
      "Phoenix City",
      "government",
      "contractors_and_it",
    ],
    [
      "2181",
      "Other Contractual Services",
      "Transit Services",
      "Valley Metro Rail Inc",
      "organization",
      "contractors_and_it",
    ],
    [
      "2180",
      "Other Professional  Services",
      "Human Resources",
      "On Site Care Inc",
      "organization",
      "contractors_and_it",
    ],
    [
      "2135",
      "Software License Renewal and Maintenance",
      "Innovation and Technology",
      "Accela Inc",
      "organization",
      "contractors_and_it",
    ],
    [
      "2301",
      "Medical Claims Employee/Retiree",
      "Human Resources",
      "Cigna Health and Life Insurance Company",
      "organization",
      "insurance_and_claims",
    ],
    [
      "2307",
      "Workers Comp Claims",
      "Human Resources",
      "REDACTED",
      "person",
      "insurance_and_claims",
    ],
    [
      "2308",
      "Property and Public Liability Claims",
      "City Attorney",
      "Quimby Law Group",
      "organization",
      "insurance_and_claims",
    ],
    [
      "1132",
      "Pension - Police",
      "Centralized Appropriations",
      "Public Safety Personnel Retirement System",
      "organization",
      "pensions",
    ],
    [
      "2745",
      "Employers Police Pension",
      "Police",
      "Public Safety Personnel Retirement System",
      "organization",
      "pensions",
    ],
    [
      "2850",
      "Housing Assistance Payments",
      "Community Services",
      "REDACTED",
      "person",
      "aid_to_individuals",
    ],
    [
      "2857",
      "Rental Assistance Payments",
      "Community Services",
      "REDACTED",
      "person",
      "aid_to_individuals",
    ],
    [
      "3131",
      "Materials and Supplies Outside",
      "Fleet Services",
      "Freightliner of Arizona LLC",
      "organization",
      "agency_operations",
    ],
    [
      "3150",
      "Electricity",
      "Energy Resources",
      "Constellation Energy Corporation",
      "organization",
      "agency_operations",
    ],
    [
      "3152",
      "Water",
      "Water Resources",
      "Central Arizona Project",
      "government",
      "agency_operations",
    ],
    ["2242", "Landfill", "Solid Waste", "Salt River Landfill", "organization", "agency_operations"],
    ["2704", "Garnishments", "Human Resources", "QUIMBY,JANE", "person", "agency_operations"],
    [
      "2181",
      "Other Contractual Services",
      "Centralized Appropriations",
      "United Food Bank",
      "organization",
      "grants_to_organizations",
    ],
    [
      "2181",
      "Other Contractual Services",
      "Centralized Appropriations",
      "Mesa Public Schools",
      "government",
      "aid_to_schools",
    ],
    [
      "1009",
      "Cash Clearing",
      "Centralized Appropriations",
      "Child Crisis Arizona",
      "unknown",
      "grants_to_organizations",
    ],
    [
      "1009",
      "Cash Clearing",
      "Financial Services",
      "Arizona Department of Transportation",
      "government",
      "other",
    ],
    [
      "2181",
      "Other Contractual Services",
      "Centralized Appropriations",
      "Visit Mesa",
      "organization",
      "contractors_and_it",
    ],
    [
      "2015",
      "Court Payable-Arizona State Court Surcharges",
      "Municipal Court",
      "Arizona State Treasurers Office",
      "government",
      "other",
    ],
    [
      "1081",
      "Utility Deposit And Credit Balance Refund Clearing",
      "Water Resources",
      "QUIMBY,JANE",
      "person",
      "other",
    ],
    [
      "2208",
      "MAC Advance Ticket Sales",
      "Arts and Culture",
      "Phoenix Symphony",
      "unknown",
      "other",
    ],
    [
      "4101",
      "Sales And Use Tax License",
      "Financial Services",
      "Quimby Co",
      "organization",
      "other",
    ],
    [
      "4101",
      "Land Acquisition",
      "Project Management Program",
      "Quimby Co",
      "organization",
      "construction",
    ],
    ["2181", "G O Bonds Payable", "Financial Services", "US Bank", "organization", "debt_payments"],
    [
      "9111",
      "Transfers Out",
      "Financial Services",
      "Phoenix City",
      "government",
      "transfers_within_government",
    ],
  ];
  it.each(cases)("%s %s (%s) → %s", (code, name, agency, program, payeeType, expected) => {
    expect(
      mapCategory(MESA_CATEGORY_RULES, { code, name, agency, program, payeeType }).category,
    ).toBe(expected);
  });

  it("maps every account, and the largest rules are what the accounts say", () => {
    for (const y of mesa.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const unmapped = y.byCategory
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, c) => s + Math.abs(c.amount), 0);
      expect(unmapped, `FY${y.fiscalYear}`).toBe(0);
      const debt = must(
        y.byCategory.find((c) => c.category === "debt_payments"),
        "y.byCategory.find(…)",
      ).amount;
      expect(debt, `FY${y.fiscalYear}`).toBeGreaterThan(
        y.fiscalYear === 2019 ? 49_000_000 : 120_000_000,
      );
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

const RAW = join(ROOT, MESA.rawDir);

describe.runIf(hasRaw(RAW))("Mesa raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "0446000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBe(4 * YEARS.length + 1);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("add up to each year's total and record count, read with this test's own reader", async () => {
    for (const fy of YEARS) {
      const sums: Record<string, { cents: bigint; records: number }> = {};
      for (const name of ["ledger", "payees", "monthly", "total"]) {
        const path = join(RAW, `fy${fy}`, `${name}-p0.csv`);
        let header: string[] | null = null;
        const s = { cents: 0n, records: 0 };
        for await (const line of createInterface({ input: createReadStream(path) })) {
          if (line === "") continue;
          const f = fields(line);
          if (!header) {
            header = f;
            continue;
          }
          s.cents += cents(itemAt(f, header.indexOf("total_amount")));
          s.records += Number(f[header.indexOf("records")]);
        }
        sums[name] = s;
      }
      const y = must(
        mesa.years.find((x) => x.fiscalYear === fy),
        "mesa.years.find(…)",
      );
      for (const name of ["ledger", "payees", "monthly", "total"]) {
        expect(Number((recordEntry(sums, name).cents + 50n) / 100n), `FY${fy} ${name}`).toBe(
          y.total,
        );
        expect(recordEntry(sums, name).records, `FY${fy} ${name} records`).toBe(y.paymentCount);
      }
    }
  }, 60_000);
});
