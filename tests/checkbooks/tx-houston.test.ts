// Houston's checkbook (data/checkbooks/4835000.json): coverage, the portal's own totals, the Census
// and ACFR bands, the folding of vendor-account lines, category rules on reviewed cases, and totals
// recomputed from the cached CSVs with a reader of this test's own. The shared file checks (schema,
// sources, names, redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { HOU_CATEGORY_RULES } from "../../pipeline/checkbooks/tx-houston/categories.ts";
import {
  HOU,
  HOU_ACFR,
  HOU_RESOURCES,
  acfrPage,
  csvFileName,
  glLabel,
  houCleanName,
} from "../../pipeline/checkbooks/tx-houston/config.ts";
import { clearingDate } from "../../pipeline/checkbooks/tx-houston/fetch.ts";
import { agencyName, prorate, sumYear } from "../../pipeline/checkbooks/tx-houston/run.ts";
import { testDir } from "../support/temp.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const hou = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "4835000.json")));
const YEARS = Array.from({ length: 9 }, (_, i) => 2018 + i);

describe("Houston", () => {
  it("covers FY2018 to FY2026, July to June, exact to the published cents", () => {
    expect(hou.placeId).toBe("4835000");
    expect(hou.state).toBe("TX");
    expect(hou.fiscalYearStartMonth).toBe(7);
    expect(hou.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(hou.coverage.missingYears).toEqual([]);
    expect(hou.coverage.latestCompleteYear).toBe(2026);
    for (const y of hou.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const expected = Array.from({ length: 12 }, (_, i) => {
        const m = ((6 + i) % 12) + 1;
        return `${m >= 7 ? y.fiscalYear - 1 : y.fiscalYear}-${String(m).padStart(2, "0")}`;
      });
      expect(y.monthly.months.map((m) => m.month)).toEqual(expected);
    }
  });

  it("equals the portal's datastore total every year, and every sum adds up", () => {
    const totals = hou.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = hou.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals summed by hand from the CSVs (a separate script, 2026-12-12)", () => {
    // Python Decimal sums of Amount over every line of each file, rounded to the dollar.
    const byHand: Record<number, number> = {
      2018: 4_701_753_816,
      2019: 4_764_986_713,
      2020: 5_242_634_289,
      2021: 6_255_002_772,
      2022: 5_920_325_384,
      2023: 6_037_397_790,
      2024: 6_093_347_525,
      2026: 7_048_668_430,
    };
    for (const [fy, total] of Object.entries(byHand))
      expect(
        must(
          hou.years.find((y) => y.fiscalYear === Number(fy)),
          "hou.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
    // Lines per file (Python csv module).
    expect(
      must(
        hou.years.find((y) => y.fiscalYear === 2018),
        "hou.years.find(…)",
      ).paymentCount,
    ).toBe(255_781);
    expect(
      must(
        hou.years.find((y) => y.fiscalYear === 2026),
        "hou.years.find(…)",
      ).paymentCount,
    ).toBe(271_696);
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = hou.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.9);
      expect(r.ratio).toBeLessThan(1.25);
    }
    expect([hou.coverage.censusRatioBand.min, hou.coverage.censusRatioBand.max]).toEqual([
      0.8, 1.3,
    ]);
    const acfr = hou.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2025));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(HOU_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      // FY2018 holds the pension obligation bond contribution in the ACFR only.
      if (r.fiscalYear === 2018) expect(r.note).toMatch(/Pension Obligation Bonds/);
      else expect(r.ratio).toBeGreaterThan(1.3);
    }
  });

  it("folds vendor-account lines into their invoices, leaving little under Other", () => {
    for (const y of hou.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const other = must(
        y.byCategory.find((c) => c.category === "other"),
        "y.byCategory.find(…)",
      );
      const unmatched = other.stateCategories
        .filter((s) => s.rule === "hou-vendor-account-unmatched")
        .reduce((s, c) => s + c.amount, 0);
      // $1-11 million a year of payments with no expense line to fold into.
      expect(Math.abs(unmatched), `${y.fiscalYear}`).toBeLessThan(12_000_000);
      expect(y.notes.some((n) => n.includes("vendor-account lines"))).toBe(true);
    }
  });

  it("never publishes the change-fund custodians named in GL descriptions", () => {
    expect(glLabel("100067", "Health- CF- Evans Vonda")).toBe(
      "Change fund (petty cash), custodian not shown",
    );
    expect(glLabel("520126", "Construction Site Work Services")).toBe(
      "Construction Site Work Services",
    );
    const text = readFileSync(join(ROOT, "data", "checkbooks", "4835000.json"), "utf8");
    expect(text).not.toMatch(/Change Fund -|CF ?- ?[A-Z]|CHGE FD/);
  });

  it("shows withheld and one-time payees as not itemized", () => {
    expect(houCleanName("*")).toBe("Payee name not published by the City (*)");
    expect(houCleanName("DCE  CONSTRUCTION INC ")).toBe("DCE CONSTRUCTION INC");
    for (const y of hou.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toContain("GENERAL ONE-TIME VENDOR");
      expect(y.payees.notItemized.amount).toBeGreaterThan(30_000_000);
      // cents: the least year is about $331,000 now that place names and public bodies ("HOUSTON WATERWORKS TEAM" and others) are no longer read as people.
      expect(y.payees.individuals.amount).toBeGreaterThan(30_000_000);
    }
  });

  it("names departments readably and reads clearing dates", () => {
    expect(agencyName("Houston Public Works - HPW")).toBe("Houston Public Works");
    expect(agencyName("Housing and Community Devp.")).toBe("Housing and Community Development");
    expect(agencyName("Parks & Recreation")).toBe("Parks and Recreation");
    expect(clearingDate("06/30/2024")).toBe("2024-06-30");
    const fy2026 = must(
      hou.years.find((y) => y.fiscalYear === 2026),
      "hou.years.find(…)",
    );
    expect(firstOf(fy2026.byAgency).name).toBe("Houston Public Works");
  });
});

