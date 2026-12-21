// Vermont's checkbook: coverage, category rules on reviewed cases, the independent totals, the
// privacy rules for VISION's name forms and labels, the unavailable ACFR check, and totals
// recomputed from the cached raw pages where they exist.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import {
  VT_CATEGORY_RULES,
  vtPayeeStateType,
  vtPayeeType,
} from "../../pipeline/checkbooks/vt/categories.ts";
import { VT_PRIVACY, visionPersonForm } from "../../pipeline/checkbooks/vt/config.ts";
import { hasRaw } from "../support/raw.ts";
import { itemAt, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const vt = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "50.json")));
const YEARS = [...Array(17).keys()].map((i) => 2010 + i);

describe("Vermont", () => {
  it("covers FY2010 to FY2026, to the dollar, with categories and payees but no months", () => {
    expect(vt.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(vt.coverage.missingYears).toEqual([]);
    expect(vt.coverage.latestCompleteYear).toBe(2026);
    for (const y of vt.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      // The dataset gives only the quarter of each payment.
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.paymentCount).toBeGreaterThan(100_000);
    }
  });

  it("says FY2020 lacks most departments' October-December 2019 payments", () => {
    const fy2020 = must(
      vt.years.find((y) => y.fiscalYear === 2020),
      "vt.years.find(…)",
    );
    expect(fy2020.notes.join(" ")).toContain("October to December 2019");
    expect(vt.coverage.scope.excludes.join(" ")).toContain("October-December 2019");
    const census = must(
      vt.reconciliation.find((r) => r.check === "census_ratio" && r.fiscalYear === 2020),
      "vt.reconciliation.find(…)",
    );
    expect(census.note).toContain("October to December 2019");
  });

  it("equals the dataset's own quarterly total every year", () => {
    const totals = vt.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    // Checked by hand on 2026-12-12: SELECT qtrending, sum(amt) GROUP BY qtrending, four
    // quarters added (e.g. FY2025: 2,409,630,291.19 + 2,003,545,414.75 + 1,590,488,913.22 +
    // 1,946,191,106.60).
    const byYear = new Map(vt.years.map((y) => [y.fiscalYear, y.total]));
    expect(byYear.get(2015)).toBe(4_494_632_073);
    expect(byYear.get(2020)).toBe(4_706_276_773);
    expect(byYear.get(2025)).toBe(7_949_855_726);
    expect(byYear.get(2026)).toBe(8_163_013_503);
  });

  it("compares FY2012-FY2024 with Census, all explained, and records the ACFR check as unavailable", () => {
    const census = vt.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([...Array(13).keys()].map((i) => 2012 + i));
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.65);
      expect(r.ratio).toBeLessThan(0.85);
    }
    // The ACFRs are on finance.vermont.gov, whose robots.txt opts Claude's agents out.
    expect(vt.reconciliation.some((r) => r.check === "state_ledger_ratio")).toBe(false);
    const note = vt.notes.find((n) => n.startsWith("The ACFR check is unavailable"));
    expect(note).toContain("robots.txt");
    expect(JSON.stringify(vt)).not.toContain("https://finance.vermont.gov");
  });

  it("shows disbursing accounts as not itemized and withholds people every year", () => {
    for (const y of vt.years) {
      if (!("rows" in y.payees)) throw new Error("payees");
      expect(y.payees.notItemized.labels).toContain("Child Support-Satellite Payments");
      expect(y.payees.individuals.amount).toBeGreaterThan(10_000_000);
    }
    for (const log of vt.redactionLog.years) {
      const flagged = log.byReason.find((r) => r.reason === "state_flag_individual");
      const named = log.byReason.find((r) => r.reason === "person_like_name");
      expect(flagged?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(1_000);
      expect(named?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(100);
    }
  });

  it("reads VISION's person form, the disbursing labels and public bodies", () => {
    expect(visionPersonForm("SMITH,JOHN,A")).toBe(true);
    expect(visionPersonForm("Mischke,Jude")).toBe(true);
    expect(visionPersonForm("Gainwell Technologies, LLC")).toBe(false);
    expect(visionPersonForm("GREEN,MNT,SATELLITE LLC")).toBe(false);
    const cls = (name: string) => classifyPayee(name, [vtPayeeStateType(name) ?? ""], VT_PRIVACY);
    expect(cls("ZZYZX,QWERTY")).toMatchObject({
      bucket: "individual",
      reason: "state_flag_individual",
    });
    expect(cls("Lynn Esden")).toMatchObject({ bucket: "individual", reason: "person_like_name" });
    expect(cls("")).toMatchObject({ bucket: "individual", reason: "state_redacted" });
    expect(cls("PATH-Satellite Payments").bucket).toBe("not_itemized");
    expect(cls("Kingdom East Unified Union")).toMatchObject({
      bucket: "candidate",
      kind: "government",
    });
    expect(cls("Pike Industries Inc")).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "vt");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached raw pages, and the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "50.json"),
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
        for (let i = 0; i < text.length; i++) {
          const c = must(text[i], "character i of text");
          if (quoted) {
            if (c === '"' && text[i + 1] === '"') {
              cell += '"';
              i++;
            } else if (c === '"') quoted = false;
            else cell += c;
          } else if (c === '"') quoted = true;
          else if (c === ",") {
            row.push(cell);
            cell = "";
          } else if (c === "\n") {
            row.push(cell);
            rows.push(row);
            row = [];
            cell = "";
          } else if (c !== "\r") cell += c;
        }
        if (cell !== "" || row.length > 0) rows.push([...row, cell]);
        return rows;
      };
      const mills = (text: string): bigint => {
        const m = must(/^(-?)(\d*)(?:\.(\d{0,3}))?$/.exec(text.trim()), "a match");
        const v = BigInt(m[2] || "0") * 1000n + BigInt((m[3] ?? "").padEnd(3, "0"));
        return m[1] ? -v : v;
      };
      const sumFile = (path: string) => {
        const [header, ...rows] = records(readFileSync(path, "utf8"));
        const col = must(header, "header").indexOf("amount");
        expect(col, path).toBeGreaterThanOrEqual(0);
        return rows.reduce((s, r) => s + mills(itemAt(r, col)), 0n);
      };
      for (const y of vt.years) {
        const dir = join(raw, `fy${y.fiscalYear}`);
        const files = readdirSync(dir);
        for (const q of ["ledger", "payees", "quarters"]) {
          const total = files
            .filter((f) => f.startsWith(`${q}-`) && f.endsWith(".csv"))
            .reduce((s, f) => s + sumFile(join(dir, f)), 0n);
          expect(Math.round(Number(total) / 1000), `FY${y.fiscalYear} ${q}`).toBe(y.total);
        }
      }
    },
    120_000,
  );
});

