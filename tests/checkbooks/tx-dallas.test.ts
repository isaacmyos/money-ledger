// Dallas's checkbook (data/checkbooks/4819000.json): coverage, the portal's own totals, the Census
// and ACFR bands, employee and cardholder vendor codes, payee names written for a named person,
// dotted legal forms, category rules on reviewed cases, and totals recomputed from the cached query
// results with a reader of this test's own. The shared file checks (schema, sources, names,
// redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { DALLAS_CATEGORY_RULES } from "../../pipeline/checkbooks/tx-dallas/categories.ts";
import {
  CARDHOLDER_TYPE,
  DALLAS,
  DALLAS_ACFR,
  EMPLOYEE_TYPE,
  ON_BEHALF_TYPE,
  dallasCleanName,
  dallasOnBehalfOfPerson,
  dallasPayeeType,
  dallasVendorCodeType,
} from "../../pipeline/checkbooks/tx-dallas/config.ts";
import { dallasQueries } from "../../pipeline/checkbooks/tx-dallas/fetch.ts";
import {
  NO_DEPARTMENT,
  agencyName,
  payeeKind,
  periodMonth,
} from "../../pipeline/checkbooks/tx-dallas/run.ts";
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
const dallas = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "4819000.json")));
const YEARS = Array.from({ length: 11 }, (_, i) => 2016 + i);

