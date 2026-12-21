// Virginia's checkbook: coverage, the dashboard's own totals, category rules on reviewed cases,
// payee kinds, the file reader, and totals recomputed from the cached files where they exist.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { VA_CATEGORY_RULES, vaLabel } from "../../pipeline/checkbooks/va/categories.ts";
import {
  PAYEE_KINDS,
  vaAgencyName,
  vaCleanName,
  vaPayeeKind,
} from "../../pipeline/checkbooks/va/config.ts";
import { fromCp1252, parseCsvLine } from "../../pipeline/checkbooks/va/fetch.ts";
import { hasRaw } from "../support/raw.ts";
import { firstOf } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const va = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "51.json"), "utf8")),
);
const YEARS = [2015, 2016, 2017, 2018, 2019];

describe("Virginia", () => {
  it("covers FY2015-FY2019 to the dollar, every month, and lists FY2020-FY2027 as missing", () => {
    expect(va.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(va.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027,
    ]);
    for (const m of va.coverage.missingYears.slice(0, 7))
      expect(m.reason).toMatch(/while the expenditure dashboard's own total for the year is/);
    for (const y of va.years) {
      expect(y.precision).toBe(1);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.byAgency.length).toBeGreaterThan(200);
    }
  });

  it("equals the dashboard's own total every Cardinal year (FY2017-FY2019)", () => {
    const checks = va.reconciliation.filter((r) => r.check === "source_total");
    expect(checks.map((c) => c.fiscalYear)).toEqual([2017, 2018, 2019]);
    for (const c of checks) {
      expect(c.status).toBe("pass");
      expect(c.ours).toBe(c.theirs);
    }
    // Read by hand from the dashboard's branch files: FY2017 $52,112,947,204.84.
    expect(firstOf(checks).theirs).toBe(52_112_947_205);
  });

  it("has these yearly totals, summed by hand from the files (Python, December 14, 2026)", () => {
    const totals = Object.fromEntries(va.years.map((y) => [y.fiscalYear, y.total]));
    expect(totals).toEqual({
      2015: 49_462_530_190,
      2016: 49_732_452_808,
      2017: 52_112_947_205,
      2018: 54_990_355_869,
      2019: 57_533_013_007,
    });
  });

  it("is compared with Census every year, and has no ACFR check (robots.txt)", () => {
    const census = va.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((c) => c.fiscalYear)).toEqual(YEARS);
    expect(va.reconciliation.some((r) => r.check === "state_ledger_ratio")).toBe(false);
    expect(va.notes.join(" ")).toMatch(/robots\.txt disallows all agents/);
  });

  it("withholds the agencies' confidential payees and people every year", () => {
    for (const y of va.redactionLog.years) {
      const redacted = y.byReason.find((r) => r.reason === "state_redacted");
      expect(redacted?.payees, String(y.fiscalYear)).toBeGreaterThan(0);
      expect(y.byReason.find((r) => r.reason === "person_like_name")?.payees).toBeGreaterThan(
        10_000,
      );
    }
  });

  it("shows payroll, journal and claims lines as not itemized", () => {
    for (const y of va.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toContain("PAYROLL");
      if (y.fiscalYear >= 2017)
        expect(y.payees.notItemized.labels).toContain("MISCELLANEOUS ADJUSTMENT");
      for (const r of y.payees.rows) expect(r.name).not.toMatch(/^(PAYROLL|CIPPS|Labor Cost)$/i);
    }
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "51");
  const manifest = () =>
    readJson(join(ROOT, "data", "raw-manifests", "checkbooks", "51.json"), manifestSchema);

  it.runIf(hasRaw(raw))(
    "keeps cached files that match the manifest",
    async () => {
      for (const fy of [...YEARS, 2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
        const rel = `data/raw/checkbooks/51/fy${fy}-expenditures.zip`;
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(join(ROOT, rel))) hash.update(chunk as Buffer);
        expect(hash.digest("hex"), rel).toBe(
          manifest().entries.find((e) => e.path === rel)?.sha256,
        );
      }
    },
    60_000,
  );

  // Our own summing: AMOUNT is the second field of the legacy files (after the quoted agency),
  // and in Cardinal's quoted files the field after the transaction date and the fiscal year.
  const recompute = async (fy: number) => {
    const child = spawn("unzip", ["-p", join(raw, `fy${fy}-expenditures.zip`)]);
    child.stdout.setEncoding("latin1");
    const legacy = /^"(?:[^"]|"")*",(-?\d*(?:\.\d*)?),/;
    const cardinal = /,\d\d-\d\d-\d\d,(\d{4}),(-?\d*(?:\.\d*)?),"(?:[^"]|"")*"$/;
    let cents = 0;
    let rows = 0;
    let pending = "";
    for await (const part of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
      // A quoted field can hold a line break: join lines until the quotes balance.
      const line = pending === "" ? part : `${pending}\n${part}`;
      if ((line.match(/"/g)?.length ?? 0) % 2 === 1) {
        pending = line;
        continue;
      }
      pending = "";
      if (line.startsWith('"AGENCY_NAME"') || line.startsWith('"BRANCH_NAME"')) continue;
      const m = fy <= 2016 ? legacy.exec(line) : cardinal.exec(line);
      if (!m) throw new Error(`FY${fy}: unread line ${line.slice(0, 80)}`);
      const amount = m[fy <= 2016 ? 1 : 2]!;
      const [whole, frac = ""] = amount.replace("-", "").split(".");
      const c = Number(whole || "0") * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
      cents += amount.startsWith("-") ? -c : c;
      rows += 1;
    }
    const y = va.years.find((x) => x.fiscalYear === fy)!;
    expect(rows).toBe(y.paymentCount);
    expect(Math.round(cents / 100)).toBe(y.total);
  };
  it.runIf(hasRaw(raw))(
    "matches FY2016 recomputed from its legacy file",
    () => recompute(2016),
    60_000,
  );
  it.runIf(hasRaw(raw))(
    "matches FY2018 recomputed from its Cardinal file",
    () => recompute(2018),
    60_000,
  );
});

