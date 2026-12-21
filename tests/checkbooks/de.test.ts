// Delaware's checkbook: coverage, category rules on reviewed cases, the independent totals, the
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
import { DE_CATEGORY_RULES, dePayeeType } from "../../pipeline/checkbooks/de/categories.ts";
import { DE_ACFR, DE_ACFR_EXPENDITURES, DE_PRIVACY } from "../../pipeline/checkbooks/de/config.ts";
import { parseMills } from "../../pipeline/checkbooks/de/fetch.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { itemAt, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const de = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "10.json")));
const YEARS = [...Array(12).keys()].map((i) => 2015 + i);

describe("Delaware", () => {
  it("covers FY2015 to FY2026, to the dollar, with categories, payees and every month", () => {
    expect(de.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(de.coverage.missingYears).toEqual([]);
    expect(de.coverage.latestCompleteYear).toBe(2026);
    for (const y of de.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
      expect(y.paymentCount).toBeGreaterThan(1_300_000);
    }
  });

  it("equals the dataset's own total and the Expenditure Details dataset's total", () => {
    const totals = de.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass")).toBe(true);
    const details = de.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(details.map((r) => r.fiscalYear)).toEqual([2021, 2022, 2023, 2024, 2025, 2026]);
    expect(details.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    // Published totals checked by hand on 2026-12-12 (SELECT fiscal_year, sum(amount) GROUP BY).
    const byYear = new Map(de.years.map((y) => [y.fiscalYear, y.total]));
    expect(byYear.get(2015)).toBe(9_238_980_511);
    expect(byYear.get(2021)).toBe(12_705_815_922);
    expect(byYear.get(2025)).toBe(16_926_311_879);
    expect(byYear.get(2026)).toBe(17_030_446_557);
  });

  it("compares FY2016-FY2025 with the ACFR and FY2015-FY2024 with Census, all explained", () => {
    const acfr = de.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([...Array(10).keys()].map((i) => 2016 + i));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(1.1);
      expect(r.ratio).toBeLessThan(1.4);
    }
    const census = de.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([...Array(10).keys()].map((i) => 2015 + i));
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(1.05);
      expect(r.ratio).toBeLessThan(1.2);
    }
  });

  it("shows payroll as not itemized and withholds people every year", () => {
    for (const y of de.years) {
      if (!("rows" in y.payees)) throw new Error("payees");
      expect(y.payees.notItemized.labels).toEqual(
        expect.arrayContaining(["EMPLOYEE COMPENSATION", "OTHER EMPLOYMENT COSTS BENEFITS"]),
      );
      expect(y.payees.notItemized.amount).toBeGreaterThan(3_000_000_000);
    }
    for (const log of de.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(10_000);
    }
    const fy2025 = must(
      de.redactionLog.years.find((y) => y.fiscalYear === 2025),
      "de.redactionLog.years.find(…)",
    );
    const redacted = must(
      fy2025.byReason.find((r) => r.reason === "state_redacted"),
      "fy2025.byReason.find(…)",
    );
    expect(redacted.amount).toBeGreaterThan(100_000_000); // confidential settlements
  });

  it("reads the state's withheld and bulk labels", () => {
    expect(classifyPayee("SETTLEMENT PAYMENT", [], DE_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "state_redacted",
    });
    expect(classifyPayee("", [], DE_PRIVACY)).toMatchObject({ reason: "state_redacted" });
    expect(classifyPayee("EMPLOYEE COMPENSATION", [], DE_PRIVACY).bucket).toBe("not_itemized");
    expect(classifyPayee("Lisa Sneed", [], DE_PRIVACY)).toMatchObject({
      reason: "person_like_name",
    });
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "10");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached raw pages, and the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "10.json"),
        manifestSchema,
      );
      for (const e of manifest.entries)
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      // Our own reader (not the pipeline's): a small CSV parser for Socrata's quoted fields,
      // summing the "amount" column exactly in thousandths of a dollar.
      const records = (text: string): string[][] => {
        const rows: string[][] = [];
        let row: string[] = [];
        let cell = "";
        let quoted = false;
        const endCell = () => {
          row.push(cell);
          cell = "";
        };
        const endRow = () => {
          endCell();
          rows.push(row);
          row = [];
        };
        for (let i = 0; i < text.length; i++) {
          const c = must(text[i], "character i of text");
          if (quoted) {
            if (c === '"' && text[i + 1] === '"') {
              cell += '"';
              i++;
            } else if (c === '"') quoted = false;
            else cell += c;
          } else if (c === '"') quoted = true;
          else if (c === ",") endCell();
          else if (c === "\n") endRow();
          else if (c !== "\r") cell += c;
        }
        if (cell !== "" || row.length > 0) endRow();
        return rows;
      };
      const sumFile = (path: string) => {
        const [header, ...rows] = records(readFileSync(path, "utf8"));
        const col = must(header, "header").indexOf("amount");
        expect(col, path).toBeGreaterThanOrEqual(0);
        return rows.reduce((s, r) => s + BigInt(parseMills(itemAt(r, col))), 0n);
      };
      for (const y of de.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        const files = readdirSync(dir);
        for (const q of ["ledger", "payees", "monthly", "total"]) {
          const mills = files
            .filter((f) => f.startsWith(`${q}-`) && f.endsWith(".csv"))
            .reduce((s, f) => s + sumFile(join(dir, f)), 0n);
          expect(Math.round(Number(mills) / 1000), `FY${y.fiscalYear} ${q}`).toBe(y.total);
        }
      }
    },
    120_000,
  );

  const pdf = join(ROOT, DE_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's ten-year governmental funds expenditures from the cached PDF",
    () => {
      const page = String(DE_ACFR.pdfPage);
      const text = execFileSync("pdftotext", ["-f", page, "-l", page, "-layout", pdf, "-"], {
        encoding: "utf8",
      });
      expect(text).toContain("Changes in Fund Balances, Governmental Funds");
      const line = must(
        text.split("\n").find((l) => /^\s*Total Expenditures\s/.test(l)),
        "text.split('\n').find(…)",
      );
      const values = [...line.matchAll(/[\d,]{6,}/g)].map((m) => Number(m[0].replace(/,/g, "")));
      expect(values).toEqual(
        Object.entries(DE_ACFR_EXPENDITURES)
          .sort((a, b) => Number(a[0]) - Number(b[0]))
          .map(([, v]) => v),
      );
    },
  );
});

