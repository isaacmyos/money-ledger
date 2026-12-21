// The City of Las Vegas's checkbook (data/checkbooks/3240000.json): coverage, the newest copy of
// the checkbook in a table that holds many, the copy's own totals, the ACFR and Census bands,
// department names, program labels and privacy, category rules on reviewed cases, and totals
// recomputed from the cached statistics pages with a reader of this test's own. The shared file
// checks (schema, sources, names, redaction log, sums, unmapped share) are in data.test.ts.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules } from "../../pipeline/checkbooks/lib/category-map.ts";
import { censusScopeFor } from "../../pipeline/checkbooks/lib/census.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { LV_CATEGORY_RULES } from "../../pipeline/checkbooks/nv-las-vegas/categories.ts";
import {
  LATEST_LOAD,
  LV,
  LV_ACFR,
  LV_ACFR_EXPENDITURES,
  LV_PRIVACY,
  ONE_TIME_LABEL,
  PREVIOUS_LOADS,
  lvPrivacy,
} from "../../pipeline/checkbooks/nv-las-vegas/config.ts";
import {
  ledgerPageUrl,
  payeePageUrl,
  totalUrl,
  yearWhere,
} from "../../pipeline/checkbooks/nv-las-vegas/fetch.ts";
import {
  agencyName,
  categoryOf,
  fiscalMonths,
} from "../../pipeline/checkbooks/nv-las-vegas/run.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const RAW = join(ROOT, LV.rawDir);
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const lv = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "3240000.json")));
const YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026];

/** Yearly totals and lines read by hand from the cached total queries (December 14, 2026). */
const BY_HAND: Readonly<Record<number, { lines: number; cents: number }>> = {
  2015: { lines: 28_815, cents: 24_016_460_711 },
  2016: { lines: 29_325, cents: 27_893_225_172 },
  2017: { lines: 32_781, cents: 26_015_371_116 },
  2018: { lines: 29_247, cents: 28_438_183_380 },
  2019: { lines: 30_059, cents: 28_658_258_416 },
  2020: { lines: 34_708, cents: 38_386_673_241 },
  2021: { lines: 27_952, cents: 34_721_734_981 },
  2022: { lines: 30_080, cents: 36_569_805_458 },
  2023: { lines: 37_079, cents: 41_012_622_852 },
  2024: { lines: 30_530, cents: 45_582_642_941 },
  2025: { lines: 31_627, cents: 61_682_155_752 },
  2026: { lines: 29_066, cents: 44_223_072_359 },
};