describe("Houston vendor-account folding", () => {
  it("splits an amount in proportion, adding up exactly", () => {
    expect(prorate(-1000, [300, 700])).toEqual([-300, -700]);
    expect(prorate(-1001, [1, 1, 1])).toEqual([-333, -334, -334]);
    expect(prorate(-1001, [1, 1, 1]).reduce((s, x) => s + x, 0)).toBe(-1001);
    expect(prorate(500, [1000, -200]).reduce((s, x) => s + x, 0)).toBe(500);
    expect(() => prorate(5, [1, -1])).toThrow();
  });

  it("folds retainage and clearing lines into their invoice's expense lines", async () => {
    const dir = testDir("houston");
    const header =
      "Payment Document Number,Fund ID,Fund Name,Department ID,Department Name,WBS ID,WBS Description,GL Account Number,GL Account Description,Vendor Name,Vendor Invoice,Fiscal Year,Clearing Date,Amount,Type of procurement,Purchase Order Number,Purchase Order Item,Contract Number";
    const line = (
      doc: string,
      dept: string,
      gl: string,
      glName: string,
      inv: string,
      amt: string,
    ) =>
      `${doc},8500,"Fund",2000,"${dept}",,"",${gl},"${glName}","ACME CONSTRUCTION INC","${inv}",2024,09/26/2023,${amt},Vendor Invoice,,00000,`;
    const rows = [
      // Invoice E21: an estimate of $1,000 in two accounts, 5% retained.
      line(
        "1",
        "Houston Public Works - HPW",
        "520126",
        "Construction Site Work Services",
        "E21",
        "600.00",
      ),
      line("2", "Parks & Recreation", "520114", "Miscellaneous Support Services", "X1", "10.00"),
      line(
        "1",
        "Houston Public Works - HPW",
        "211010",
        "General Vendor - Primary Reconciliation Account",
        "E21",
        "-50.00",
      ),
      line("1", "Houston Public Works - HPW", "520141", "Engineering Services", "E21", "400.00"),
      // Invoice E22 of the same payment has only vendor-account lines: folded into the payment's.
      line(
        "1",
        "Constant In and Out",
        "101061",
        "JP - Vendor Disbursement - Checks",
        "E22",
        "-20.00",
      ),
      line(
        "1",
        "Houston Public Works - HPW",
        "211010",
        "General Vendor - Primary Reconciliation Account",
        "E22",
        "30.00",
      ),
      // A payment with nothing but a vendor-account line stays as it is.
      line(
        "3",
        "Houston Airport System (HAS)",
        "211010",
        "General Vendor - Primary Reconciliation Account",
        "E9",
        "7.00",
      ),
    ];
    const csv = join(dir, "checkbook-2024.csv");
    writeFileSync(csv, `${header}\n${rows.join("\n")}\n`);
    const sums = await sumYear({
      fiscalYear: 2024,
      resourceId: "test",
      csvPath: csv,
      csvUrl: "https://example.invalid/checkbook-2024.csv",
      portalTotal: [],
      totalUrl: "",
    });
    expect(sums.cents).toBe(97_700);
    const byCode = new Map<string, number>();
    for (const r of sums.ledger.values())
      byCode.set(`${r.dept}|${r.code}`, (byCode.get(`${r.dept}|${r.code}`) ?? 0) + r.cents);
    // E21: -$50 split 60/40; E22: +$10 split 60/40 over the payment's expense lines.
    expect(byCode.get("Houston Public Works - HPW|520126")).toBe(60_000 - 3_000 + 600);
    expect(byCode.get("Houston Public Works - HPW|520141")).toBe(40_000 - 2_000 + 400);
    expect(byCode.get("Parks & Recreation|520114")).toBe(1_000);
    expect(byCode.get("Houston Airport System (HAS)|211010")).toBe(700);
    expect(byCode.has("Constant In and Out|101061")).toBe(false);
    expect(sums.clearing).toEqual({
      lines: 4,
      cents: -3_300,
      invoice: -5_000,
      payment: 1_000,
      unmatched: 700,
    });
    // Every line is counted once, in the slot that took the largest share.
    expect([...sums.ledger.values()].reduce((s, r) => s + r.lines, 0)).toBe(7);
  });
});

