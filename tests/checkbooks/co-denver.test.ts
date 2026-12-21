// Denver's checkbook (data/checkbooks/0820000.json): coverage, the tables' own totals, the Census
// and ACFR bands, date and name reading, category rules on reviewed cases, and totals recomputed
// from the cached CSVs with a reader of this test's own. The shared file checks (schema, sources,
// names, redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { DEN_CATEGORY_RULES } from "../../pipeline/checkbooks/co-denver/categories.ts";
import {
  DEN,
  DEN_ACFR,
  DEN_PARTIAL,
  DEN_TABLES,
  csvFileName,
  csvUrl,
  denCleanName,
  totalUrl,
} from "../../pipeline/checkbooks/co-denver/config.ts";
import { readTableTotal } from "../../pipeline/checkbooks/lib/arcgis.ts";
import { agencyName, paymentMonth } from "../../pipeline/checkbooks/co-denver/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const den = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0820000.json")));
const YEARS = [2018, 2019, 2020, 2021, 2022, 2023, 2024];

describe("Denver", () => {
  it("covers 2018 to 2024, calendar years, exact to the published cents", () => {
    expect(den.placeId).toBe("0820000");
    expect(den.state).toBe("CO");
    expect(den.fiscalYearStartMonth).toBe(1);
    expect(den.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(den.coverage.missingYears).toEqual([]);
    expect(den.coverage.latestCompleteYear).toBe(2024);
    expect(den.coverage.sourceTotal).toBeUndefined();
    for (const y of den.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (January to December ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      if (y.fiscalYear === 2019) {
        // The 2019 table publishes no payment dates.
        expect(y.monthly.kind).toBe("not_reported");
        expect(y.receipts.monthly).toBeUndefined();
        continue;
      }
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      expect(y.monthly.months.map((m) => m.month)).toEqual(
        Array.from({ length: 12 }, (_, i) => `${y.fiscalYear}-${String(i + 1).padStart(2, "0")}`),
      );
    }
  });

  it("leaves out the partial 2025 table and says so", () => {
    expect(den.years.some((y) => y.fiscalYear === 2025)).toBe(false);
    expect(DEN_TABLES[2025]).toBeUndefined();
    const excludes = den.coverage.scope.excludes.join(" ");
    expect(excludes).toContain(`${DEN_PARTIAL.year}`);
    expect(excludes).toContain("28,000 rows");
    expect(excludes).toContain("January 2 to March 10, 2025");
  });

  it("equals the tables' own totals every year, and every sum adds up", () => {
    const totals = den.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = den.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    // Four sums a year, but no monthly sum for undated 2019.
    expect(sums).toHaveLength(4 * YEARS.length - 1);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals summed by hand from the CSVs (a separate script, 2026-12-12)", () => {
    // Python Decimal sums of Amount over every line of each file, rounded to the dollar, and the
    // line counts of the Python csv module; the same as the feature services' statistics queries.
    const byHand: Record<number, [number, number]> = {
      2018: [2_048_042_679, 170_571],
      2019: [2_375_528_704, 171_721],
      2020: [2_719_046_909, 135_638],
      2021: [2_877_095_363, 121_975],
      2022: [2_900_643_563, 134_821],
      2023: [3_413_966_134, 152_874],
      2024: [3_644_724_721, 149_799],
    };
    for (const y of den.years) {
      expect(y.total, `${y.fiscalYear}`).toBe(recordEntry(byHand, y.fiscalYear)[0]);
      expect(y.paymentCount, `${y.fiscalYear} lines`).toBe(recordEntry(byHand, y.fiscalYear)[1]);
    }
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = den.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([2018, 2019, 2020, 2021, 2022, 2023]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.55);
      expect(r.ratio).toBeLessThan(0.72);
    }
    expect([den.coverage.censusRatioBand.min, den.coverage.censusRatioBand.max]).toEqual([
      0.45, 0.85,
    ]);
    const acfr = den.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS);
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(DEN_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.85);
      expect(r.ratio).toBeLessThan(1.1);
    }
  });

  it("counts pension contributions passed on as pensions, and the bank's card payments once", () => {
    for (const y of den.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const pensions = must(
        y.byCategory.find((c) => c.category === "pensions"),
        "y.byCategory.find(…)",
      );
      expect(pensions.amount, `${y.fiscalYear}`).toBeGreaterThan(130_000_000);
      expect(pensions.stateCategories.some((s) => s.name === "DERP - Liability")).toBe(true);
      expect(
        must(
          y.byCategory.find((c) => c.category === "other"),
          "y.byCategory.find(…)",
        ).amount,
      ).toBeLessThan(0.03 * y.total);
    }
  });

  it("names departments readably, reads dates and cleans names", () => {
    expect(agencyName("DOTI")).toBe("Department of Transportation and Infrastructure");
    expect(agencyName("Denver Department of Public Health and E")).toBe(
      "Denver Department of Public Health and Environment",
    );
    expect(agencyName("Office of Climate Action Sustainability ")).toBe(
      "Office of Climate Action, Sustainability and Resiliency",
    );
    expect(agencyName("Police Department")).toBe("Police Department");
    expect(paymentMonth("1/2/2018 12:00:00 AM")).toBe("2018-01");
    expect(paymentMonth("12/31/2023 12:00:00 AM")).toBe("2023-12");
    expect(paymentMonth("2024/07/01 06:00:00+00")).toBe("2024-07");
    expect(paymentMonth("2024/01/02 07:00:00+00")).toBe("2024-01");
    expect(paymentMonth("00:00.0")).toBeNull();
    expect(() => paymentMonth("2024-01-02")).toThrow();
    expect(denCleanName("DBA  PUBLIC SERVICE COMPANY OF COLORADO ")).toBe(
      "PUBLIC SERVICE COMPANY OF COLORADO",
    );
    expect(denCleanName("DBAR INC")).toBe("DBAR INC");
  });

  it("points at the official downloads and the tables' statistics queries", () => {
    expect(csvUrl(2024)).toBe(
      "https://opendata-geospatialdenver.hub.arcgis.com/api/download/v1/items/f849b2a44a974645b487d6532bc1d8c1/csv?layers=0",
    );
    expect(totalUrl(2018)).toMatch(
      /^https:\/\/services1\.arcgis\.com\/zdB7qR0BtYrg0Xpl\/arcgis\/rest\/services\/ODC_checkbook_2018\/FeatureServer\/34\/query\?where=1%3D1&outStatistics=/,
    );
    for (const y of den.years) {
      expect(y.receipts.total.query).toContain(csvUrl(y.fiscalYear));
      expect(y.receipts.total.sourceId).toBe(`denver-checkbook-${y.fiscalYear}`);
    }
  });
});

