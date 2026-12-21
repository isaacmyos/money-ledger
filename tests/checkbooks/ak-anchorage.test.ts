// The Municipality of Anchorage's checkbook (data/checkbooks/0203000.json): coverage (one scope,
// 2023-2025; earlier years held back, 2026 in progress), the table's own totals and its flagged
// duplicate file, the Census band, department names, account parsing, privacy rules, category rules
// on reviewed cases, and totals and scope figures recomputed from the cached statistics pages with a
// reader of this test's own. The shared file checks are in data.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules } from "../../pipeline/checkbooks/lib/category-map.ts";
import { censusScopeFor, censusStateSpending } from "../../pipeline/checkbooks/lib/census.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { ANC_CATEGORY_RULES } from "../../pipeline/checkbooks/ak-anchorage/categories.ts";
import {
  ANC,
  ANC_HELD_YEARS,
  ANC_HELD_YEARS_NOTE,
  ANC_PRIVACY,
  NO_VENDOR_LABEL,
  PERSON_IN_NAME_TYPE,
  ancCleanName,
  ancPayeeType,
  ancPersonInName,
} from "../../pipeline/checkbooks/ak-anchorage/config.ts";
import {
  ledgerPageUrl,
  payeePageUrl,
  yearWhere,
} from "../../pipeline/checkbooks/ak-anchorage/fetch.ts";
import {
  agencyName,
  categoryOf,
  isCapitalProjectFund,
  periodMonth,
  splitAccount,
} from "../../pipeline/checkbooks/ak-anchorage/run.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf, firstOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const RAW = join(ROOT, ANC.rawDir);
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const anc = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0203000.json")));
const YEARS = [2023, 2024, 2025];

/** Yearly rows and totals read by hand from the table's statistics query by year (December 14, 2026). */
const BY_HAND: Readonly<Record<number, { lines: number; cents: number }>> = {
  2023: { lines: 28_044, cents: 79_243_098_565 },
  2024: { lines: 30_529, cents: 82_353_268_888 },
  2025: { lines: 31_834, cents: 95_490_650_163 },
};

