// Detroit's checkbook (data/checkbooks/2622000.json): coverage, the table's own totals, the Census
// band, the unavailable ACFR check, period and name reading, privacy of the City's payee labels and
// types, category rules on reviewed cases, and totals recomputed from the cached CSV with a reader
// of this test's own. The shared file checks (schema, sources, names, redaction log, sums, Census
// band, unmapped share) are in data.test.ts.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { DET_CATEGORY_RULES } from "../../pipeline/checkbooks/mi-detroit/categories.ts";
import {
  DET,
  DET_PARTIAL,
  DET_PRIVACY,
  DET_REDACTED_LABELS,
  csvUrl,
  detIsIndividualType,
  payeeTypeOf,
  portalDownloadUrl,
  totalsUrl,
} from "../../pipeline/checkbooks/mi-detroit/config.ts";
import { readTableTotals } from "../../pipeline/checkbooks/lib/arcgis.ts";
import { agencyName, periodMonth } from "../../pipeline/checkbooks/mi-detroit/run.ts";
import { hasRaw } from "../support/raw.ts";
import { capture, entryOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const det = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "2622000.json")));
const YEARS = [2018, 2019, 2020];

/** Yearly totals and line counts summed by hand from the CSV (a separate script, 2026-12-14). */
const BY_HAND: Readonly<Record<number, { lines: number; total: number }>> = {
  2018: { lines: 132_274, total: 1_215_805_729 },
  2019: { lines: 140_008, total: 1_335_271_652 },
  2020: { lines: 120_776, total: 1_205_773_113 },
};

const months = (fy: number) =>
  Array.from({ length: 12 }, (_, i) => {
    const m = ((6 + i) % 12) + 1;
    return `${m >= 7 ? fy - 1 : fy}-${String(m).padStart(2, "0")}`;
  });

