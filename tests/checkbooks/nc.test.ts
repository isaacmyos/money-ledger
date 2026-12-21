// North Carolina's checkbook: coverage, yearly totals summed by hand, category cases checked
// against the state's account titles, the ledger, ACFR and Census comparisons, agency names, the
// generic payee labels and reviewed names, and totals recomputed from the cached raw files with
// this file's own small CSV reader (not the pipeline's).
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { NC_CATEGORY_RULES, ncPayeeKind } from "../../pipeline/checkbooks/nc/categories.ts";
import {
  NC_ACFR,
  NC_ACFR_EXPENDITURES,
  NC_KNOWN_GOVERNMENTS,
  NC_KNOWN_ORGANIZATIONS,
  NC_PRIVACY,
  NC_VENDOR_FILES,
  ncVendorPath,
} from "../../pipeline/checkbooks/nc/config.ts";
import { ncAmountCents, ncLedgerCents } from "../../pipeline/checkbooks/nc/fetch.ts";
import { ncAgencyName } from "../../pipeline/checkbooks/nc/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const nc = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "37.json"), "utf8")),
);
const YEARS = [2020, 2021, 2022, 2023];
const manifest = readJson(
  join(ROOT, "data", "raw-manifests", "checkbooks", "37.json"),
  manifestSchema,
);

/**
 * Yearly totals summed by hand on December 14, 2026 with a separate Python script (csv module,
 * cents of "payment_amount" summed over every row of each file): FY2020 $11,405,608,227.32,
 * FY2021 $10,613,373,916.31, FY2022 $10,278,211,278.27, FY2023 $9,460,526,943.57.
 * OpenBudget publishes no independent total for the same lines (coverage.sourceTotal).
 */
const HAND_TOTALS: Record<number, number> = {
  2020: 11_405_608_227,
  2021: 10_613_373_916,
  2022: 10_278_211_278,
  2023: 9_460_526_944,
};

/** One row as the files print it, mapped the way fetch.ts maps it. */
const category = (code: string, name: string, budgetCode: string, fund: string, payee: string) =>
  mapCategory(NC_CATEGORY_RULES, {
    code,
    name,
    program: `${budgetCode} / ${fund}`,
    payeeType: ncPayeeKind(payee),
  });