describe("Denver categories", () => {
  it("has unique rule ids", () => {
    expect(() => checkRules(DEN_CATEGORY_RULES)).not.toThrow();
  });

  // Reviewed by hand against the largest payees of each category pair, 2018-2024.
  const cases: [string, string, string, string, string, string][] = [
    [
      "Construction Services",
      "Nonresidential building constr",
      "Airport",
      "HENSEL PHELPS CONSTRUCTION CO",
      "organization",
      "construction",
    ],
    [
      "Construction Services",
      "Heavy construction services",
      "DOTI",
      "KIEWIT INFRASTRUCTURE COMPANY",
      "organization",
      "construction",
    ],
    [
      "Professional Services",
      "Professional engineering servi",
      "DOTI",
      "CH2M HILL ENGINEERS INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "Payroll Liabilities",
      "DERP - Liability",
      "Department of Finance",
      "DENVER EMPLOYEES RETIREMENT PLAN",
      "organization",
      "pensions",
    ],
    [
      "Payroll Liabilities",
      "Police-Fire Pension Death Dis",
      "Department of Finance",
      "FIRE & POLICE PENSION ASSOCIATION OF COL",
      "organization",
      "pensions",
    ],
    [
      "Payroll Liabilities",
      "Kaiser Health Insurance - Liab",
      "Career Service Authority",
      "KAISER PERMANENTE",
      "organization",
      "insurance_and_claims",
    ],
    [
      "Benefit Claims",
      "Benefit Claims",
      "Self-Insurance Benefits Programs",
      "UNITED HEALTHCARE SERVICES INC",
      "organization",
      "insurance_and_claims",
    ],
    [
      "Professional Services",
      "Community and social services",
      "Department of Housing Stability Special",
      "COLORADO COALITION FOR THE HOMELESS",
      "organization",
      "grants_to_organizations",
    ],
    [
      "Professional Services",
      "Comprehensive health services",
      "Payment Medically Indigent",
      "DENVER HEALTH MEDICAL CENTER",
      "government",
      "medical_care",
    ],
    [
      "Professional Services",
      "Comprehensive health services",
      "Denver Department of Public Health and E",
      "CARING FOR DENVER FOUNDATION",
      "organization",
      "grants_to_organizations",
    ],
    [
      "Professional Services",
      "Business administration servic",
      "Mayor's Office of Education and Children",
      "DENVER PRESCHOOL PROGRAM INC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "Professional Services",
      "Business administration servic",
      "Department of Finance",
      "DENVER CONVENTION CENTER HOTEL AUTHORITY",
      "government",
      "transfers_within_government",
    ],
    [
      "Professional Services",
      "Business administration servic",
      "Airport",
      "SP PLUS CORPORATION",
      "organization",
      "contractors_and_it",
    ],
    [
      "Grant Award To Subrecipient",
      "Sub-Award Expense (Grant Use O",
      "Head Start",
      "DENVER PUBLIC SCHOOLS",
      "government",
      "aid_to_schools",
    ],
    [
      "Grant Award To Subrecipient",
      "Sub-Award Expense (Grant Use O",
      "Head Start",
      "MILE HIGH LEARNING",
      "unknown",
      "grants_to_organizations",
    ],
    [
      "Grant Award To Subrecipient",
      "Sub-Award Expense (Grant Use O",
      "Department of Housing Stability Special",
      "HOUSING AUTHORITY OF THE CITY AND COUNTY",
      "government",
      "aid_to_local_governments",
    ],
    [
      "Business Housing and Construct",
      "Business Housing and Construct",
      "Department of Housing Stability Special",
      "RENEWAL VILLAGE HOUSING CORPORATION",
      "organization",
      "grants_to_organizations",
    ],
    [
      "Utilities",
      "Sewer utilities",
      "Wastewater Management Division",
      "METRO WASTEWATER RECLAMATION DISTRICT",
      "government",
      "agency_operations",
    ],
    [
      "Repair and Maintenance of Buil",
      "Building and facility maintena",
      "Airport",
      "MCKINSTRY ESSENTION LLC",
      "organization",
      "agency_operations",
    ],
    [
      "Repair and Maintenance of Road",
      "Highway and road construction",
      "DOTI",
      "BRANNAN SAND & GRAVEL CO LLC",
      "organization",
      "construction",
    ],
    [
      "Vehicles",
      "Motor vehicles",
      "Department of General Services",
      "TRANSWEST TRUCK TRAILER RV",
      "organization",
      "construction",
    ],
    [
      "Professional Services",
      "Real estate services",
      "Department of Finance",
      "OLD REPUBLIC NATIONAL TITLE INSURANCE CO",
      "organization",
      "construction",
    ],
    [
      "Funds Held In Trust",
      "Funds Held in Trust",
      "Wastewater Management Division",
      "METRO WASTEWATER RECLAMATION DISTRICT",
      "government",
      "other",
    ],
    [
      "Temporary Housing Assistance",
      "Temporary Housing Assistance",
      "Special Payments",
      "THE SALVATION ARMY",
      "organization",
      "aid_to_individuals",
    ],
    [
      "Travel and Transportation - No",
      "Passenger transport",
      "Airport",
      "ABM INDUSTRY GROUPS LLC",
      "organization",
      "contractors_and_it",
    ],
    [
      "P and T Card Suspense",
      "P-card Clearing",
      "Department of Finance",
      "US BANK NATIONAL ASSOCIATION",
      "organization",
      "agency_operations",
    ],
    [
      "Legal Services",
      "Legal services - Personal Inju",
      "City Attorney Office",
      "KCC CLASS ACTION SERVICES LLC",
      "organization",
      "other",
    ],
    [
      "Capital Lease Principal",
      "Capital Lease Principle",
      "Department of Finance",
      "US BANK NATIONAL ASSOCIATION",
      "organization",
      "debt_payments",
    ],
    [
      "Professional Services",
      "Bond Counsel & Financial Servi",
      "DPS-Stapleton Mill Levy Payment",
      "DENVER PUBLIC SCHOOLS",
      "government",
      "aid_to_schools",
    ],
  ];
  it.each(cases)("%s / %s (%s, %s, %s) → %s", (code, name, agency, payee, payeeType, expected) => {
    expect(
      mapCategory(DEN_CATEGORY_RULES, { code, name, agency, program: payee, payeeType }).category,
    ).toBe(expected);
  });
});

