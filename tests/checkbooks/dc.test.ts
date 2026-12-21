// The District of Columbia's checkbook (data/checkbooks/11.json): coverage, the table's own
// totals, the ACFR band, the Census state-and-local ratios, agency names, privacy of charter
// schools and people, category rules on reviewed cases, and totals recomputed from the cached
// statistics pages with a reader of this test's own. The shared file checks (schema, sources,
// names, redaction log, sums, unmapped share) are in data.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules } from "../../pipeline/checkbooks/lib/category-map.ts";
import { censusScopeFor, censusStateSpending } from "../../pipeline/checkbooks/lib/census.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { DC_CATEGORY_RULES } from "../../pipeline/checkbooks/dc/categories.ts";
import {
  DC,
  DC_ACFR_EXPENDITURES,
  DC_PRIVACY,
  dcCleanName,
} from "../../pipeline/checkbooks/dc/config.ts";
import { payeePageUrl, sqlString, totalUrl } from "../../pipeline/checkbooks/dc/fetch.ts";
import {
  agencyLabel,
  agencyName,
  categoryOf,
  fiscalMonths,
} from "../../pipeline/checkbooks/dc/run.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf, firstOf, lastOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const dc = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "11.json")));
const YEARS = [2017, 2018, 2019, 2020, 2021, 2022];

/** Yearly totals and lines summed by hand from the cached pages (a separate script, December 14, 2026). */
const BY_HAND: Readonly<Record<number, { lines: number; cents: number }>> = {
  2017: { lines: 191_399, cents: 797_440_705_683 },
  2018: { lines: 206_847, cents: 889_991_438_265 },
  2019: { lines: 209_223, cents: 899_396_332_922 },
  2020: { lines: 197_343, cents: 1_010_553_582_077 },
  2021: { lines: 214_028, cents: 1_100_941_798_492 },
  2022: { lines: 224_702, cents: 1_197_876_042_222 },
};