describe("Anchorage", () => {
  it("covers calendar years 2023 to 2025, exact to the cent, with no payment counts", () => {
    expect(anc.placeId).toBe("0203000");
    expect(anc.state).toBe("AK");
    expect(anc.fiscalYearStartMonth).toBe(1);
    expect(anc.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(anc.coverage.missingYears).toEqual([]);
    expect(anc.coverage.latestCompleteYear).toBe(2025);
    for (const y of anc.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.paymentCount).toBeNull();
      expect(y.byAgency.every((a) => a.paymentCount === null)).toBe(true);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (January to December ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      expect(y.monthly.months.map((m) => m.month)).toEqual(
        Array.from({ length: 12 }, (_, i) => `${y.fiscalYear}-${String(i + 1).padStart(2, "0")}`),
      );
    }
  });

  it("holds back 2018-2022 and leaves out 2026, and says why to readers", () => {
    expect([...ANC_HELD_YEARS]).toEqual([2018, 2019, 2020, 2021, 2022]);
    const excludes = anc.coverage.scope.excludes.join(" ");
    expect(excludes).toContain(ANC_HELD_YEARS_NOTE);
    expect(excludes).toContain("Calendar year 2026 is in progress");
    expect(excludes).toContain("Payroll");
    expect(excludes).toContain("capital project funds");
    const includes = anc.coverage.scope.includes.join(" ");
    expect(includes).toContain("not a single payment");
    const notes = anc.notes.join(" ");
    expect(notes).toContain(ANC_HELD_YEARS_NOTE);
    expect(notes).toContain("2022: $1,206.8 million in all, $552.6 million to named vendors");
    expect(notes).toContain("2023: $792.4 million in all, $236.8 million to named vendors");
    expect(notes).toContain("No ACFR comparison");
    expect(notes).toContain("state no license");
    // Dates in words in everything a reader sees.
    expect(JSON.stringify([anc.notes, anc.coverage])).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    for (const fy of YEARS) expect(yearWhere(fy)).toBe(`Duplicate='No' AND Fiscal_Year='${fy}'`);
  });

  it("equals the table's own count and sum every year, and 2023's flagged duplicate file", () => {
    const totals = anc.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const copies = anc.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(copies.map((r) => r.fiscalYear)).toEqual([2023]);
    expect(firstOf(copies).status).toBe("pass");
    const sums = anc.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    for (const y of anc.years)
      expect(y.total).toBe(Math.round(recordEntry(BY_HAND, y.fiscalYear).cents / 100));
  });

  it("sits in its Census band, with the gap's figures taken from Census", () => {
    expect(censusScopeFor(ROOT, ANC.placeId)).toBe("city_government");
    const census = anc.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([2023]);
    const band = anc.coverage.censusRatioBand;
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(band.min);
      expect(r.ratio).toBeLessThanOrEqual(band.max);
      expect(band.justification).toContain(
        `${r.fiscalYear} ${must(r.ratio, "r.ratio").toFixed(2)}`,
      );
    }
    const totals = censusStateSpending(ROOT, ANC.placeId, "city_government");
    expect(entryOf(totals, 2023).amount).toBe(1_699_212_000);
    expect(entryOf(totals, 2023).amount).toBeGreaterThan(entryOf(totals, 2022).amount);
    const place = read(join(ROOT, "data", "places", "0203000.json")) as {
      records: {
        scope: string;
        fiscalYear: number;
        spending: { byFunction: Record<string, { amount?: number }> };
      }[];
    };
    const record = must(
      place.records.find((r) => r.scope === "city_government" && r.fiscalYear === 2023),
      "the FY2023 city government record",
    );
    const k12 = must(
      record.spending.byFunction.k12_education?.amount,
      "the FY2023 city government K-12 amount",
    );
    expect(Math.round(k12 / 1e6)).toBe(848);
    expect(band.justification).toContain("$848 million of $1,699 million in 2023");
  });

  it("names departments readably", () => {
    expect(agencyName("Parks & Recreation")).toBe("Parks and Recreation");
    expect(agencyName("CIVIC")).toBe("Civic (debt service)");
    expect(agencyName("Health and Human Services")).toBe("Health and Human Services");
    expect(agencyName("")).toBe("Department not recorded");
    for (const y of anc.years) {
      expect(firstOf(y.byAgency).name).toBe("General Government");
      expect(y.byAgency).toHaveLength(16);
    }
  });

  it("reads account labels, periods and capital funds", () => {
    expect(splitAccount("540120 : Contributions To School Dist")).toEqual({
      code: "540120",
      name: "Contributions To School Dist",
    });
    expect(splitAccount("0000540120")).toEqual({ code: "540120", name: "Account 540120" });
    expect(periodMonth(2024, 1)).toBe("2024-01");
    expect(periodMonth(2024, 12)).toBe("2024-12");
    expect(periodMonth(2024, 16)).toBe("2024-12");
    expect(() => periodMonth(2024, 17)).toThrow();
    expect(isCapitalProjectFund("441100 : ARDSA CIP Bond")).toBe(true);
    expect(isCapitalProjectFund("562200 : Disposal Utility CIP")).toBe(true);
    expect(isCapitalProjectFund("570900 : Don Young Port Capital Grant")).toBe(true);
    expect(isCapitalProjectFund("101000 : Areawide General")).toBe(false);
    expect(isCapitalProjectFund("540000 : Water Utility")).toBe(false);
  });

  it("shows rows without a vendor as not itemized, withholds people and lists only organizations", () => {
    expect(ancCleanName("")).toBe(NO_VENDOR_LABEL);
    expect(ancCleanName(null)).toBe(NO_VENDOR_LABEL);
    expect(ancCleanName("  GRAINGER  ")).toBe("GRAINGER");
    expect(classifyPayee(NO_VENDOR_LABEL, [], ANC_PRIVACY)).toEqual({
      bucket: "not_itemized",
      label: NO_VENDOR_LABEL,
    });
    expect(classifyPayee("Refunds", [], ANC_PRIVACY)).toEqual({
      bucket: "not_itemized",
      label: "Refunds",
    });
    // Names joining a business and a person (made-up examples).
    expect(ancPersonInName("Mary Johnson DBA Northern Lights Cleaning")).toBe(true);
    expect(ancPersonInName("Harbor Law LLC Robert Miller")).toBe(true);
    expect(ancPersonInName("Cengage Learning Inc dba Gale")).toBe(false);
    expect(ancPersonInName("EAN Holdings LLC DBA Commute with Enterprise")).toBe(false);
    expect(ancPersonInName("Chugach Electric Association Inc")).toBe(false);
    expect(ancPayeeType("Mary Johnson DBA Northern Lights Cleaning")).toBe(PERSON_IN_NAME_TYPE);
    expect(
      classifyPayee("Harbor Law LLC Robert Miller", [PERSON_IN_NAME_TYPE], ANC_PRIVACY),
    ).toMatchObject({ bucket: "individual", reason: "state_flag_individual" });
    expect(classifyPayee("Rosa Martinez", [], ANC_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "person_like_name",
    });
    expect(classifyPayee("Visit Anchorage", [], ANC_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("Key Government Finance", [], ANC_PRIVACY)).toMatchObject({
      kind: "organization",
      verified: true,
    });
    for (const y of anc.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.rows).toHaveLength(ANC.topPayees);
      expect(firstOf(y.payees.rows).name).toBe("Premera Blue Cross US Bank 1397");
      expect(y.payees.notItemized.labels).toContain(NO_VENDOR_LABEL);
      expect(y.payees.notItemized.amount).toBeGreaterThan(0.6 * y.total);
      for (const r of y.payees.rows)
        for (const n of r.originalNames) expect(ancPersonInName(n), n).toBe(false);
      expect(y.payees.individuals.payees).toBeGreaterThan(250);
      const log = must(
        anc.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "anc.redactionLog.years.find(…)",
      );
      expect(log.byReason.map((r) => r.reason)).toContain("person_like_name");
      expect(log.byReason.map((r) => r.reason)).toContain("state_flag_individual");
    }
  });

  it("builds the paged statistics queries it caches", () => {
    expect(ledgerPageUrl(2024, 2)).toContain(
      "groupByFieldsForStatistics=Business_Area,Fund,G_L_Account&orderByFields=Business_Area,Fund,G_L_Account&resultOffset=2000&resultRecordCount=2000",
    );
    expect(payeePageUrl(2024, 1)).toContain(
      "groupByFieldsForStatistics=Vendor_Name&orderByFields=Vendor_Name&resultOffset=0&resultRecordCount=2000",
    );
  });
});

