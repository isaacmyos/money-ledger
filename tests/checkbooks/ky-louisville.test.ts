// Louisville's checkbook (data/checkbooks/2148003.json): coverage, the tables' own totals, the
// Census band, date and name reading, category rules on reviewed cases, and totals recomputed from
// the cached CSVs with a reader of this test's own. The shared file checks (schema, sources,
// names, redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { LOU_CATEGORY_RULES } from "../../pipeline/checkbooks/ky-louisville/categories.ts";
import {
  EMPLOYEE_TYPE,
  LOU,
  LOU_PRIVACY,
  LOU_TABLES,
  csvFileName,
  csvUrl,
  louCleanName,
  louPayeeTypes,
  totalUrl,
} from "../../pipeline/checkbooks/ky-louisville/config.ts";
import { readTableTotal } from "../../pipeline/checkbooks/lib/arcgis.ts";
import { agencyName, paymentMonth } from "../../pipeline/checkbooks/ky-louisville/run.ts";
import { hasRaw } from "../support/raw.ts";
import { capture, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const lou = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "2148003.json")));
const YEARS = Array.from({ length: 12 }, (_, i) => 2015 + i);

describe("Louisville", () => {
  it("covers FY2015 to FY2026, July-to-June years, exact to the published cents", () => {
    expect(lou.placeId).toBe("2148003");
    expect(lou.state).toBe("KY");
    expect(lou.fiscalYearStartMonth).toBe(7);
    expect(lou.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(lou.coverage.missingYears).toEqual([]);
    expect(lou.coverage.latestCompleteYear).toBe(2026);
    expect(lou.coverage.sourceTotal).toBeUndefined();
    for (const y of lou.years) {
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
      // FY2023 starts in October 2022 (the new financial system); the rest start in July.
      expect(months[0]).toBe(y.fiscalYear === 2023 ? "2022-10" : `${y.fiscalYear - 1}-07`);
      expect(months).toContain(`${y.fiscalYear}-06`);
      // Only the former system's tables run past June (the year-end close).
      const after = months.filter((m) => m > `${y.fiscalYear}-06`);
      if ([2018, 2019, 2020, 2021].includes(y.fiscalYear) || y.fiscalYear >= 2023)
        expect(after).toEqual([]);
    }
  });

  it("equals the tables' own totals every year, and every sum adds up", () => {
    const totals = lou.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = lou.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    expect(lou.reconciliation.some((r) => r.status === "fail")).toBe(false);
  });

  it("matches yearly totals summed by hand from the CSVs (a separate script, 2026-12-14)", () => {
    // Python's csv module over the cached files, summing DistributionAmt (FY2015-FY2017) or
    // extended_amount (empty counted as 0), rounded to the dollar.
    const byHand: Record<number, number> = {
      2015: 214_376_655,
      2016: 251_999_211,
      2017: 233_010_871,
      2018: 257_917_175,
      2019: 273_051_375,
      2020: 247_246_657,
      2021: 374_570_590,
      2022: 411_632_941,
      2023: 277_651_296,
      2024: 541_508_955,
      2025: 643_671_897,
      2026: 600_169_274,
    };
    for (const [fy, total] of Object.entries(byHand))
      expect(
        must(
          lou.years.find((y) => y.fiscalYear === Number(fy)),
          "lou.years.find(…)",
        ).total,
        fy,
      ).toBe(total);
  });

  it("sits in its documented band against Census city-government general expenditure", () => {
    const census = lou.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    const { min, max } = lou.coverage.censusRatioBand;
    expect(max - min).toBeLessThanOrEqual(0.5);
    for (const r of census) {
      expect(r.status).toBe("explained");
      const listed = lou.coverage.censusRatioBand.exceptions?.some(
        (e) => e.fiscalYear === r.fiscalYear,
      );
      if (!listed) {
        expect(r.ratio, `FY${r.fiscalYear}`).toBeGreaterThanOrEqual(min);
        expect(r.ratio, `FY${r.fiscalYear}`).toBeLessThanOrEqual(max);
      }
    }
    // No ACFR could be read (louisvilleky.gov is behind a Cloudflare block): said so, no check.
    expect(lou.reconciliation.some((r) => r.check === "state_ledger_ratio")).toBe(false);
    expect(lou.notes.join(" ")).toContain("No ACFR comparison");
  });

  it("says what the tables leave out", () => {
    const excludes = lou.coverage.scope.excludes.join(" ");
    expect(excludes).toContain("Payroll");
    expect(excludes).toContain("July to September 2022");
    expect(excludes).toContain("FY2027");
    const fy2023 = must(
      lou.years.find((y) => y.fiscalYear === 2023),
      "lou.years.find(…)",
    );
    expect(fy2023.notes.join(" ")).toContain("October 2022 to June 2023");
    const fy2022 = must(
      lou.years.find((y) => y.fiscalYear === 2022),
      "lou.years.find(…)",
    );
    expect(fy2022.notes.join(" ")).toContain(
      "7,820 lines ($33,172,090) were paid after June 30, 2022",
    );
    const fy2017 = must(
      lou.years.find((y) => y.fiscalYear === 2017),
      "lou.years.find(…)",
    );
    expect(fy2017.notes.join(" ")).toContain("$224,850,025");
  });

  it("withholds the tables' CONFIDENTIAL payees and reimbursed employees as individuals", () => {
    expect(louPayeeTypes("Employee: A Name")).toEqual([EMPLOYEE_TYPE]);
    expect(louPayeeTypes("EMPLOYEE BENEFIT SERVICES INC")).toEqual([]);
    expect(
      classifyPayee("Employee: A Name", louPayeeTypes("Employee: A Name"), LOU_PRIVACY),
    ).toMatchObject({
      bucket: "individual",
      reason: "state_flag_individual",
    });
    expect(classifyPayee("CONFIDENTIAL", [], LOU_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "state_redacted",
    });
    const reasons = (fy: number) =>
      must(
        lou.redactionLog.years.find((y) => y.fiscalYear === fy),
        "lou.redactionLog.years.find(…)",
      ).byReason.map((r) => r.reason);
    expect(reasons(2024)).toEqual(
      expect.arrayContaining(["state_redacted", "state_flag_individual", "person_like_name"]),
    );
    expect(reasons(2015)).toContain("person_like_name");
    for (const y of lou.years)
      if ("rows" in y.payees)
        for (const r of y.payees.rows)
          expect(r.name.toUpperCase()).not.toMatch(/^EMPLOYEE\s*:|^CONFIDENTIAL$/);
  });

  it("names agencies readably, reads dates and cleans names", () => {
    expect(paymentMonth("8/19/2014 4:00:00 AM")).toBe("2014-08");
    expect(paymentMonth("12/26/2014 5:00:00 AM")).toBe("2014-12");
    expect(paymentMonth("2025-10-09")).toBe("2025-10");
    expect(paymentMonth("2023/01/13")).toBe("2023-01");
    expect(() => paymentMonth("2023/01-13")).toThrow();
    expect(() => paymentMonth("8/19/2014 3:00:00 PM")).toThrow();
    expect(() => paymentMonth("")).toThrow();
    expect(agencyName("Public Works & Assets Department")).toBe("Public Works and Assets");
    expect(agencyName("Public Works & Assets")).toBe("Public Works and Assets");
    expect(agencyName("Louisville Metro Police Department")).toBe(
      "Louisville Metro Police Department",
    );
    expect(
      louCleanName(
        "KENTUCKY STATE TREASURER - Remit-To: EXCISE TAX SECTION  KENTUCKY DEPARTMENT OF REVENUE",
      ),
    ).toBe("KENTUCKY STATE TREASURER");
    expect(louCleanName("  OFFICE   DEPOT INC ")).toBe("OFFICE DEPOT INC");
  });

  it("points at the portal's downloads and the tables' statistics queries", () => {
    expect(csvUrl(2026)).toBe(
      "https://data.louisvilleky.gov/api/download/v1/items/3fa7db06f0ff41b8a9debef5f03f9b1e/csv?layers=0",
    );
    expect(totalUrl(2015)).toContain(
      "/Louisville_Metro_KY_Expenditures_Data_For_Fiscal_Year_2015/FeatureServer/0/query?",
    );
    expect(decodeURIComponent(totalUrl(2015))).toContain('"onStatisticField":"DistributionAmt"');
    expect(decodeURIComponent(totalUrl(2024))).toContain('"onStatisticField":"extended_amount"');
    expect(totalUrl(2024)).toContain("/eExpenditures2024/FeatureServer/0/query?");
    const sources = read(join(ROOT, "data", "sources", "checkbooks", "2148003.json")) as {
      id: string;
      url: string;
      terms: string;
    }[];
    expect(sources.map((s) => s.id)).toEqual(YEARS.map((y) => `louisville-expenditures-${y}`));
    for (const s of sources) {
      expect(s.url.startsWith("https://data.louisvilleky.gov/api/download/v1/items/")).toBe(true);
      expect(s.terms).toContain("PDDL");
    }
  });
});

describe("Louisville categories", () => {
  it("has unique rule ids", () => {
    expect(() => checkRules(LOU_CATEGORY_RULES)).not.toThrow();
  });

  // Rows as run.ts passes them: code (broad category, or the budget type when empty), name (the
  // spend category), program (budget type, a tab, the payee), payeeType. Checked by hand against
  // the payees and agencies of each spend category (2026-12-14).
  const cases: [string, string, string, string, string, string][] = [
    // code, name, budget type, payee, payee type, expected category
    [
      "Contractual Services",
      "Health Insurance Management Fees",
      "Metro Government Operations",
      "HUMANA HEALTH PLAN INC",
      "organization",
      "insurance_and_claims",
    ],
    [
      "Operating",
      "External Agency Contract",
      "Operating",
      "VOLUNTEERS OF AMERICA MID-STATES",
      "unknown",
      "grants_to_organizations",
    ],
    [
      "Contractual Services",
      "External Agency Contractual Services",
      "Metro Government Operations",
      "JEFFERSON COUNTY CLERK",
      "government",
      "aid_to_local_governments",
    ],
    [
      "Contractual Services",
      "External Agency Contractual Services",
      "Metro Government Operations",
      "UNIVERSITY OF LOUISVILLE",
      "government",
      "higher_education",
    ],
    [
      "Capital",
      "Paving Expense",
      "Capital",
      "HALL CONTRACTING OF KENTUCKY INC",
      "organization",
      "construction",
    ],
    [
      "Contractual Services",
      "Road Construction/ Repair Services",
      "Metro Government Capital",
      "LOUISVILLE PAVING COMPANY INC",
      "organization",
      "construction",
    ],
    [
      "Operating",
      "Rental Assistance Landlord",
      "Operating",
      "BROOK STREET APARTMENTS LP",
      "organization",
      "aid_to_individuals",
    ],
    [
      "Contractual Services",
      "Grant Utility Assistance",
      "Metro Government Operations",
      "LG&E",
      "unknown",
      "aid_to_individuals",
    ],
    [
      "Operating",
      "Forgivable Loans",
      "Operating",
      "FAMILY SCHOLAR HOUSE INC",
      "organization",
      "debt_payments",
    ],
    [
      "Contractual Services",
      "Professional Services",
      "Metro Government Operations",
      "TEK SYSTEMS",
      "unknown",
      "contractors_and_it",
    ],
    [
      "Operating",
      "Medical Services",
      "Operating",
      "CHS TX INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "Direct Reimbursements",
      "Fleet Fuel Supply",
      "Metro Government Operations",
      "KEYSTOPS LLC",
      "organization",
      "agency_operations",
    ],
    [
      "Operating",
      "Gas/Electric Utility Services",
      "Operating",
      "LOUISVILLE GAS & ELECTRIC CO",
      "organization",
      "agency_operations",
    ],
    [
      "Equipment/Capital Outlay",
      "Computer Hardware",
      "Metro Government Capital",
      "CDW GOVERNMENT INC",
      "organization",
      "construction",
    ],
    [
      "Operating",
      "Computer Hardware",
      "Operating",
      "CDW GOVERNMENT INC",
      "organization",
      "agency_operations",
    ],
    [
      "Operating",
      "Dues",
      "Operating",
      "KENTUCKY LEAGUE OF CITIES INC",
      "organization",
      "agency_operations",
    ],
    [
      "Contractual Services",
      "Voucher/Refund Services",
      "Metro Government Operations",
      "CHURCHILL DOWNS",
      "unknown",
      "grants_to_organizations",
    ],
    ["Operating", "Recreation Receipt Refund", "Operating", "A PERSON", "person", "other"],
    ["Operating", "EMS TAXES", "Operating", "KENTUCKY STATE TREASURER", "government", "other"],
    [
      "Operating",
      "Lease/Purchase Agreement",
      "Operating",
      "EDISON OWNER LLLP",
      "unknown",
      "debt_payments",
    ],
    ["Operating", "Retirement Employer Share", "Operating", "A FUND", "unknown", "pensions"],
    [
      "Supplies",
      "Office Supplies",
      "Metro Government Operations",
      "OFFICE DEPOT INC",
      "organization",
      "agency_operations",
    ],
    [
      "Contractual Services",
      "Prevention",
      "Metro Government Operations",
      "BROADWAY MANAGEMENT GROUP LLC",
      "organization",
      "aid_to_individuals",
    ],
    [
      "Operating",
      "Prevention External Agency Contract",
      "Operating",
      "COALITION FOR THE HOMELESS INC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "Contractual Services",
      "Payments to Contractors",
      "Metro Government Capital",
      "WHITTENBERG CONSTRUCTION COMPANY",
      "unknown",
      "construction",
    ],
    [
      "Contractual Services",
      "Payments to Contractors",
      "Metro Government Operations",
      "VOLUNTEERS OF AMERICA MID-STATES",
      "unknown",
      "contractors_and_it",
    ],
    [
      "Operating",
      "Miscellaneous Services",
      "Operating",
      "LOUISVILLE METRO AFFORDABLE HOUSING TRUST FUND",
      "unknown",
      "grants_to_organizations",
    ],
    [
      "Operating",
      "Miscellaneous Services",
      "Operating",
      "NATURCHEM INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "Capital",
      "Equipment-Specialized",
      "Capital",
      "A COMPANY INC",
      "organization",
      "construction",
    ],
    [
      "Operating",
      "Grant Community Assistance",
      "Operating",
      "A PERSON",
      "person",
      "aid_to_individuals",
    ],
    [
      "Operating",
      "External Agency Contract",
      "Operating",
      "A PERSON",
      "person",
      "aid_to_individuals",
    ],
    [
      "Operating",
      "Vehicles Light Trucks General Transp Use",
      "Operating",
      "A DEALER INC",
      "organization",
      "construction",
    ],
    [
      "Interdepartment Charges",
      "Inter-department Services",
      "Metro Government Operations",
      "LOUISVILLE METRO",
      "government",
      "transfers_within_government",
    ],
  ];
  it.each(cases)(
    "%s / %s (%s, %s) is mapped by hand",
    (code, name, type, payee, kind, expected) => {
      const got = mapCategory(LOU_CATEGORY_RULES, {
        code,
        name,
        agency: "",
        program: `${type}\t${payee}`,
        payeeType: kind,
      });
      expect(got.category).toBe(expected);
    },
  );

  it("leaves almost nothing unmapped in any year", () => {
    for (const y of lou.years) {
      if (!Array.isArray(y.byCategory)) continue;
      const unmapped = y.byCategory
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, c) => s + Math.abs(c.amount), 0);
      expect(unmapped, `FY${y.fiscalYear}`).toBeLessThanOrEqual(y.total * 0.001);
    }
  });
});

