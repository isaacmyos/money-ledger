// Boston's checkbook (data/checkbooks/2507000.json): coverage, the portal's own totals, the Census
// and ACFR bands, category rules on reviewed cases, and totals recomputed from the cached CSVs with
// a reader of this test's own. The shared file checks (schema, sources, names, redaction log, sums,
// Census band, unmapped share) are in data.test.ts.
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { BOS_CATEGORY_RULES } from "../../pipeline/checkbooks/ma-boston/categories.ts";
import {
  BOS,
  BOS_ACFR,
  BOS_RESOURCES,
  acfrPage,
} from "../../pipeline/checkbooks/ma-boston/config.ts";
import { bosAmount, headerKey } from "../../pipeline/checkbooks/ma-boston/fetch.ts";
import { agencyName } from "../../pipeline/checkbooks/ma-boston/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const bos = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "2507000.json")));
const YEARS = Array.from({ length: 15 }, (_, i) => 2012 + i);

describe("Boston", () => {
  it("covers FY2012 to FY2026, July to June, exact to the published cents", () => {
    expect(bos.placeId).toBe("2507000");
    expect(bos.fiscalYearStartMonth).toBe(7);
    expect(bos.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(bos.coverage.missingYears).toEqual([]);
    expect(bos.coverage.latestCompleteYear).toBe(2026);
    for (const y of bos.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      // Nothing is not_reported: categories, payees and months exist every year.
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      // FY2021's file has no lines entered in July 2020.
      const expected = Array.from({ length: 12 }, (_, i) => {
        const m = ((6 + i) % 12) + 1;
        return `${m >= 7 ? y.fiscalYear - 1 : y.fiscalYear}-${String(m).padStart(2, "0")}`;
      }).filter((m) => !(y.fiscalYear === 2021 && m === "2020-07"));
      expect(y.monthly.months.map((m) => m.month)).toEqual(expected);
    }
  });

  it("equals the portal's datastore total every year it holds the whole file", () => {
    const totals = bos.reconciliation.filter((r) => r.check === "source_total");
    // FY2024's datastore copy holds 8,750 of the file's 134,562 lines: no independent total.
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y !== 2024));
    expect(totals.every((r) => r.status === "pass")).toBe(true);
    expect(recordEntry(BOS_RESOURCES, 2024).datastore).toBe("partial");
    expect(
      must(
        totals.find((r) => r.fiscalYear === 2025),
        "totals.find(…)",
      ).note,
    ).toMatch(/twice/);
    const sums = bos.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals summed by hand from the CSVs (a separate script, 2026-12-12)", () => {
    // Python Decimal sums of Monetary Amount over every line of each file, rounded to the dollar.
    const byHand: Record<number, number> = {
      2012: 1_115_162_412,
      2016: 1_100_997_766,
      2021: 1_339_432_280,
      2023: 1_245_898_506,
      2024: 1_402_469_237,
      2025: 1_482_640_301,
      2026: 1_370_139_851,
    };
    for (const [fy, total] of Object.entries(byHand))
      expect(
        must(
          bos.years.find((y) => y.fiscalYear === Number(fy)),
          "bos.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = bos.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    const acfr = bos.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2016 && y <= 2025));
    for (const r of [...census, ...acfr]) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.2);
      expect(r.ratio).toBeLessThan(0.36);
    }
    for (const r of acfr)
      expect(r.theirs).toBe(recordEntry(BOS_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
    const band = bos.coverage.censusRatioBand;
    expect([band.min, band.max]).toEqual([0.15, 0.45]);
  });

  it("logs people paid by name every year", () => {
    for (const y of bos.years) {
      const log = must(
        bos.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "bos.redactionLog.years.find(…)",
      );
      const people = must(
        log.byReason.find((r) => r.reason === "person_like_name"),
        "log.byReason.find(…)",
      );
      // Boston pays refunds, stipends and settlements to people by name every year.
      expect(people.payees, `${y.fiscalYear}`).toBeGreaterThan(1000);
      if ("rows" in y.payees) expect(y.payees.individuals.amount).toBeGreaterThan(10_000_000);
    }
  });

  it("reads amounts written in scientific notation as published", () => {
    expect(bosAmount("1.53E+07")).toEqual({
      cents: 1_530_000_000,
      scientific: true,
      halfStepCents: 5_000_000,
    });
    expect(bosAmount("9.94E+07").cents).toBe(9_940_000_000);
    expect(bosAmount("-1234.5")).toEqual({ cents: -123_450, scientific: false, halfStepCents: 0 });
    const noted = bos.years.filter((y) => y.notes.some((n) => n.includes("scientific notation")));
    expect(noted.map((y) => y.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2020));
  });

  it("names departments readably and maps the three header styles to one", () => {
    expect(agencyName("Treas Dept - Treasury Division")).toBe(
      "Treasury Department, Treasury Division",
    );
    expect(agencyName("Dpt of Innovation & Technology")).toBe(
      "Department of Innovation and Technology",
    );
    expect(agencyName("Parks & Recreation Department")).toBe("Parks and Recreation Department");
    expect(headerKey("Month(Number)")).toBe(headerKey("month_number"));
    expect(headerKey("c6_Digit_Org_Name")).toBe(headerKey("6 Digit Org Name"));
    expect(headerKey("﻿Voucher".replace("﻿", ""))).toBe("voucher");
    const fy2026 = must(
      bos.years.find((y) => y.fiscalYear === 2026),
      "bos.years.find(…)",
    );
    expect(firstOf(fy2026.byAgency).name).toBe("Boston Public Schools");
  });
});

describe("Boston categories", () => {
  checkRules(BOS_CATEGORY_RULES);
  const cases: [string, string, string, string, string][] = [
    // [account, description, payee (pattern input only), payee type, expected category]
    [
      "54602",
      "HealthIns Prem Active",
      "Harvard Pilgrim Health Care, Inc",
      "organization",
      "insurance_and_claims",
    ],
    ["54601", "HealthIns Claims", "Tufts Associated Health", "unknown", "insurance_and_claims"],
    [
      "52922",
      "ContServ Construction Capital",
      "Shawmut Design and Construction",
      "unknown",
      "construction",
    ],
    [
      "57101",
      "Acquisitio Land/Buildings",
      "585 Commercial Street LLC",
      "organization",
      "construction",
    ],
    ["52907", "ContServ Other", "Boston Public Health Commn.", "government", "contractors_and_it"],
    [
      "52805",
      "TransTrvl Controlled Choice",
      "TRANSDEV SERVICES. INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "52301",
      "CntrtEduc Services/Tuitions",
      "The May Institute, Inc.",
      "organization",
      "contractors_and_it",
    ],
    [
      "52501",
      "WasteRmvl Collection",
      "Capitol Waste Services, Inc.",
      "organization",
      "contractors_and_it",
    ],
    [
      "52401",
      "SnowRmvl Contracted  Service",
      "Fleming Bros Inc",
      "organization",
      "contractors_and_it",
    ],
    ["52403", "SnowRmvl Supplies", "Eastern Minerals", "organization", "agency_operations"],
    ["52604", "RepairMnt Bldg Other", "ENE Systems, Inc.", "organization", "agency_operations"],
    ["52202", "Utilities Electric", "NStar Electric", "unknown", "agency_operations"],
    [
      "55001",
      "AutoEquip Motor Vehic Purchase",
      "Colonial Ford Inc",
      "organization",
      "agency_operations",
    ],
    [
      "7.00E+02",
      "Print Expense & Supplies",
      "G.A. Blanco & Sons Inc.",
      "organization",
      "agency_operations",
    ],
    [
      "54906",
      "Current Software Licen/Maint",
      "Carahsoft Technology Corp.",
      "organization",
      "contractors_and_it",
    ],
    [
      "56804",
      "Refunding Principal",
      "U.S.Bank National Association",
      "organization",
      "debt_payments",
    ],
    [
      "55401",
      "L/P Debt Principal",
      "Banc of America Leasing & Capital, LLC",
      "organization",
      "debt_payments",
    ],
    [
      "52926",
      "ContServ Loans",
      "Quincy Heights Limited Partnership",
      "organization",
      "debt_payments",
    ],
    [
      "52940",
      "Subreceipt Contract  Services",
      "Pine Street Inn, Inc.",
      "organization",
      "grants_to_organizations",
    ],
    [
      "52925",
      "ContServ Grants",
      "Boston Public Health Commn.",
      "government",
      "aid_to_local_governments",
    ],
    ["52941", "Subreceipt Grants", "a person", "person", "aid_to_individuals"],
    [
      "59101",
      "Award/Gift Trust Fund",
      "Boston Foundation",
      "organization",
      "grants_to_organizations",
    ],
    [
      "59301",
      "TrustClear Other",
      "Boston Public Library",
      "organization",
      "transfers_within_government",
    ],
    ["59301", "TrustClear Other", "NEPC, LLC", "organization", "contractors_and_it"],
    ["56201", "Special Appr Other", "TD Equipment Finance, Inc.", "organization", "debt_payments"],
    [
      "56201",
      "Special Appr Other",
      "Alliant Insurance Services, Inc.",
      "organization",
      "insurance_and_claims",
    ],
    [
      "56201",
      "Special Appr Other",
      "Verizon Wireless(Cellco Partnership)",
      "unknown",
      "agency_operations",
    ],
    ["56201", "Special Appr Other", "AFSCME Housing Trust", "unknown", "other"],
    ["56026", "Civil Rights Discrimrimination", "Corso Law, LLC", "organization", "other"],
  ];
  it.each(cases)("%s %s (%s, %s) → %s", (code, name, payee, payeeType, expected) => {
    expect(
      mapCategory(BOS_CATEGORY_RULES, { code, name, agency: "", program: payee, payeeType })
        .category,
    ).toBe(expected);
  });
});

describe("Boston raw files", () => {
  const raw = join(ROOT, BOS.rawDir);
  /** This test's own reader: the amount is the last column, unquoted, on each record's last line. */
  async function recount(path: string): Promise<{ lines: number; cents: bigint }> {
    let lines = 0;
    let cents = 0n;
    let header = true;
    const rl = createInterface({ input: createReadStream(path, { encoding: "latin1" }) });
    for await (const line of rl) {
      if (header) {
        header = false;
        expect(line.toLowerCase()).toMatch(/monetary.amount\s*$/);
        continue;
      }
      const m = /,(-?)(\d+)(?:\.(\d+))?(?:E\+(\d+))?\s*$/i.exec(line);
      if (!m) continue; // the first part of a record whose quoted field holds a line break
      lines += 1;
      let c = BigInt(capture(m, 2)) * 100n + BigInt((m[3] ?? "").padEnd(2, "0").slice(0, 2));
      if (m[4])
        c =
          BigInt(`${m[2]}${m[3] ?? ""}`) * 10n ** BigInt(Number(m[4]) - (m[3] ?? "").length) * 100n;
      cents += m[1] ? -c : c;
    }
    return { lines, cents };
  }
  it.runIf(hasRaw(raw))(
    "matches every year's total and line count recomputed from the cached CSVs",
    async () => {
      for (const y of bos.years) {
        const r = recordEntry(BOS_RESOURCES, y.fiscalYear);
        const { lines, cents } = await recount(join(raw, `fy${y.fiscalYear}`, r.file));
        expect(lines, `${y.fiscalYear} lines`).toBe(y.paymentCount);
        expect(Number((cents + 50n) / 100n), `${y.fiscalYear}`).toBe(y.total);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw))(
    "has cached files that match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "2507000.json"),
        manifestSchema,
      );
      expect(manifest.entries).toHaveLength(2 * YEARS.length + 1);
      for (const e of manifest.entries) {
        expect(e.path.startsWith(`${BOS.rawDir}/`)).toBe(true);
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw) && hasCommand("pdftotext"))(
    "reads each audited total from the cached ACFR's ten-year table",
    () => {
      const pdf = join(raw, "acfr", BOS_ACFR.file);
      const page = (p: number) =>
        execFileSync("pdftotext", ["-layout", "-f", `${p}`, "-l", `${p}`, pdf, "-"], {
          encoding: "utf8",
        });
      expect(page(acfrPage(2025))).toContain("CHANGES IN FUND BALANCES OF GOVERNMENTAL FUNDS");
      for (const [fy, t] of Object.entries(BOS_ACFR.totalExpendituresThousands))
        expect(page(acfrPage(Number(fy))), fy).toContain(t.toLocaleString("en-US"));
    },
  );
});