describe("Las Vegas", () => {
  it("covers FY2015 to FY2026, July-to-June years, exact to the cent", () => {
    expect(lv.placeId).toBe("3240000");
    expect(lv.state).toBe("NV");
    expect(lv.fiscalYearStartMonth).toBe(7);
    expect(lv.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(lv.coverage.missingYears).toEqual([]);
    expect(lv.coverage.latestCompleteYear).toBe(2026);
    for (const y of lv.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      expect(y.monthly.months.map((m) => m.month)).toEqual(fiscalMonths(y.fiscalYear));
    }
    expect(fiscalMonths(2026)[0]).toBe("2025-07");
    expect(fiscalMonths(2026)[11]).toBe("2026-06");
  });

  it("reads only the newest copy of the checkbook, and says why", () => {
    expect(LATEST_LOAD.first).toBe(PREVIOUS_LOADS[0].last + 1);
    expect(PREVIOUS_LOADS[0].first).toBe(PREVIOUS_LOADS[1].last + 1);
    const notes = lv.notes.join(" ");
    expect(notes).toContain("holds its checkbook many times over");
    expect(notes).toContain("29,001,162 rows");
    expect(notes).toContain("OBJECTID 205,901,954 to 206,286,648");
    expect(notes).toContain("states no license");
    const excludes = lv.coverage.scope.excludes.join(" ");
    expect(excludes).toContain("payroll");
    expect(excludes).toContain("FY2027");
    for (const fy of YEARS) {
      expect(yearWhere(fy)).toBe(
        `OBJECTID>=205901954 AND OBJECTID<=206286648 AND FISCAL_YEAR='${fy}'`,
      );
      expect(decodeURIComponent(totalUrl(fy))).toContain(`where=${yearWhere(fy)}&`);
    }
  });

  it("equals the copy's own count and sum, and the copy before it, every year", () => {
    const totals = lv.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const copies = lv.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(copies.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(copies.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = lv.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals and line counts read by hand", () => {
    for (const y of lv.years) {
      const hand = recordEntry(BY_HAND, y.fiscalYear);
      expect(y.total, `${y.fiscalYear}`).toBe(Math.round(hand.cents / 100));
      expect(y.paymentCount, `${y.fiscalYear}`).toBe(hand.lines);
    }
  });

  it("sits in its ACFR and Census bands every year", () => {
    const acfr = lv.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2016 && y <= 2025));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(LV_ACFR_EXPENDITURES, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.3);
      expect(r.ratio).toBeLessThan(0.55);
    }
    expect(censusScopeFor(ROOT, "3240000")).toBe("city_government");
    const census = lv.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    const band = lv.coverage.censusRatioBand;
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(band.min);
      expect(r.ratio).toBeLessThanOrEqual(band.max);
      expect(band.justification).toContain(
        `FY${r.fiscalYear} ${must(r.ratio, "r.ratio").toFixed(2)}`,
      );
    }
  });

  it("names departments readably and combines the City's two spellings", () => {
    expect(agencyName("PUBLIC WORKS")).toBe("Public Works");
    expect(agencyName("Public Works")).toBe("Public Works");
    expect(agencyName("PRC - PARKS RECREATION AND CULTURAL AFFAIRS S")).toBe(
      "Parks, Recreation and Cultural Affairs",
    );
    expect(agencyName("DEPARTMENT OF FIRE AND RESCUE")).toBe("Department of Fire and Rescue");
    expect(agencyName("")).toBe("Department not recorded");
    for (const y of lv.years) {
      const pw = y.byAgency.filter((a) => a.name === "Public Works");
      expect(pw).toHaveLength(1);
      expect(firstOf(y.byAgency).name).toBe("Public Works");
    }
  });

  it("shows the City's program labels as not itemized, withholds people and lists only organizations", () => {
    for (const label of [
      "CLV BUILDING AND SAFETY REFUND OR",
      "CLV RENT ASSIST OR",
      "OCA REFUND OR",
    ])
      expect(ONE_TIME_LABEL.test(label), label).toBe(true);
    for (const name of ["CLV STRONG START ACADEMY ELEMENTARY SCHOOLS INC", "CITY OF LAS VEGAS"])
      expect(ONE_TIME_LABEL.test(name), name).toBe(false);
    const privacy = lvPrivacy(["CLV RENT ASSIST OR", "NV ENERGY"]);
    expect(privacy.bulkLabels).toEqual(["CLV RENT ASSIST OR"]);
    expect(classifyPayee("CLV RENT ASSIST OR", [], privacy)).toEqual({
      bucket: "not_itemized",
      label: "CLV RENT ASSIST OR",
    });
    expect(classifyPayee("Rosa Martinez", [], LV_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "person_like_name",
    });
    expect(classifyPayee("BROWN AND CALDWELL", [], LV_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("LAS VEGAS CONVENTION & VISITORS AUTH", [], LV_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
      verified: true,
    });
    expect(classifyPayee("HOVANEC ETHNEY", [], LV_PRIVACY)).not.toMatchObject({
      verified: true,
    });
    for (const y of lv.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.rows).toHaveLength(LV.topPayees);
      expect(y.payees.rows.some((r) => ONE_TIME_LABEL.test(r.name))).toBe(false);
      expect(y.payees.notItemized.labels.length).toBeGreaterThan(0);
      expect(y.payees.notItemized.labels.every((l) => ONE_TIME_LABEL.test(l))).toBe(true);
      expect(y.payees.individuals.payees).toBeGreaterThan(500);
      const log = must(
        lv.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "lv.redactionLog.years.find(…)",
      );
      expect(log.byReason.map((r) => r.reason)).toContain("person_like_name");
    }
  });

  it("builds the paged statistics queries it caches", () => {
    expect(ledgerPageUrl(2024, 2)).toContain(
      "groupByFieldsForStatistics=DEPARTMENT,EXPENDITURE_ACTIVITY_TYPE,FUND_TYPE&orderByFields=DEPARTMENT,EXPENDITURE_ACTIVITY_TYPE,FUND_TYPE&resultOffset=2000&resultRecordCount=2000",
    );
    expect(payeePageUrl(2024, 1)).toContain(
      "groupByFieldsForStatistics=VENDOR&orderByFields=VENDOR&resultOffset=0&resultRecordCount=2000",
    );
  });
});

interface Case {
  activity: string;
  department: string;
  fund: string;
  category: string;
  rule: string;
}