describe("Detroit", () => {
  it("covers FY2018 to FY2020, July-to-June years, exact to the cent", () => {
    expect(det.placeId).toBe("2622000");
    expect(det.state).toBe("MI");
    expect(det.fiscalYearStartMonth).toBe(7);
    expect(det.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(det.coverage.missingYears).toEqual([]);
    expect(det.coverage.latestCompleteYear).toBe(2020);
    expect(det.coverage.sourceTotal).toBeUndefined();
    for (const y of det.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      // Twelve accounting months, plus post-closing adjustments in August 2018 (FY2018) and
      // July 2020 (FY2020).
      const extra = y.fiscalYear === 2018 ? ["2018-08"] : y.fiscalYear === 2020 ? ["2020-07"] : [];
      expect(y.monthly.months.map((m) => m.month)).toEqual([...months(y.fiscalYear), ...extra]);
    }
  });

  it("leaves out FY2021, published for two months only, and says so", () => {
    expect(det.years.some((y) => y.fiscalYear === DET_PARTIAL.year)).toBe(false);
    const excludes = det.coverage.scope.excludes.join(" ");
    expect(excludes).toContain("FY2021");
    expect(excludes).toContain("22,476");
    expect(excludes).toContain("November and December 2020");
    expect(excludes).toContain("payroll");
  });

  it("equals the table's own totals every year, and every sum adds up", () => {
    const totals = det.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = det.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals and line counts summed by hand", () => {
    for (const y of det.years) {
      expect(y.total, `${y.fiscalYear}`).toBe(recordEntry(BY_HAND, y.fiscalYear).total);
      expect(y.paymentCount, `${y.fiscalYear}`).toBe(recordEntry(BY_HAND, y.fiscalYear).lines);
    }
  });

  it("sits in its documented Census band, and records the ACFR check as unavailable", () => {
    const census = det.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS);
    const band = det.coverage.censusRatioBand;
    expect(band.max - band.min).toBeLessThanOrEqual(0.5);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThanOrEqual(band.min);
      expect(r.ratio).toBeLessThanOrEqual(band.max);
    }
    expect(census.map((r) => r.ratio)).toEqual([0.6999, 0.7782, 0.6893]);
    // The ACFRs are only on detroitmi.gov, which answers with a Cloudflare challenge.
    expect(det.reconciliation.some((r) => r.check === "state_ledger_ratio")).toBe(false);
    const note = det.notes.find((n) => n.startsWith("The ACFR check is unavailable"));
    expect(note).toContain("Cloudflare");
  });

  it("reads accounting periods and agency names", () => {
    expect(periodMonth("2020/03/19 00:00:00+00")).toBe("2019-03");
    expect(periodMonth("2020/11/17 00:00:00+00")).toBe("2017-11");
    expect(periodMonth("2021/12/20 00:00:00+00")).toBe("2020-12");
    expect(() => periodMonth("3/19/2019")).toThrow();
    expect(() => periodMonth("2020/13/19 00:00:00+00")).toThrow();
    expect(agencyName("Water & Sewerage Department")).toBe("Water and Sewerage Department");
    expect(agencyName("Buildings, Safety Engineering & Environmental Department")).toBe(
      "Buildings Safety Engineering and Environmental Department",
    );
  });

  it("counts the City's name labels and person types as individuals", () => {
    for (const label of DET_REDACTED_LABELS) {
      const cls = classifyPayee(label, [payeeTypeOf("ORGANIZATION", "SUPPLIER")], DET_PRIVACY);
      expect(cls, label).toMatchObject({ bucket: "individual", reason: "state_redacted" });
    }
    expect(detIsIndividualType(payeeTypeOf("PERSON", ""))).toBe(true);
    for (const t of ["ADVANCE PAY", "POLL WORKER", "JUROR", "GARNISHMENTS"])
      expect(detIsIndividualType(payeeTypeOf("ORGANIZATION", t)), t).toBe(true);
    for (const t of ["SUPPLIER", "NON-PO SUPPLIER", "THIRD PARTY", "PROPERTY TAX", ""])
      expect(detIsIndividualType(payeeTypeOf("ORGANIZATION", t)), t).toBe(false);
    const flagged = classifyPayee(
      "ACME SUPPLY INC",
      [payeeTypeOf("ORGANIZATION", "SUPPLIER"), payeeTypeOf("ORGANIZATION", "ADVANCE PAY")],
      DET_PRIVACY,
    );
    expect(flagged).toMatchObject({ bucket: "individual", reason: "state_flag_individual" });
    for (const y of det.years) {
      if (!("rows" in y.payees)) continue;
      const names = y.payees.rows.map((r) => r.name.toUpperCase());
      for (const label of DET_REDACTED_LABELS) expect(names).not.toContain(label.toUpperCase());
      const log = must(
        det.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "det.redactionLog.years.find(…)",
      );
      const reasons = log.byReason.map((r) => r.reason);
      expect(reasons).toContain("state_redacted");
      expect(reasons).toContain("state_flag_individual");
      expect(reasons).toContain("person_like_name");
    }
  });

  it("points at the Hub download, the portal's link and the table's statistics query", () => {
    expect(csvUrl).toBe(
      "https://hub.arcgis.com/api/v3/datasets/b064cbf3fd4c4ebc9ca74d15739a0820_0/downloads/data?format=csv&spatialRefId=4326&where=1%3D1",
    );
    expect(portalDownloadUrl).toBe(
      "https://data.detroitmi.gov/api/download/v1/items/b064cbf3fd4c4ebc9ca74d15739a0820/csv?layers=0",
    );
    expect(totalsUrl).toContain(
      "services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/Vendor_Spending/FeatureServer/0/query?",
    );
    expect(decodeURIComponent(totalsUrl)).toContain(
      '"onStatisticField":"invoice_payment_dist_amount"',
    );
    expect(totalsUrl).toContain("groupByFieldsForStatistics=fiscal_year");
  });
});

interface Case {
  code: string;
  name: string;
  agency?: string;
  payee?: string;
  kind?: string;
  category: string;
  rule: string;
}

