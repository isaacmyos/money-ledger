// California's checkbook: coverage, category rules on reviewed cases, the CSV reader, and totals
// recomputed from the cached aggregates where they exist.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { csvRows } from "../../pipeline/checkbooks/lib/csv-stream.ts";
import { CA_CATEGORY_RULES } from "../../pipeline/checkbooks/ca/categories.ts";
import { fastCsvRows, splitCsvLine } from "../../pipeline/checkbooks/ca/fast-csv.ts";
import { hasRaw } from "../support/raw.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { sidecarSchema } from "../../pipeline/checkbooks/ca/fetch.ts";
import { must } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const ca = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "06.json"), "utf8")),
);
const manifest = readJson(
  join(ROOT, "data", "raw-manifests", "checkbooks", "06.json"),
  manifestSchema,
);

// Recomputing totals from the cached monthly sums takes a while on a busy machine.
describe("California", { timeout: 60_000 }, () => {
  it("covers FY2020 to FY2025, to the dollar, with every month", () => {
    expect(ca.years.map((y) => y.fiscalYear)).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    for (const y of ca.years) {
      expect(y.precision).toBe(1);
      expect(y.monthly.kind === "value" && y.monthly.months.length).toBe(12);
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
    }
    expect(ca.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2026,
    ]);
  });

  it("equals the department files' total in three years, and is compared with the ACFR", () => {
    const totals = ca.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual([2020, 2021, 2024]);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const acfr = ca.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([2020, 2021, 2022, 2023, 2024, 2025]);
    expect(acfr.every((r) => r.status === "explained")).toBe(true);
  });

  it("withholds CONFIDENTIAL payees and shows unnamed spending as not itemized", () => {
    for (const y of ca.years) {
      if (!("rows" in y.payees)) continue;
      expect(y.payees.notItemized.labels).toHaveLength(1);
      expect(y.payees.rows.some((r) => r.name.includes("CONFIDENTIAL"))).toBe(false);
      const log = must(
        ca.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "ca.redactionLog.years.find(…)",
      );
      expect(log.byReason.find((r) => r.reason === "state_redacted")?.payees).toBeGreaterThan(0);
      expect(log.byReason.find((r) => r.reason === "person_like_name")?.payees).toBeGreaterThan(0);
    }
  });

  const raw = join(ROOT, "data", "raw", "checkbooks", "06");
  it.runIf(hasRaw(raw))(
    "matches totals recomputed from the cached aggregates, and each aggregate its sidecar",
    () => {
      for (const y of ca.years) {
        const dir = join(raw, "spending", `fy${y.fiscalYear}`);
        let cents = 0;
        const files = readdirSync(dir).filter((n) => n.endsWith(".agg.csv"));
        expect(files).toHaveLength(12);
        for (const f of files) {
          // Own small reader: the cents column is the second last; values never hold a newline.
          const lines = readFileSync(join(dir, f), "utf8").trimEnd().split("\n").slice(1);
          let fileCents = 0;
          for (const line of lines) fileCents += Number(line.split(",").at(-2));
          const side = readJson(join(dir, f.replace(/\.agg\.csv$/, ".agg.json")), sidecarSchema);
          expect(fileCents).toBe(side.cents);
          const entry = must(
            manifest.entries.find((e) => e.url === side.url),
            "manifest.entries.find(…)",
          );
          expect(entry.sha256).toBe(side.sha256);
          expect(entry.bytes).toBe(side.bytes);
          cents += fileCents;
        }
        expect(Math.round(cents / 100)).toBe(y.total);
      }
    },
    120_000,
  );

  it.runIf(hasRaw(raw))("keeps the pointer files the manifest names", () => {
    for (const e of manifest.entries.filter((x) => x.path.includes("/pointers/"))) {
      const sha = createHash("sha256")
        .update(readFileSync(join(ROOT, e.path)))
        .digest("hex");
      expect(sha, e.path).toBe(e.sha256);
    }
  });
});