describe("Dallas", () => {
  it("covers FY2016 to FY2026, October to September, exact to the published cents", () => {
    expect(dallas.placeId).toBe("4819000");
    expect(dallas.state).toBe("TX");
    expect(dallas.fiscalYearStartMonth).toBe(10);
    expect(dallas.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(dallas.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2015]);
    expect(dallas.coverage.latestCompleteYear).toBe(2026);
    for (const y of dallas.years) {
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
    for (const n of dallas.notes) expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    for (const m of dallas.coverage.missingYears) expect(m.reason).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("equals the portal's own total every year, and every sum adds up", () => {
    const totals = dallas.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = dallas.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // The portal's totals on December 14, 2026 (sum(chksubtot) grouped by fy on x5ih-idh7).
    const portal: Record<number, number> = {
      2016: 1_026_063_196,
      2020: 1_288_199_314,
      2025: 2_098_803_419,
      2026: 2_125_103_654,
    };
    for (const [fy, total] of Object.entries(portal))
      expect(
        must(
          dallas.years.find((y) => y.fiscalYear === Number(fy)),
          "dallas.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = dallas.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2023));
    expect([dallas.coverage.censusRatioBand.min, dallas.coverage.censusRatioBand.max]).toEqual([
      0.2, 0.5,
    ]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.3);
      expect(r.ratio).toBeLessThan(0.36);
    }
    const acfr = dallas.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(
        recordEntry(DALLAS_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000,
      );
      expect(r.sourceId).toBe(must(acfrReportFor(DALLAS_ACFR, r.fiscalYear), "report").id);
      expect(r.ratio).toBeGreaterThan(0.5);
      expect(r.ratio).toBeLessThan(0.7);
    }
    expect(acfrReportFor(DALLAS_ACFR, 2016)?.id).toBe("dallas-acfr-fy2024");
    expect(acfrReportFor(DALLAS_ACFR, 2025)).toBeUndefined();
  });

  it("names departments and counts people only as payments to individuals", () => {
    expect(agencyName("")).toBe(NO_DEPARTMENT);
    expect(agencyName(" Water  Utilities ")).toBe("Dallas Water Utilities");
    expect(agencyName("Dallas Police Dept")).toBe("Dallas Police Department");
    expect(agencyName("Aviation")).toBe("Aviation");
    for (const y of dallas.years) {
      expect(y.byAgency.some((a) => a.name === "Dallas Water Utilities")).toBe(true);
      const log = must(
        dallas.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "dallas.redactionLog.years.find(…)",
      );
      expect(
        must(
          log.byReason.find((r) => r.reason === "person_like_name"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(1_000);
      expect(
        must(
          log.byReason.find((r) => r.reason === "state_flag_individual"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(300);
      if (!("rows" in y.payees)) continue;
      for (const r of y.payees.rows)
        for (const n of [r.name, ...r.originalNames]) {
          expect(classifyName(n).kind, n).not.toBe("person");
          expect(dallasOnBehalfOfPerson(n), n).toBe(false);
        }
    }
  });

  it("queries one fiscal year at a time, by fy", () => {
    const q = dallasQueries(2025);
    expect(q.ledger.where).toBe("fy = 2025");
    expect(q.total.group).toEqual(["fy", "doc_type"]);
    expect(periodMonth(2025, 1)).toBe("2024-10");
    expect(periodMonth(2025, 3)).toBe("2024-12");
    expect(periodMonth(2025, 12)).toBe("2025-09");
    expect(periodMonth(2025, 13)).toBe("2025-09");
    expect(dateInWords("2024-10-01")).toBe("October 1, 2024");
    expect(DALLAS.crawlDelayMs).toBeGreaterThanOrEqual(1000);
  });
});

describe("Dallas payees (invented names)", () => {
  it("reads employee and purchasing-card vendor codes as people", () => {
    expect(dallasVendorCodeType("EMP123456")).toBe(EMPLOYEE_TYPE);
    expect(dallasVendorCodeType("881234")).toBe(EMPLOYEE_TYPE);
    expect(dallasVendorCodeType("PCDWU001")).toBe(CARDHOLDER_TYPE);
    expect(dallasVendorCodeType("VS0000012345")).toBeNull();
    expect(dallasVendorCodeType("244607")).toBeNull();
    expect(dallasVendorCodeType("MVORM001")).toBeNull();
    expect(dallasPayeeType("ACME SUPPLY INC", "EMP100001")).toBe(EMPLOYEE_TYPE);
    expect(payeeKind("Quimby Supply Co", "PCDPD001")).toBe("person");
  });

  it("joins dotted legal forms, but not after a given name without a comma", () => {
    expect(dallasCleanName("QUIMBY BRIDGE & ROAD, L.P.")).toBe("QUIMBY BRIDGE & ROAD, LP");
    expect(dallasCleanName("Zephyr and Quill, L.L.P.")).toBe("Zephyr and Quill, LLP");
    expect(dallasCleanName("Zephyr Holdings I, L. P")).toBe("Zephyr Holdings I, LP");
    expect(dallasCleanName("ZEPHYR PAVING L.L.C.")).toBe("ZEPHYR PAVING LLC");
    expect(dallasCleanName("QUIMBY JANE L.P.")).toBe("QUIMBY JANE L.P.");
    expect(dallasCleanName("ZEPHYR CONSTRUCTORS INC ^")).toBe("ZEPHYR CONSTRUCTORS INC");
    expect(dallasCleanName("  Zephyr   Works ")).toBe("Zephyr Works");
  });

  it("counts payments made for, or jointly with, a named person as individuals", () => {
    const person = [
      ["Law Offices of Zephyr f/b/o Jane Quimby", "MVORM001"],
      ["Zephyr Mutual Insurance a/s/o Jane Quimby", "MVORM001"],
      ["Zephyr Law Trust Account in trust for Jane Quimby", "VS0000000001"],
      ["Jane Quimby and Zephyr Law, PLLC", "MVORM001"],
      ["JUAN JOSE & MARIA QUIMBY", "MVORM001"],
      ["Zephyr Law Group and Jane Quimby", "MVORM001"],
      ["ZEPHYR PROPERTIES C/O JANE QUIMBY", "VS0000000001"],
    ];
    for (const [name, code] of person) {
      expect(dallasOnBehalfOfPerson(must(name, "name"), code), name).toBe(true);
      expect(dallasPayeeType(must(name, "name"), must(code, "code")), name).toBe(ON_BEHALF_TYPE);
    }
    const organization = [
      ["ZEPHYR BRIDGE & ROAD, L.P.", "505455"],
      ["Zephyr and Quill Associates, Inc", "165323"],
      ["ZEPHYR GUARDIAN PRODUCTS", "VS0000000001"],
      ["QUILL & ZEPHYR INC", "MVORM001"],
    ];
    for (const [name, code] of organization)
      expect(dallasOnBehalfOfPerson(must(name, "name"), code), name).toBe(false);
  });
});

describe("Dallas categories", () => {
  it("has unique rule ids, each with a condition", () => {
    expect(() => checkRules(DALLAS_CATEGORY_RULES)).not.toThrow();
  });

  // Rows checked by hand against the City's objects and their largest payees (FY2016-FY2026).
  const cases: [code: string, name: string, group: string, payee: string, category: string][] = [
    ["4599", "Other Improvements-other than Building", "RC", "organization", "construction"],
    ["4510", "Strts Roadwys Hiwy Alleys", "RC", "organization", "construction"],
    ["4210", "Property Purchase Price", "RC", "organization", "construction"],
    ["4740", "Motor Vehicles Cap", "RC", "organization", "construction"],
    ["4860", "Books", "RC", "organization", "construction"],
    ["3072", "Contractor Service Fees", "QV", "organization", "contractors_and_it"],
    ["3070", "Professional Services", "QV", "organization", "contractors_and_it"],
    ["3099", "Misc Special Services", "QV", "unknown", "contractors_and_it"],
    ["3034", "Public Improvement District Mgmt Fee", "QV", "organization", "contractors_and_it"],
    ["3438", "Software Maint Fee", "QV", "organization", "contractors_and_it"],
    ["3994", "Outside Temps/Staffing", "QV", "organization", "contractors_and_it"],
    ["3083", "Ww Treatment- Tra", "QV", "government", "contractors_and_it"],
    ["1510", "Temporary Help Svcs", "PS", "organization", "contractors_and_it"],
    ["2998", "Inventory Purchase", "QM", "organization", "agency_operations"],
    ["2998", "Inventory Purchase", "QV", "organization", "agency_operations"],
    ["2200", "Chemical Medical Surgical", "QM", "organization", "agency_operations"],
    ["3210", "Repair&Maint Ser Bldg Etc", "QV", "organization", "agency_operations"],
    ["3363", "Reimb-Vehicle Use,Parking", "QV", "person", "agency_operations"],
    ["1111", "Cell Phone Stipend", "PS", "person", "agency_operations"],
    ["3016", "Economic Development Grant", "QV", "organization", "grants_to_organizations"],
    ["3019", "Section 380 Grant Expense", "QV", "unknown", "grants_to_organizations"],
    ["3016", "Economic Development Grant", "QV", "government", "aid_to_local_governments"],
    ["3511", "Contri, Gratuities&Reward", "QV", "person", "aid_to_individuals"],
    ["3350", "Rents/Rental Assistance Pgm", "QV", "organization", "aid_to_individuals"],
    ["3100", "Homeowner Repair/Reconstruction", "QV", "organization", "aid_to_individuals"],
    ["3079", "Appraisal Dist Support", "QV", "government", "aid_to_local_governments"],
    ["3532", "Payment To Dart", "QV", "government", "aid_to_local_governments"],
    ["3310", "Insurance", "QV", "organization", "insurance_and_claims"],
    [
      "3552",
      "Pymts To Voluntary Benefits, dental, Vision Service Plan",
      "QV",
      "organization",
      "insurance_and_claims",
    ],
    ["355C", "Voluntary Pmts Employee Dental", "QV", "organization", "insurance_and_claims"],
    ["3567", "Aarp Premium Pymts", "QV", "organization", "insurance_and_claims"],
    ["3015", "Development Loans", "QV", "organization", "debt_payments"],
    ["354A", "Loan Payments", "WA", "organization", "debt_payments"],
    ["3032", "Arbitrage Rebate Liability Pay", "WB", "government", "debt_payments"],
    ["3702", "Master Lease Expense", "QV", "organization", "debt_payments"],
    ["3690", "Miscellaneous Transfers", "TR", "government", "transfers_within_government"],
    ["3521", "Judgements & Damages", "QV", "person", "other"],
    ["3155", "Custodial Fund Payments", "QV", "government", "other"],
    ["5110", "Refunds", "RE", "person", "other"],
  ];

  it.each(cases)("%s %s (%s, %s) is %s", (code, name, group, payee, category) => {
    const mapped = mapCategory(DALLAS_CATEGORY_RULES, {
      code,
      name,
      agency: "",
      program: group,
      payeeType: payee,
    });
    expect(mapped.category).toBe(category);
  });

  it("maps every object, and the largest categories are what the objects say", () => {
    for (const y of dallas.years) {
      const cats = y.byCategory;
      if (!Array.isArray(cats)) continue;
      const amount = (c: string) =>
        must(
          cats.find((x) => x.category === c),
          "cats.find(…)",
        ).amount;
      for (const c of cats)
        for (const s of c.stateCategories)
          expect(s.rule, `${s.code} ${s.name}`).not.toBe("unmapped");
      // Capital outlay is the largest category every year, then contracted services and
      // running the City; there are no pensions or medical programs in the register.
      expect(amount("construction")).toBeGreaterThan(amount("contractors_and_it"));
      expect(amount("contractors_and_it") + amount("agency_operations")).toBeGreaterThan(
        0.3 * y.total,
      );
      expect(amount("pensions")).toBe(0);
      expect(amount("medical_care")).toBe(0);
    }
  });
});

/** Every record of a CSV file, with quoted fields (commas, quotes and line breaks inside). */
function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = must(text[i], "character i of text");
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Whole cents of a decimal string, by string arithmetic. */
function cents(text: string): bigint {
  if (text === "") return 0n;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = (negative ? text.slice(1) : text).split(".");
  const value = BigInt(must(whole, "whole")) * 100n + BigInt((frac + "00").slice(0, 2));
  return negative ? -value : value;
}

const RAW = join(ROOT, DALLAS.rawDir);
const QUERIES = ["ledger", "payees", "monthly", "total"];

describe.runIf(hasRaw(RAW))("Dallas raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "4819000.json"),
      manifestSchema,
    );
    expect(manifest.entries.length).toBe(QUERIES.length * YEARS.length + 1);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("add up to each year's total and line count, read with this test's own reader", () => {
    for (const fy of YEARS) {
      const dir = join(RAW, `fy${fy}`);
      const files = readdirSync(dir);
      const y = must(
        dallas.years.find((x) => x.fiscalYear === fy),
        "dallas.years.find(…)",
      );
      for (const name of QUERIES) {
        const s = { cents: 0n, records: 0 };
        for (const file of files.filter((f) => f.startsWith(`${name}-p`)).sort()) {
          const [header, ...rows] = csvRows(readFileSync(join(dir, file), "utf8"));
          const amount = must(header, "header").indexOf("total_amount");
          const records = must(header, "header").indexOf("records");
          for (const r of rows) {
            s.cents += cents(itemAt(r, amount));
            s.records += Number(r[records]);
          }
        }
        expect(Number((s.cents + 50n) / 100n), `FY${fy} ${name}`).toBe(y.total);
        expect(s.records, `FY${fy} ${name} lines`).toBe(y.paymentCount);
      }
    }
  }, 60_000);
});