describe("Houston categories", () => {
  checkRules(HOU_CATEGORY_RULES);
  const cases: [string, string, string, string, string, string][] = [
    // [GL, description, department, payee (pattern input only), payee type, expected category]
    [
      "520126",
      "Construction Site Work Services",
      "Houston Public Works",
      "GRAVA LLC",
      "organization",
      "construction",
    ],
    [
      "560220",
      "Cap Exp - Vehicles",
      "Houston Fire Department",
      "METRO FIRE APPARATUS SPECIALISTS",
      "unknown",
      "construction",
    ],
    [
      "520141",
      "Engineering Services",
      "Houston Public Works",
      "PATE GARVER LP",
      "organization",
      "contractors_and_it",
    ],
    [
      "520130",
      "River Authority Contracts",
      "Houston Public Works",
      "COASTAL WATER AUTHORITY",
      "government",
      "contractors_and_it",
    ],
    [
      "211030",
      "Payroll - 3rd Party Vendor Reconciliation Account",
      "Citywide General Government",
      "JP MORGAN CHASE BANK",
      "organization",
      "agency_operations",
    ],
    [
      "239094",
      "PR Municipal Pension Payable - Employer",
      "Citywide General Government",
      "State Street Bank and Trust",
      "organization",
      "pensions",
    ],
    [
      "239114",
      "PR Police Pension Payable - Employer",
      "Citywide General Government",
      "NORTHERN TRUST COMPANY",
      "organization",
      "pensions",
    ],
    [
      "246040",
      "Employee Claims Payable",
      "Human Resources Department",
      "CIGNA HEALTHCARE",
      "unknown",
      "insurance_and_claims",
    ],
    [
      "531165",
      "Revenue Bonds Principle Retirement",
      "Houston Airport System",
      "THE BANK OF NEW YORK",
      "organization",
      "debt_payments",
    ],
    [
      "531065",
      "Revenue Bonds Interest",
      "Houston Public Works",
      "THE BANK OF NEW YORK MELLON",
      "organization",
      "debt_payments",
    ],
    [
      "220590",
      "MISC PAYABLE",
      "Citywide General Government",
      "WELLS FARGO BANK",
      "organization",
      "debt_payments",
    ],
    [
      "220590",
      "MISC PAYABLE",
      "Human Resources Department",
      "TEXAS WORKFORCE COMMISSION",
      "government",
      "insurance_and_claims",
    ],
    [
      "520110",
      "Management Consulting Services",
      "Mayor's Office",
      "UPTOWN DEVELOPMENT AUTHORITY",
      "government",
      "aid_to_local_governments",
    ],
    [
      "520110",
      "Management Consulting Services",
      "Mayor's Office",
      "HUMBLE I S D",
      "government",
      "aid_to_schools",
    ],
    [
      "520110",
      "Management Consulting Services",
      "Houston Airport System",
      "PARSONS & HJ RUSSELL IAH TEAM",
      "person",
      "contractors_and_it",
    ],
    [
      "520144",
      "Limited Purpose Annexation Payment",
      "Citywide General Government",
      "GRAND LAKES MUD #2",
      "government",
      "aid_to_local_governments",
    ],
    [
      "520159",
      "Non-Sub-Recipient Grant Contract",
      "Housing and Community Development",
      "TEXAS INTER-FAITH HOUSING CORPORATI",
      "organization",
      "grants_to_organizations",
    ],
    [
      "520159",
      "Non-Sub-Recipient Grant Contract",
      "Housing and Community Development",
      "GENERAL ONE-TIME VENDOR",
      "unknown",
      "aid_to_individuals",
    ],
    [
      "520103",
      "Subrecipient Contract Services",
      "Housing and Community Development",
      "HOUSTON HOUSING AUTHORITY",
      "government",
      "aid_to_local_governments",
    ],
    [
      "520103",
      "Subrecipient Contract Services",
      "Houston Health Department",
      "SOMEONE",
      "person",
      "aid_to_individuals",
    ],
    [
      "520114",
      "Miscellaneous Support Services",
      "Mayor's Office",
      "HOUSTON ARTS ALLIANCE",
      "unknown",
      "grants_to_organizations",
    ],
    [
      "520114",
      "Miscellaneous Support Services",
      "Houston Public Works",
      "INDUSTRIAL TX CORP",
      "organization",
      "contractors_and_it",
    ],
    [
      "520763",
      "Intergovernmental Contribution-1115 Waiver",
      "Houston Health Department",
      "TEXAS HEALTH AND HUMAN SERVICES CO",
      "government",
      "medical_care",
    ],
    [
      "141100",
      "Due from Other Entities",
      "Convention and Entertainment Facilities",
      "HOUSTON FIRST CORPORATION",
      "organization",
      "transfers_within_government",
    ],
    [
      "532040",
      "Transfers to Component Unit",
      "Citywide General Government",
      "HOUSTON FORENSIC SCIENCE LGC INC",
      "organization",
      "transfers_within_government",
    ],
    [
      "521505",
      "Electricity",
      "General Services Department",
      "RELIANT ENERGY RETAIL SERVICES LLC",
      "organization",
      "agency_operations",
    ],
    [
      "511010",
      "Chemical Gases & Special Fluids",
      "Houston Public Works",
      "BRENNTAG SOUTHWEST",
      "organization",
      "agency_operations",
    ],
    [
      "161090",
      "COH General Inventory Account",
      "Houston Public Works",
      "WW GRAINGER",
      "unknown",
      "agency_operations",
    ],
    [
      "520124",
      "Other Equipment Services",
      "Fleet Management Department",
      "RUSH TRUCK CENTERS OF TEXAS LP",
      "organization",
      "agency_operations",
    ],
    [
      "421170",
      "Burglar Alarm Permits",
      "Administration and Regulatory Affairs",
      "GENERAL ONE-TIME VENDOR",
      "unknown",
      "other",
    ],
    [
      "131135",
      "Utilities Receivable",
      "Houston Public Works",
      "Water Refund one time vendor",
      "unknown",
      "other",
    ],
    [
      "521945",
      "Legal Services -Settlements",
      "Legal Department",
      "GENERAL ONE-TIME VENDOR",
      "unknown",
      "other",
    ],
    [
      "265110",
      "DUTO-SALES TAX PAYABLE",
      "Houston Airport System",
      "STATE COMPTROLLER OF PUBLIC",
      "government",
      "other",
    ],
    [
      "211010",
      "General Vendor - Primary Reconciliation Account",
      "Houston Public Works",
      "HARPER BROTHERS CONSTRUCTION LLC",
      "organization",
      "other",
    ],
    [
      "520705",
      "Insurance Fees",
      "Administration and Regulatory Affairs",
      "MCGRIFF SEIBELS & WILLIAMS INC.",
      "organization",
      "insurance_and_claims",
    ],
  ];
  it.each(cases)("%s %s (%s, %s, %s) → %s", (code, name, agency, payee, payeeType, expected) => {
    expect(
      mapCategory(HOU_CATEGORY_RULES, { code, name, agency, program: payee, payeeType }).category,
    ).toBe(expected);
  });
});