describe("California's CSV reader", () => {
  const text = '﻿a,b,c\r\n"1","x, y",""\r\n2,"say ""hi""",\n"3","two\nlines","z"\n\n4,,"end"';
  it("splits lines as RFC 4180 does", () => {
    expect(splitCsvLine('"a","b,c",,d')).toEqual(["a", "b,c", "", "d"]);
    expect(splitCsvLine('"open')).toBeNull();
    expect(() => splitCsvLine('"a"b,c')).toThrow();
  });
  it("gives the same rows as the shared reader, whatever the chunking", async () => {
    const shared: string[][] = [];
    for await (const r of csvRows(
      (async function* () {
        yield text;
      })(),
    ))
      shared.push(r);
    for (const size of [1, 3, 7, 1000]) {
      const chunks = (async function* () {
        const bytes = new TextEncoder().encode(text);
        for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
      })();
      const fast: string[][] = [];
      for await (const r of fastCsvRows(chunks)) fast.push(r);
      expect(fast).toEqual(shared);
    }
  });
});

describe("California rules", () => {
  checkRules(CA_CATEGORY_RULES);
  const map = (code: string, agency: string, program: string, name = "x") =>
    mapCategory(CA_CATEGORY_RULES, { code, name, agency, program }).category;

  it.each([
    [
      "5442000",
      "State Dept Hlth Care Services",
      "Local Assistance | Benefits (Medical Care & Serv)",
      "medical_care",
    ],
    [
      "5390950",
      "State Dept Hlth Care Services",
      "Local Assistance | Benefits (Medical Care & Serv)",
      "medical_care",
    ],
    [
      "5432000",
      "Department of Education",
      "Local Assistance | SCHOOL APPORTIONMENTS",
      "aid_to_schools",
    ],
    ["5432000", "Department of Education", "Local Assistance | Title I, ESEA", "aid_to_schools"],
    [
      "5390950",
      "Department of Education",
      "Local Assistance | State Preschool - LEAs",
      "aid_to_schools",
    ],
    [
      "5438000",
      "Department of Education",
      "Expense Transfer | Unscheduled Items of Approp",
      "transfers_within_government",
    ],
    [
      "5432000",
      "Department of Social Services",
      "Local Assistance | Ssi/Ssp",
      "aid_to_individuals",
    ],
    ["5432500", "Department of Social Services", "Local Assistance | IHSS", "aid_to_individuals"],
    [
      "5432000",
      "Department of Social Services",
      "Local Assistance | County Admin and Automation",
      "aid_to_local_governments",
    ],
    [
      "5340580",
      "Dept of Developmental Services",
      "Local Assistance | Purchase of Services",
      "aid_to_individuals",
    ],
    ["5490000", "Employment Development Dept", "Local Assistance | ", "aid_to_individuals"],
    [
      "5432500",
      "Business & Economic Developmnt",
      "Local Assistance | Small Business Expansion",
      "grants_to_organizations",
    ],
    [
      "5432000",
      "Community Colleges-Bd of Gov",
      "Local Assistance | Unscheduled Items of Approp",
      "higher_education",
    ],
    ["5100000", "CSU San Diego", "State Operations | ", "higher_education"],
    ["5390950", "University of California", "State Operations | ", "higher_education"],
    [
      "5432000",
      "CA Student Aid Commission",
      "Local Assistance | Cal Grant Program",
      "aid_to_individuals",
    ],
    ["5100000", "CAL FIRE", "State Operations | Fire Control", "agency_operations"],
    ["5150350", "CAL FIRE", "State Operations | Fire Control", "insurance_and_claims"],
    [
      "5390950",
      "State Compensation Insurnce Fd",
      "Benefits - Pension | Unscheduled Items of Approp",
      "insurance_and_claims",
    ],
    ["5420410", "State Treasurer", "State Operations | ", "debt_payments"],
    ["5360350", "Dept of Parks & Recreation", "Capital Outlay | ", "construction"],
    ["5340580", "High Speed Rail Authority", "Capital Outlay | ", "construction"],
    ["5340480", "Department of State Hospitals", "State Operations | ", "contractors_and_it"],
    ["5346200", "Department of Technology", "State Operations | ", "contractors_and_it"],
    ["5340310", "Franchise Tax Board", "State Operations | ", "transfers_within_government"],
    [
      "5700000",
      "Department of Public Health",
      "State Operations | ",
      "transfers_within_government",
    ],
    ["5324400", "Department of Public Health", "State Operations | ", "agency_operations"],
    ["5901000", "Exposition Park", "State Operations | ", "other"],
  ])("maps %s (%s, %s) to %s", (code, agency, program, expected) => {
    expect(map(code, agency, program)).toBe(expected);
  });
});