describe("Virginia file reader, payee kinds and agency names", () => {
  it("parses quoted CSV lines and spots records that continue on the next line", () => {
    expect(parseCsvLine('"A ""B""",1.5,"C, D",04-11-18')).toEqual([
      'A "B"',
      "1.5",
      "C, D",
      "04-11-18",
    ]);
    expect(parseCsvLine('"A",2,"unfinished')).toBeNull();
    expect(fromCp1252("FedPndmcUnemployComp\u0096COVID-19")).toBe("FedPndmcUnemployComp–COVID-19");
  });

  it.each([
    ["", PAYEE_KINDS.bulk],
    ["*****", PAYEE_KINDS.withheld],
    ["Contact George Mason University for payee information", PAYEE_KINDS.withheld],
    ["   ", PAYEE_KINDS.bulk],
    ["HR Payroll 2016 SM 5 0", PAYEE_KINDS.bulk],
    ["MISCELLANEOUS ADJUSTMENT", PAYEE_KINDS.bulk],
    ["Labor Cost", PAYEE_KINDS.bulk],
    ["Solinko, Cassandra", PAYEE_KINDS.person],
    ["Henrico County Public Schools", PAYEE_KINDS.schoolDivision],
    ["FAIRFAX COUNTY PUBLIC SCHOOLS", PAYEE_KINDS.schoolDivision],
    ["Prince William County", PAYEE_KINDS.localGovernment],
    ["Director of Finance Cty of Fairfax VA", PAYEE_KINDS.localGovernment],
    ["TREASURER OF VA MEDICAID ACCTS", PAYEE_KINDS.stateAccount],
    ["Virginia Information Technologies Agency", PAYEE_KINDS.stateAccount],
    ["JAMES MADISON UNIVERSITY", PAYEE_KINDS.college],
    ["Anthem Health Plans of VA Inc", PAYEE_KINDS.vendor],
  ])("%j is %s", (name, kind) => {
    expect(vaPayeeKind(vaCleanName(name))).toBe(kind);
  });

  it.each([
    ["Dept of Med Assistance Svcs", "Department of Medical Assistance Services"],
    ["VA Dept of Transportation", "Virginia Department of Transportation"],
    ["VA Polytech Inst & State Univ", "Virginia Polytechnic Institute and State University"],
    ["Department of Health", "Department of Health"],
    ["Direct Aid to Public Education", "Direct Aid to Public Education"],
  ])("%s reads %s", (raw, name) => {
    expect(vaAgencyName(raw)).toBe(name);
  });
});

