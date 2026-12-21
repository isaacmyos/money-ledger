// New York's checkbook: coverage, the Comptroller's own totals, category rules on reviewed cases,
// payee kinds and agency names, and totals recomputed from the cached exports where they exist.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { NY_CATEGORY_RULES } from "../../pipeline/checkbooks/ny/categories.ts";
import { nyAgencyName, nyPayeeKind, PAYEE_KINDS } from "../../pipeline/checkbooks/ny/config.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf, itemAt, lastOf, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const ny = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "36.json"), "utf8")),
);
const YEARS = Array.from({ length: 14 }, (_, i) => 2013 + i);

describe("New York", () => {
  it("covers FY2013 (the first year published) to FY2026, to the dollar, with every month", () => {
    expect(ny.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(ny.coverage.missingYears).toEqual([]);
    for (const y of ny.years) {
      expect(y.precision).toBe(1);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.byAgency.length).toBeGreaterThan(80);
    }
  });

  it("equals the Comptroller's State Payments search total every year", () => {
    const checks = ny.reconciliation.filter((r) => r.check === "source_total");
    expect(checks.map((c) => c.fiscalYear)).toEqual(YEARS);
    for (const c of checks) {
      expect(c.status).toBe("pass");
      expect(c.ours).toBe(c.theirs);
    }
  });

  it("is compared with the ACFR's governmental funds expenditures every year", () => {
    const checks = ny.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(checks.map((c) => c.fiscalYear)).toEqual(YEARS);
    // Hand-read from the statements: FY2013 $133,314M, FY2024 $255,798M, FY2026 $285,558M.
    expect(firstOf(checks).theirs).toBe(133_314_000_000);
    expect(
      must(
        checks.find((c) => c.fiscalYear === 2024),
        "checks.find(…)",
      ).theirs,
    ).toBe(255_798_000_000);
    expect(lastOf(checks).theirs).toBe(285_558_000_000);
    for (const c of checks) expect(c.status).toBe("explained");
  });

  it("withholds the Comptroller's CONFIDENTIAL payees every year", () => {
    for (const y of ny.redactionLog.years) {
      const redacted = y.byReason.find((r) => r.reason === "state_redacted");
      expect(redacted?.payees, String(y.fiscalYear)).toBeGreaterThan(0);
      expect(y.byReason.find((r) => r.reason === "person_like_name")?.payees).toBeGreaterThan(100);
    }
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "36");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached exports, which match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "36.json"),
        manifestSchema,
      );
      for (const y of ny.years) {
        const rel = `data/raw/checkbooks/36/fy${y.fiscalYear}.txt.zip`;
        expect((await hashFile(join(ROOT, rel))).sha256).toBe(
          manifest.entries.find((e) => e.path === rel)?.sha256,
        );
        // Our own summing: the sixth quoted field of every line after the header, in cents.
        const child = spawn("unzip", ["-p", join(ROOT, rel)]);
        let cents = 0n;
        let rows = 0;
        let started = false;
        for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
          if (!started) {
            started = line.startsWith('"Vendor ID"');
            continue;
          }
          const amount = itemAt(line.split('"\t"'), 5);
          const [whole, frac = ""] = amount.split(".");
          const sign = must(whole, "whole").startsWith("-") ? -1n : 1n;
          cents +=
            sign *
            (BigInt(must(whole, "whole").replace("-", "")) * 100n + BigInt(frac.padEnd(2, "0")));
          rows += 1;
        }
        expect(rows).toBe(y.paymentCount);
        expect(Number((cents + 50n) / 100n)).toBe(y.total);
      }
    },
    600_000,
  );
});

describe("New York payee kinds and agency names", () => {
  it.each([
    ["0100000001", "UCS JURORS - ONLY", PAYEE_KINDS.pooled],
    ["0220000001", "RFND DTF PASS THROUGH ENTITY TAX", PAYEE_KINDS.refund],
    ["0310000001", "DS024 JPMORGAN CHASE BANK", PAYEE_KINDS.stateAccount],
    ["0430000055", "NYS DEPT OF LABOR UI CLEARING ACCOUNT", PAYEE_KINDS.stateAccount],
    ["1100045021", "CONFIDENTIAL", PAYEE_KINDS.withheld],
    ["1000000001", "UNEMPLOYMENT INSURANCE BENEFITS", PAYEE_KINDS.benefitRun],
    ["1000000002", "NEW YORK CITY SCHOOL DISTRICT", PAYEE_KINDS.schoolDistrict],
    ["1000000003", "ORANGE-ULSTER BOCES", PAYEE_KINDS.schoolDistrict],
    ["1000000004", "SUFFOLK COUNTY OF", PAYEE_KINDS.localGovernment],
    ["1000000005", "NEW YORK CITY OF", PAYEE_KINDS.localGovernment],
    ["1000000006", "NEW YORK STATE URBAN DEVELOPMENT CORP", PAYEE_KINDS.stateAuthority],
    ["1100000007", "DORMITORY AUTHORITY STATE OF NEW YORK", PAYEE_KINDS.stateAuthority],
    ["0600008404", "PATRICIA A PRZESTRZLSKI & CHRISTOPHER A", PAYEE_KINDS.person],
    ["1000000008", "CARDINAL HEALTH 110 LLC", PAYEE_KINDS.vendor],
  ])("%s %s is %s", (id, name, kind) => {
    expect(nyPayeeKind(id, name)).toBe(kind);
  });

  it.each([
    ["Addiction Services and Supports, Office of", "Office of Addiction Services and Supports"],
    ["LABOR, DEPARTMENT OF", "Department of Labor"],
    ["Labor, Department of", "Department of Labor"],
    ["Aging, State Office for the", "State Office for the Aging"],
    ["Budget, Division of the", "Division of the Budget"],
    ["Workers' Compensation Board", "Workers' Compensation Board"],
  ])("%s reads %s", (raw, name) => {
    expect(nyAgencyName(raw)).toBe(name);
  });
});