describe("Delaware rules", () => {
  checkRules(DE_CATEGORY_RULES);
  const map = (name: string, agency: string, division: string, payee = "") =>
    mapCategory(DE_CATEGORY_RULES, {
      code: name,
      name,
      agency,
      program: division,
      payeeType: payee === "" ? "" : dePayeeType(payee),
    }).category;

  // Checked by hand against the account names, departments, divisions and payees in the data,
  // 2026-12-12 (docs/checkbooks-adding-a-state.md, step 4).
  it.each([
    ["TEACHERS", "DEPT OF EDUCATION", "RED CLAY CONSOLIDATED SCH DIST", "", "aid_to_schools"],
    ["BUILDINGS", "DEPT OF EDUCATION", "APPOQUINIMINK SCHOOL DISTRICT", "", "aid_to_schools"],
    ["FOOD", "DEPT OF EDUCATION CONTINUED", "FREIRE CHARTER SCHOOL", "", "aid_to_schools"],
    [
      "MEDFAC EXPENSES",
      "DEPT OF HEALTH & SOCIAL SVS",
      "MEDICAID & MEDICAL ASSIST",
      "",
      "medical_care",
    ],
    ["HEALTH CARE SERVICES", "DEPT OF HEALTH & SOCIAL SVS", "SUBSTANCE ABUSE", "", "medical_care"],
    [
      "MEDICAL SERVICES",
      "DEPT OF CORRECTIONS",
      "MEDICAL TREATMENT & SVCS",
      "",
      "contractors_and_it",
    ],
    [
      "MEDICAL - EMPLOYER",
      "DEPARTMENT OF HUMAN RESOURCES",
      "STATEWIDE BENEFITS",
      "",
      "insurance_and_claims",
    ],
    ["HEALTH INS/EMPLOYERS' SH", "DEPT OF CORRECTIONS", "PRISONS", "", "insurance_and_claims"],
    ["SALARIES/WAGES-EMPLOYEES", "DEPT OF CORRECTIONS", "PRISONS", "", "agency_operations"],
    [
      "EMPLOYEE W/H - DEFERRED COMP",
      "OTHER ELECTIVE OFFICES",
      "STATE TREASURER",
      "",
      "agency_operations",
    ],
    [
      "PENSIONS/EMPLOYER'S SHARE",
      "DEPT OF HEALTH & SOCIAL SVS",
      "STATE SERVICE CENTERS",
      "",
      "pensions",
    ],
    ["RENT SUBSIDIES-PARTNER/INDIVID", "OTHER ELECTIVE OFFICES", "STATE TREASURER", "", "pensions"],
    [
      "SALARIES/WAGES-EMPLOYEES",
      "HIGHER EDUCATION",
      "DTCC - STANTON CAMPUS",
      "",
      "higher_education",
    ],
    [
      "GRANTS",
      "HIGHER EDUCATION",
      "UNIVERSITY OF DELAWARE",
      "UNIVERSITY OF DELAWARE",
      "higher_education",
    ],
    [
      "GRANTS",
      "DEPT OF STATE",
      "DELAWARE ECONOMIC DEVELOP",
      "UNIVERSITY OF DELAWARE",
      "higher_education",
    ],
    ["INVESTMENTS", "EXECUTIVE", "PENSIONS", "", "transfers_within_government"],
    ["TRANSFER OUT", "EXECUTIVE", "DELAWARE STATE HOUSING AUTH", "", "transfers_within_government"],
    [
      "SUBSIDIES",
      "DEPT OF TRANSPORTATION",
      "DELAWARE TRANSIT CORP",
      "",
      "transfers_within_government",
    ],
    [
      "GRANTS",
      "DEPT OF FINANCE",
      "OFFICE OF THE SECRETARY",
      "DIAMOND STATE PORT CORPORATION",
      "transfers_within_government",
    ],
    [
      "GRANTS IN AID",
      "DEPT OF HEALTH & SOCIAL SVS",
      "SOCIAL SERVICES",
      "NEW CASTLE COUNTY",
      "aid_to_local_governments",
    ],
    [
      "GRANTS",
      "DEPT OF STATE",
      "DELAWARE ECONOMIC DEVELOP",
      "CITY OF WILMINGTON",
      "aid_to_local_governments",
    ],
    [
      "FED GRANT SUB RECIPIENT",
      "EXECUTIVE",
      "OMB",
      "TRI-STATE COMMUNITY PARTNERS INC",
      "grants_to_organizations",
    ],
    [
      "GRANTS IN AID",
      "LEGISLATIVE BRANCH",
      "LEGISLATIVE COUNCIL",
      "CATHOLIC CHARITIES INC",
      "grants_to_organizations",
    ],
    [
      "GRANTS",
      "DEPT OF EDUCATION",
      "STUDENT SUPPORT",
      "BOYS & GIRLS CLUB OF DELAWARE",
      "aid_to_schools",
    ],
    [
      "DAY CARE/CHILD CARE SRVCS",
      "DEPT OF HEALTH & SOCIAL SVS",
      "SOCIAL SERVICES",
      "",
      "aid_to_individuals",
    ],
    [
      "PURCHASED FOSTER CARE",
      "SVS FR CHILDREN,YOUTH,FAMILIES",
      "FAMILY SERVICES",
      "",
      "aid_to_individuals",
    ],
    [
      "HGWY/BRIDGE RECONSTR",
      "DEPT OF TRANSPORTATION",
      "TRANSPORTATION SOLUTIONS",
      "",
      "construction",
    ],
    ["OTHER PROFESSIONAL SERVICE", "DEPT OF FINANCE", "REVENUE", "", "contractors_and_it"],
    ["CONSULTANTS", "DEPT OF TRANSPORTATION", "TRANSPORTATION SOLUTIONS", "", "contractors_and_it"],
    ["LOANS", "DEPT OF NATRL RES AND ENV CONT", "ENVIRONMENTAL FINANCE", "", "debt_payments"],
    ["CORP RECORDING PASSTHRU", "DEPT OF STATE", "CORPORATIONS", "", "aid_to_local_governments"],
    ["VIDEO LOTTERY", "DEPT OF FINANCE", "STATE LOTTERY OFFICE", "", "other"],
    ["REVENUE REFUND", "DEPT OF FINANCE", "REVENUE", "", "other"],
    ["BUILDING/GROUNDS REPAIR", "EXECUTIVE", "FACILITIES MANAGEMENT", "", "agency_operations"],
    [
      "TELECOMMUNICATION",
      "DEPT OF TECHNOLOGY & INFORMATI",
      "TECHNOLOGY OPERATIONS",
      "",
      "agency_operations",
    ],
  ])("maps %s (%s, %s, %s) to %s", (name, agency, division, payee, expected) => {
    expect(map(name, agency, division, payee)).toBe(expected);
  });

  it("reads grant payees' types from their names", () => {
    expect(dePayeeType("CITY OF WILMINGTON")).toBe("government");
    expect(dePayeeType("SUSSEX COUNTY COUNCIL")).toBe("government");
    expect(dePayeeType("TRI-STATE COMMUNITY PARTNERS INC")).toBe("organization");
    expect(dePayeeType("DELDOT FINANCE")).toBe("state");
    expect(dePayeeType("DTCC FINANCIAL AID")).toBe("university");
    expect(dePayeeType("")).toBe("withheld");
  });
});
