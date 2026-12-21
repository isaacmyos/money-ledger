// Baltimore's checkbook (data/checkbooks/2404000.json): coverage, the table's own totals, the
// Census and ACFR comparisons, date and name reading, category rules on reviewed cases, and
// totals recomputed from the cached CSV with a reader of this test's own. The shared file checks
// (schema, sources, names, redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { BAL_CATEGORY_RULES } from "../../pipeline/checkbooks/md-baltimore/categories.ts";
import {
  BAL,
  BAL_ACFR,
  BAL_PRIVACY,
  balCleanName,
  csvUrl,
  totalUrl,
} from "../../pipeline/checkbooks/md-baltimore/config.ts";
import {
  acfrRelPath,
  csvRelPath,
  totalRelPath,
} from "../../pipeline/checkbooks/md-baltimore/fetch.ts";
import {
  agencyName,
  cleanText,
  fiscalYearOf,
  NO_AGENCY,
  paymentDate,
} from "../../pipeline/checkbooks/md-baltimore/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { dateInWords } from "../../shared/months.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const bal = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "2404000.json")));
const YEARS = [2023, 2024, 2025, 2026];

/** Yearly totals summed by hand with Python's csv module over the cached CSV (December 14, 2026):
 *  Payment_Amount_split of the rows whose Payment_Date falls in the fiscal year. */
const BY_HAND: Record<number, { rows: number; cents: number }> = {
  2023: { rows: 82_213, cents: 135_765_479_160 },
  2024: { rows: 91_892, cents: 169_826_374_570 },
  2025: { rows: 94_429, cents: 182_804_072_161 },
  2026: { rows: 94_013, cents: 198_259_332_966 },
};