interface Case {
  account: string;
  businessArea: string;
  fund: string;
  category: string;
  rule: string;
}

// Checked by hand against the accounts' funds, departments and payees, 2023-2025.
const CASES: Case[] = [
  {
    account: "540120 : Contributions To School Dist",
    businessArea: "General Government",
    fund: "101000 : Areawide General",
    category: "aid_to_schools",
    rule: "anc-school-district",
  },
  {
    account: "580530 : Transfer To Other Funds",
    businessArea: "General Government",
    fund: "101000 : Areawide General",
    category: "transfers_within_government",
    rule: "anc-transfers",
  },
  {
    account: "580510 : Munic Util Svc Assessment",
    businessArea: "Water Utility",
    fund: "540000 : Water Utility",
    category: "transfers_within_government",
    rule: "anc-transfers",
  },
  {
    account: "540300 : Fleet Equip Rental",
    businessArea: "Police Department",
    fund: "151000 : Anchorage Metro Police SA",
    category: "transfers_within_government",
    rule: "anc-transfers",
  },
  {
    account: "530380 : Other Professional Services",
    businessArea: "Health and Human Services",
    fund: "101000 : Areawide General",
    category: "contractors_and_it",
    rule: "anc-professional-services",
  },
  {
    account: "540640 : Contractual Svcs Other",
    businessArea: "Public Works",
    fund: "141000 : Anchorage Roads & Drainage SA",
    category: "contractors_and_it",
    rule: "anc-contracted-and-it",
  },
  {
    account: "580010 : Bond Principal",
    businessArea: "General Government",
    fund: "101000 : Areawide General",
    category: "debt_payments",
    rule: "anc-debt",
  },
  {
    account: "580020 : Bond Interest",
    businessArea: "Port",
    fund: "570000 : Don Young Port of Alaska Operating",
    category: "debt_payments",
    rule: "anc-debt",
  },
  {
    account: "560040 : Medical Claims",
    businessArea: "General Government",
    fund: "603000 : Medical/Dental Self Ins.",
    category: "insurance_and_claims",
    rule: "anc-insurance-and-claims",
  },
  {
    account: "560030 : Worker's Comp Claims",
    businessArea: "General Government",
    fund: "602000 : General Liability & Workers Comp",
    category: "insurance_and_claims",
    rule: "anc-insurance-and-claims",
  },
  {
    account: "540700 : Retirement Benefits",
    businessArea: "General Government",
    fund: "715000 : Police/Fire Retirement Trust",
    category: "pensions",
    rule: "anc-pensions",
  },
  {
    account: "501902 : OnBehalf Cont Pension Expense",
    businessArea: "Police Department",
    fund: "151000 : Anchorage Metro Police SA",
    category: "pensions",
    rule: "anc-pensions",
  },
  {
    account: "540100 : Donations to Non-Profit Org",
    businessArea: "General Government",
    fund: "206000 : Alcoholic Beverages Retail Sales Tax",
    category: "grants_to_organizations",
    rule: "anc-grants",
  },
  {
    account: "540110 : Cont Outside Org-Grant Funded",
    businessArea: "Health and Human Services",
    fund: "231900 : State Grant",
    category: "grants_to_organizations",
    rule: "anc-grants",
  },
  {
    account: "570155 : Building > $99,999",
    businessArea: "General Government",
    fund: "401800 : Areawide General CIP Contributions",
    category: "construction",
    rule: "anc-capital",
  },
  {
    account: "571240 : Intangible Lease Right to Use GASB 87 (Mod)",
    businessArea: "General Government",
    fund: "101000 : Areawide General",
    category: "other",
    rule: "anc-capital-asset-entries",
  },
  {
    account: "501901 : OPEB Expense GASB75",
    businessArea: "Water Utility",
    fund: "540000 : Water Utility",
    category: "other",
    rule: "anc-accounting-entries",
  },
  {
    account: "200050 : Goods Received/Invoice Received",
    businessArea: "Public Works",
    fund: "101000 : Areawide General",
    category: "other",
    rule: "anc-balance-sheet",
  },
  {
    account: "530180 : Legal-Other Settlement/Judge",
    businessArea: "General Government",
    fund: "602000 : General Liability & Workers Comp",
    category: "other",
    rule: "anc-settlements",
  },
  {
    account: "550080 : Public Utility Services",
    businessArea: "Public Works",
    fund: "141000 : Anchorage Roads & Drainage SA",
    category: "agency_operations",
    rule: "anc-operations",
  },
  {
    account: "511340 : Diesel Issues",
    businessArea: "Public Transportation",
    fund: "101000 : Areawide General",
    category: "agency_operations",
    rule: "anc-operations",
  },
  {
    account: "501100 : Medical/Dental",
    businessArea: "General Government",
    fund: "603000 : Medical/Dental Self Ins.",
    category: "insurance_and_claims",
    rule: "anc-benefit-insurance",
  },
];