describe("Louisville raw files", () => {
  const raw = join(ROOT, LOU.rawDir);

  /** This test's own reader: lines and the amount column summed in cents (BigInt). */
  async function recount(path: string, field: string): Promise<{ lines: number; cents: bigint }> {
    const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }) });
    let header: string[] | null = null;
    let index = -1;
    let lines = 0;
    let cents = 0n;
    let pending = "";
    for await (const text of rl) {
      // Quoted fields may hold line breaks: join physical lines until quotes balance.
      pending = pending === "" ? text : `${pending}\n${text}`;
      if ((pending.match(/"/g) ?? []).length % 2 === 1) continue;
      const fields: string[] = [];
      let cur = "";
      let quoted = false;
      for (let i = 0; i < pending.length; i++) {
        const c = must(pending[i], "character i of pending");
        if (quoted) {
          if (c === '"' && pending[i + 1] === '"') {
            cur += '"';
            i++;
          } else if (c === '"') quoted = false;
          else cur += c;
        } else if (c === '"') quoted = true;
        else if (c === ",") {
          fields.push(cur);
          cur = "";
        } else cur += c;
      }
      fields.push(cur);
      pending = "";
      if (!header) {
        header = fields.map((h) => h.replace(/^\uFEFF/, ""));
        index = header.indexOf(field);
        expect(index, field).toBeGreaterThanOrEqual(0);
        continue;
      }
      lines += 1;
      const v = itemAt(fields, index).trim();
      if (v === "") continue;
      const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(v);
      expect(m, v).not.toBeNull();
      const c =
        BigInt(capture(must(m, "m"), 2)) * 100n + BigInt((must(m, "m")[3] ?? "").padEnd(2, "0"));
      cents += must(m, "m")[1] ? -c : c;
    }
    return { lines, cents };
  }

  it.runIf(hasRaw(raw))(
    "matches every year's total and line count recomputed from the cached CSVs",
    async () => {
      for (const y of lou.years) {
        const field =
          recordEntry(LOU_TABLES, y.fiscalYear).layout === "legacy"
            ? "DistributionAmt"
            : "extended_amount";
        const { lines, cents } = await recount(
          join(raw, `${y.fiscalYear}`, csvFileName(y.fiscalYear)),
          field,
        );
        expect(lines, `${y.fiscalYear} lines`).toBe(y.paymentCount);
        expect(Number((cents + (cents < 0n ? -50n : 50n)) / 100n), `${y.fiscalYear}`).toBe(y.total);
        const table = readTableTotal(join(raw, `${y.fiscalYear}`, "table-total.json"));
        expect(table.lines).toBe(lines);
        expect(BigInt(table.cents)).toBe(cents);
      }
    },
    120_000,
  );

  it.runIf(hasRaw(raw))(
    "has cached files that match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "2148003.json"),
        manifestSchema,
      );
      expect(manifest.entries).toHaveLength(2 * Object.keys(LOU_TABLES).length);
      for (const e of manifest.entries) {
        expect(e.path.startsWith(`${LOU.rawDir}/`)).toBe(true);
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      }
    },
    60_000,
  );
});