describe("Baltimore", () => {
  it("covers FY2023 to FY2026, July-to-June years, exact to the published cents", () => {
    expect(bal.placeId).toBe("2404000");
    expect(bal.state).toBe("MD");
    expect(bal.fiscalYearStartMonth).toBe(7);
    expect(bal.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(bal.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022,
    ]);
    expect(
      must(
        bal.coverage.missingYears.find((m) => m.fiscalYear === 2020),
        "bal.coverage.missingYears.find(…)",
      ).reason,
    ).toContain("general-ledger expense entries");
    expect(bal.coverage.latestCompleteYear).toBe(2026);
    expect(bal.coverage.sourceTotal).toBeUndefined();
    for (const y of bal.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const months = y.monthly.months.map((m) => m.month);
      // The table starts on August 10, 2022; every other year runs July to June.
      expect(months[0]).toBe(y.fiscalYear === 2023 ? "2022-08" : `${y.fiscalYear - 1}-07`);
      expect(months.at(-1)).toBe(`${y.fiscalYear}-06`);
      expect(months).toHaveLength(y.fiscalYear === 2023 ? 11 : 12);
    }
    expect(firstOf(bal.years).notes.join(" ")).toContain("August 10, 2022");
  });

  it("equals the table's own totals every year, and every sum adds up", () => {
    const totals = bal.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = bal.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    expect(bal.reconciliation.some((r) => r.status === "fail")).toBe(false);
  });

  it("matches yearly totals summed by hand from the CSV", () => {
    for (const y of bal.years) {
      const hand = recordEntry(BY_HAND, y.fiscalYear);
      expect(y.total, `FY${y.fiscalYear}`).toBe(Math.round(hand.cents / 100));
      expect(y.paymentCount, `FY${y.fiscalYear}`).toBe(hand.rows);
    }
  });

  it("sits in its documented bands against Census and the City's ACFR", () => {
    const census = bal.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([2023, 2024]);
    const { min, max } = bal.coverage.censusRatioBand;
    expect(max - min).toBeLessThanOrEqual(0.5);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(min);
      expect(r.ratio).toBeLessThanOrEqual(max);
    }
    const acfr = bal.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([2023, 2024, 2025]);
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.sourceId).toBe(BAL_ACFR.id);
      expect(r.theirs).toBe(recordEntry(BAL_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.45);
      expect(r.ratio).toBeLessThan(0.6);
    }
  });

  it("says what the table leaves out", () => {
    const excludes = bal.coverage.scope.excludes.join(" ");
    expect(excludes).toContain("Payroll");
    expect(excludes).toContain("FY2027");
    expect(excludes).toContain("August 9, 2022");
    expect(bal.notes.join(" ")).toContain("Payment_Amount_split");
    // Dates a reader sees are written in words.
    const text = [
      ...bal.notes,
      ...bal.coverage.scope.includes,
      ...bal.coverage.scope.excludes,
      ...bal.coverage.missingYears.map((m) => m.reason),
      ...bal.years.flatMap((y) => y.notes),
    ].join(" ");
    expect(text).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
  });

  it("withholds people, who appear by name in the table", () => {
    for (const name of ["JOHN Quincy SAMPLE", "Pat M. Example, MD", "Dr. Alex Sample"])
      expect(classifyPayee(balCleanName(name), [], BAL_PRIVACY).bucket, name).toBe("individual");
    for (const name of ["Spiniello Companies", "BGE", "Wheelabrator Baltimore, L.P."])
      expect(classifyPayee(balCleanName(name), [], BAL_PRIVACY), name).toMatchObject({
        bucket: "candidate",
        verified: true,
      });
    expect(classifyPayee("HABC", [], BAL_PRIVACY)).toMatchObject({ kind: "government" });
    for (const y of bal.redactionLog.years) {
      const people = y.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${y.fiscalYear}`).toBeGreaterThan(500);
      expect(y.byReason.some((r) => r.reason === "unverified_name_held")).toBe(false);
    }
  });

  it("reads dates, agencies and names", () => {
    expect(paymentDate("10/16/2026 4:00:00 AM")).toBe("2026-10-16");
    expect(paymentDate("1/3/2023 5:00:00 AM")).toBe("2023-01-03");
    expect(() => paymentDate("1/3/2023 3:00:00 PM")).toThrow();
    expect(() => paymentDate("2023-01-03")).toThrow();
    expect(fiscalYearOf("2022-08-10")).toBe(2023);
    expect(fiscalYearOf("2023-06-30")).toBe(2023);
    expect(fiscalYearOf("2023-07-01")).toBe(2024);
    expect(dateInWords("2022-08-10")).toBe("August 10, 2022");
    expect(agencyName("")).toBe(NO_AGENCY);
    expect(agencyName("M-R Office of Homeless Services")).toBe("M-R Office of Homeless Services");
    expect(cleanText('"Gas, Electric, and Steam"')).toBe("Gas, Electric, and Steam");
    expect(balCleanName("Wheelabrator Baltimore, L.P.")).toBe("Wheelabrator Baltimore, LP");
    expect(balCleanName("Acme  Holdings L.L.C.")).toBe("Acme Holdings LLC");
    expect(balCleanName("Jane Mary L.P.")).toBe("Jane Mary L.P.");
    expect(balCleanName('  "Linde Inc" ')).toBe("Linde Inc");
  });

  it("points at the portal's download and the service's statistics queries", () => {
    expect(csvUrl).toBe(
      "https://data.baltimorecity.gov/api/download/v1/items/f11a8992be0e4b8e8c80fd846b776114/csv?layers=0",
    );
    const q = decodeURIComponent(totalUrl(2024));
    expect(q).toContain("/OpenCheckbookFY2022_Through_Present/FeatureServer/0/query?");
    expect(q).toContain(
      "Payment_Date >= TIMESTAMP '2023-07-01 00:00:00' AND Payment_Date < TIMESTAMP '2024-07-01 00:00:00'",
    );
    expect(q).toContain('"onStatisticField":"Payment_Amount_split"');
    const sources = read(join(ROOT, "data", "sources", "checkbooks", "2404000.json")) as {
      id: string;
      url: string;
    }[];
    expect(sources.map((s) => s.id).sort()).toEqual(
      [
        BAL_ACFR.id,
        ...YEARS.flatMap((y) => [
          `baltimore-open-checkbook-${y}`,
          `baltimore-open-checkbook-total-${y}`,
        ]),
      ].sort(),
    );
  });
});

describe("Baltimore categories", () => {
  it("has unique rule ids", () => {
    expect(() => checkRules(BAL_CATEGORY_RULES)).not.toThrow();
  });

  // Rows as run.ts passes them, checked by hand against each code's agencies and payees
  // (December 14, 2026): code, name, agency, fund, payee, payee type, expected category.
  const cases: [string, string, string, string, string, string, string][] = [
    [
      "SC630404",
      "Capital Project Contract Cost - General",
      "Public Works",
      "Department of Public Works WasteWater Capital Project Fund",
      "Spiniello Companies",
      "organization",
      "construction",
    ],
    [
      "SC630326",
      "Professional Services",
      "Transportation",
      "General Fund",
      "First Transit, Inc.",
      "organization",
      "contractors_and_it",
    ],
    [
      "SC630351",
      "Payments to Sub-Contractors",
      "Health",
      "Federal Grants Fund",
      "CONNECTIONS THRU LIFE, INC.",
      "organization",
      "grants_to_organizations",
    ],
    [
      "SC630351",
      "Payments to Sub-Contractors",
      "Health",
      "Federal Grants Fund",
      "Johns Hopkins University",
      "organization",
      "grants_to_organizations",
    ],
    [
      "SC630351",
      "Payments to Sub-Contractors",
      "Health",
      "State Grants Fund",
      "University of Maryland, Baltimore",
      "organization",
      "higher_education",
    ],
    [
      "SC630351",
      "Payments to Sub-Contractors",
      "Transportation",
      "General Fund",
      "American Traffic Solutions, Inc.",
      "organization",
      "contractors_and_it",
    ],
    [
      "SC670701",
      "Support For Individuals and Organziations",
      "Transportation",
      "General Fund",
      "Parking Authority Of Balto City",
      "government",
      "aid_to_local_governments",
    ],
    [
      "SC670701",
      "Support For Individuals and Organziations",
      "M-R Civic Promotion",
      "General Fund",
      "Visit Baltimore, Inc",
      "organization",
      "grants_to_organizations",
    ],
    [
      "SC670701",
      "Support For Individuals and Organziations",
      "Housing and Community Development",
      "Federal Grants Fund",
      "A Person",
      "person",
      "aid_to_individuals",
    ],
    [
      "SC670710",
      "City Schools Local Share Of Education",
      "M-R Baltimore City Public Schools",
      "General Fund",
      "Baltimore City Public Schools",
      "government",
      "aid_to_schools",
    ],
    [
      "SC240100",
      "State Property Taxes Collected",
      "Finance",
      "",
      "Comptroller Of The Treasury",
      "government",
      "other",
    ],
    [
      "SC270030",
      "Special Benefit District Payable - Downtown",
      "Finance",
      "",
      "Downtown Management Authority for Baltimore City",
      "government",
      "other",
    ],
    [
      "SC240530",
      "Payroll Deduction - Fire and Police Retirement System Pension",
      "Finance",
      "",
      "Fire-Police",
      "government",
      "agency_operations",
    ],
    [
      "SC620206",
      "Workers' Compensation",
      "Law",
      "Risk Mgmt: Worker's Compensation Fund (Law Dept)",
      "Director Of Finance-Workers",
      "organization",
      "insurance_and_claims",
    ],
    [
      "SC680834",
      "Other Expenses - Debt",
      "M-R Debt Service",
      "General Fund",
      "Some Trustee Bank",
      "organization",
      "debt_payments",
    ],
    [
      "SC660604",
      "Major Motor Vehicles",
      "General Services",
      "Leased Vehicles Purchase Fund - General Fund",
      "PACIFICO FORD, INC",
      "organization",
      "construction",
    ],
    [
      "SC660610",
      "Major Property Disposal - Vehicles",
      "General Services",
      "Mobile Equipment Fund",
      "JESCO, INC.",
      "organization",
      "construction",
    ],
    [
      "SC630315",
      "Gas, Electric, and Steam",
      "General Services",
      "General Fund",
      "BGE",
      "organization",
      "agency_operations",
    ],
    [
      "SC630353",
      "Sludge Heat Drying",
      "Public Works",
      "WasteWater Utility Fund",
      "Synagro - Baltimore, LLC",
      "organization",
      "contractors_and_it",
    ],
    [
      "SC630313",
      "Rental of Real Property",
      "M-R Office of Homeless Services",
      "Federal Grants Fund",
      "The Fairfield Inn",
      "organization",
      "aid_to_individuals",
    ],
    [
      "SC630313",
      "Rental of Real Property",
      "Police",
      "General Fund",
      "ATAPCO BALTIMORE I",
      "person",
      "agency_operations",
    ],
    [
      "SC240230",
      "Retainage Payable",
      "Public Works",
      "",
      "Ulliman Schutte Construction",
      "organization",
      "construction",
    ],
    [
      "SC170014",
      "Inventory - DGS Fuel",
      "General Services",
      "Mobile Equipment Fund",
      "Mansfield Oil Company",
      "organization",
      "agency_operations",
    ],
    [
      "SC690938",
      "Other Professional Services - Capital",
      "Mayoralty",
      "American Rescue Plan Act Capital",
      "Some Consulting LLC",
      "organization",
      "contractors_and_it",
    ],
    [
      "SC690998",
      "Other Physical Improvements and Alterations",
      "Mayoralty",
      "American Rescue Plan Act Capital",
      "Baltimore City Public Schools",
      "government",
      "construction",
    ],
    [
      "SC630370",
      "Judgements and Suit Awards",
      "Law",
      "General Fund",
      "A Person",
      "person",
      "other",
    ],
    [
      "SC620218",
      "State Retirement System Pension",
      "Sheriff",
      "General Fund",
      "Maryland State Retirement & Pension System of MD",
      "government",
      "pensions",
    ],
    [
      "SC640427",
      "Chemical Supplies",
      "Public Works",
      "WasteWater Utility Fund",
      "Linde Inc",
      "organization",
      "agency_operations",
    ],
  ];

  it.each(cases)("%s %s (%s, %s) -> %s", (code, name, agency, fund, payee, payeeType, expected) => {
    const mapped = mapCategory(BAL_CATEGORY_RULES, {
      code,
      name,
      agency,
      program: `${code}\t${fund}\t${payee}`,
      payeeType,
    });
    expect(mapped.category).toBe(expected);
  });

  it("maps every code of every year, and keeps each code beside its category", () => {
    for (const y of bal.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const unmapped = y.byCategory
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, r) => s + Math.abs(r.amount), 0);
      expect(unmapped / y.total, `FY${y.fiscalYear}`).toBeLessThan(0.001);
    }
  });
});

const RAW = join(ROOT, csvRelPath);

/** A small CSV reader of this test's own: quoted fields, doubled quotes, newlines in quotes. */
async function* records(path: string): AsyncGenerator<string[]> {
  let field = "";
  let row: string[] = [];
  let quoted = false;
  let afterQuote = false;
  for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
    const text = chunk as string;
    for (const c of text) {
      if (quoted) {
        if (c === '"') {
          quoted = false;
          afterQuote = true;
        } else field += c;
      } else if (c === '"') {
        if (afterQuote) field += '"';
        quoted = true;
        afterQuote = false;
      } else if (c === ",") {
        row.push(field);
        field = "";
        afterQuote = false;
      } else if (c === "\n") {
        row.push(field.replace(/\r$/, ""));
        yield row;
        row = [];
        field = "";
        afterQuote = false;
      } else {
        field += c;
        afterQuote = false;
      }
    }
  }
  if (field !== "" || row.length > 0) yield [...row, field];
}

describe.runIf(hasRaw(RAW))("Baltimore raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "2404000.json"),
      manifestSchema,
    );
    for (const rel of [csvRelPath, acfrRelPath, ...YEARS.map(totalRelPath)]) {
      const entry = must(
        manifest.entries.find((e) => e.path === rel),
        "manifest.entries.find(…)",
      );
      expect(entry, rel).toBeDefined();
      expect((await hashFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);
    }
  }, 60_000);

  it("recompute each year's rows and total from the CSV", async () => {
    let header: string[] | null = null;
    const sums = new Map<number, { rows: number; cents: number }>();
    for await (const r of records(RAW)) {
      if (!header) {
        header = r.map((h) => h.replace(/^\uFEFF/, ""));
        continue;
      }
      const date = itemAt(r, header.indexOf("Payment_Date"));
      const [m, , yr] = firstOf(date.split(" ")).split("/").map(Number);
      const fy = must(yr, "yr") + (must(m, "m") >= 7 ? 1 : 0);
      const [whole, frac = ""] = itemAt(r, header.indexOf("Payment_Amount_split")).split(".");
      const sign = must(whole, "whole").startsWith("-") ? -1 : 1;
      const cents = sign * (Math.abs(Number(whole)) * 100 + Number(frac.padEnd(2, "0")));
      const s = sums.get(fy) ?? { rows: 0, cents: 0 };
      s.rows += 1;
      s.cents += cents;
      sums.set(fy, s);
    }
    for (const fy of YEARS) expect(sums.get(fy), `FY${fy}`).toEqual(BY_HAND[fy]);
    expect([...sums.keys()].sort()).toEqual([...YEARS, 2027]);
  }, 60_000);

  it("hold the ACFR figures used", () => {
    let text: string;
    try {
      text = execFileSync("pdftotext", ["-layout", join(ROOT, acfrRelPath), "-"], {
        maxBuffer: 1 << 26,
      }).toString();
    } catch {
      return; // pdftotext is not installed: nothing to check against.
    }
    // The statistical section's ten-year table (the basic statements print the row with two years).
    const rows = text
      .split("\n")
      .filter((l) => l.includes("Total expenditures all governmental funds"))
      .map((l) => [...l.matchAll(/\d{1,3}(?:,\d{3})+/g)].map((m) => Number(m[0].replace(/,/g, ""))))
      .filter((v) => v.length === 10);
    expect(rows).toEqual([Object.values(BAL_ACFR.totalExpendituresThousands)]);
    expect(BAL.firstYear).toBe(2023);
  }, 60_000);
});