describe("Virginia rules", () => {
  checkRules(VA_CATEGORY_RULES);
  const map = (
    category: string,
    expense: string,
    agency: string,
    payeeType: string = PAYEE_KINDS.bulk,
  ) =>
    mapCategory(VA_CATEGORY_RULES, {
      code: expense,
      name: vaLabel(category, expense),
      agency,
      payeeType,
    }).category;
  const T = "TRANSFER PAYMENTS";
  const C = "CONTRACTUAL SERVICES";
  const P = "PERSONAL SERVICES";

  it.each([
    [C, "Ins Prem-Health Servce-Individ", "Dept of Med Assistance Svcs", "medical_care"],
    [
      "",
      "INSURANCE PREMIUMS-HEALTH SERVICES FOR INDIVIDUALS",
      "Department of Medical Assistance Services",
      "medical_care",
    ],
    [C, "Hospital Services", "Dept of Med Assistance Svcs", "medical_care"],
    [C, "Info Mgmt Des/Dv Svc(Non-VITA)", "Dept of Med Assistance Svcs", "contractors_and_it"],
    [C, "Medical Services", "Dept of Corr - Div of Inst", "medical_care"],
    [T, "Cat Aid-Local Govts&Const Off", "Direct Aid to Public Education", "aid_to_schools"],
    [
      "",
      "CATEGORICAL AID TO LOCAL GOVTS & CONST OFFICERS",
      "Department of Education - Direct Aid to Public Education",
      "aid_to_schools",
    ],
    [T, "Cat Aid-Local Govts&Const Off", "Compensation Board", "aid_to_local_governments"],
    [
      T,
      "Cat Aid-Local Govts&Const Off",
      "Department of Social Services",
      "aid_to_local_governments",
    ],
    [T, "Grnt-Intergovernmental Org", "Dept of Housing & Cmnty Devel", "aid_to_local_governments"],
    [T, "Payments To Substate Entities", "DBHDS Grants to Localities", "aid_to_local_governments"],
    [T, "General Revenue Sharing", "Dept of Accounts Transfer Pmts", "aid_to_local_governments"],
    [T, "Payments To Individuals", "DSS Treasury Disb Wells", "aid_to_individuals"],
    [T, "Undergraduate Scholarships", "George Mason University", "aid_to_individuals"],
    [T, "Unemployment Compensatn Awards", "VEC UI Benefits", "aid_to_individuals"],
    [T, "Grnt-Nongovernmental Org", "Department of Health", "grants_to_organizations"],
    [P, "Salaries, Teaching & Research", "University of Virginia", "agency_operations"],
    [P, "Employer Health Ins Premium", "VA Dept of Transportation", "insurance_and_claims"],
    [
      "CONTINUOUS CHARGES",
      "Health Care Claims",
      "Admin of Health Insurance",
      "insurance_and_claims",
    ],
    [P, "Employer Retire Contrb-Def Ben", "Department of State Police", "pensions"],
    ["OBLIGATIONS", "Revenue Bond Prin Retirement", "Treasury Board WBU", "debt_payments"],
    [
      "PLANT AND IMPROVEMENTS",
      "Construction, Highways",
      "VA Dept of Transportation",
      "construction",
    ],
    [C, "Highway Repair & Maint Service", "VA Dept of Transportation", "construction"],
    [C, "Architecturl & Engineerng Srvc", "VA Dept of Transportation", "contractors_and_it"],
    [C, "VITA It Infrastructure Srvc", "Department of Taxation", "contractors_and_it"],
    [
      "SUPPLIES AND MATERIALS",
      "Alcoholic Beverages",
      "Alcoholic Beverage Control",
      "agency_operations",
    ],
    [T, "Premiums", "Lottery Wire Business Unit", "other"],
    [T, "Local Funds - Transfer Payments", "Old Dominion University", "other"],
    [T, "Agency Indirect Cost Recovery", "Department of Health", "transfers_within_government"],
    [C, "Intra-Agy Recvry Contract Srvc", "University of Virginia", "agency_operations"],
  ])("%s: %s at %s is %s", (category, expense, agency, expected) => {
    expect(map(category, expense, agency)).toBe(expected);
  });

  it("sends categorical aid paid by other agencies to school divisions to schools", () => {
    expect(
      map(T, "Cat Aid-Local Govts&Const Off", "Department of Health", PAYEE_KINDS.schoolDivision),
    ).toBe("aid_to_schools");
  });
});
