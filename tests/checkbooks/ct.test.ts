// Connecticut's checkbook: coverage, category rules on reviewed cases, and totals recomputed from
// the cached raw pages where they exist.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { csvFileRecords } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { CT_CATEGORY_RULES } from "../../pipeline/checkbooks/ct/categories.ts";
import { parseCents } from "../../pipeline/lib/money.ts";
import { hasRaw } from "../support/raw.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const ct = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "09.json"), "utf8")),
);

describe("Connecticut", () => {
  it("covers FY2020 to FY2026, to the dollar, with every month", () => {
    expect(ct.years.map((y) => y.fiscalYear)).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026]);
    for (const y of ct.years) {
      expect(y.precision).toBe(1);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
    }
    expect(
      ct.reconciliation.filter((r) => r.check === "source_total").every((r) => r.status === "pass"),
    ).toBe(true);
    expect(ct.reconciliation.filter((r) => r.check === "state_ledger_ratio")).toHaveLength(7);
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "ct");
  it.runIf(hasRaw(raw))("matches totals recomputed from the cached raw pages", async () => {
    for (const y of ct.years) {
      let cents = 0;
      const dir = join(raw, `fy${y.fiscalYear}`);
      for (const f of readdirSync(dir).filter((n) => n.startsWith("ledger-")))
        for await (const r of csvFileRecords(join(dir, f))) cents += parseCents(r.amount ?? "");
      expect(Math.round(cents / 100)).toBe(y.total);
    }
  });
});

describe("Connecticut rules", () => {
  checkRules(CT_CATEGORY_RULES);
  const ct = (
    code: string,
    agency: string,
    program: string,
    payeeType = "Corporation",
    name = "x",
  ) => mapCategory(CT_CATEGORY_RULES, { code, name, agency, program, payeeType }).category;

  it.each([
    ["55070", "Dept. of Social Services", "Medicaid", "Governmental", "medical_care"],
    ["55120", "Dept. of Social Services", "Medicaid Federal Share", "Governmental", "medical_care"],
    [
      "55070",
      "State Dept of Education",
      "Education Equalization Grants",
      "Governmental",
      "aid_to_schools",
    ],
    [
      "55050",
      "Dept of Administrative Svcs",
      "School Construction Progress",
      "Governmental",
      "aid_to_schools",
    ],
    [
      "55070",
      "Office of Policy & Management",
      "Tiered PILOT",
      "Governmental",
      "aid_to_local_governments",
    ],
    [
      "55070",
      "Dept. of Social Services",
      "Old Age Assistance",
      "Governmental",
      "aid_to_individuals",
    ],
    ["55070", "Renters Rebate", "Renters Rebate", "", "aid_to_individuals"],
    [
      "55050",
      "Mental Health & Addiction Serv",
      "Grants",
      "Not-for-Profit",
      "grants_to_organizations",
    ],
    [
      "55120",
      "Office of Early Childhood",
      "Care4Kids TANF/CCDF",
      "Governmental",
      "transfers_within_government",
    ],
    [
      "50515",
      "Teachers' Retirement Board",
      "Non-Budgeted Operating Approp",
      "Governmental",
      "pensions",
    ],
    [
      "20920",
      "State Comptroller's Office",
      "Act. Emp. HI FAD",
      "Corporation",
      "insurance_and_claims",
    ],
    ["55200", "Office of the State Treasurer", "Debt Service", "Corporation", "debt_payments"],
    [
      "54810",
      "University of Connecticut",
      "Non-Budgeted Operating Approp",
      "Governmental",
      "higher_education",
    ],
    ["55850", "Dept. of Transportation", "Highways", "Corporation", "construction"],
    ["53715", "DAS - Information Technology", "IT", "Corporation", "contractors_and_it"],
    ["53331", "Dept. of Correction", "Other Expenses", "Corporation", "agency_operations"],
    [
      "52710",
      "Department of Development Serv",
      "Community Residential Services",
      "Not-for-Profit",
      "aid_to_individuals",
    ],
  ])("maps %s (%s, %s, %s) to %s", (code, agency, program, type, expected) => {
    expect(ct(code, agency, program, type)).toBe(expected);
  });
});