describe("North Carolina", () => {
  it("covers FY2020-FY2023 to the dollar, with FY2015-FY2019 listed as missing", () => {
    expect(nc.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(nc.coverage.latestCompleteYear).toBe(2023);
    expect(nc.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019,
    ]);
    for (const m of nc.coverage.missingYears)
      expect(m.reason).toMatch(/only for FY2020 to FY2023 and the first quarter of FY2024/);
    expect(nc.coverage.sourceTotal?.kind).toBe("none");
    expect(nc.coverage.scope.excludes.join(" ")).toMatch(/first quarter only/);
    for (const y of nc.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      // Rows are yearly totals per vendor, budget code, fund and account: no payment counts.
      expect(y.paymentCount).toBeNull();
      expect(y.byAgency.length).toBeGreaterThanOrEqual(34);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.receipts.monthly).toBeUndefined();
    }
  });

  it("matches the yearly totals summed by hand", () => {
    for (const y of nc.years) expect(y.total, `FY${y.fiscalYear}`).toBe(HAND_TOTALS[y.fiscalYear]);
  });

  it("maps the state's accounts by what was bought (cases checked by hand)", () => {
    const cases: [string, string, string, string, string, string, string][] = [
      // [account, account group, budget code, fund, payee, category, rule]
      [
        "PUBLIC ASSISTANCE/ENTITLEMEN",
        "PUBLIC ASSISTANCE/ENTITLEMENT",
        "DHHS - MEDICAL ASSISTANCE - GENERAL FUND",
        "MEDICAL ASSISTANCE",
        "BENEFIT RECIPIENT",
        "medical_care",
        "nc-medicaid",
      ],
      [
        "PUB ASSIST/ENTITLE PAY",
        "PUBLIC ASSISTANCE/ENTITLEMENT",
        "DHHS - MEDICAL ASSISTANCE - GENERAL FUND",
        "MEDICAL ASSISTANCE",
        "BENEFIT RECIPIENT",
        "medical_care",
        "nc-medicaid",
      ],
      [
        "PUB ASSIST/ENTITLE PAY",
        "PUBLIC ASSISTANCE/ENTITLEMENT",
        "DHHS - CHILD DEVELOPMENT AND EARLY EDUCATION",
        "SUBSIDIZED CHILD CARE",
        "BENEFIT RECIPIENT",
        "aid_to_individuals",
        "nc-public-assistance",
      ],
      [
        "OTHER AIDS AND GRANTS",
        "OTHER AIDS AND GRANTS",
        "DHHS - MENTAL HEALTH/DEVELOPMENTAL DISABILITIES/SUBSTANCE ABUSE SERVICES",
        "COMMUNITY SERVICES",
        "VAYA HEALTH",
        "medical_care",
        "nc-behavioral-health-assistance",
      ],
      [
        "53690P",
        "53690P",
        "DHHS - MENTAL HEALTH/DEVELOPMENTAL DISABILITIES/SUBSTANCE ABUSE SERVICES",
        "SUB ABUSE SERVICES-TASC",
        "TRILLIUM HEALTH RESOURCES",
        "medical_care",
        "nc-behavioral-health-assistance",
      ],
      [
        "PURCHASED CONTRACTUAL SERVIC",
        "PURCHASED CONTRACTUAL SERVICES",
        "JUDICIAL - AOC - INDIGENT DEFENSE SERVICES",
        "PRIVATE ASSIGNED COUNSEL",
        "COURT RELATED SERVICES",
        "contractors_and_it",
        "nc-contracted-services",
      ],
      [
        "PHARMACY CLAIM PAYMENTS",
        "PENSIONS & BENEFIT CLAIM PAYME",
        "STATE TREASURER - STATE HEALTH PLAN - PPO",
        "STATE HEALTH PLAN",
        "PENSION AND BENEFIT CLAIMANT",
        "insurance_and_claims",
        "nc-insurance-claims",
      ],
      [
        "OTHER SERVICES",
        "OTHER SERVICES",
        "STATE TREASURER - STATE HEALTH PLAN - PPO",
        "STATE HEALTH PLAN",
        "UNITED HEALTHCARE INSURANCE CO",
        "insurance_and_claims",
        "nc-insurance-fund-services",
      ],
      [
        "OTHER SERVICES",
        "OTHER SERVICES",
        "PUBLIC SAFETY - GENERAL FUND",
        "PRISONS",
        "ARAMARK",
        "agency_operations",
        "nc-operations",
      ],
      [
        "PENSION FUND PAYMENTS",
        "PENSIONS & BENEFIT CLAIM PAYME",
        "63423",
        "TEACHERS AND STATE EMPLOYEES",
        "PENSION AND BENEFIT CLAIMANT",
        "pensions",
        "nc-pension-benefits",
      ],
      [
        "STATUTORY DISTRIBUTIONS",
        "STATUTORY DISTRIBUTIONS",
        "PUBLIC INSTRUCTION - GENERAL FUND",
        "STATE PUBLIC SCHOOL FUND",
        "NON-TRADE VENDOR PAYMENTS",
        "aid_to_schools",
        "nc-grants-public-instruction",
      ],
      [
        "GOV FORMULA GRANTS",
        "FORMULA GRANTS",
        "DHHS - PUBLIC HEALTH",
        "WOMEN AND CHILDREN'S HEALTH",
        "MECKLENBURG COUNTY",
        "aid_to_local_governments",
        "nc-grants-to-governments",
      ],
      [
        "COST REIMBURSEMENTS",
        "COST REIMBURSEMENTS",
        "DHHS - PUBLIC HEALTH",
        "EPIDEMIOLOGY",
        "WAKE COUNTY",
        "aid_to_local_governments",
        "nc-grants-government-payee",
      ],
      [
        "DISCRETIONARY GRANTS",
        "DISCRETIONARY GRANTS",
        "COMMERCE - SPECIAL - GENERAL FUND",
        "ONE NC FUND",
        "GOLDEN LEAF FOUNDATION",
        "grants_to_organizations",
        "nc-grants-other",
      ],
      [
        "FORMULA GRANTS",
        "FORMULA GRANTS",
        "PUBLIC SAFETY - GENERAL FUND",
        "EMERGENCY MANAGEMENT",
        "NC DEPT HEALTH & HUMAN SERV",
        "transfers_within_government",
        "nc-grants-to-state-agencies",
      ],
      [
        "OTHER AIDS AND GRANTS",
        "OTHER AIDS AND GRANTS",
        "NC COMMUNITY COLLEGE SYSTEM - CONNECT NC",
        "CONNECT NC",
        "WAKE TECHNICAL COMM COLLEGE",
        "higher_education",
        "nc-grants-to-colleges",
      ],
      [
        "GOV LOANS",
        "LOANS",
        "DEPARTMENT OF ENVIRONMENTAL QUALITY - WATER POLLUTION REVOLVING LOAN",
        "CWSRF LOANS",
        "CITY OF RALEIGH",
        "debt_payments",
        "nc-loans",
      ],
      [
        "COMMUNICATIONS AND DATA PROC",
        "COMMUNICATIONS AND DATA PROCES",
        "PUBLIC SAFETY - GENERAL FUND",
        "ADMINISTRATION",
        "INFORMATION TECHNOLOGY SERVICE",
        "contractors_and_it",
        "nc-it-services",
      ],
      [
        "EQUIPMENT",
        "EQUIPMENT",
        "PUBLIC SAFETY - GENERAL FUND",
        "STATE HIGHWAY PATROL",
        "CAPITAL FORD, INC",
        "construction",
        "nc-capital",
      ],
      [
        "BUILDINGS - CONSTRUCTED",
        "BUILDINGS - CONSTRUCTED",
        "DEPARTMENT OF ADMINISTRATION 2015",
        "CAPITAL PROJECTS",
        "JE DUNN TA LOVING",
        "construction",
        "nc-capital",
      ],
      [
        "LEGAL, LICENSES & PERMIT COS",
        "LEGAL, LICENSES & PERMIT COSTS",
        "JUSTICE - GENERAL FUND",
        "LEGAL SERVICES",
        "LEGAL SETTLEMENT RECIPIENT",
        "other",
        "nc-settlements-adjustments",
      ],
      [
        "535971",
        "535971",
        "STATE CONTROLLER - TENNESSEE VALLEY RESERVE",
        "DOA - TENN VALLEY RESV DISBURSING",
        "CHEROKEE COUNTY",
        "aid_to_local_governments",
        "nc-uncoded-to-governments",
      ],
      [
        "TEACHERS SCHOLARSHIPS",
        "EDUCATIONAL AWARDS & SCHOLARSH",
        "DHHS - CHILD DEVELOPMENT AND EARLY EDUCATION",
        "T.E.A.C.H.",
        "EDUCATIONAL ASSISTANCE RECIPIENT",
        "aid_to_individuals",
        "nc-scholarships",
      ],
    ];
    for (const [code, name, budgetCode, fund, payee, cat, rule] of cases)
      expect(category(code, name, budgetCode, fund, payee), `${code} ${budgetCode}`).toEqual({
        category: cat,
        rule,
      });
    // No account is left unmapped in any year.
    for (const y of nc.years)
      if (Array.isArray(y.byCategory))
        for (const c of y.byCategory)
          for (const s of c.stateCategories) expect(s.rule, s.code).not.toBe("unmapped");
  });

  it("explains every comparison: the publisher's ledger, Census and the ACFR", () => {
    const of = (check: string) => nc.reconciliation.filter((r) => r.check === check);
    expect(of("source_total")).toHaveLength(0);
    for (const check of ["published_crosscheck", "census_ratio", "state_ledger_ratio"]) {
      const rs = of(check);
      expect(
        rs.map((r) => r.fiscalYear),
        check,
      ).toEqual(YEARS);
      for (const r of rs) expect(r.status, `${check} FY${r.fiscalYear}`).toBe("explained");
    }
    // Vendor payments are a part of the same budget codes' actual expenditures.
    for (const r of of("published_crosscheck")) {
      expect(r.ratio).toBeGreaterThan(0.1);
      expect(r.ratio).toBeLessThan(0.3);
    }
    const acfr = of("state_ledger_ratio");
    for (const r of acfr)
      expect(r.theirs).toBe(recordEntry(NC_ACFR_EXPENDITURES, r.fiscalYear) * 1000);
    expect(acfr.map((r) => r.ratio)).toEqual([0.2187, 0.1817, 0.1492, 0.1326]);
    expect(of("census_ratio").map((r) => r.ratio)).toEqual([0.1911, 0.1622, 0.1325, 0.1195]);
    expect(nc.reconciliation.some((r) => r.status === "fail")).toBe(false);
  });

  it("names agencies for their department, keeping the state's division labels", () => {
    expect(ncAgencyName("CENTRAL ADMINISTRATION")).toBe("Department of Health and Human Services");
    expect(ncAgencyName("COURT OF APPEALS")).toBe("Judicial Branch");
    expect(ncAgencyName("WORKFORCE SOLUTIONS")).toBe("Department of Commerce");
    expect(ncAgencyName("STATE FAIR")).toBe("Department of Agriculture and Consumer Services");
    expect(ncAgencyName("SYSTEM OFFICE")).toBe("NC School of Science and Mathematics");
    expect(ncAgencyName("_Not Specified_ (PUBLIC INSTRUCTION - TRUST - SPECIAL)")).toBe(
      "Department of Public Instruction",
    );
    expect(() => ncAgencyName("DEPARTMENT OF NOTHING")).toThrow(/no name/);
    expect(() => ncAgencyName("_Not Specified_ (NOTHING - GENERAL FUND)")).toThrow(/department/);
    const fy2023 = must(
      nc.years.find((y) => y.fiscalYear === 2023),
      "nc.years.find(…)",
    );
    const dhhs = must(
      fy2023.byAgency.find((a) => a.name === "Department of Health and Human Services"),
      "fy2023.byAgency.find(…)",
    );
    expect(dhhs.originalNames).toEqual(
      expect.arrayContaining(["CENTRAL ADMINISTRATION", "DEPARTMENT OF HEALTH AND HUMAN SERVICES"]),
    );
    expect(firstOf(fy2023.byAgency).name).toBe("Department of Health and Human Services");
  });

  it("reads amounts, including floating-point residue, to whole cents", () => {
    expect(ncAmountCents("6993.95")).toEqual({ cents: 699395, residue: false });
    expect(ncAmountCents("-1327.5")).toEqual({ cents: -132750, residue: false });
    expect(ncAmountCents("1.136868E-13")).toEqual({ cents: 0, residue: true });
    expect(ncAmountCents("-5.68434E-14")).toEqual({ cents: 0, residue: true });
    expect(() => ncAmountCents("1.5E-1")).toThrow(/residue/);
    expect(ncLedgerCents('"$2,784,173.28"'.replace(/"/g, ""))).toBe(278417328);
    expect(ncLedgerCents("($12.00)")).toBe(-1200);
  });

  it("withholds the state's generic names for people and pools its bulk lines", () => {
    for (const label of [
      "EMPLOYEE REIMBURSEMENT",
      "LEGAL SETTLEMENT RECIPIENT",
      "EDUCATIONAL ASSISTANCE RECIPIENT",
      "COURT RELATED SERVICES",
    ])
      expect(classifyPayee(label, [], NC_PRIVACY), label).toMatchObject({
        bucket: "individual",
        reason: "state_redacted",
      });
    for (const label of [
      "BENEFIT RECIPIENT",
      "PENSION AND BENEFIT CLAIMANT",
      "NON-TRADE VENDOR PAYMENTS",
    ])
      expect(classifyPayee(label, [], NC_PRIVACY).bucket, label).toBe("not_itemized");
    expect(classifyPayee("CSRA STATE AND LOCAL", [], NC_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("VAYA HEALTH", [], NC_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
    });
    // The reviewed names, as the files spell them, never read as a person's.
    for (const k of [...NC_KNOWN_ORGANIZATIONS, ...NC_KNOWN_GOVERNMENTS])
      expect(classifyName(k).kind, k).not.toBe("person");
    for (const y of nc.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toEqual([
        "BENEFIT RECIPIENT",
        "NON-TRADE VENDOR PAYMENTS",
        "PENSION AND BENEFIT CLAIMANT",
      ]);
      const names = y.payees.rows.flatMap((r) => r.originalNames);
      for (const label of ["BENEFIT RECIPIENT", "EMPLOYEE REIMBURSEMENT", "COURT RELATED SERVICES"])
        expect(names).not.toContain(label);
    }
    for (const log of nc.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(1000);
      const state = log.byReason.find((r) => r.reason === "state_redacted");
      expect(state?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThanOrEqual(4);
      expect(log.byReason.some((r) => r.reason === "unverified_name_held")).toBe(false);
    }
  });

  const pdf = join(ROOT, NC_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's total expenditures from the cached PDF",
    () => {
      const page = (n: number) =>
        execFileSync("pdftotext", ["-layout", "-f", String(n), "-l", String(n), pdf, "-"], {
          encoding: "utf8",
        });
      const first = page(356);
      expect(first).toMatch(/CHANGES IN FUND BALANCES OF GOVERNMENTAL FUNDS/);
      expect(first).toMatch(/^\s+2025\s+2024\s+2023\s+2022\s*$/m);
      const row1 = /Total expenditures\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/.exec(first);
      expect(row1).not.toBeNull();
      const n = (s: string) => Number(s.replace(/,/g, ""));
      expect(n(capture(must(row1, "row1"), 3))).toBe(NC_ACFR_EXPENDITURES[2023]);
      expect(n(capture(must(row1, "row1"), 4))).toBe(NC_ACFR_EXPENDITURES[2022]);
      // The continuation page prints figures without row labels: match the whole "Total
      // expenditures" row for FY2021-FY2016.
      const second = page(357);
      expect(second).toMatch(/^\s+2021\s+2020\s+2019\s+2018\s+2017\s+2016\s*$/m);
      expect(second).toMatch(
        /^\s+58,404,659\s+52,157,876\s+50,306,851\s+47,395,830\s+45,285,859\s+43,510,043\s*$/m,
      );
      expect(NC_ACFR_EXPENDITURES[2021]).toBe(58_404_659);
      expect(NC_ACFR_EXPENDITURES[2020]).toBe(52_157_876);
    },
  );

  /** Fields of one CSV line (quotes doubled inside quoted fields): this test's own reader. */
  const fields = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = must(line[i], "character i of line");
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ",") {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  /** Whole cents from a decimal string, without the pipeline's parser; residue ("1E-13") is 0. */
  const cents = (s: string) => {
    const t = s.trim();
    if (/E-/i.test(t)) return 0;
    const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
    const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
    return t.startsWith("-") ? -c : c;
  };

  it.for(YEARS)(
    "FY%i: matches totals recomputed from the cached raw file, whose hash matches the manifest",
    { timeout: 60_000 },
    async (fy, { skip }) => {
      const rel = ncVendorPath(fy);
      if (!hasRaw(join(ROOT, rel))) skip();
      const y = must(
        nc.years.find((x) => x.fiscalYear === fy),
        "nc.years.find(…)",
      );
      const entry = must(
        manifest.entries.find((e) => e.path === rel),
        "manifest.entries.find(…)",
      );
      expect(entry.url).toBe(recordEntry(NC_VENDOR_FILES, fy).url);
      expect((await hashFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);

      let total = 0;
      const byAgency = new Map<string, number>();
      let header: string | null = null;
      let rest = "";
      const take = (line: string) => {
        if (line.replace(/\r$/, "") === "") return;
        if (header === null) {
          header = line.replace(/\r$/, "");
          expect(header).toBe(
            "fiscal_year,vendor,payment_amount,agency,division,Budget_code_description,Funds,account_description,Major_Category_of_spending",
          );
          return;
        }
        const f = fields(line.replace(/\r$/, ""));
        expect(f.length, line).toBe(9);
        expect(f[0]).toBe(String(fy));
        const c = cents(itemAt(f, 2));
        total += c;
        const label = f[3] === "_Not Specified_" ? `_Not Specified_ (${f[5]})` : itemAt(f, 3);
        const name = ncAgencyName(label);
        byAgency.set(name, (byAgency.get(name) ?? 0) + c);
      };
      for await (const chunk of createReadStream(join(ROOT, rel), { encoding: "utf8" })) {
        const lines = (rest + (chunk as string)).split("\n");
        rest = must(lines.pop(), "lines.pop(…)");
        lines.forEach(take);
      }
      take(rest);

      expect(Math.round(total / 100)).toBe(y.total);
      expect(Math.round(total / 100)).toBe(HAND_TOTALS[fy]);
      for (const a of y.byAgency) {
        const ours = byAgency.get(a.name) ?? Number.NaN;
        expect(Math.abs(ours / 100 - a.amount), a.name).toBeLessThanOrEqual(1);
      }
      expect(byAgency.size).toBe(y.byAgency.length);
    },
  );
});
