// South Dakota's checkbook: coverage, yearly totals summed by hand, the Open Checkbook and ACFR
// comparisons, agency names, the reviewed names, and totals recomputed from the cached raw files
// with this file's own small CSV reader (not the pipeline's).
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import {
  SD_ACFR,
  SD_ACFR_EXPENDITURES,
  SD_AGENCY_NAMES,
  SD_DETAIL_FILES,
  SD_PRIVACY,
  sdFileUrl,
} from "../../pipeline/checkbooks/sd/config.ts";
import { sdFiscalYearOfDate } from "../../pipeline/checkbooks/sd/fetch.ts";
import { sdAgencyName } from "../../pipeline/checkbooks/sd/run.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, itemAt, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const sd = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "46.json"), "utf8")),
);
const YEARS = [2025, 2026];
const manifest = readJson(
  join(ROOT, "data", "raw-manifests", "checkbooks", "46.json"),
  manifestSchema,
);

/**
 * Yearly totals summed by hand on 2026-12-12 with a separate Python script (csv module, float sum
 * of "amt" over every row of the file, rounded to the dollar): FY2025 $4,302,394,530.14 from
 * CheckbookDetailPriorYear2.csv, FY2026 $4,042,841,987.59 from CheckbookDetailPriorYear1.csv.
 * BFM publishes no independent total for the same lines (coverage.sourceTotal).
 */
const HAND_TOTALS: Record<number, number> = {
  2025: 4_302_394_530,
  2026: 4_042_841_988,
};