/** This test's own CSV field splitter (quoted fields, doubled quotes; no newlines in fields). */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = must(line[i], "character i of line");
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(field);
      field = "";
    } else field += ch;
  }
  out.push(field);
  return out;
}

describe("Denver raw files", () => {
  const raw = join(ROOT, DEN.rawDir);
  async function recount(path: string): Promise<{ lines: number; cents: bigint }> {
    let lines = 0;
    let cents = 0n;
    let amountAt = -1;
    let width = 0;
    const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }) });
    for await (const line of rl) {
      if (amountAt < 0) {
        const header = splitCsv(line.replace(/^\uFEFF/, ""));
        amountAt = header.indexOf("Amount");
        width = header.length;
        expect(amountAt).toBeGreaterThan(0);
        continue;
      }
      const fields = splitCsv(line);
      expect(fields.length, line).toBe(width);
      const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(itemAt(fields, amountAt));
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
      for (const y of den.years) {
        const { lines, cents } = await recount(
          join(raw, `${y.fiscalYear}`, csvFileName(y.fiscalYear)),
        );
        expect(lines, `${y.fiscalYear} lines`).toBe(y.paymentCount);
        expect(Number((cents + (cents < 0n ? -50n : 50n)) / 100n), `${y.fiscalYear}`).toBe(y.total);
        const table = readTableTotal(join(raw, `${y.fiscalYear}`, "table-total.json"));
        expect(table.lines).toBe(lines);
        expect(BigInt(table.cents)).toBe(cents);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw))(
    "has cached files that match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "0820000.json"),
        manifestSchema,
      );
      expect(manifest.entries).toHaveLength(2 * Object.keys(DEN_TABLES).length + 1);
      for (const e of manifest.entries) {
        expect(e.path.startsWith(`${DEN.rawDir}/`)).toBe(true);
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw) && hasCommand("pdftotext"))(
    "reads each audited total from the cached ACFR's ten-year table",
    () => {
      const text = execFileSync(
        "pdftotext",
        [
          "-layout",
          "-f",
          `${DEN_ACFR.pdfPage}`,
          "-l",
          `${DEN_ACFR.pdfPage}`,
          join(raw, "acfr", DEN_ACFR.file),
          "-",
        ],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      );
      expect(text).toContain("Changes in Fund Balances of Governmental Funds");
      const line = must(
        text.split("\n").find((l) => l.startsWith("Total Expenditures")),
        "text.split('\n').find(…)",
      );
      for (const t of Object.values(DEN_ACFR.totalExpendituresThousands))
        expect(line, `${t}`).toContain(t.toLocaleString("en-US"));
    },
  );
});