// Checked by hand against the activity types' departments, funds and largest payees, FY2015-FY2026.
const CASES: Case[] = [
  {
    activity: "Medical Insurance",
    department: "HUMAN RESOURCES",
    fund: "EMPLOYEE BENEFIT FUND",
    category: "insurance_and_claims",
    rule: "lv-insurance",
  },
  {
    activity: "Claims Paid",
    department: "HUMAN RESOURCES",
    fund: "WORKERS COMP",
    category: "insurance_and_claims",
    rule: "lv-insurance",
  },
  {
    activity: "Other Professional Services",
    department: "PUBLIC WORKS",
    fund: "GENERAL FUND",
    category: "contractors_and_it",
    rule: "lv-professional-services",
  },
  {
    activity: "Maintenance Of Software",
    department: "INNOVATION AND TECHNOLOGY",
    fund: "COMPUTER SERVICES",
    category: "contractors_and_it",
    rule: "lv-professional-services",
  },
  {
    activity: "Room Tax greater than 75 Rooms 5%",
    department: "CITY WIDE",
    fund: "COLLECTIONS/ DEPOSITS AGENCY",
    category: "other",
    rule: "lv-room-taxes-for-others",
  },
  {
    activity: "State Room Tax",
    department: "CITY WIDE",
    fund: "COLLECTIONS/ DEPOSITS AGENCY",
    category: "other",
    rule: "lv-room-taxes-for-others",
  },
  {
    activity: "Admin Assessments Payable",
    department: "CITY WIDE",
    fund: "MUNICIPAL COURT BAIL AND RESTITUTION",
    category: "other",
    rule: "lv-collections-for-others",
  },
  {
    activity: "Buildings",
    department: "PUBLIC WORKS",
    fund: "CITY FACILITIES CPF",
    category: "construction",
    rule: "lv-capital",
  },
  {
    activity: "Roadways",
    department: "PUBLIC WORKS",
    fund: "ROAD & FLOOD CPF",
    category: "construction",
    rule: "lv-capital",
  },
  {
    activity: "Sewer Plant Improvements",
    department: "PUBLIC WORKS",
    fund: "SANITATION CONSTRUCTION FUND",
    category: "construction",
    rule: "lv-capital",
  },
  {
    activity: "Vehicles",
    department: "Public Works",
    fund: "CITY EQUIPMENT ACQUISITION",
    category: "construction",
    rule: "lv-capital",
  },
  {
    activity: "Contracts Payable - Non Interest Earning",
    department: "CITY WIDE",
    fund: "ROAD & FLOOD CPF",
    category: "construction",
    rule: "lv-contract-retention",
  },
  {
    activity: "C.L.V Non - Capital Expenditures",
    department: "PUBLIC WORKS",
    fund: "ROAD & FLOOD CPF",
    category: "construction",
    rule: "lv-noncapital-projects",
  },
  {
    activity: "C.L.V Non - Capital Expenditures",
    department: "ECONOMIC AND URBAN DEVELOPMENT",
    fund: "SPECIAL PROGRAMS",
    category: "other",
    rule: "lv-miscellaneous",
  },
  {
    activity: "Electricity",
    department: "Public Works",
    fund: "GENERAL FUND",
    category: "agency_operations",
    rule: "lv-operations",
  },
  {
    activity: "P.Card Liability",
    department: "CITY WIDE",
    fund: "GENERAL FUND",
    category: "agency_operations",
    rule: "lv-operations",
  },
  {
    activity: "Medical Services",
    department: "DEPARTMENT OF PUBLIC SAFETY",
    fund: "GENERAL FUND",
    category: "medical_care",
    rule: "lv-jail-medical",
  },
  {
    activity: "Drawdown Requests",
    department: "Neighborhood Services",
    fund: "H.O.P.W.A. GRANT",
    category: "grants_to_organizations",
    rule: "lv-hud-drawdowns",
  },
  {
    activity: "General Contributions",
    department: "ECONOMIC AND URBAN DEVELOPMENT",
    fund: "Performing Arts Center",
    category: "grants_to_organizations",
    rule: "lv-contributions",
  },
  {
    activity: "Contributions To Other Governments",
    department: "Neighborhood Services",
    fund: "COVID-19 S.R.F.",
    category: "aid_to_local_governments",
    rule: "lv-other-governments",
  },
  {
    activity: "Direct Client Services",
    department: "Neighborhood Services",
    fund: "COVID-19 S.R.F.",
    category: "aid_to_individuals",
    rule: "lv-aid-to-people",
  },
  {
    activity: "T.I.F Note Interest",
    department: "DEPARTMENT OF FINANCE",
    fund: "L.V.R.A. DEBT SERVICE",
    category: "debt_payments",
    rule: "lv-debt",
  },
  {
    activity: "Settlements & Judgements",
    department: "DEPARTMENT OF FINANCE",
    fund: "LIABILITY INSURANCE AND PROPERTY DAMAGE",
    category: "other",
    rule: "lv-settlements",
  },
  {
    activity: "Customer Deposits",
    department: "CITY WIDE",
    fund: "SUMMERLIN S.I.D. AGENCY",
    category: "other",
    rule: "lv-refunds-and-deposits",
  },
  {
    activity: "Dues L.V.F.F.A",
    department: "CITY WIDE",
    fund: "DEDUCTION & INSURANCE AGENCY",
    category: "agency_operations",
    rule: "lv-payroll-withholdings",
  },
  {
    activity: "P.E.R.S",
    department: "CITY WIDE",
    fund: "GENERAL FUND",
    category: "pensions",
    rule: "lv-pensions",
  },
  {
    activity: "Other Miscellaneous Expenses",
    department: "OFFICE OF STRATEGIC INITIATIVES",
    fund: "COVID-19 S.R.F.",
    category: "other",
    rule: "lv-miscellaneous",
  },
];

