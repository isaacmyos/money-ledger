// Oklahoma's checkbook: coverage and the years left out, category rules on reviewed cases, the
// independent total from the portal's DataStore, and totals recomputed from the cached CSV files
// (with their sha256 checked against the manifest) where they exist.
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { OK_CATEGORY_RULES, okPayeeType } from "../../pipeline/checkbooks/ok/categories.ts";
import { OK_INCOMPLETE, OK_LEDGER, OK_YEARS } from "../../pipeline/checkbooks/ok/config.ts";
import { hasRaw } from "../support/raw.ts";
import { capture, itemAt, must } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const ok = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "40.json"), "utf8")),
);
const YEARS = [2017, 2018, 2019, 2020, 2021];

describe("Oklahoma", { timeout: 60_000 }, () => {
  it("covers FY2017 to FY2021 to the dollar, with months and every section", () => {
    expect(ok.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(ok.coverage.latestCompleteYear).toBe(2021);
    for (const y of ok.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
      expect(y.byAgency.length).toBeGreaterThanOrEqual(150);
    }
  });

  it("lists every published year it leaves out, with the reason", () => {
    const missing = ok.coverage.missingYears.map((m) => m.fiscalYear);
    expect(missing).toEqual([2015, 2016, 2022, 2023, 2024, 2025, 2026]);
    const reason = (fy: number) =>
      must(
        ok.coverage.missingYears.find((m) => m.fiscalYear === fy),
        "ok.coverage.missingYears.find(…)",
      ).reason;
    expect(reason(2016)).toMatch(/April to June 2016/);
    for (const fy of [2023, 2024, 2025, 2026]) expect(reason(fy)).toMatch(/incomplete/);
    expect(OK_INCOMPLETE.map((y) => y.fiscalYear)).toEqual([2022, 2023, 2024, 2025, 2026]);
  });

  it("equals the portal's DataStore total of the same files every year", () => {
    const checks = ok.reconciliation.filter((r) => r.check === "source_total");
    expect(checks.map((c) => c.fiscalYear)).toEqual(YEARS);
    expect(checks.every((c) => c.status === "pass" && c.ours === c.theirs)).toBe(true);
    // Totals as summed on the server when the files were first checked (2026-12-12).
    expect(ok.years.map((y) => y.total)).toEqual([
      8_785_350_454, 8_381_289_000, 7_812_495_625, 8_352_086_161, 11_478_135_944,
    ]);
  });

  it("compares every year with Census and with OMES's Expenditure Summary", () => {
    for (const check of ["census_ratio", "state_ledger_ratio"] as const) {
      const rows = ok.reconciliation.filter((r) => r.check === check);
      expect(rows.map((r) => r.fiscalYear)).toEqual(YEARS);
      expect(rows.every((r) => r.status === "explained")).toBe(true);
    }
  });

  it("withholds the state's protected payees and people, every year", () => {
    for (const y of ok.years) {
      if (!("rows" in y.payees)) throw new Error("payees missing");
      expect(y.payees.individuals.amount).toBeGreaterThan(2_000_000_000);
      const log = must(
        ok.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "ok.redactionLog.years.find(…)",
      );
      const reasons = log.byReason.map((r) => r.reason);
      expect(reasons).toContain("state_redacted");
      expect(reasons).toContain("person_like_name");
      for (const r of y.payees.rows) expect(r.name).not.toMatch(/PROTECTED INFORMATION/);
    }
  });

  it("names every agency once, with readable names", () => {
    for (const y of ok.years) {
      const names = y.byAgency.map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toContain("Department of Transportation");
      expect(names).toContain("Southwestern Oklahoma State University");
      expect(names.some((n) => /OKLA\.|ST\. UNIV/.test(n))).toBe(false);
    }
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "40");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached files, whose hashes match the manifest",
    async () => {
      const manifest = readJson(
        join(ROOT, "data", "raw-manifests", "checkbooks", "40.json"),
        manifestSchema,
      );
      const hashes = new Map(manifest.entries.map((e) => [e.path, e.sha256]));
      // Whole cents from a decimal string, without the pipeline's parser.
      const cents = (s: string) => {
        const t = s.trim().replace(/[$"]/g, "");
        if (t === "") return 0;
        const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
        const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
        return t.startsWith("-") ? -c : c;
      };
      // Fields of one CSV record (quoted fields may hold commas and doubled quotes).
      const fields = (record: string) =>
        [...record.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map((m) => capture(m, 1));
      // Stream a file's records, hashing its bytes; a record spans lines while its quotes are open.
      async function readCsv(rel: string, take: (f: string[], header: string[]) => void) {
        const hash = createHash("sha256");
        let header: string[] | null = null;
        let rest = "";
        let pending = "";
        const line = (l: string) => {
          const record = pending === "" ? l : `${pending}\n${l}`;
          if ((record.match(/"/g)?.length ?? 0) % 2 === 1) {
            pending = record;
            return;
          }
          pending = "";
          if (record.trim() === "") return;
          const f = fields(record.replace(/\r$/, "").replace(/^\uFEFF/, ""));
          if (!header) header = f.map((h) => h.replace(/^"|"$/g, "").replace(/""/g, '"'));
          else take(f, header);
        };
        for await (const chunk of createReadStream(join(ROOT, rel))) {
          hash.update(chunk as Buffer);
          const parts = (rest + (chunk as Buffer).toString("utf8")).split("\n");
          rest = must(parts.pop(), "parts.pop(…)");
          parts.forEach(line);
        }
        if (rest !== "") line(rest);
        expect(hash.digest("hex"), rel).toBe(hashes.get(rel));
      }

      for (const src of OK_YEARS.filter((y) => YEARS.includes(y.fiscalYear))) {
        let total = 0;
        for (const r of src.resources) {
          const rel = `data/raw/checkbooks/40/fy${src.fiscalYear}/${r.file}`;
          let col = -1;
          await readCsv(rel, (f, header) => {
            if (col < 0) col = header.indexOf("PYMNT_AMT");
            total += cents(itemAt(f, col));
          });
        }
        const year = must(
          ok.years.find((y) => y.fiscalYear === src.fiscalYear),
          "ok.years.find(…)",
        );
        expect(Math.round(total / 100), `FY${src.fiscalYear}`).toBe(year.total);
      }

      // FY2016: the fourth-quarter file holds only January to March 2016 payments.
      const fy2016 = must(
        OK_YEARS.find((y) => y.fiscalYear === 2016),
        "OK_YEARS.find(…)",
      );
      const q4 = must(
        fy2016.resources.find((r) => r.quarter === 4),
        "fy2016.resources.find(…)",
      );
      const months = new Set<string>();
      await readCsv(`data/raw/checkbooks/40/fy2016/${q4.file}`, (f, header) => {
        const date = itemAt(f, header.indexOf("TO_CHAR(A.PYMNT_DT,'DD-MON-YYYY')")).trim();
        if (date !== "") months.add(date.slice(3));
      });
      expect([...months].sort()).toEqual(["Feb-2016", "Jan-2016", "Mar-2016"]);

      // The Expenditure Summary totals used for the ledger comparison.
      for (const f of OK_LEDGER.files.filter((l) => YEARS.includes(l.fiscalYear))) {
        let total = 0;
        await readCsv(`data/raw/checkbooks/40/ledger/fy${f.fiscalYear}-${f.file}`, (row) => {
          total += cents(itemAt(row, 10));
        });
        const check = must(
          ok.reconciliation.find(
            (r) => r.check === "state_ledger_ratio" && r.fiscalYear === f.fiscalYear,
          ),
          "ok.reconciliation.find(…)",
        );
        expect(Math.round(total / 100), `ledger FY${f.fiscalYear}`).toBe(check.theirs);
      }
    },
    900_000,
  );
});

describe("Oklahoma rules", () => {
  checkRules(OK_CATEGORY_RULES);
  const map = (account: string, name: string, agency: string, vendor: string) =>
    mapCategory(OK_CATEGORY_RULES, {
      code: account,
      name,
      agency,
      payeeType: okPayeeType(vendor),
    }).category;

  it.each([
    [
      "547110",
      "Hghwy,Bridge Constr.-Contracts",
      "DEPARTMENT OF TRANSPORTATION",
      "SHERWOOD CONSTRUCTION CO INC",
      "construction",
    ],
    [
      "546210",
      "Bldgs,Struct.-Constr.-Renov.",
      "CAPITOL IMPROVEMENT AUTHORITY",
      "FLINTCO LLC",
      "construction",
    ],
    [
      "541120",
      "Data Processing Equipment",
      "OKLAHOMA STATE UNIVERSITY",
      "DELL MARKETING LP",
      "construction",
    ],
    [
      "515090",
      "Contract Correctional Services",
      "DEPARTMENT OF CORRECTIONS",
      "GEO GROUP INC",
      "contractors_and_it",
    ],
    [
      "532170",
      "Rent-Data Processing Software",
      "OFFICE OF MANAGEMENT AND ENTERPRISE SERV",
      "WORKDAY INC",
      "contractors_and_it",
    ],
    [
      "531370",
      "Utility Charge-Electrictiy",
      "DEPARTMENT OF CORRECTIONS",
      "OG&E",
      "agency_operations",
    ],
    [
      "555120",
      "Pmts-Local Gov't-Pub Sch Ed",
      "DEPARTMENT OF EDUCATION",
      "OKLAHOMA CITY PUBLIC SCHOOLS",
      "aid_to_schools",
    ],
    [
      "555120",
      "Pmts-Local Gov't-Pub Sch Ed",
      "ST.WIDE VIRTUAL CHARTER SCHOOL BOARD",
      "COMMUNITY STRATEGIES INC",
      "aid_to_schools",
    ],
    [
      "555130",
      "Pmts-Local Gov't-VoTech, Rehab",
      "OKLA. CAREER AND TECHNOLOGY EDUCATION",
      "TULSA TECHNOLOGY CENTER",
      "aid_to_schools",
    ],
    [
      "548110",
      "Principal Payments-Bond Debt",
      "CAPITOL IMPROVEMENT AUTHORITY",
      "BANK OF OKLAHOMA",
      "debt_payments",
    ],
    [
      "585350",
      "W/H-Cafeteria",
      "OFFICE OF MANAGEMENT AND ENTERPRISE SERV",
      "PROTECTED INFORMATION",
      "insurance_and_claims",
    ],
    [
      "512120",
      "Insur.Prem-Hlth-Life-Other",
      "UNIVERSITY OF OKLAHOMA",
      "BLUE CROSS AND BLUE SHIELD OF OKLAHOMA",
      "insurance_and_claims",
    ],
    [
      "585325",
      "W/H-Other Retirement-No Fee",
      "OKLAHOMA STATE UNIVERSITY",
      "TEACHERS RETIREMENT SYSTEM",
      "pensions",
    ],
    [
      "513240",
      "Employer Share-OtherAuthRetSys",
      "UNIVERSITY OF OKLAHOMA",
      "TEACHERS RETIREMENT SYSTEM",
      "pensions",
    ],
    [
      "585385",
      "W/H-401a Tax Def Retirement",
      "UNIVERSITY OF OKLAHOMA",
      "PROTECTED INFORMATION",
      "agency_operations",
    ],
    [
      "562120",
      "Trsf to Treasury Fund-ONUS",
      "OKLAHOMA STATE UNIVERSITY",
      "OKLAHOMA STATE UNIVERSITY",
      "transfers_within_government",
    ],
    [
      "555110",
      "Pmts-Local Gov't-Gen Govt",
      "OKLAHOMA TAX COMMISSION",
      "MAYES COUNTY",
      "aid_to_local_governments",
    ],
    [
      "555140",
      "Pmts-Local Gov't-Hlth,Soc Svc",
      "MENTAL HEALTH AND SUBSTANCE ABUSE SERV.",
      "GRAND LAKE MENTAL HEALTH CENTER INC",
      "grants_to_organizations",
    ],
    [
      "555250",
      "CRF-Pmts-Local Gov't",
      "OFFICE OF MANAGEMENT AND ENTERPRISE SERV",
      "EMPLOYMENT SECURITY COMMISSION",
      "transfers_within_government",
    ],
    [
      "555250",
      "CRF-Pmts-Local Gov't",
      "OFFICE OF MANAGEMENT AND ENTERPRISE SERV",
      "CITY OF TULSA",
      "aid_to_local_governments",
    ],
    [
      "554120",
      "Approved Program Reimbursement",
      "DEPARTMENT OF EMERGENCY MANAGEMENT",
      "NORTHWESTERN ELECTRIC COOP INC",
      "grants_to_organizations",
    ],
    [
      "554120",
      "Approved Program Reimbursement",
      "EASTERN OKLA. STATE COLLEGE",
      "PROTECTED INFORMATION",
      "aid_to_individuals",
    ],
    [
      "554230",
      "Reimbursement & Repayment -Oth",
      "OKLAHOMA STATE DEPARTMENT OF HEALTH",
      "BOARD OF REGENTS OF THE UNIV OF OKLA",
      "higher_education",
    ],
    [
      "552110",
      "Scholarships-Students",
      "REGENTS FOR HIGHER EDUCATION",
      "OKLAHOMA STATE UNIVERSITY",
      "aid_to_individuals",
    ],
    [
      "551130",
      "Assistance-Title XIX Medicaid",
      "HEALTH CARE AUTHORITY",
      "DXC TECHNOLOGY SERVICES LLC",
      "medical_care",
    ],
    [
      "559110",
      "Assistance Pymts to Agencies",
      "MENTAL HEALTH AND SUBSTANCE ABUSE SERV.",
      "OKLAHOMA HEALTH CARE AUTHORITY",
      "transfers_within_government",
    ],
    [
      "559110",
      "Assistance Pymts to Agencies",
      "UNIV. HOSPITALS AUTHORITY",
      "BOARD OF REGENTS OF THE UNIV OF OK HSC",
      "higher_education",
    ],
    [
      "561230",
      "Purchase of Sec & Other Invest",
      "TEACHERS RETIREMENT SYSTEM",
      "JP MORGAN CHASE BANK",
      "other",
    ],
    [
      "553190",
      "Refunds-Overpayment Charges",
      "OKLAHOMA TAX COMMISSION",
      "PROTECTED INFORMATION",
      "other",
    ],
    [
      "552140",
      "Incentive Awards",
      "DEPARTMENT OF COMMERCE",
      "BANCFIRST",
      "grants_to_organizations",
    ],
    [
      "511390",
      "Cafeteria Plan - Other",
      "UNIVERSITY OF OKLAHOMA",
      "PROTECTED INFORMATION",
      "insurance_and_claims",
    ],
    [
      "522110",
      "OutofSt Pur Trans Cst Agcy Dir",
      "GOVERNOR",
      "SOUTHWEST AIRLINES CO",
      "agency_operations",
    ],
  ])("maps %s %s (%s, %s) to %s", (account, name, agency, vendor, expected) => {
    expect(map(account, name, agency, vendor)).toBe(expected);
  });

  it.each([
    ["PROTECTED INFORMATION", "withheld"],
    ["", "withheld"],
    ["OKLAHOMA HEALTH CARE AUTHORITY", "agency"],
    ["EMPLOYMENT SECURITY COMMISSION", "agency"],
    ["OKLAHOMA STATE DEPARTMENT OF HEALTH", "agency"],
    ["BOARD OF REGENTS OF THE UNIV OF OK HSC", "college"],
    ["ROSE STATE COLLEGE", "college"],
    ["TULSA PUBLIC SCHOOL DIST 1", "school"],
    ["KIAMICHI TECHNOLOGY CENTER", "school"],
    ["MAYES COUNTY", "government"],
    ["CITY OF TULSA", "government"],
    ["FAMILY & CHILDRENS SERVICE INC", "organization"],
    ["SMITH JOHN A", "person"],
  ])("reads %s as a %s payee", (vendor, kind) => {
    expect(okPayeeType(vendor)).toBe(kind);
  });
});
