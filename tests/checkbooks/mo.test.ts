// Missouri's checkbook: coverage, category rules on reviewed cases, the independent total from
// MAP's agency pages, the ACFR figures re-read from the cached PDF, and totals recomputed from the
// cached MAP files where they exist.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { MO_CATEGORY_RULES, moPayeeType } from "../../pipeline/checkbooks/mo/categories.ts";
import { MO_ACFR, MO_ACFR_EXPENSES } from "../../pipeline/checkbooks/mo/config.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const mo = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "29.json"), "utf8")),
);
const YEARS = Array.from({ length: 27 }, (_, i) => 2000 + i);

describe("Missouri", () => {
  it("covers FY2000 to FY2026 to the dollar, without months or payment counts", () => {
    expect(mo.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(mo.coverage.missingYears).toEqual([]);
    for (const y of mo.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(y.paymentCount).toBeNull();
      expect(y.monthly.kind).toBe("not_reported");
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      // 16 executive departments, 6 elected offices, the Legislature and the Judiciary.
      expect(y.byAgency.length).toBeGreaterThanOrEqual(24);
    }
  });

  it("equals MAP's own Payments by Agency total every year", () => {
    const checks = mo.reconciliation.filter((r) => r.check === "source_total");
    expect(checks.map((c) => c.fiscalYear)).toEqual(YEARS);
    expect(checks.every((c) => c.status === "pass" && c.ours === c.theirs)).toBe(true);
    for (const y of mo.years) expect(y.receipts.total.query).toContain(`?year=${y.fiscalYear}`);
  });

  it("compares FY2016-FY2025 with the ACFR and FY2012-FY2024 with Census", () => {
    const acfr = mo.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2016 && y <= 2025));
    expect(acfr.every((r) => r.status === "explained")).toBe(true);
    const census = mo.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2012 && y <= 2024));
  });

  it("shows MAP's bulk labels as not itemized and counts withheld payees as individuals", () => {
    for (const y of mo.years) {
      if (!("rows" in y.payees)) throw new Error("payees missing");
      expect(y.payees.notItemized.labels).toContain("RECIPIENTS OF MEDICAL ASST");
      expect(y.payees.notItemized.labels).toContain("PROCUREMENT CARD PAYMENT");
      expect(y.payees.individuals.amount).toBeGreaterThan(0);
      const log = must(
        mo.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "mo.redactionLog.years.find(…)",
      );
      const reasons = log.byReason.map((r) => r.reason);
      expect(reasons).toContain("state_redacted");
      expect(reasons).toContain("person_like_name");
    }
  });

  it("names every agency once, with readable names", () => {
    for (const y of mo.years) {
      const names = y.byAgency.map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toContain("Department of Social Services");
      expect(names).toContain("Department of Elementary and Secondary Education");
    }
  });

  const pdf = join(ROOT, MO_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's ten-year governmental expenses from the cached PDF",
    () => {
      const [first, last] = MO_ACFR.pdfPages.split("-");
      const text = execFileSync(
        "pdftotext",
        ["-f", must(first, "first"), "-l", must(last, "last"), "-layout", pdf, "-"],
        {
          encoding: "utf8",
        },
      );
      const numbers = (line: string) =>
        [...line.matchAll(/\d{1,3}(?:,\d{3})+/g)].map((m) => Number(m[0].replace(/,/g, "")));
      const [page1, page2] = text.split("\f");
      // FY2025-FY2022: the first "Total Expenses" line (governmental activities); FY2021-FY2016:
      // the facing page's first six-column line above $20 billion, the same row.
      const recent = numbers(
        must(
          must(page1, "page1")
            .split("\n")
            .find((l) => l.includes("Total Expenses")),
          "must(page1, 'page1').split('\n').find(…)",
        ),
      );
      const older = must(
        must(page2, "page2")
          .split("\n")
          .map(numbers)
          .filter((n) => n.length === 6)
          .find((n) => firstOf(n) > 20_000_000),
        "the figures line of page 2",
      );
      expect([...recent, ...older]).toEqual(
        [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016].map(
          (fy) => MO_ACFR_EXPENSES[fy],
        ),
      );
    },
  );

  const raw = join(ROOT, "data", "raw", "checkbooks", "29");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached MAP files and agency pages, whose hashes match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "29.json"),
        manifestSchema,
      );
      const hashes = new Map(manifest.entries.map((e) => [e.path, e.sha256]));
      // Whole cents from a decimal string, without the pipeline's parser.
      const cents = (s: string) => {
        const t = s.trim();
        const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
        const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
        return t.startsWith("-") ? -c : c;
      };
      for (const y of mo.years) {
        const fy = y.fiscalYear;
        const rel = `data/raw/checkbooks/29/fy${fy}/EXP_${fy}.txt`;
        const hash = createHash("sha256");
        let total = 0;
        let rest = "";
        let header = true;
        // Records end in CR LF; the amount is the text after the last "|".
        const take = (record: string) => {
          if (header) {
            header = false;
            return;
          }
          if (record !== "") total += cents(record.slice(record.lastIndexOf("|") + 1));
        };
        for await (const chunk of createReadStream(join(ROOT, rel))) {
          hash.update(chunk as Buffer);
          const parts = (rest + (chunk as Buffer).toString("utf8")).split("\r\n");
          rest = must(parts.pop(), "parts.pop(…)");
          parts.forEach(take);
        }
        take(rest);
        expect(hash.digest("hex"), rel).toBe(hashes.get(rel));
        expect(Math.round(total / 100), `FY${fy}`).toBe(y.total);

        const pageRel = `data/raw/checkbooks/29/fy${fy}/agencies-${fy}.html`;
        const page = readFileSync(join(ROOT, pageRel));
        expect(createHash("sha256").update(page).digest("hex"), pageRel).toBe(hashes.get(pageRel));
        const pageCents = [
          ...page.toString("utf8").matchAll(/open_export\('\d+','\d+'\)>\$(-?[\d,]+\.\d\d)</g),
        ].reduce((s, m) => s + cents(capture(m, 1).replace(/,/g, "")), 0);
        expect(pageCents, `FY${fy} agency page`).toBe(total);
      }
    },
    600_000,
  );
});