// Checked by hand against the objects' largest payees and agencies in FY2018-FY2020.
const CASES: Case[] = [
  {
    code: "Pass Through",
    name: "Due to Board Of Ed-Taxes",
    payee: "DETROIT PUBLIC SCHOOLS",
    kind: "government",
    category: "aid_to_schools",
    rule: "det-pass-through-schools",
  },
  {
    code: "Pass Through",
    name: "Due to County Govt",
    payee: "WAYNE COUNTY",
    kind: "government",
    category: "aid_to_local_governments",
    rule: "det-pass-through-governments",
  },
  {
    code: "Pass Through",
    name: "Due to Board Of Ed-Taxes",
    payee: "DOWNTOWN DEVELOPMENT AUTHORITY",
    kind: "government",
    category: "aid_to_local_governments",
    rule: "det-pass-through-governments",
  },
  {
    code: "Pass Through",
    name: "Due to Library",
    payee: "DETROIT PUBLIC LIBRARY",
    kind: "government",
    category: "aid_to_local_governments",
    rule: "det-pass-through-governments",
  },
  {
    code: "Pass Through",
    name: "Due to General Fund (City Ad Valorum, RZ & Land Banks-Real)",
    payee: "CITY OF DETROIT",
    kind: "government",
    category: "transfers_within_government",
    rule: "det-pass-through-city-funds",
  },
  {
    code: "Pass Through",
    name: "Due to Solid Waste MGMT",
    payee: "DEPARTMENT OF PUBLIC WORKS",
    kind: "government",
    category: "transfers_within_government",
    rule: "det-pass-through-city-funds",
  },
  {
    code: "Pass Through",
    name: "Due to Debt Service Fund Class",
    payee: "US BANK NATIONAL ASSOC",
    kind: "organization",
    category: "debt_payments",
    rule: "det-pass-through-bond-trustee",
  },
  {
    code: "Pass Through",
    name: "Empl W/H-Other Deductions",
    payee: "COLONIAL LIFE INS COMPANY",
    kind: "organization",
    category: "agency_operations",
    rule: "det-pass-through-payroll",
  },
  {
    code: "Pass Through",
    name: "Due to BIZ",
    payee: "DOWNTOWN DETROIT BUSINESS IMPROVEMENT ZONE",
    kind: "organization",
    category: "other",
    rule: "det-pass-through-other",
  },
  {
    code: "Employee Benefits",
    name: "Hospit-Blue Cross-Gen City",
    payee: "BLUE CROSS/BLUE SHIELD OF MICHIGAN",
    kind: "organization",
    category: "insurance_and_claims",
    rule: "det-employee-benefits",
  },
  {
    code: "Employee Benefits",
    name: "Emp Benefits-Pensions",
    payee: "Employee",
    kind: "person",
    category: "pensions",
    rule: "det-pensions",
  },
  {
    code: "Professional and Contractual Services",
    name: "Medical-Other",
    agency: "Detroit Health Department",
    payee: "SOUTHEASTERN MICHIGAN HEALTH ASSOC",
    kind: "organization",
    category: "medical_care",
    rule: "det-health-department-medical",
  },
  {
    code: "Professional and Contractual Services",
    name: "Medical-Other",
    agency: "Police Department",
    kind: "organization",
    category: "contractors_and_it",
    rule: "det-professional-services",
  },
  {
    code: "Professional and Contractual Services",
    name: "Contract Svcs-Other-Misc",
    payee: "INLAND WATERS POLLUTION CONTROL INC",
    kind: "organization",
    category: "contractors_and_it",
    rule: "det-professional-services",
  },
  {
    code: "Operating Supplies",
    name: "Demolition & Excavation Services",
    payee: "ADAMO DEMOLITION COMPANY",
    kind: "organization",
    category: "contractors_and_it",
    rule: "det-demolition",
  },
  {
    code: "Operating Supplies",
    name: "Software Maintenance",
    payee: "CDW GOVERNMENT LLC",
    kind: "organization",
    category: "contractors_and_it",
    rule: "det-it-maintenance",
  },
  {
    code: "Capital Outlays",
    name: "Major Rep - Impro. Other Than Bldg",
    payee: "GIORGI CONCRETE LLC",
    kind: "organization",
    category: "construction",
    rule: "det-capital",
  },
  {
    code: "Capital Equipment",
    name: "Acquisitions-Buses",
    payee: "NEW FLYER OF AMERICA, INC.",
    kind: "organization",
    category: "construction",
    rule: "det-capital",
  },
  {
    code: "Operating Services",
    name: "Utilities-Electricity",
    payee: "DTE ENERGY",
    kind: "organization",
    category: "agency_operations",
    rule: "det-operations",
  },
  {
    code: "Operating Services",
    name: "Insurance Premium",
    payee: "ALLIANT INSURANCE SERVICES INC",
    kind: "organization",
    category: "insurance_and_claims",
    rule: "det-insurance",
  },
  {
    code: "Other Expenses",
    name: "Contribution For Operations",
    payee: "DETROIT LAND BANK AUTHORITY",
    kind: "government",
    category: "aid_to_local_governments",
    rule: "det-grants-governments",
  },
  {
    code: "Other Expenses",
    name: "Public Services-Block Grant",
    payee: "DETROIT RESCUE MISSION MINISTRIES",
    kind: "organization",
    category: "grants_to_organizations",
    rule: "det-grants-organizations",
  },
  {
    code: "Other Expenses",
    name: "Transfers To Other Funds",
    payee: "PUBLIC LIGHTING AUTHORITY",
    kind: "government",
    category: "transfers_within_government",
    rule: "det-transfers",
  },
  {
    code: "Other Expenses",
    name: "Litigation-Transportation",
    payee: "THE MIKE MORSE LAW FIRM",
    kind: "organization",
    category: "other",
    rule: "det-settlements",
  },
  {
    code: "Other Expenses",
    name: "Miscellaneous  Expense",
    payee: "DETROIT BUILDING AUTHORITY",
    kind: "government",
    category: "other",
    rule: "det-misc-expense",
  },
  {
    code: "Other Expenses",
    name: "Water Retail Assistance Program",
    payee: "WAYNE METROPOLITAN COMMUNITY ACTION AGENCY",
    kind: "organization",
    category: "aid_to_individuals",
    rule: "det-water-assistance",
  },
  {
    code: "Other Expenses",
    name: "Travel",
    payee: "Employee Expense",
    kind: "person",
    category: "agency_operations",
    rule: "det-other-expenses-operations",
  },
  {
    code: "Non Departmental",
    name: "Tax Overpayment",
    payee: "Taxpayer",
    kind: "person",
    category: "other",
    rule: "det-refunds",
  },
  {
    code: "Fixed Charges",
    name: "Retirement Of Debt-Principal",
    payee: "BANK OF NEW YORK MELLON",
    kind: "organization",
    category: "debt_payments",
    rule: "det-debt",
  },
];

