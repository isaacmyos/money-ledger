// New Jersey's checkbook: coverage, category rules on reviewed cases, the independent total, the
// privacy labels, and totals recomputed from the cached raw pages (and the ACFR figures from the
// cached PDF) where they exist.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { NJ_CATEGORY_RULES, njCodedRow } from "../../pipeline/checkbooks/nj/categories.ts";
import {
  NJ_ACFR,
  NJ_ACFR_EXPENSES_MILLIONS,
  NJ_PRIVACY,
  NO_PAYEE_LABEL,
  njAgencyName,
  njCleanName,
} from "../../pipeline/checkbooks/nj/config.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, itemAt, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const nj = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "34.json")));
const YEARS = [...Array(24).keys()].map((i) => 2003 + i);

describe("New Jersey", () => {
  it("covers FY2003 to FY2026, to the dollar, with categories and payees but no months", () => {
    expect(nj.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(nj.coverage.missingYears).toEqual([]);
    expect(nj.coverage.latestCompleteYear).toBe(2026);
    for (const y of nj.years) {
      expect(y.precision).toBe(1);
      expect(y.paymentCount).toBeNull();
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.monthly.kind === "not_reported" && y.monthly.note).toMatch(/FY_THROUGH_DATE/);
    }
  });

  it("equals the dataset's own yearly total, queried separately, every year", () => {
    const totals = nj.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass")).toBe(true);
    // Published totals checked by hand on 2026-12-12 (budget_fiscal_year, sum(expended_amt)).
    const byYear = new Map(nj.years.map((y) => [y.fiscalYear, y.total]));
    expect(byYear.get(2003)).toBe(44_881_192_903);
    expect(byYear.get(2015)).toBe(59_682_109_934);
    expect(byYear.get(2021)).toBe(112_433_804_616);
    expect(byYear.get(2025)).toBe(97_384_964_268);
  });

  it("compares FY2016-FY2025 with the ACFR and FY2012-FY2024 with Census, all explained", () => {
    const acfr = nj.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([...Array(10).keys()].map((i) => 2016 + i));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.85);
      expect(r.ratio).toBeLessThan(1.25);
    }
    const census = nj.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([...Array(13).keys()].map((i) => 2012 + i));
    for (const r of census) {
      expect(r.status).toBe("explained");
      if (r.fiscalYear === 2021) {
        // Pandemic unemployment benefits, outside Census general expenditure.
        expect(r.ratio).toBeCloseTo(1.51, 2);
        expect(r.note).toMatch(/unemployment/);
      } else {
        expect(r.ratio).toBeGreaterThan(0.94);
        expect(r.ratio).toBeLessThan(1.18);
      }
    }
    for (const fy of [2013, 2020, 2021])
      expect(
        must(
          census.find((r) => r.fiscalYear === fy),
          "census.find(…)",
        ).note,
      ).not.toMatch(/^Ratio [\d.]+, within/);
  });

  it("declares its scope and Census band", () => {
    const { scope, censusRatioBand } = nj.coverage;
    expect(scope.includes.join(" ")).toMatch(/payroll/i);
    expect(scope.excludes.join(" ")).toMatch(/Obligations/);
    expect(censusRatioBand).toMatchObject({ min: 0.9, max: 1.4 });
  });

  it("withholds people every year, and shows lines without a payee as not itemized", () => {
    for (const log of nj.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(10_000);
    }
    for (const y of nj.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toContain(NO_PAYEE_LABEL);
      expect(y.payees.notItemized.labels).toContain("FISCAL AGENT VENDOR");
      expect(y.payees.notItemized.amount).toBeGreaterThan(y.total * 0.25);
    }
  });

  it("reads the payee labels and reviewed names", () => {
    expect(njCleanName("*")).toBe(NO_PAYEE_LABEL);
    expect(njCleanName("  NEWARK   BD OF ED ")).toBe("NEWARK BD OF ED");
    expect(classifyPayee(NO_PAYEE_LABEL, [], NJ_PRIVACY)).toMatchObject({
      bucket: "not_itemized",
    });
    expect(classifyPayee("VARIOUS", [], NJ_PRIVACY)).toMatchObject({ bucket: "not_itemized" });
    expect(classifyPayee("NEWARK BD OF ED", [], NJ_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
      verified: true,
    });
    expect(classifyPayee("PSE&G", [], NJ_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("JOHN Q SMITH", [], NJ_PRIVACY).bucket).toBe("individual");
  });

  it("names agencies readably", () => {
    expect(njAgencyName("HUMAN SERVICES")).toBe("Department of Human Services");
    expect(njAgencyName("TREASURY")).toBe("Department of the Treasury");
    expect(njAgencyName("JUVENILE JUSTICE COMMISSION")).toBe("Juvenile Justice Commission");
    const fy2025 = must(
      nj.years.find((y) => y.fiscalYear === 2025),
      "nj.years.find(…)",
    );
    expect(firstOf(fy2025.byAgency).name).toBe("Department of Human Services");
    expect(firstOf(fy2025.byAgency).originalNames).toEqual(["HUMAN SERVICES"]);
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "34");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached raw pages, and the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "34.json"),
        manifestSchema,
      );
      for (const e of manifest.entries)
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      // Our own reader: Socrata quotes every value, doubling quotes inside it; a null is empty.
      const fields = (line: string) => {
        const out: string[] = [];
        let field = "";
        let quoted = false;
        for (let i = 0; i < line.length; i++) {
          const ch = must(line[i], "character i of line");
          if (quoted && ch === '"' && line[i + 1] === '"') {
            field += '"';
            i++;
          } else if (ch === '"') quoted = !quoted;
          else if (ch === "," && !quoted) {
            out.push(field);
            field = "";
          } else field += ch;
        }
        out.push(field);
        return out;
      };
      const sumFile = (path: string) => {
        const lines = readFileSync(path, "utf8").split("\n");
        const header = fields(firstOf(lines));
        const at = header.indexOf("expended_sum");
        let cents = 0n;
        for (const line of lines.slice(1)) {
          if (line.trim() === "") continue;
          const row = fields(line);
          expect(row.length, line).toBe(header.length);
          const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(itemAt(row, at));
          if (!m) throw new Error(`${path}: unexpected amount ${row[at]}`);
          const value = BigInt(capture(m, 2)) * 100n + BigInt((m[3] ?? "").padEnd(2, "0"));
          cents += m[1] ? -value : value;
        }
        return cents;
      };
      for (const y of nj.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        const files = readdirSync(dir);
        for (const q of ["ledger", "payees", "total"]) {
          const cents = files
            .filter((f) => f.startsWith(`${q}-`) && f.endsWith(".csv"))
            .reduce((s, f) => s + sumFile(join(dir, f)), 0n);
          expect(Math.round(Number(cents) / 100), `FY${y.fiscalYear} ${q}`).toBe(y.total);
        }
      }
    },
    // 24 years of cached pages (about 150 MB) are hashed and summed.
    120_000,
  );

  const pdf = join(ROOT, NJ_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's ten-year primary government expenses from the cached PDF",
    () => {
      const page = (n: string) =>
        execFileSync("pdftotext", ["-f", n, "-l", n, "-layout", pdf, "-"], { encoding: "utf8" });
      const numbers = (line: string) =>
        [...line.matchAll(/\d{1,3}(?:,\d{3})*\.\d/g)].map((m) => Number(m[0].replace(/,/g, "")));
      const [first, second] = NJ_ACFR.pdfPages.map(page);
      expect(first).toContain("CHANGES IN NET POSITION (Continued)");
      const lines = must(first, "first").split("\n");
      const total = lines.findIndex((l) => /^\s*Total Primary Government\s*$/.test(l));
      const recent = numbers(
        must(
          lines.slice(total + 1).find((l) => /^\s*Expenses\s/.test(l)),
          "lines.slice(total + 1).find(…)",
        ),
      );
      // The second page carries FY2022-FY2016 without labels; the primary government's expenses
      // are the first "$" row after the business-type activities' net position.
      const older = must(
        must(second, "second")
          .split("\n")
          .filter((l) => /^\$\s/.test(l))
          .map(numbers)
          .find((v) => v.length === 7 && firstOf(v) > 50_000),
        "the older years' line",
      );
      const expected = Object.entries(NJ_ACFR_EXPENSES_MILLIONS)
        .sort((a, b) => Number(b[0]) - Number(a[0]))
        .map(([, v]) => v);
      expect([...recent, ...older]).toEqual(expected);
    },
  );
});