describe("Vermont rules", () => {
  checkRules(VT_CATEGORY_RULES);
  const map = (code: string, name: string, agency: string, fund: string, payee = "") =>
    mapCategory(VT_CATEGORY_RULES, {
      code,
      name,
      agency,
      program: fund,
      payeeType: payee === "" ? "" : vtPayeeType(payee),
    }).category;

  // Checked by hand against the account names, departments, funds and payees in the data,
  // 2026-12-12 (docs/checkbooks-adding-a-state.md, step 4).
  it.each([
    [
      "604250",
      "Medical Services Grants",
      "Vermont Health Access",
      "Global Commitment Fund",
      "",
      "medical_care",
    ],
    [
      "607260",
      "Waiver",
      "Disabilities Aging Ind. Living",
      "Global Commitment Fund",
      "",
      "medical_care",
    ],
    [
      "607040",
      "Clinical Interventions",
      "Disabilities Aging Ind. Living",
      "Global Commitment Fund",
      "",
      "medical_care",
    ],
    [
      "550020",
      "Grants to School Districts",
      "Education Agency",
      "Education Fund",
      "",
      "aid_to_schools",
    ],
    [
      "550000",
      "Grants to Municipalities",
      "Finance & Management",
      "General Fund",
      "",
      "aid_to_local_governments",
    ],
    [
      "603500",
      "Child Care Subsidy Employ/Trai",
      "Children and Families",
      "General Fund",
      "",
      "aid_to_individuals",
    ],
    [
      "610530",
      "Child Support-NPA",
      "Children and Families",
      "Child Support Collection Fund",
      "",
      "aid_to_individuals",
    ],
    [
      "608580",
      "AAA Area Plan Programs",
      "Disabilities Aging Ind. Living",
      "General Fund",
      "",
      "grants_to_organizations",
    ],
    [
      "507600",
      "Other Contr and 3rd Pty Serv",
      "Buildings & Gen Serv-Gov'tal",
      "General Fund",
      "",
      "contractors_and_it",
    ],
    [
      "526000",
      "Self Insured Claims",
      "Human Resources-Prop",
      "Medical Insurance Fund",
      "",
      "insurance_and_claims",
    ],
    [
      "521100",
      "Electricity",
      "Buildings & Gen Serv-Prop",
      "Facilities Operations Fund",
      "",
      "agency_operations",
    ],
    [
      "522800",
      "Prop-Bldg&Lsehold Infra Improv",
      "Transportation Agency",
      "Transp Fund - Nondedicated",
      "",
      "construction",
    ],
    [
      "551200",
      "Bond Principal",
      "Treasurer's Office",
      "General Oblig Bonds Debt Serv",
      "",
      "debt_payments",
    ],
    [
      "516660",
      "ADS Service Level Agreement",
      "Agency of Digital Services",
      "Information Technology",
      "",
      "transfers_within_government",
    ],
    [
      "550500",
      "Other Grants",
      "Finance & Management",
      "General Fund",
      "University of Vermont",
      "higher_education",
    ],
    [
      "550500",
      "Other Grants",
      "Treasurer's Office",
      "General Fund",
      "Vermont State Teachers Retirement",
      "pensions",
    ],
    [
      "550500",
      "Other Grants",
      "Treasurer's Office",
      "General Fund",
      "Vermont State Treasurer",
      "transfers_within_government",
    ],
    [
      "550220",
      "Grants",
      "Vt Housing & Conserv Board",
      "General Fund",
      "Champlain Housing Trust Inc",
      "grants_to_organizations",
    ],
    [
      "550500",
      "Other Grants",
      "Public Service Department",
      "VT Community Broadband",
      "Lamoille FiberNet Communications Union",
      "aid_to_local_governments",
    ],
    [
      "550500",
      "Other Grants",
      "Administration Agency",
      "Emergency Rental Assist - ER",
      "Vermont State Housing Authority",
      "aid_to_individuals",
    ],
    [
      "551400",
      "Agency Fund Payments",
      "Human Resources-Gov'tal",
      "State Employees Retirement AF",
      "Vermont State Employees Retirement",
      "pensions",
    ],
    [
      "551400",
      "Agency Fund Payments",
      "Human Resources-Gov'tal",
      "Soc Security Tax Contr & W-H",
      "United States Treasury",
      "agency_operations",
    ],
    [
      "551420",
      "State Tax Account",
      "Human Resources-Gov'tal",
      "State Income Tax Withholdings",
      "Vermont State Tax Dept-Payment Acct",
      "transfers_within_government",
    ],
  ])("maps %s %s (%s, %s, %s) to %s", (code, name, agency, fund, payee, expected) => {
    expect(map(code, name, agency, fund, payee)).toBe(expected);
  });
});