describe("Las Vegas categories", () => {
  it("has valid rules", () => {
    expect(() => checkRules(LV_CATEGORY_RULES)).not.toThrow();
  });

  it.each(CASES)("$activity ($department, $fund) is $category", (c) => {
    expect(categoryOf(c)).toEqual({ category: c.category, rule: c.rule });
  });

  it("covers every rule holding over 1% of any year's dollars", () => {
    const tested = new Set(CASES.map((c) => c.rule));
    for (const y of lv.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const byRule = new Map<string, number>();
      for (const c of y.byCategory)
        for (const s of c.stateCategories) byRule.set(s.rule, (byRule.get(s.rule) ?? 0) + s.amount);
      for (const [rule, amount] of byRule)
        if (amount > 0.01 * y.total) expect(tested.has(rule), `${y.fiscalYear} ${rule}`).toBe(true);
    }
  });
});

describe.runIf(hasRaw(RAW))("Las Vegas raw recompute", () => {
  type Attrs = Record<string, string | number | null>;
  const rows = (path: string): Attrs[] =>
    (read(path) as { features: { attributes: Attrs }[] }).features.map((f) => f.attributes);
  const cents = (v: string | number | null | undefined) => Math.round(Number(v ?? 0) * 100);

  it("sums the cached pages to each year's total, and the three copies agree", () => {
    for (const y of lv.years) {
      const dir = join(RAW, `fy${y.fiscalYear}`);
      const files = readdirSync(dir);
      for (const kind of ["ledger", "payees", "months"]) {
        let lines = 0;
        let total = 0;
        for (const f of files.filter((n) => n.startsWith(kind)))
          for (const r of rows(join(dir, f))) {
            lines += Number(r.lines ?? r.LINES);
            total += cents(r.total ?? r.TOTAL);
          }
        expect(lines, `${y.fiscalYear} ${kind}`).toBe(recordEntry(BY_HAND, y.fiscalYear).lines);
        expect(total, `${y.fiscalYear} ${kind}`).toBe(recordEntry(BY_HAND, y.fiscalYear).cents);
      }
    }
    const loads = readdirSync(join(RAW, "loads")).map((f) =>
      Object.fromEntries(
        rows(join(RAW, "loads", f))
          .filter((r) => Number(r.FISCAL_YEAR) <= LV.lastYear)
          .map((r) => [String(r.FISCAL_YEAR), `${r.lines}/${cents(r.total)}`]),
      ),
    );
    expect(loads).toHaveLength(3);
    expect(loads[1]).toEqual(loads[0]);
    expect(loads[2]).toEqual(loads[0]);
  }, 60_000);

  it("holds the cached files the manifest lists, with their sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "3240000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBeGreaterThan(60);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it.runIf(hasRaw(join(ROOT, LV_ACFR.path)))(
    "reads the ACFR's total expenditures from the cached report",
    () => {
      const page = execFileSync(
        "pdftotext",
        [
          "-layout",
          "-f",
          String(LV_ACFR.pdfPage),
          "-l",
          String(LV_ACFR.pdfPage),
          join(ROOT, LV_ACFR.path),
          "-",
        ],
        { encoding: "utf8" },
      );
      expect(page).toContain("CHANGES IN FUND BALANCES OF GOVERNMENTAL FUNDS");
      const line = must(
        page.split("\n").find((l) => l.startsWith("Total expenditures")),
        "page.split('\n').find(…)",
      );
      const values = [...line.matchAll(/[\d,]{5,}/g)].map((m) => Number(m[0].replace(/,/g, "")));
      expect(values).toEqual(Object.values(LV_ACFR_EXPENDITURES));
    },
    60_000,
  );
});