describe("South Dakota", () => {
  it("covers FY2025 and FY2026 to the dollar, with FY2015-FY2024 listed as missing", () => {
    expect(sd.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(sd.coverage.latestCompleteYear).toBe(2026);
    expect(sd.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
    ]);
    for (const m of sd.coverage.missingYears)
      expect(m.reason).toMatch(/current fiscal year and the two before it/);
    expect(sd.coverage.sourceTotal?.kind).toBe("none");
    for (const y of sd.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.paymentCount).toBeGreaterThan(200_000);
      expect(y.byAgency.length).toBeGreaterThanOrEqual(32);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
    }
  });

  it("matches the yearly totals summed by hand", () => {
    for (const y of sd.years) expect(y.total, `FY${y.fiscalYear}`).toBe(HAND_TOTALS[y.fiscalYear]);
  });

  it("reports no categories (the files have no account code) and twelve payment months a year", () => {
    for (const y of sd.years) {
      expect(Array.isArray(y.byCategory)).toBe(false);
      expect(!Array.isArray(y.byCategory) && y.byCategory.note).toMatch(/no account, object/);
      expect(y.receipts.byCategory).toBeUndefined();
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const fy = y.fiscalYear;
      expect(y.monthly.months.map((m) => m.month)).toEqual([
        ...["07", "08", "09", "10", "11", "12"].map((m) => `${fy - 1}-${m}`),
        ...["01", "02", "03", "04", "05", "06"].map((m) => `${fy}-${m}`),
      ]);
    }
  });

  it("explains every comparison: the Open Checkbook total for FY2026 and the ACFR for FY2025", () => {
    const of = (check: string) => sd.reconciliation.filter((r) => r.check === check);
    expect(of("source_total")).toHaveLength(0);
    // Census state general expenditure ends at FY2024; the detail files start at FY2025.
    expect(of("census_ratio")).toHaveLength(0);
    const app = of("published_crosscheck");
    expect(app.map((r) => r.fiscalYear)).toEqual([2026]);
    expect(firstOf(app).status).toBe("explained");
    expect(firstOf(app).theirs).toBe(4_040_895_970);
    expect(Math.abs(firstOf(app).ours - firstOf(app).theirs) / firstOf(app).theirs).toBeLessThan(
      0.001,
    );
    const acfr = of("state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([2025]);
    expect(firstOf(acfr).status).toBe("explained");
    expect(firstOf(acfr).theirs).toBe(7_004_611_000);
    expect(firstOf(acfr).ratio).toBeCloseTo(0.6142, 4);
    expect(sd.reconciliation.some((r) => r.status === "fail")).toBe(false);
  });

  it("dates payments into July-June fiscal years", () => {
    expect(sdFiscalYearOfDate("20240701")).toBe(2025);
    expect(sdFiscalYearOfDate("20250630")).toBe(2025);
    expect(sdFiscalYearOfDate("20251231")).toBe(2026);
    expect(() => sdFiscalYearOfDate("2025-06-30")).toThrow(/payment date/);
    expect(() => sdFiscalYearOfDate("20251301")).toThrow(/payment date/);
  });

  it("names every agency code from Open SD's list and refuses an unknown code", () => {
    expect(sdAgencyName("11")).toBe("Department of Transportation");
    expect(sdAgencyName("012")).toBe("Bureau of Human Resources and Administration");
    expect(sdAgencyName("320")).toBe("State Treasurer");
    expect(() => sdAgencyName("99")).toThrow(/no name/);
    for (const y of sd.years)
      for (const a of y.byAgency) {
        expect(a.originalNames).toHaveLength(1);
        expect(a.name).toBe(SD_AGENCY_NAMES[firstOf(a.originalNames)]);
      }
    const fy2026 = must(
      sd.years.find((y) => y.fiscalYear === 2026),
      "sd.years.find(…)",
    );
    expect(fy2026.byAgency.slice(0, 3).map((a) => a.name)).toEqual([
      "Department of Transportation",
      "Department of Education",
      "Department of Revenue",
    ]);
  });

  it("lists only reviewed names that are not people, and withholds people every year", () => {
    for (const k of SD_PRIVACY.knownOrganizations)
      expect(classifyName(k).kind, k).not.toBe("person");
    // A reviewed public body may read as a person only by a given name or initial, which the list
    // overrides (never an estate or honorific); none of those is a listed payee row.
    for (const k of SD_PRIVACY.knownGovernments ?? []) {
      const verdict = classifyName(k);
      if (verdict.kind === "person") expect(["given_name", "initial"], k).toContain(verdict.rule);
    }
    expect(classifyPayee("OLDHAM-RAMONA-RUTLAND", [], SD_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
    });
    // Brandon Valley School District reads as a person and stays with individuals (see notes).
    expect(classifyPayee("BRANDON VALLEY", [], SD_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("SAHR, CARLA A", [], SD_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("ENDRES, LAWRENCE", [], SD_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("RAPID CITY PIERRE & EAST RR", [], SD_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    for (const log of sd.redactionLog.years) {
      const people = log.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees ?? 0, `FY${log.fiscalYear}`).toBeGreaterThan(4000);
      expect(log.byReason.some((r) => r.reason === "unverified_name_held")).toBe(false);
    }
  });

  const pdf = join(ROOT, SD_ACFR.path);
  it.runIf(hasRaw(pdf) && hasCommand("pdftotext"))(
    "reads the ACFR's total expenditures from the cached PDF",
    () => {
      const text = execFileSync(
        "pdftotext",
        ["-layout", "-f", String(SD_ACFR.pdfPage), "-l", String(SD_ACFR.pdfPage), pdf, "-"],
        { encoding: "utf8" },
      );
      expect(text).toMatch(/Changes in Fund Balances, All Governmental Funds/);
      expect(text).toMatch(new RegExp(`\\n\\s+${SD_ACFR.printedPage}\\s*$`));
      expect(text).toMatch(/^\s+2025\s+2024\s+2023\s+2022\s+2021/m);
      const row = /Total Expenditures, as restated\s+([\d,]+)/.exec(text);
      expect(row).not.toBeNull();
      expect(Number(capture(must(row, "row"), 1).replace(/,/g, ""))).toBe(
        SD_ACFR_EXPENDITURES[2025],
      );
    },
  );

  const raw = join(ROOT, "data", "raw", "checkbooks", "46");
  /** Fields of one line where every field is quoted ("a","b",...): this test's own reader. */
  const fields = (line: string) =>
    [...line.replace(/\r$/, "").matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map((m) =>
      capture(m, 1).replace(/""/g, '"'),
    );
  /** Whole cents from a decimal string, without the pipeline's parser. */
  const cents = (s: string) => {
    const t = s.trim();
    const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
    const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
    return t.startsWith("-") ? -c : c;
  };

  it.runIf(hasRaw(raw)).each(YEARS)(
    "FY%i: matches totals recomputed from the cached raw file, whose hash matches the manifest",
    async (fy) => {
      const y = must(
        sd.years.find((x) => x.fiscalYear === fy),
        "sd.years.find(…)",
      );
      const rel = `data/raw/checkbooks/46/fy${fy}/${SD_DETAIL_FILES[fy]}`;
      const entry = must(
        manifest.entries.find((e) => e.path === rel),
        "manifest.entries.find(…)",
      );
      expect(entry.url).toBe(sdFileUrl(recordEntry(SD_DETAIL_FILES, fy)));
      expect((await hashFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);

      let total = 0;
      const byAgency = new Map<string, number>();
      const byMonth = new Map<string, number>();
      let header: string | null = null;
      let rest = "";
      const take = (line: string) => {
        if (line === "") return;
        if (header === null) {
          header = line.replace(/\r$/, "");
          expect(header).toBe(
            "agency,document_date,document_number,vendor_name,vendor_number,vendor_group_number,ap_payment_date,voucher_number,amt",
          );
          return;
        }
        const f = fields(line);
        expect(f.length, line).toBe(9);
        const c = cents(itemAt(f, 8));
        total += c;
        byAgency.set(firstOf(f), (byAgency.get(firstOf(f)) ?? 0) + c);
        const month = `${itemAt(f, 6).slice(0, 4)}-${itemAt(f, 6).slice(4, 6)}`;
        byMonth.set(month, (byMonth.get(month) ?? 0) + c);
      };
      for await (const chunk of createReadStream(join(ROOT, rel), { encoding: "utf8" })) {
        const lines = (rest + (chunk as string)).split("\n");
        rest = must(lines.pop(), "lines.pop(…)");
        lines.forEach(take);
      }
      take(rest);

      expect(Math.round(total / 100)).toBe(y.total);
      expect(Math.round(total / 100)).toBe(HAND_TOTALS[fy]);
      // Every agency and month, recomputed (within a dollar of apportioning to whole dollars).
      for (const a of y.byAgency) {
        const ours = byAgency.get(firstOf(a.originalNames)) ?? Number.NaN;
        expect(Math.abs(ours / 100 - a.amount), a.name).toBeLessThanOrEqual(1);
      }
      expect(byAgency.size).toBe(y.byAgency.length);
      if (y.monthly.kind === "value")
        for (const m of y.monthly.months)
          expect(
            Math.abs((byMonth.get(m.month) ?? Number.NaN) / 100 - m.amount),
          ).toBeLessThanOrEqual(1);
    },
    60_000,
  );
});
