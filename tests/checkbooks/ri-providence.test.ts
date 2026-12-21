// Providence's checkbook (data/checkbooks/4459000.json): coverage, the portal's own totals, the
// Census and ACFR bands, names joined with a person's, account names split from numbers, category
// rules on reviewed cases, and totals recomputed from the cached query results with a reader of
// this test's own. The shared file checks (schema, sources, names, redaction log, sums, Census
// band, unmapped share) are in data.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { PROVIDENCE_CATEGORY_RULES } from "../../pipeline/checkbooks/ri-providence/categories.ts";
import {
  JOINT_PERSON_TYPE,
  PROVIDENCE,
  PROVIDENCE_ACFR,
  providenceJointPerson,
  providencePayeeType,
} from "../../pipeline/checkbooks/ri-providence/config.ts";
import { providenceQueries } from "../../pipeline/checkbooks/ri-providence/fetch.ts";
import {
  NO_SERVICE,
  agencyName,
  payeeKind,
  periodMonth,
  splitExpense,
} from "../../pipeline/checkbooks/ri-providence/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { acfrReportFor } from "../../pipeline/checkbooks/lib/acfr.ts";
import { dateInWords } from "../../shared/months.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const providence = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "4459000.json")));
const YEARS = Array.from({ length: 10 }, (_, i) => 2017 + i);

describe("Providence", () => {
  it("covers FY2017 to FY2026, July to June, exact to the published cents", () => {
    expect(providence.placeId).toBe("4459000");
    expect(providence.state).toBe("RI");
    expect(providence.fiscalYearStartMonth).toBe(7);
    expect(providence.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(providence.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2015, 2016]);
    expect(providence.coverage.latestCompleteYear).toBe(2026);
    for (const y of providence.years) {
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
      // Notes a reader sees write dates in words.
      for (const n of y.notes) expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
    for (const n of providence.notes) expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    for (const m of providence.coverage.missingYears)
      expect(m.reason).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("equals the portal's own total every year, and every sum adds up", () => {
    const totals = providence.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = providence.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // The portal's totals on December 14, 2026 (sum(amount) grouped by fiscal_year on u4ks-kiwa).
    const portal: Record<number, number> = {
      2017: 190_496_376,
      2020: 190_372_008,
      2024: 311_898_253,
      2026: 306_451_779,
    };
    for (const [fy, total] of Object.entries(portal))
      expect(
        must(
          providence.years.find((y) => y.fiscalYear === Number(fy)),
          "providence.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = providence.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    expect([
      providence.coverage.censusRatioBand.min,
      providence.coverage.censusRatioBand.max,
    ]).toEqual([0.15, 0.45]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.2);
      expect(r.ratio).toBeLessThan(0.3);
    }
    const acfr = providence.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2025));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(
        recordEntry(PROVIDENCE_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000,
      );
      expect(r.sourceId).toBe(must(acfrReportFor(PROVIDENCE_ACFR, r.fiscalYear), "report").id);
      expect(r.ratio).toBeGreaterThan(0.18);
      expect(r.ratio).toBeLessThan(0.28);
    }
    expect(acfrReportFor(PROVIDENCE_ACFR, 2016)?.id).toBe("providence-acfr-fy2025");
    expect(acfrReportFor(PROVIDENCE_ACFR, 2026)).toBeUndefined();
  });

  it("names services and counts people only as payments to individuals", () => {
    expect(agencyName("")).toBe(NO_SERVICE);
    expect(agencyName("Prov. Public Schools")).toBe("Providence Public Schools");
    expect(agencyName("Retiree Benefits Fund 892 (Alt-fund)")).toBe("Retiree Benefits Fund 892");
    expect(agencyName("COMMUNITY DEVELPMT BLOCK GRANT (Alt-fund)")).toBe(
      "Community Development Block Grant Fund",
    );
    expect(agencyName("Parks  Mary E. Sharpe Fund (Alt-fund)")).toBe("Parks Mary E. Sharpe Fund");
    expect(agencyName("Public Safety")).toBe("Public Safety");
    for (const y of providence.years) {
      expect(firstOf(y.byAgency).name).toBe("Providence Public Schools");
      const log = must(
        providence.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "providence.redactionLog.years.find(…)",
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
      ).toBeGreaterThan(10);
      if (!("rows" in y.payees)) continue;
      for (const r of y.payees.rows)
        for (const n of [r.name, ...r.originalNames]) {
          expect(classifyName(n).kind, n).not.toBe("person");
          expect(providenceJointPerson(n), n).toBe(false);
        }
    }
  });

  it("queries one fiscal year at a time and never reads the invoice description", () => {
    const q = providenceQueries(2025);
    expect(q.ledger.where).toBe("fiscal_year = 2025");
    expect(q.total.group).toEqual([
      "fiscal_year",
      "entry_type",
      "payment_method",
      "payment_status",
    ]);
    for (const query of Object.values(q))
      for (const part of [...query.select, ...(query.group ?? []), ...query.order])
        expect(part).not.toMatch(/description/i);
    expect(periodMonth(2025, 1)).toBe("2024-07");
    expect(periodMonth(2025, 6)).toBe("2024-12");
    expect(periodMonth(2025, 12)).toBe("2025-06");
    expect(dateInWords("2024-07-01")).toBe("July 1, 2024");
    expect(PROVIDENCE.crawlDelayMs).toBeGreaterThanOrEqual(1000);
  });
});