describe("Detroit categories", () => {
  it("has unique rule ids", () => {
    expect(() => checkRules(DET_CATEGORY_RULES)).not.toThrow();
  });

  it.each(CASES)("$code / $name ($payee) is $category", (c) => {
    expect(
      mapCategory(DET_CATEGORY_RULES, {
        code: c.code,
        name: c.name,
        agency: c.agency ?? "Pass Through Payments",
        program: c.payee ?? "",
        payeeType: c.kind ?? "unknown",
      }),
    ).toEqual({ category: c.category, rule: c.rule });
  });

  it("checks every rule that holds over 1% of dollars", () => {
    const total = det.years.reduce((s, y) => s + y.total, 0);
    const byRule = new Map<string, number>();
    for (const y of det.years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            byRule.set(s.rule, (byRule.get(s.rule) ?? 0) + s.amount);
    const covered = new Set(CASES.map((c) => c.rule));
    for (const [rule, amount] of byRule)
      if (amount > 0.01 * total) expect(covered, `${rule} $${amount}`).toContain(rule);
    expect(byRule.has("unmapped")).toBe(false);
  });
});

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

describe("Detroit raw files", () => {
  const raw = join(ROOT, DET.rawDir);
  const csv = join(raw, DET.csvFile);

  async function recount(): Promise<Map<number, { lines: number; cents: bigint }>> {
    const out = new Map<number, { lines: number; cents: bigint }>();
    let amountAt = -1;
    let yearAt = -1;
    let width = 0;
    const rl = createInterface({ input: createReadStream(csv, { encoding: "utf8" }) });
    for await (const line of rl) {
      if (amountAt < 0) {
        const header = splitCsv(line.replace(/^\uFEFF/, ""));
        amountAt = header.indexOf("invoice_payment_dist_amount");
        yearAt = header.indexOf("fiscal_year");
        width = header.length;
        expect(amountAt).toBeGreaterThan(0);
        expect(yearAt).toBeGreaterThan(0);
        continue;
      }
      const fields = splitCsv(line);
      expect(fields.length, line).toBe(width);
      const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(itemAt(fields, amountAt));
      expect(m, line).not.toBeNull();
      const c =
        BigInt(capture(must(m, "m"), 2)) * 100n + BigInt((must(m, "m")[3] ?? "").padEnd(2, "0"));
      const fy = Number(fields[yearAt]);
      const o = out.get(fy) ?? { lines: 0, cents: 0n };
      o.lines += 1;
      o.cents += must(m, "m")[1] ? -c : c;
      out.set(fy, o);
    }
    return out;
  }

  it.runIf(hasRaw(csv))(
    "matches every year's total and line count recomputed from the cached CSV and the table",
    async () => {
      const sums = await recount();
      expect([...sums.keys()].sort()).toEqual([2018, 2019, 2020, 2021]);
      expect(entryOf(sums, DET_PARTIAL.year).lines).toBe(DET_PARTIAL.lines);
      const table = readTableTotals(join(raw, "table-totals.json"));
      for (const [fy, s] of sums) {
        expect(entryOf(table, fy).lines, `${fy}`).toBe(s.lines);
        expect(BigInt(entryOf(table, fy).cents), `${fy}`).toBe(s.cents);
      }
      for (const y of det.years) {
        const s = entryOf(sums, y.fiscalYear);
        expect(s.lines, `${y.fiscalYear} lines`).toBe(y.paymentCount);
        expect(Number((s.cents + (s.cents < 0n ? -50n : 50n)) / 100n), `${y.fiscalYear}`).toBe(
          y.total,
        );
      }
    },
    60_000,
  );

  it.runIf(hasRaw(csv))(
    "has cached files that match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "2622000.json"),
        manifestSchema,
      );
      expect(manifest.entries).toHaveLength(3);
      for (const e of manifest.entries) {
        expect(e.path.startsWith(`${DET.rawDir}/`)).toBe(true);
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      }
    },
    60_000,
  );
});