describe("New Jersey rules", () => {
  checkRules(NJ_CATEGORY_RULES);
  const map = (agency: string, organization: string, objectClass: string, object: string) =>
    mapCategory(
      NJ_CATEGORY_RULES,
      njCodedRow({
        agency,
        organization,
        program: "",
        funding: "",
        expenditureCategory: objectClass,
        expenditureDesc: object,
        cents: 0,
        rows: 0,
      }).row,
    ).category;
  const AID = "STATE AID/GRANTS/LOANS";
  const SP = "SPECIAL PURPOSE";

  // Checked by hand against the Appropriations Act's object classes and what each division pays
  // for (the payees on the rows), 2026-12-12.
  it.each([
    [
      "HUMAN SERVICES",
      "DIV OF MED ASST HEALTH SERV",
      AID,
      "GRANTS-IN-AID NON-CONTRACT SER",
      "medical_care",
    ],
    ["HEALTH", "HEALTH CARE FINANCING", AID, "GRANTS-IN-AID NON-CONTRACT SER", "medical_care"],
    ["EDUCATION", "FINANCIAL SERVICES", AID, "ST AID PYMT TO SCHOOL DISTRICT", "aid_to_schools"],
    ["EDUCATION", "FINANCIAL SERVICES", AID, "STATE AID PAYTMENTS REIMBURSE", "aid_to_schools"],
    [
      "EDUCATION",
      "TEACHERS PENSION&ANNUITY ASST",
      AID,
      "EMPB PMTS FOR LOCAL SCHOOL DTS",
      "pensions",
    ],
    [
      "EDUCATION",
      "TEACHERS PENSION&ANNUITY ASST",
      AID,
      "ST AID PYMT TO SCHOOL DISTRICT",
      "aid_to_schools",
    ],
    [
      "INTER-DEPARTMENTAL ACCOUNTS",
      "EMPLOYEE BENEFITS",
      SP,
      "STATE CONTRIBUTIONS PENS FUNDS",
      "pensions",
    ],
    [
      "INTER-DEPARTMENTAL ACCOUNTS",
      "EMPLOYEE BENEFITS",
      "PERSONAL SERVICES",
      "EMPLOYEE BENEFITS",
      "insurance_and_claims",
    ],
    ["LABOR", "UNEMPLOYMENT INSURANCE", SP, "OTHER SPECIAL PURPOSE", "aid_to_individuals"],
    ["TREASURY", "NEW JERSEY LOTTERY", SP, "OTHER SPECIAL PURPOSE", "other"],
    [
      "TREASURY",
      "NEW JERSEY LOTTERY",
      "INTERFUND TRANSFERS",
      "INTERFUND TRANSFERS GEN FUND",
      "transfers_within_government",
    ],
    [
      "TREASURY",
      "STATE SUBSIDIES AND SERVICES",
      AID,
      "STATE AID - QUALIFIED BOND",
      "debt_payments",
    ],
    ["TREASURY", "DIVISION OF ADMINISTRATION", SP, "BOND REDEMPTION", "debt_payments"],
    [
      "TREASURY",
      "DIVISION OF ADMINISTRATION",
      AID,
      "ST AID TO THIRD PARTY PROVIDER",
      "debt_payments",
    ],
    [
      "TREASURY",
      "OTHER DISTRIBUTED TAXES",
      AID,
      "ST AID PAYMENTS TO MUNICIPAL",
      "aid_to_local_governments",
    ],
    ["TREASURY", "UNCLAIMED PROPERTY ADMIN", SP, "OTHER SPECIAL PURPOSE", "other"],
    [
      "TRANSPORTATION",
      "CONSTRUCTION OF ST HIGHWAY FAC",
      "CAPITAL",
      "HIGHWAY ROAD BRIDGE CONST",
      "construction",
    ],
    ["TRANSPORTATION", "TRUST FUND FEDERAL - HIGHWAY", SP, "DRAWDOWNS", "construction"],
    [
      "TRANSPORTATION",
      "CONST OF PUBLIC TRANS FAC",
      "CAPITAL",
      "PUBLIC TRANPORATION",
      "transfers_within_government",
    ],
    [
      "TRANSPORTATION",
      "TRANSPORTATION SYS IMPROVEMENT",
      "CAPITAL",
      "INTERFUND TRANSFERS OTHER",
      "transfers_within_government",
    ],
    [
      "NEW JERSEY TRANSIT CORPORATION",
      "PUBLIC TRANSPORTATION SERVICES",
      AID,
      "GRANTS-IN-AID THIRD PARTY PROV",
      "transfers_within_government",
    ],
    [
      "HUMAN SERVICES",
      "DIV OF DEV DISABILITIES",
      AID,
      "GRANTS-IN-AID NON-CONTRACT SER",
      "aid_to_individuals",
    ],
    [
      "HUMAN SERVICES",
      "DIVISION OF FAMILY DEVELOPMENT",
      AID,
      "GRANTS-IN-AID PAY TO COUNTIES",
      "aid_to_individuals",
    ],
    [
      "AGRICULTURE",
      "DIV OF FOOD & NUTRITION",
      AID,
      "GRANTS-IN-AID THIRD PARTY PROV",
      "aid_to_individuals",
    ],
    [
      "COMMUNITY AFFAIRS",
      "HOUSING SERVICES",
      AID,
      "GRANTS-IN-AID TO INDIVIDUALS",
      "aid_to_individuals",
    ],
    [
      "HUMAN SERVICES",
      "DIV OF MENTAL HEALTH SERVICES",
      AID,
      "GRANTS-IN-AID THIRD PARTY PROV",
      "grants_to_organizations",
    ],
    [
      "STATE",
      "NJ STATE COUNCIL ON THE ARTS",
      AID,
      "GRANTS-IN-AID THIRD PARTY PROV",
      "grants_to_organizations",
    ],
    ["STATE", "RUTGERS-STATE UNIVERSITY - NEW", SP, "DRAWDOWNS", "higher_education"],
    [
      "STATE",
      "MONTCLAIR STATE UNIVERSITY",
      AID,
      "G-I-A PYMT STATE COLLS & UNIVS",
      "higher_education",
    ],
    [
      "TREASURY",
      "HIGHER EDUCATION ADMIN",
      AID,
      "STATE AID PAYMENTS TO COUNTIES",
      "higher_education",
    ],
    [
      "LAW AND PUBLIC SAFETY",
      "NEW JERSEY STATE POLICE",
      "PERSONAL SERVICES",
      "SALARIES AND WAGES",
      "agency_operations",
    ],
    [
      "LAW AND PUBLIC SAFETY",
      "NEW JERSEY STATE POLICE",
      AID,
      "GRANTS-IN-AID PAY TO MUNICIPAL",
      "aid_to_local_governments",
    ],
    [
      "CORRECTIONS",
      "DIV OF OPERATIONS",
      "SERVICES OTHER THAN PERSONAL",
      "MED DOCS/NURSES/HOSPS/THERAPTS",
      "contractors_and_it",
    ],
    [
      "INTER-DEPARTMENTAL ACCOUNTS",
      "INTERDEPARTMENTAL",
      "MAINTENANCE AND FIXED CHARGES",
      "RENT BUILDINGS AND GROUNDS",
      "agency_operations",
    ],
    [
      "BANKING AND INSURANCE",
      "DIV OF ACTUARIAL SERVICES",
      SP,
      "OTHER SPECIAL PURPOSE",
      "insurance_and_claims",
    ],
    ["INTER-DEPARTMENTAL ACCOUNTS", "STATE CONTINGENCY FUND", SP, "OTHER SPECIAL PURPOSE", "other"],
  ])("%s / %s, %s: %s → %s", (agency, organization, objectClass, object, category) => {
    expect(map(agency, organization, objectClass, object)).toBe(category);
  });
});