describe("District of Columbia", () => {
  it("covers FY2017 to FY2022, October-to-September years, exact to the cent", () => {
    expect(dc.placeId).toBe("11");
    expect(dc.state).toBe("DC");
    expect(dc.fiscalYearStartMonth).toBe(10);
    expect(dc.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(dc.coverage.missingYears).toEqual([]);
    expect(dc.coverage.latestCompleteYear).toBe(2022);
    expect(dc.coverage.sourceTotal).toBeUndefined();
    for (const y of dc.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `District fiscal year ${y.fiscalYear} (October ${y.fiscalYear - 1} to September ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      expect(y.monthly.months.map((m) => m.month)).toEqual(fiscalMonths(y.fiscalYear));
    }
  });

  it("leaves out FY2023 onward, when the table changes, and says why", () => {
    const excludes = dc.coverage.scope.excludes.join(" ");
    expect(excludes).toContain("From FY2023 the table changes");
    expect(excludes).toContain("transaction code 225");
    expect(excludes).toContain("payroll");
    expect(excludes).toContain("before FY2017");
    expect(dc.notes.join(" ")).toContain("Creative Commons Attribution 4.0");
  });

  it("equals the table's own count and sum every year, and every sum adds up", () => {
    const totals = dc.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = dc.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals and line counts summed by hand", () => {
    for (const y of dc.years) {
      const hand = recordEntry(BY_HAND, y.fiscalYear);
      expect(y.total, `${y.fiscalYear}`).toBe(Math.round(hand.cents / 100));
      expect(y.paymentCount, `${y.fiscalYear}`).toBe(hand.lines);
    }
  });

  it("sits in its ACFR band every year, and in its Census band against state-and-local spending, labeled so", () => {
    const acfr = dc.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS);
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(DC_ACFR_EXPENDITURES, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.55);
      expect(r.ratio).toBeLessThan(0.7);
    }
    // Census publishes the District only as state and local combined: the shared check compares
    // with that record (census.ts), and every check's note says so; recomputed from the place file.
    const place = read(join(ROOT, "data", "places", "11.json")) as {
      records: {
        scope: string;
        fiscalYear: number;
        spending: { total: { kind: string; amount?: number } };
      }[];
    };
    expect(
      place.records.some(
        (r) => r.scope === "state_government" && r.spending.total.kind === "value",
      ),
    ).toBe(false);
    expect(censusScopeFor(ROOT, "11")).toBe("state_and_local");
    expect(censusStateSpending(ROOT, "11", "state_government").size).toBe(0);
    const shared = censusStateSpending(ROOT, "11", "state_and_local");
    const checks = dc.reconciliation.filter((r) => r.check === "census_ratio");
    expect(checks.map((r) => r.fiscalYear)).toEqual(YEARS);
    const band = dc.coverage.censusRatioBand;
    for (const y of dc.years) {
      const census = must(
        must(
          place.records.find((r) => r.scope === "state_and_local" && r.fiscalYear === y.fiscalYear),
          "place.records.find(…)",
        ).spending.total.amount,
        "the state and local record",
      );
      expect(entryOf(shared, y.fiscalYear).amount).toBe(census);
      const ratio = y.total / census;
      expect(ratio).toBeGreaterThanOrEqual(band.min);
      expect(ratio).toBeLessThanOrEqual(band.max);
      expect(band.justification).toContain(`FY${y.fiscalYear} ${ratio.toFixed(2)}`);
      const check = must(
        checks.find((r) => r.fiscalYear === y.fiscalYear),
        "checks.find(…)",
      );
      expect(check.status).toBe("explained");
      expect(check.theirs).toBe(census);
      expect(check.sourceId).toBe(entryOf(shared, y.fiscalYear).sourceId);
      expect(check.note).toContain("Census state and local government general expenditure");
    }
    expect(band.justification).toContain("state and local government");
    // Every other state's place file still compares with its state government.
    for (const fips of ["09", "24", "27", "51"])
      expect(censusScopeFor(ROOT, fips)).toBe("state_government");
    expect(censusScopeFor(ROOT, "2404000")).toBe("city_government");
  });

  it("names agencies from their budget codes, and fixes the table's lost apostrophes", () => {
    const names = new Map([["HX0", "Not-for-profit Hospital Corp. Fund"]]);
    expect(agencyLabel("HX0", null, names)).toBe("Not-for-profit Hospital Corp. Fund");
    expect(agencyLabel("PX0", null, names)).toBe("Budget code PX0");
    expect(agencyLabel("HT0", " Department of  Health Care Finance ", names)).toBe(
      "Department of Health Care Finance",
    );
    expect(agencyName("Mayor?s Office of Legal Counsel")).toBe("Mayor's Office of Legal Counsel");
    expect(agencyName("Office of the People?s Counsel for the District of Columbia")).toBe(
      "Office of the People's Counsel for the District of Columbia",
    );
    const last = lastOf(dc.years);
    expect(firstOf(last.byAgency).name).toBe("Department of Health Care Finance");
    expect(last.byAgency.some((a) => a.name.includes("?"))).toBe(false);
  });

  it("writes out charter schools' PCS, withholds people and lists only organizations", () => {
    expect(dcCleanName("SEED,PCS")).toBe("SEED PUBLIC CHARTER SCHOOL");
    expect(dcCleanName("CARLOS ROSARIO INT'L,PCS")).toBe(
      "CARLOS ROSARIO INT'L PUBLIC CHARTER SCHOOL",
    );
    expect(dcCleanName("TWO RIVERS  PCS")).toBe("TWO RIVERS PUBLIC CHARTER SCHOOL");
    expect(dcCleanName("PCS WIRELESS SUPPLY")).toBe("PCS WIRELESS SUPPLY");
    expect(classifyPayee(dcCleanName("CESAR CHAVEZ PCS"), [], DC_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("PAYTON, MAURICE", [], DC_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "person_like_name",
    });
    // "DC" is the District, not a chiropractor's credential, unless a given name is present.
    for (const name of ["KIPP DC", "ROCKETSHIP ED DC PUB CHARTER", "METHODIST HOME OF DC"])
      expect(classifyPayee(name, [], DC_PRIVACY), name).toMatchObject({
        bucket: "candidate",
        verified: false,
      });
    for (const name of ["ROBERT FOR DC", "JOHN SMITH DC", "SMITH JOHN D.C."])
      expect(classifyPayee(name, [], DC_PRIVACY), name).toMatchObject({
        bucket: "individual",
        reason: "person_like_name",
      });
    expect(classifyPayee("REIMBURSEMENT PAYEE", [], DC_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "state_redacted",
    });
    expect(classifyPayee("AMERIHEALTH DISTRICT OF COLUMB", [], DC_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    for (const y of dc.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.rows).toHaveLength(DC.topPayees);
      expect(y.payees.individuals.payees).toBeGreaterThan(5_000);
      const log = must(
        dc.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "dc.redactionLog.years.find(…)",
      );
      expect(log.byReason.map((r) => r.reason)).toContain("person_like_name");
    }
  });

  it("builds the statistics queries it caches", () => {
    expect(totalUrl(2021)).toBe(
      `${DC.layerUrl}/query?where=FISCALYEAR%3D'2021'&outStatistics=${encodeURIComponent(
        JSON.stringify([
          { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "lines" },
          {
            statisticType: "sum",
            onStatisticField: "PAYMENTAMOUNT",
            outStatisticFieldName: "total",
          },
          {
            statisticType: "sum",
            onStatisticField: "VOUCHERAMOUNT",
            outStatisticFieldName: "vouchers",
          },
        ]),
      )}&f=json`,
    );
    expect(sqlString("CARLOS ROSARIO INT'L,PCS")).toBe("'CARLOS ROSARIO INT''L,PCS'");
    expect(decodeURIComponent(payeePageUrl(2020, "AME"))).toContain(
      "where=FISCALYEAR='2020' AND SUPPLIERNAME >= 'AME'",
    );
    expect(payeePageUrl(2020, null)).toContain(
      "groupByFieldsForStatistics=SUPPLIERNAME,AGENCYCODE,AGENCY_NAME,TRANSACTION_CODE,PAYMENTTYPE&orderByFields=SUPPLIERNAME,AGENCYCODE,AGENCY_NAME,TRANSACTION_CODE,PAYMENTTYPE",
    );
  });
});

interface Case {
  code: string;
  tc: string;
  payee: string;
  category: string;
  rule: string;
}

// Checked by hand against each agency's and transaction code's largest payees in FY2017-FY2022.
const CASES: Case[] = [
  {
    code: "HT0",
    tc: "242",
    payee: "AMERIHEALTH DISTRICT OF COLUMB",
    category: "medical_care",
    rule: "dc-medicaid",
  },
  {
    code: "HT0",
    tc: "231",
    payee: "U.S. DEPARTMENT OF HHS",
    category: "medical_care",
    rule: "dc-medicaid",
  },
  {
    code: "HT0",
    tc: "225",
    payee: "CONDUENT STATE HEALTHCARE",
    category: "contractors_and_it",
    rule: "dc-purchase-orders",
  },
  {
    code: "HT0",
    tc: "222",
    payee: "DC HEALTH BENEFIT EXCHANGE AUT",
    category: "transfers_within_government",
    rule: "dc-health-exchange",
  },
  {
    code: "GC0",
    tc: "222",
    payee: "KIPP DC",
    category: "aid_to_schools",
    rule: "dc-charter-schools",
  },
  {
    code: "KE0",
    tc: "231",
    payee: "WASH METRO AREA TRANSIT AUTH",
    category: "aid_to_local_governments",
    rule: "dc-wmata",
  },
  {
    code: "FD0",
    tc: "231",
    payee: "THE NORTHERN TRUST COMPANY",
    category: "pensions",
    rule: "dc-pension-contributions",
  },
  {
    code: "GX0",
    tc: "231",
    payee: "THE NORTHERN TRUST COMPANY",
    category: "pensions",
    rule: "dc-pension-contributions",
  },
  {
    code: "AM0",
    tc: "225",
    payee: "GILBANE BUILDING COMPANY",
    category: "construction",
    rule: "dc-construction-agencies",
  },
  {
    code: "KA0",
    tc: "225",
    payee: "CAPITOL PAVING OF DC INC",
    category: "construction",
    rule: "dc-construction-agencies",
  },
  {
    code: "KA0",
    tc: "222",
    payee: "SUPERIOR COURT OF DC",
    category: "construction",
    rule: "dc-transportation-court-deposits",
  },
  {
    code: "AM0",
    tc: "222",
    payee: "POTOMAC ELECTRIC POWER CO",
    category: "agency_operations",
    rule: "dc-direct-payments",
  },
  {
    code: "PO0",
    tc: "222",
    payee: "JP MORGAN CHASE BANK, NA",
    category: "agency_operations",
    rule: "dc-direct-payments",
  },
  {
    code: "GD0",
    tc: "242",
    payee: "FRIENDSHIP PCS",
    category: "aid_to_schools",
    rule: "dc-osse-schools",
  },
  {
    code: "GD0",
    tc: "242",
    payee: "CENTRONIA, INC.",
    category: "aid_to_individuals",
    rule: "dc-osse-children",
  },
  {
    code: "GD0",
    tc: "222",
    payee: "DELAWARE STATE UNIVERSITY",
    category: "aid_to_individuals",
    rule: "dc-osse-tuition-grants",
  },
  {
    code: "HY0",
    tc: "222",
    payee: "DC HOUSING AUTHORITY",
    category: "aid_to_individuals",
    rule: "dc-rent-subsidy",
  },
  {
    code: "JA0",
    tc: "222",
    payee: "DC HOUSING AUTHORITY",
    category: "aid_to_individuals",
    rule: "dc-human-services-housing",
  },
  {
    code: "JA0",
    tc: "242",
    payee: "WILLIAM C. SMITH & CO.",
    category: "aid_to_individuals",
    rule: "dc-human-services-assistance",
  },
  {
    code: "JA0",
    tc: "225",
    payee: "THE COMMUNITY PARTNERSHIP",
    category: "contractors_and_it",
    rule: "dc-purchase-orders",
  },
  {
    code: "RL0",
    tc: "242",
    payee: "NATIONAL CENTER FOR CHILDREN A",
    category: "aid_to_individuals",
    rule: "dc-foster-care",
  },
  {
    code: "BG0",
    tc: "242",
    payee: "OCCUPATIONAL HEALTH CENTER SW",
    category: "insurance_and_claims",
    rule: "dc-workers-compensation",
  },
  {
    code: "ZH0",
    tc: "222",
    payee: "FORT MYER CONSTRUCTION CORPO",
    category: "other",
    rule: "dc-settlements",
  },
  {
    code: "ID0",
    tc: "231",
    payee: "DOWNTOWN BID CORPORATION",
    category: "grants_to_organizations",
    rule: "dc-business-improvement-districts",
  },
  {
    code: "UZ0",
    tc: "225",
    payee: "BENNING CORRIDOR TITLEHOLDER,",
    category: "grants_to_organizations",
    rule: "dc-housing-finance",
  },
  {
    code: "EZ0",
    tc: "231",
    payee: "WASHINGTON CONVENTION AND SPOR",
    category: "transfers_within_government",
    rule: "dc-district-instrumentalities",
  },
  {
    code: "HX0",
    tc: "231",
    payee: "NOT-FOR-PROFIT HOSPITAL CORP.",
    category: "transfers_within_government",
    rule: "dc-district-instrumentalities",
  },
  {
    code: "BN0",
    tc: "222",
    payee: "MONTGOMERY COUNTY OFC OF EMERG",
    category: "aid_to_local_governments",
    rule: "dc-homeland-security-governments",
  },
  {
    code: "BN0",
    tc: "222",
    payee: "GEORGETOWN UNIVERSITY",
    category: "grants_to_organizations",
    rule: "dc-homeland-security-grants",
  },
  {
    code: "FO0",
    tc: "225",
    payee: "THE DISTRICT OF COLUMBIA BAR",
    category: "grants_to_organizations",
    rule: "dc-grant-agencies",
  },
  {
    code: "JA0",
    tc: "222",
    payee: "UDC - OFFICE OF THE CFO",
    category: "higher_education",
    rule: "dc-higher-education",
  },
  {
    code: "TO0",
    tc: "225",
    payee: "DELL COMPUTER CORP",
    category: "contractors_and_it",
    rule: "dc-purchase-orders",
  },
  {
    code: "DL0",
    tc: "242",
    payee: "PAYTON, MAURICE",
    category: "agency_operations",
    rule: "dc-agency-systems",
  },
];

describe("District of Columbia category rules", () => {
  it("have unique ids and conditions", () => {
    expect(() => checkRules(DC_CATEGORY_RULES)).not.toThrow();
  });

  it.each(CASES.map((c) => [`${c.code}-${c.tc} ${c.rule}`, c] as const))("%s", (_l, c) => {
    expect(categoryOf({ agencyCode: c.code, transactionCode: c.tc, supplier: c.payee })).toEqual({
      category: c.category,
      rule: c.rule,
    });
  });

  it("cover every rule holding over 1% of a year's dollars", () => {
    const tested = new Set(CASES.map((c) => c.rule));
    for (const y of dc.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const byRule = new Map<string, number>();
      for (const c of y.byCategory)
        for (const s of c.stateCategories) byRule.set(s.rule, (byRule.get(s.rule) ?? 0) + s.amount);
      for (const [rule, amount] of byRule)
        if (amount > 0.01 * y.total) expect(tested, `FY${y.fiscalYear} ${rule}`).toContain(rule);
    }
  });
});

// Re-read the cached statistics pages with this test's own reader: the keyset pages of each year,
// the rows of each page's last supplier taken from the next page, summed in cents.
const RAW = join(ROOT, DC.rawDir);
describe.runIf(hasRaw(RAW))("District of Columbia raw files", () => {
  it("recompute every year's lines and total from the cached pages", () => {
    for (const fy of YEARS) {
      const dir = join(RAW, `fy${fy}`);
      const pages = readdirSync(dir)
        .filter((f) => /^payees-\d{3}\.json$/.test(f))
        .sort();
      let lines = 0;
      let cents = 0;
      pages.forEach((p, i) => {
        const rows = (
          read(join(dir, p)) as {
            features: { attributes: { SUPPLIERNAME: string; LINES: number; TOTAL: number } }[];
          }
        ).features.map((f) => f.attributes);
        const lastName = lastOf(rows).SUPPLIERNAME;
        for (const r of rows) {
          if (i < pages.length - 1 && r.SUPPLIERNAME === lastName) continue;
          lines += r.LINES;
          cents += Math.round(r.TOTAL * 100);
        }
      });
      expect(lines, `FY${fy} lines`).toBe(recordEntry(BY_HAND, fy).lines);
      expect(cents, `FY${fy} cents`).toBe(recordEntry(BY_HAND, fy).cents);
      const total = firstOf(
        (
          read(join(dir, "total.json")) as {
            features: { attributes: { LINES: number; TOTAL: number } }[];
          }
        ).features,
      ).attributes;
      expect(total.LINES).toBe(lines);
      expect(Math.round(total.TOTAL * 100)).toBe(cents);
    }
  }, 60_000);

  it("match the manifest's sha256 for every cached file", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "11.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBeGreaterThan(100);
    for (const e of manifest.entries) {
      const path = join(ROOT, e.path);
      if (!hasRaw(path)) continue;
      expect((await hashFile(path)).sha256, e.path).toBe(e.sha256);
    }
  }, 60_000);
});