describe("Anchorage categories", () => {
  it("has valid rules", () => {
    expect(() => checkRules(ANC_CATEGORY_RULES)).not.toThrow();
  });

  it.each(CASES)("$account ($businessArea, $fund) is $category", (c) => {
    expect(categoryOf(c)).toEqual({ category: c.category, rule: c.rule });
  });

  it("covers every rule holding over 1% of any year's dollars, and maps every account", () => {
    const tested = new Set(CASES.map((c) => c.rule));
    for (const y of anc.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const byRule = new Map<string, number>();
      for (const c of y.byCategory)
        for (const s of c.stateCategories) {
          expect(s.rule, `${y.fiscalYear} ${s.code}`).not.toBe("unmapped");
          byRule.set(s.rule, (byRule.get(s.rule) ?? 0) + Math.abs(s.amount));
        }
      for (const [rule, amount] of byRule)
        if (amount > 0.01 * y.total) expect(tested.has(rule), `${y.fiscalYear} ${rule}`).toBe(true);
    }
  });
});

describe.runIf(hasRaw(RAW))("Anchorage raw recompute", () => {
  type Attrs = Record<string, string | number | null>;
  const rows = (path: string): Attrs[] =>
    (read(path) as { features: { attributes: Attrs }[] }).features.map((f) => f.attributes);
  const cents = (v: string | number | null | undefined) => Math.round(Number(v ?? 0) * 100);

  it("sums the cached pages to each year's total", () => {
    for (const fy of YEARS) {
      const dir = join(RAW, `fy${fy}`);
      const files = readdirSync(dir);
      for (const kind of ["ledger", "payees", "months", "total"]) {
        let lines = 0;
        let total = 0;
        for (const f of files.filter((n) => n.startsWith(kind)))
          for (const r of rows(join(dir, f))) {
            lines += Number(r.lines ?? r.LINES);
            total += cents(r.total ?? r.TOTAL);
          }
        expect(lines, `${fy} ${kind}`).toBe(recordEntry(BY_HAND, fy).lines);
        expect(total, `${fy} ${kind}`).toBe(recordEntry(BY_HAND, fy).cents);
      }
    }
  }, 60_000);

  it("finds the scope change in the cached sums: 2023-2025 alike, 2018-2022 not, 2023's copy equal", () => {
    const years = rows(join(RAW, "years.json"));
    const pick = (fy: number, dup: string) =>
      years.filter((r) => r.Fiscal_Year === String(fy) && r.Duplicate === dup);
    for (const fy of YEARS) {
      const own = pick(fy, "No");
      expect(own).toHaveLength(1);
      expect(String(firstOf(own).SourceFile)).toMatch(/ YTD\.\d{4}\.xlsx$/);
      expect(Number(firstOf(own).lines)).toBe(recordEntry(BY_HAND, fy).lines);
      expect(cents(firstOf(own).total)).toBe(recordEntry(BY_HAND, fy).cents);
    }
    for (const fy of ANC_HELD_YEARS)
      expect(String(firstOf(pick(fy, "No")).SourceFile)).not.toMatch(/YTD/);
    const yes2023 = firstOf(pick(2023, "Yes"));
    expect(String(yes2023.SourceFile)).toBe("OD0606 Unaudited Expenditure Non-Payroll.2023.xlsx");
    expect([Number(yes2023.lines), cents(yes2023.total)]).toEqual([
      recordEntry(BY_HAND, 2023).lines,
      recordEntry(BY_HAND, 2023).cents,
    ]);
    // 2026: more rows than 2025 and rows flagged as duplicates.
    expect(Number(firstOf(pick(2026, "No")).lines)).toBeGreaterThan(
      2 * recordEntry(BY_HAND, 2025).lines * 0.95,
    );
    expect(pick(2026, "Yes")).toHaveLength(1);

    const scope = join(RAW, "scope");
    const gl = readdirSync(scope)
      .filter((f) => f.startsWith("gl-"))
      .flatMap((f) => rows(join(scope, f)));
    const vf = readdirSync(scope)
      .filter((f) => f.startsWith("vendor-funds-"))
      .flatMap((f) => rows(join(scope, f)));
    const balance = (fy: number) =>
      gl
        .filter((r) => r.Fiscal_Year === String(fy) && /^2\d{5} /.test(String(r.G_L_Account)))
        .reduce((s, r) => s + cents(r.total), 0);
    const capital = (fy: number) =>
      vf
        .filter(
          (r) =>
            r.Fiscal_Year === String(fy) &&
            (/^4\d{5} /.test(String(r.Fund)) || /\b(CIP|Capital)\b/i.test(String(r.Fund))),
        )
        .reduce((s, r) => s + cents(r.total), 0);
    for (const fy of YEARS) {
      expect(Math.abs(balance(fy)), `${fy}`).toBeLessThan(200_000_000);
      expect(Math.abs(capital(fy)), `${fy}`).toBeLessThan(100_000_000);
    }
    for (const fy of ANC_HELD_YEARS)
      expect(Math.max(balance(fy), capital(fy)), `${fy}`).toBeGreaterThan(5_000_000_000);
  }, 60_000);

  it("holds the cached files the manifest lists, with their sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "0203000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBeGreaterThan(25);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);
});
