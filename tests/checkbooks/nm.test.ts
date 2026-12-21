// New Mexico's checkbook: coverage, the independent branch-file totals, the ACFR figures re-read
// from the cached PDF, the reviewed names, and totals recomputed from the cached raw files with
// this file's own small CSV reader (not the pipeline's).
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import {
  NM_ACFR,
  NM_ACFR_EXPENDITURES,
  NM_AGENCY_NAMES,
  NM_BRANCHES,
  NM_PRIVACY,
  NM_PURCHASE_FILES,
  nmFileUrl,
} from "../../pipeline/checkbooks/nm/config.ts";
import { nmFiscalYearOfDate } from "../../pipeline/checkbooks/nm/fetch.ts";
import { nmAgencyName } from "../../pipeline/checkbooks/nm/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const nm = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "35.json"), "utf8")),
);
const YEARS = [2022, 2023, 2024, 2025, 2026];
const manifest = readJson(
  join(ROOT, "data", "raw-manifests", "checkbooks", "35.json"),
  manifestSchema,
);

describe("New Mexico", () => {
  it("covers FY2022 to FY2026 to the dollar, with FY2015-FY2021 listed as missing", () => {
    expect(nm.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(nm.coverage.latestCompleteYear).toBe(2026);
    expect(nm.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020, 2021,
    ]);
    for (const m of nm.coverage.missingYears) expect(m.reason).toMatch(/only from FY2022/);
    for (const y of nm.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      // Rows are purchase-order lines, not payments.
      expect(y.paymentCount).toBeNull();
      expect(y.byAgency.length).toBeGreaterThanOrEqual(110);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
    }
  });

  it("reports no categories or months: the export has no account code and no payment dates", () => {
    for (const y of nm.years) {
      expect(Array.isArray(y.byCategory)).toBe(false);
      expect(!Array.isArray(y.byCategory) && y.byCategory.note).toMatch(/no account, object/);
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.monthly.kind === "not_reported" && y.monthly.note).toMatch(/PO Date/);
      expect(y.receipts.byCategory).toBeUndefined();
      expect(y.receipts.monthly).toBeUndefined();
    }
  });

  it("matches the branch files' own total every year and explains every comparison", () => {
    const of = (check: string) => nm.reconciliation.filter((r) => r.check === check);
    expect(of("source_total").map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(of("source_total").every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    expect(of("census_ratio").map((r) => r.fiscalYear)).toEqual([2022, 2023, 2024]);
    expect(of("state_ledger_ratio").map((r) => r.fiscalYear)).toEqual([2022, 2023, 2024, 2025]);
    for (const r of [...of("census_ratio"), ...of("state_ledger_ratio")])
      expect(r.status).toBe("explained");
    for (const r of of("census_ratio")) expect(r.ratio).toBeGreaterThan(0.25);
    for (const r of of("census_ratio")) expect(r.ratio).toBeLessThan(0.3);
    expect(nm.reconciliation.some((r) => r.status === "fail")).toBe(false);
  });

  it("dates purchase orders into July-June fiscal years", () => {
    expect(nmFiscalYearOfDate("07-01-2024")).toBe(2025);
    expect(nmFiscalYearOfDate("06-30-2025")).toBe(2025);
    expect(nmFiscalYearOfDate("12-31-2025")).toBe(2026);
    expect(() => nmFiscalYearOfDate("2025-06-30")).toThrow(/PO date/);
  });

  it("gives readable agency names and keeps SHARE's own spellings", () => {
    expect(nmAgencyName("Enrgy, Minrls & Ntrl Rsrcs Dpt")).toBe(
      "Energy, Minerals and Natural Resources Department",
    );
    expect(nmAgencyName("Dept of  Workforce Solutions")).toBe("Department of Workforce Solutions");
    expect(nmAgencyName("Public Education Department")).toBe("Public Education Department");
    for (const y of nm.years)
      for (const a of y.byAgency) {
        expect(a.name, a.originalNames.join(" | ")).not.toMatch(/\b(Dpt|Dept|Admnst|Ofc|Comm)\b/);
        for (const o of a.originalNames)
          if (NM_AGENCY_NAMES[o]) expect(a.name).toBe(NM_AGENCY_NAMES[o]);
      }
    // Workforce Solutions' two spellings (one with a doubled space) combine into one row.
    const fy2024 = must(
      nm.years.find((y) => y.fiscalYear === 2024),
      "nm.years.find(…)",
    );
    expect(
      fy2024.byAgency.filter((a) => a.name === "Department of Workforce Solutions"),
    ).toHaveLength(1);
  });

  it("lists only reviewed names that are not people, and withholds people every year", () => {
    for (const k of [...NM_PRIVACY.knownOrganizations, ...(NM_PRIVACY.knownGovernments ?? [])])
      expect(classifyName(k).kind, k).not.toBe("person");
    expect(classifyPayee("MAISON, JONELLE G", [], NM_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("MISSION ACHIEVEMENT & SUCCESS CHARTER", [], NM_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
      verified: true,
    });
    for (const log of nm.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(1000);
    }
  });

  it("names each bulk file by the first 12 hex digits of its sha256, as the portal does", () => {
    for (const fy of YEARS)
      for (const part of ["all", ...NM_BRANCHES] as const) {
        const file = recordEntry(NM_PURCHASE_FILES, fy)[part];
        const entry = manifest.entries.find((e) => e.url === nmFileUrl(file));
        expect(entry, file).toBeDefined();
        expect(file).toContain(`_${must(entry, "entry").sha256.slice(0, 12)}.csv`);
      }
  });

  const pdf = join(ROOT, NM_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's total expenditures from the cached PDF",
    () => {
      const text = execFileSync(
        "pdftotext",
        ["-layout", "-f", String(NM_ACFR.pdfPage), "-l", String(NM_ACFR.pdfPage), pdf, "-"],
        { encoding: "utf8" },
      );
      expect(text).toMatch(/CHANGES IN FUND BALANCES – GOVERNMENTAL FUNDS/);
      expect(text).toContain(`(${NM_ACFR.printedPage})`);
      const years = /^\s+(2025)\s+(2024)\s+(2023)\s+(2022)\s+(2021)\s*$/m.exec(text);
      expect(years).not.toBeNull();
      const row = /Total Expenditures\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/.exec(
        text,
      );
      expect(row).not.toBeNull();
      const values = must(row, "row")
        .slice(1)
        .map((v) => Number(v.replace(/,/g, "")));
      expect(values).toEqual([2025, 2024, 2023, 2022, 2021].map((y) => NM_ACFR_EXPENDITURES[y]));
    },
  );

  const raw = join(ROOT, "data", "raw", "checkbooks", "35");
  /** Records of a CSV file, split on unquoted newlines and commas: this test's own reader. */
  async function* records(path: string): AsyncGenerator<string[]> {
    let pending = "";
    let quotes = 0;
    let rest = "";
    for await (const chunk of createReadStream(path, { encoding: "utf8" })) {
      const lines = (rest + (chunk as string)).split("\n");
      rest = must(lines.pop(), "lines.pop(…)");
      for (const line of lines) {
        pending = pending === "" ? line : `${pending}\n${line}`;
        quotes += line.split('"').length - 1;
        if (quotes % 2 !== 0) continue;
        const fields: string[] = [];
        for (const m of pending.replace(/\r$/, "").matchAll(/(?:"((?:[^"]|"")*)"|([^,]*))(,|$)/g)) {
          fields.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : (m[2] ?? ""));
          if (m[3] === "") break;
        }
        yield fields;
        pending = "";
        quotes = 0;
      }
    }
    if (rest !== "") yield rest.split(",");
  }
  /** Whole cents from a decimal string, without the pipeline's parser. */
  const cents = (s: string) => {
    const t = s.trim();
    const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
    const padded = (frac + "000").slice(0, 3);
    const c = Number(whole) * 100 + Number(padded.slice(0, 2)) + (Number(padded[2]) >= 5 ? 1 : 0);
    return t.startsWith("-") ? -c : c;
  };

  it.runIf(hasRaw(raw)).each(YEARS)(
    "FY%i: matches totals recomputed from the cached raw files, whose hashes match the manifest",
    async (fy) => {
      const y = must(
        nm.years.find((x) => x.fiscalYear === fy),
        "nm.years.find(…)",
      );
      const totals: Record<string, number> = {};
      const byAgency = new Map<string, number>();
      for (const part of ["all", ...NM_BRANCHES] as const) {
        const rel = `data/raw/checkbooks/35/fy${fy}/${recordEntry(NM_PURCHASE_FILES, fy)[part]}`;
        const entry = must(
          manifest.entries.find((e) => e.path === rel),
          "manifest.entries.find(…)",
        );
        expect((await hashFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);
        let header: string[] | null = null;
        let sum = 0;
        for await (const f of records(join(ROOT, rel))) {
          if (!header) {
            header = f.map((h) => (h.charCodeAt(0) === 0xfeff ? h.slice(1) : h));
            expect(header).toEqual([
              "PO #",
              "Vendor",
              "Vendor Id",
              "Contract Id",
              "Description",
              "Agency",
              "PO Date",
              "Due Date",
              "Buyer",
              "PO Amount",
              "Expended",
              "Balance",
            ]);
            continue;
          }
          expect(f.length).toBe(12);
          const c = cents(itemAt(f, 10));
          sum += c;
          if (part === "all") byAgency.set(itemAt(f, 5), (byAgency.get(itemAt(f, 5)) ?? 0) + c);
        }
        totals[part] = sum;
      }
      expect(Math.round(must(totals.all, "totals.all") / 100)).toBe(y.total);
      expect(
        must(totals.executive, "totals.executive") +
          must(totals.judicial, "totals.judicial") +
          must(totals.legislative, "totals.legislative"),
      ).toBe(totals.all);
      // Every agency row, recomputed (rounded to the dollar, within a dollar of apportioning).
      for (const a of y.byAgency) {
        const ours = a.originalNames.reduce((s, n) => s + (byAgency.get(n) ?? 0), 0);
        expect(Math.abs(ours / 100 - a.amount), a.name).toBeLessThanOrEqual(1);
      }
    },
    60_000,
  );
});