describe("New York rules", () => {
  checkRules(NY_CATEGORY_RULES);
  const map = (purpose: string, agency: string, payeeType: string = PAYEE_KINDS.vendor) =>
    mapCategory(NY_CATEGORY_RULES, { code: purpose, name: purpose, agency, payeeType }).category;
  const GRANT = "Local Grants And Public Assist";

  it.each([
    [GRANT, "Education, Department of", PAYEE_KINDS.schoolDistrict, "aid_to_schools"],
    [GRANT, "EDUCATION, DEPARTMENT OF", PAYEE_KINDS.schoolDistrict, "aid_to_schools"],
    [GRANT, "Health, Department of", PAYEE_KINDS.vendor, "medical_care"],
    [GRANT, "Health, Department of", PAYEE_KINDS.localGovernment, "aid_to_local_governments"],
    [GRANT, "Health, Department of", PAYEE_KINDS.stateAccount, "transfers_within_government"],
    [GRANT, "Mental Health, Office of", PAYEE_KINDS.vendor, "medical_care"],
    [
      GRANT,
      "Temporary and Disability Assistance, Office of",
      PAYEE_KINDS.localGovernment,
      "aid_to_individuals",
    ],
    [GRANT, "LABOR, DEPARTMENT OF", PAYEE_KINDS.benefitRun, "aid_to_individuals"],
    [GRANT, "Labor, Department of", PAYEE_KINDS.stateAccount, "transfers_within_government"],
    [GRANT, "Labor, Department of", PAYEE_KINDS.localGovernment, "aid_to_local_governments"],
    [
      GRANT,
      "Public Benefit Corporation",
      PAYEE_KINDS.stateAuthority,
      "transfers_within_government",
    ],
    [
      GRANT,
      "Higher Education Services Corporation",
      PAYEE_KINDS.stateAccount,
      "aid_to_individuals",
    ],
    [GRANT, "City University of New York", PAYEE_KINDS.localGovernment, "higher_education"],
    [
      GRANT,
      "State Comptroller, Office of the",
      PAYEE_KINDS.localGovernment,
      "aid_to_local_governments",
    ],
    [
      GRANT,
      "Homeland Security and Emergency Services, Division of",
      PAYEE_KINDS.vendor,
      "grants_to_organizations",
    ],
    [GRANT, "Arts, Council on the", PAYEE_KINDS.person, "aid_to_individuals"],
    [
      "Health Insurance - Active Employee Prescription Drug",
      "Civil Service, Department of",
      PAYEE_KINDS.vendor,
      "insurance_and_claims",
    ],
    ["Refunds", "Taxation and Finance, Department of", PAYEE_KINDS.refund, "other"],
    [
      "Pension Fund Contributions",
      "Miscellaneous State Agencies",
      PAYEE_KINDS.stateAccount,
      "pensions",
    ],
    [
      "Fixed Rate Interest; Fixed Rate Principal",
      "Miscellaneous State Agencies",
      PAYEE_KINDS.stateAccount,
      "debt_payments",
    ],
    ["Highway/Roads", "Transportation, Department of", PAYEE_KINDS.vendor, "construction"],
    ["Highway/Roads; Refunds", "Transportation, Department of", PAYEE_KINDS.vendor, "construction"],
    [
      "Non Classified IT Consulting",
      "Information Technology Services, Office of",
      PAYEE_KINDS.vendor,
      "contractors_and_it",
    ],
    [
      "Drug Supplies",
      "Corrections and Community Supervision, Department of",
      PAYEE_KINDS.vendor,
      "agency_operations",
    ],
    ["Base Rent", "General Services, Office of", PAYEE_KINDS.vendor, "agency_operations"],
    [
      "Central Printing/Copy - Interagency ",
      "Workers' Compensation Board",
      PAYEE_KINDS.stateAccount,
      "transfers_within_government",
    ],
    [
      "School Tax On Public Lands",
      "State Comptroller, Office of the",
      PAYEE_KINDS.localGovernment,
      "aid_to_local_governments",
    ],
    ["Court Of Claims - Settlement", "Law, Department of", PAYEE_KINDS.vendor, "other"],
    [
      "Clinical & Laboratory Services",
      "Corrections and Community Supervision, Department of",
      PAYEE_KINDS.vendor,
      "medical_care",
    ],
    [
      "Scholarships",
      "Higher Education Services Corporation",
      PAYEE_KINDS.college,
      "aid_to_individuals",
    ],
  ])("maps %s (%s, %s) to %s", (purpose, agency, kind, expected) => {
    expect(map(purpose, agency, kind)).toBe(expected);
  });
});