describe("Providence payees (invented names)", () => {
  it("counts a name joined with a person's name as an individual", () => {
    for (const name of ["56 ZEPHYR ASSOC & JOHN QUIMBY, JR", "ZEPHYR PROPERTIES AND MARY QUIMBY"]) {
      expect(providenceJointPerson(name), name).toBe(true);
      expect(providencePayeeType(name), name).toBe(JOINT_PERSON_TYPE);
      expect(payeeKind(name), name).toBe("person");
    }
    for (const name of ["QUIMBY & ZEPHYR, LLP", "ZEPHYR SUPPLY & EQUIPMENT CO", "ZEPHYR INC"])
      expect(providenceJointPerson(name), name).toBe(false);
  });

  it("splits account numbers from names", () => {
    expect(splitExpense("Tuition to Charter Schools (55660)")).toEqual({
      code: "55660",
      name: "Tuition to Charter Schools",
    });
    expect(splitExpense("SMALL TOOLS   SHOP SUPPLIES (54042)")).toEqual({
      code: "54042",
      name: "SMALL TOOLS SHOP SUPPLIES",
    });
    expect(splitExpense("")).toEqual({ code: "(none)", name: "(none)" });
  });
});

describe("Providence categories", () => {
  it("has unique rule ids, each with a condition", () => {
    expect(() => checkRules(PROVIDENCE_CATEGORY_RULES)).not.toThrow();
  });

  // Rows checked by hand against the accounts' largest payees (FY2017-FY2026).
  const cases: [code: string, name: string, payee: string, category: string][] = [
    ["55660", "Tuition to Charter Schools", "organization", "aid_to_schools"],
    ["55630", "Tuition to Private Sources", "organization", "aid_to_schools"],
    ["55610", "Tuition to Other School Districts within the State", "government", "aid_to_schools"],
    ["54203", "Custodial Services", "organization", "contractors_and_it"],
    ["55111", "Transportation Contractors", "organization", "contractors_and_it"],
    ["55701", "Food Service Contractors", "organization", "contractors_and_it"],
    ["53402", "GARBAGE PICK UP", "organization", "contractors_and_it"],
    ["53402", "Legal Services", "unknown", "contractors_and_it"],
    [
      "53222",
      "Web-based Supplemental Instructional Programs",
      "organization",
      "contractors_and_it",
    ],
    ["52020", "REFUSE PROCESSING", "government", "contractors_and_it"],
    ["52250", "PROGRAM EXPENSE", "organization", "grants_to_organizations"],
    ["52250", "PROGRAM EXPENSE", "person", "aid_to_individuals"],
    ["55125", "GRANT EXPENDITURES", "government", "aid_to_local_governments"],
    ["52711", "WORKFORCE I.T.A.", "organization", "aid_to_individuals"],
    ["51450", "PLAN 65 MEDICARE PREMIUMS", "organization", "insurance_and_claims"],
    ["51499", "SCHOOL DEPARTMENT ADMIN FEES", "organization", "insurance_and_claims"],
    ["52730", "Worker's Compensation Medical (Self Insured)", "person", "insurance_and_claims"],
    ["55020", "ANNUITY RESERVE - OPTION FOUR", "organization", "pensions"],
    ["52203", "Teacher/Admin Pension - ERSRI (Defined Benefit)", "government", "pensions"],
    ["52203", "INTEREST PAYMENTS - MASTER LEASES", "organization", "debt_payments"],
    ["52202", "PRINCIPAL PAYMENTS -  MASTER LEASES", "organization", "debt_payments"],
    ["57309", "Technology-Related Hardware", "organization", "construction"],
    ["52886", "STRUCTURES & IMPROVEMENTS", "organization", "construction"],
    ["56101", "General Supplies and Materials", "organization", "agency_operations"],
    ["52430", "HEAT & LIGHT & POWER", "organization", "agency_operations"],
    ["52911", "MAIN & SERVICE", "organization", "agency_operations"],
    ["52120", "FEES NOT CLASSIFIED", "government", "agency_operations"],
    ["52705", "TUITION", "organization", "agency_operations"],
    ["50150", "ELECTION OFFICIALS", "person", "agency_operations"],
    ["52192", "PAY OF CLAIMS & DAMAGES", "person", "other"],
    ["59891", "TRANSFER TO ACTIVE MEDICAL INS FUND", "government", "transfers_within_government"],
  ];

  it.each(cases)("%s %s (%s) is %s", (code, name, payee, category) => {
    const mapped = mapCategory(PROVIDENCE_CATEGORY_RULES, {
      code,
      name,
      agency: "",
      program: "",
      payeeType: payee,
    });
    expect(mapped.category).toBe(category);
  });

  it("maps every account, and the largest categories are what the accounts say", () => {
    for (const y of providence.years) {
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
      // The schools' contracts (custodial, buses, food service) make contracted services the
      // largest category every year; charter and special-education tuition is next.
      expect(amount("contractors_and_it")).toBeGreaterThan(0.3 * y.total);
      expect(amount("aid_to_schools")).toBeGreaterThan(0.15 * y.total);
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

const RAW = join(ROOT, PROVIDENCE.rawDir);
const QUERIES = ["ledger", "payees", "monthly", "total"];

describe.runIf(hasRaw(RAW))("Providence raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "4459000.json"),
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
        providence.years.find((x) => x.fiscalYear === fy),
        "providence.years.find(…)",
      );
      for (const name of QUERIES) {
        const s = { cents: 0n, records: 0 };
        for (const file of files.filter((f) => f.startsWith(`${name}-p`)).sort()) {
          const [header, ...rows] = csvRows(readFileSync(join(dir, file), "utf8"));
          expect(header, `${file} has no description column`).not.toContain("description");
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