describe("Houston raw files", () => {
  const raw = join(ROOT, HOU.rawDir);
  /** This test's own reader: Fiscal Year, Clearing Date and Amount, found by their shapes. */
  async function recount(path: string): Promise<{ lines: number; cents: bigint }> {
    let lines = 0;
    let cents = 0n;
    let header = true;
    const rl = createInterface({ input: createReadStream(path, { encoding: "latin1" }) });
    for await (const line of rl) {
      if (header) {
        header = false;
        expect(line).toMatch(/,Fiscal Year,Clearing Date,Amount,/);
        continue;
      }
      const m = /,\d{4},\d{2}\/\d{2}\/\d{4},(-?)(\d+)(?:\.(\d{1,2}))?,/.exec(line);
      expect(m, line).not.toBeNull();
      lines += 1;
      const c =
        BigInt(capture(must(m, "m"), 2)) * 100n + BigInt((must(m, "m")[3] ?? "").padEnd(2, "0"));
      cents += must(m, "m")[1] ? -c : c;
    }
    return { lines, cents };
  }
  it.runIf(hasRaw(raw))(
    "matches every year's total and line count recomputed from the cached CSVs",
    async () => {
      for (const y of hou.years) {
        const { lines, cents } = await recount(
          join(raw, `fy${y.fiscalYear}`, csvFileName(y.fiscalYear)),
        );
        expect(lines, `${y.fiscalYear} lines`).toBe(y.paymentCount);
        expect(Number((cents + (cents < 0n ? -50n : 50n)) / 100n), `${y.fiscalYear}`).toBe(y.total);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw))(
    "has cached files that match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "4835000.json"),
        manifestSchema,
      );
      expect(manifest.entries).toHaveLength(2 * Object.keys(HOU_RESOURCES).length + 1);
      for (const e of manifest.entries) {
        expect(e.path.startsWith(`${HOU.rawDir}/`)).toBe(true);
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw) && hasCommand("pdftotext"))(
    "reads each audited total from the cached ACFR's ten-year table",
    () => {
      const pdf = join(raw, "acfr", HOU_ACFR.file);
      const page = (p: number) =>
        execFileSync("pdftotext", ["-layout", "-f", `${p}`, "-l", `${p}`, pdf, "-"], {
          encoding: "utf8",
        });
      expect(page(acfrPage(2016))).toContain("CHANGES IN FUND BALANCES IN GOVERNMENTAL FUNDS");
      for (const [fy, t] of Object.entries(HOU_ACFR.totalExpendituresThousands))
        expect(page(acfrPage(Number(fy))), fy).toContain(t.toLocaleString("en-US"));
    },
  );
});