describe("Missouri rules", () => {
  checkRules(MO_CATEGORY_RULES);
  const map = (category: string, detail: string, agency: string, vendor: string) =>
    mapCategory(MO_CATEGORY_RULES, {
      code: detail,
      name: `${category}: ${detail}`,
      agency,
      payeeType: moPayeeType(vendor),
    }).category;
  const P = "PROGRAM DISTRIBUTIONS";

  it.each([
    [P, "MEDICAL ASSIST SERVICES", "SOCIAL SERVICES", "RECIPIENTS OF MEDICAL ASST", "medical_care"],
    [P, "HOME & COMMUNITY BASED SERVICES", "HEALTH AND SENIOR SERVICES", "STO DSS", "medical_care"],
    [P, "MENTAL HEALTH PAYMNTS-1099 YES", "MENTAL HEALTH", "COMPASS HEALTH INC", "medical_care"],
    [
      P,
      "AID EDUC INSTIT & SCHOOL DIST",
      "ELEMENTARY AND SECONDARY EDUCATION",
      "INDEPENDENCE SCHOOL DISTRICT",
      "aid_to_schools",
    ],
    [
      P,
      "AID EDUC INSTIT & SCHOOL DIST",
      "ELEMENTARY AND SECONDARY EDUCATION",
      "MISSOURI HEALTH & EDUCATIONAL",
      "aid_to_schools",
    ],
    [
      P,
      "AID EDUC INSTIT & SCHOOL DIST",
      "HIGHER EDUCATION AND WORKFORCE DEV",
      "MISSOURI STATE UNIVERSITY",
      "higher_education",
    ],
    [
      P,
      "AID EDUC INSTIT & SCHOOL DIST",
      "OFFICE OF ADMINISTRATION",
      "UNIVERSITY OF MO-COLUMBIA",
      "higher_education",
    ],
    [
      P,
      "PUBLIC ASSISTANCE PAYMENTS",
      "SOCIAL SERVICES",
      "RECIPIENTS OF PUBLIC ASST",
      "aid_to_individuals",
    ],
    [
      P,
      "EDUCATION ASSIST PAYMENTS",
      "HIGHER EDUCATION AND WORKFORCE DEV",
      "ST LOUIS COMMUNITY COLLEGE",
      "aid_to_individuals",
    ],
    [
      P,
      "SECOND INJURY PAYMENTS",
      "LABOR AND INDUSTRIAL RELATIONS",
      "RECIPIENTS OF SECOND INJ PAY",
      "insurance_and_claims",
    ],
    [
      P,
      "PROGRAM REIMBURSEMENTS",
      "HEALTH AND SENIOR SERVICES",
      "NEXTGEN RCM SERVICES LLC",
      "grants_to_organizations",
    ],
    [
      P,
      "PROGRAM REIMBURSEMENTS",
      "ECONOMIC DEVELOPMENT",
      "CITY OF KANSAS CITY TIF",
      "aid_to_local_governments",
    ],
    [
      P,
      "OTHER ASSISTANCE PAYMENTS",
      "ELEMENTARY AND SECONDARY EDUCATION",
      "HAZELWOOD SCHOOL DISTRICT",
      "aid_to_schools",
    ],
    [
      P,
      "OTHER ASSISTANCE BENEFITS",
      "LABOR AND INDUSTRIAL RELATIONS",
      "RECIPIENTS OF OTHER ASSISTANCE",
      "aid_to_individuals",
    ],
    [
      P,
      "OTHER ASSISTANCE BENEFITS",
      "PUBLIC SAFETY",
      "LESTER E COX MEDICAL CENTERS",
      "grants_to_organizations",
    ],
    [
      P,
      "CRF GRANT PAYMENTS",
      "ECONOMIC DEVELOPMENT",
      "COUNTY OF JACKSON-TREASURER",
      "aid_to_local_governments",
    ],
    [
      P,
      "LAND MGMT PRACTICES INCENTIVES",
      "NATURAL RESOURCES",
      "SMITH, JANE Q",
      "aid_to_individuals",
    ],
    [
      P,
      "AID TO LOCAL GOVERNMENTS",
      "TRANSPORTATION",
      "CITY OF ST JOSEPH",
      "aid_to_local_governments",
    ],
    [P, "AID TO LOCAL GOVERNMENTS", "TRANSPORTATION", "OATS  INC", "grants_to_organizations"],
    [P, "LOAN DISBURSE OTHER ENTITIES", "NATURAL RESOURCES", "CITY OF COLUMBIA", "debt_payments"],
    [
      P,
      "DISTRIBUTION  STATE AGENCIES",
      "OFFICE OF ADMINISTRATION",
      "DOR REVENUE",
      "transfers_within_government",
    ],
    [P, "DISTRIBUTIONS TO CLAIMANTS", "SOCIAL SERVICES", "STO DSS", "other"],
    ["DEBT SERVICE", "BOND PRINCIPAL", "TRANSPORTATION", "BOKF NA", "debt_payments"],
    [
      "PROPERTY & IMPROVEMENTS",
      "INFRASTRUCTURE CONSTRUCTION PAYMENTS",
      "TRANSPORTATION",
      "EMERY SAPP & SONS INC",
      "construction",
    ],
    [
      "PROPERTY & IMPROVEMENTS",
      "MINOR REPAIR, MAINT & IMPROVEMENT SERV",
      "CORRECTIONS",
      "GRAINGER",
      "agency_operations",
    ],
    [
      "PROFESSIONAL SERVICES",
      "OTHER PROFESSIONAL SERVICES",
      "SOCIAL SERVICES",
      "ACCENTURE LLP",
      "contractors_and_it",
    ],
    [
      "PROFESSIONAL SERVICES",
      "MEDICAL & DENTAL SERVICES",
      "CORRECTIONS",
      "CENTURION OF MISSOURI LLC",
      "contractors_and_it",
    ],
    [
      "PROFESSIONAL SERVICES",
      "ATTORNEY & SETTLEMENT PAYMENTS",
      "OFFICE OF ADMINISTRATION",
      "BARNES LAW FIRM LLC",
      "other",
    ],
    [
      "REPAIR & MAINTENANCE SERVICES",
      "COMPUTER SOFTWARE MAINTENANCE & LICENSES",
      "OFFICE OF ADMINISTRATION",
      "SHI INTERNATIONAL CORP",
      "contractors_and_it",
    ],
    ["MISCELLANEOUS EXPENSES", "LOTTERY PRIZES", "REVENUE", "MISSOURI LOTTERY GAME ACCT", "other"],
    [
      "MISCELLANEOUS EXPENSES",
      "INSURANCE & SURETY BOND PREMIUM",
      "TRANSPORTATION",
      "HIGHWAY COMMISSION INSURANCE",
      "insurance_and_claims",
    ],
    ["SUPPLIES", "OFFICE SUPPLIES", "REVENUE", "PROCUREMENT CARD PAYMENT", "agency_operations"],
    ["FUEL & UTILITIES", "ELECTRICITY", "CORRECTIONS", "AMEREN MISSOURI", "agency_operations"],
  ])("maps %s: %s (%s, %s) to %s", (category, detail, agency, vendor, expected) => {
    expect(map(category, detail, agency, vendor)).toBe(expected);
  });

  it.each([
    ["RECIPIENTS OF PUBLIC ASST", "withheld"],
    ["CURATORS UNIV OF MISSOURI", "college"],
    ["JUNIOR COLLEGE DISTRICT OF", "college"],
    ["FOX C 6", "school"],
    ["TROY R-III SCHOOL", "school"],
    ["SPECIAL SCHOOL DISTRICT OF ST", "school"],
    ["COUNTY OF ST LOUIS-TREASURER", "government"],
    ["EMERY SAPP & SONS INC", "organization"],
    ["SMITH, JANE Q", "person"],
  ])("reads %s as a %s payee", (vendor, kind) => {
    expect(moPayeeType(vendor)).toBe(kind);
  });
});
