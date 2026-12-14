// Charleston's checkbook (data/checkbooks/4513330.json): coverage and the $150 threshold, monthly
// and yearly totals summed by hand, the ACFR comparison (no Census year overlaps), the printed
// check date ranges and June's repeated lines, name and amount reading, category rules on reviewed
// cases, and totals recomputed from the cached workbooks with a reader of this test's own. The
// shared file checks (schema, sources, names, redaction log, sums, Census band, unmapped share)
// are in data.test.ts.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { CHS_CATEGORY_RULES } from "../../pipeline/checkbooks/charlestonsc/categories.ts";
import {
  CHS,
  CHS_ACFR,
  CHS_PRIVACY,
  monthsOf,
  xlsRelPath,
  xlsUrl,
} from "../../pipeline/checkbooks/charlestonsc/config.ts";
import { acfrRelPath, sameDocumentRedirect } from "../../pipeline/checkbooks/charlestonsc/fetch.ts";
import {
  ACFR_TOTALS,
  amountCents,
  costCenterName,
  dateInWords,
  HEADER,
  lineKey,
  payeeKind,
  printedRange,
  spendCategory,
} from "../../pipeline/checkbooks/charlestonsc/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { sha256OfFile } from "../../pipeline/checkbooks/lib/stream-download.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const chs = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "4513330.json")));
const MONTHS = monthsOf(2025);

/**
 * Summed by hand with Python's zipfile and ElementTree over the cached workbooks (December 14,
 * 2026): every non-blank line below the header, its Amount as Decimal rounded to the cent, kept
 * when its check date falls inside the range the report prints. `outside` counts the lines dated
 * outside it (June's repeats of May), `noAmount` the lines printed without an amount.
 */
const BY_HAND: Record<
  string,
  { lines: number; cents: number; outside: number; outsideCents: number; noAmount: number }
> = {
  "2025-01": { lines: 1670, cents: 612807892, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-02": { lines: 1399, cents: 538774689, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-03": { lines: 1919, cents: 548979536, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-04": { lines: 1913, cents: 861886577, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-05": { lines: 5257, cents: 706756516, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-06": { lines: 4576, cents: 614463601, outside: 534, outsideCents: 35228366, noAmount: 0 },
  "2025-07": { lines: 4668, cents: 698092221, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-08": { lines: 4598, cents: 762871049, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-09": { lines: 3137, cents: 2178225316, outside: 0, outsideCents: 0, noAmount: 1486 },
  "2025-10": { lines: 5080, cents: 3399370460, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-11": { lines: 3750, cents: 1804204619, outside: 0, outsideCents: 0, noAmount: 0 },
  "2025-12": { lines: 5308, cents: 3978160559, outside: 0, outsideCents: 0, noAmount: 0 },
};
const YEAR_CENTS = 16_704_593_035;
const YEAR_LINES = 43_275;

describe("Charleston", () => {
  it("covers 2025 only, a calendar year, exact to the cent", () => {
    expect(chs.placeId).toBe("4513330");
    expect(chs.state).toBe("SC");
    expect(chs.fiscalYearStartMonth).toBe(1);
    expect(chs.years.map((y) => y.fiscalYear)).toEqual([2025]);
    expect(chs.coverage).toMatchObject({
      firstYear: 2025,
      lastYear: 2025,
      latestCompleteYear: 2025,
    });
    expect(chs.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
    ]);
    expect(chs.coverage.missingYears.at(-1)!.reason).toMatch(/none for January 2024/);
    const y = chs.years[0]!;
    expect(y.complete).toBe(true);
    expect(y.precision).toBe(1);
    expect(y.label).toBe("City fiscal year 2025 (January to December 2025)");
    expect(Array.isArray(y.byCategory)).toBe(true);
    expect("rows" in y.payees).toBe(true);
    expect(y.monthly.kind).toBe("value");
    if (y.monthly.kind === "value") expect(y.monthly.months.map((m) => m.month)).toEqual(MONTHS);
  });

  it("uses only years with all twelve monthly reports", () => {
    for (const month of MONTHS)
      expect(xlsUrl(month)).toMatch(
        /^https:\/\/www\.charleston-sc\.gov\/DocumentCenter\/View\/\d+/,
      );
    expect(new Set(MONTHS.map(xlsUrl)).size).toBe(12);
  });

  it("states the $150 threshold and what the reports leave out", () => {
    const includes = chs.coverage.scope.includes.join(" ");
    const excludes = chs.coverage.scope.excludes.join(" ");
    expect(includes).toMatch(/transactions over \$150/);
    expect(excludes).toMatch(/\$150 or less/);
    expect(excludes).toMatch(/Payroll/);
    expect(excludes).toMatch(/Freedom of Information Act/);
    expect(excludes).toMatch(/over \$100,000 from January to August 2025/);
    expect(excludes).toMatch(/January to April 2025/);
    expect(excludes).toMatch(/1,486 purchase card lines/);
    const notes = chs.years[0]!.notes.join(" ");
    expect(notes).toMatch(/no line over \$100,000/);
    expect(notes).toMatch(/173 such lines/);
    expect(notes).toMatch(/repeats 534 lines dated in the month before \(\$352,283\.66\)/);
  });

  it("has no total in the source, and matches totals summed by hand", () => {
    expect(chs.coverage.sourceTotal?.kind).toBe("none");
    expect(chs.coverage.sourceTotal?.reason).toMatch(/no dollar total/);
    expect(chs.reconciliation.filter((r) => r.check === "source_total")).toHaveLength(0);
    const y = chs.years[0]!;
    const months = Object.values(BY_HAND);
    expect(months.reduce((s, m) => s + m.cents, 0)).toBe(YEAR_CENTS);
    expect(months.reduce((s, m) => s + m.lines, 0)).toBe(YEAR_LINES);
    expect(y.total).toBe(Math.round(YEAR_CENTS / 100));
    expect(y.total).toBe(167_045_930);
    expect(y.paymentCount).toBe(YEAR_LINES);
    if (y.monthly.kind !== "value") throw new Error("no months");
    for (const m of y.monthly.months)
      expect(Math.abs(m.amount - BY_HAND[m.month]!.cents / 100), m.month).toBeLessThanOrEqual(1);
    for (const r of chs.reconciliation.filter((c) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(c.check),
    ))
      expect(r.status, r.check).toBe("pass");
  });

  it("is compared with the City's ACFR, since no Census year overlaps", () => {
    expect(chs.reconciliation.filter((r) => r.check === "census_ratio")).toHaveLength(0);
    expect(chs.coverage.censusRatioBand.justification).toMatch(/Census .* ends at 2023/);
    const acfr = chs.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr).toHaveLength(1);
    expect(acfr[0]).toMatchObject({
      fiscalYear: 2025,
      status: "explained",
      theirs: 545_824_275,
      ours: 167_045_930,
      ratio: 0.306,
      sourceId: CHS_ACFR.id,
    });
    expect(ACFR_TOTALS[2025]).toBe(545_824_275);
  });

  it("withholds people, and names organizations only on evidence", () => {
    expect(classifyPayee("Jane Q. Sample", [], CHS_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("Robert Example Jr.", [], CHS_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("Sample Smith & Jones P.A.", [], CHS_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("Mastec Civil Contractors LLC", [], CHS_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
      verified: true,
    });
    expect(classifyPayee("Empower", [], CHS_PRIVACY)).toMatchObject({ verified: true });
    expect(payeeKind("Charleston Area Regional Transit Authority")).toBe("government");
    expect(payeeKind("County of Charleston")).toBe("government");
    expect(payeeKind("Jane Q. Sample")).toBe("person");
    const log = chs.redactionLog.years[0]!;
    const people = log.byReason.find((r) => r.reason === "person_like_name")!;
    expect(people.payees).toBeGreaterThan(300);
    expect(log.byReason.find((r) => r.reason === "unverified_name_held")).toBeUndefined();
    const y = chs.years[0]!;
    if (!("rows" in y.payees)) throw new Error("no payees");
    expect(y.payees.individuals.amount).toBe(people.amount);
    expect(y.payees.rows).toHaveLength(100);
  });

  it("reads headers, ranges, names, amounts and dates", () => {
    expect(HEADER[0]).toEqual(["Payee", "Supplier"]);
    expect(HEADER[5]).toEqual(["Amount", "Item Amount"]);
    expect(printedRange("CHECK DATES: 5/01/2025 - 5/31/2025")).toEqual({
      from: "2025-05-01",
      through: "2025-05-31",
    });
    expect(printedRange("CHECK DATES: 01/01/2025 - 01/31/2025")).toEqual({
      from: "2025-01-01",
      through: "2025-01-31",
    });
    expect(printedRange("CHECK DATE 5/01/2025")).toBeNull();
    expect(amountCents("21974.400000000001")).toBe(2_197_440);
    expect(amountCents("8673.6299999999992")).toBe(867_363);
    expect(amountCents("-997.01")).toBe(-99_701);
    expect(amountCents("7.0000000000000007E-2")).toBe(7);
    expect(() => amountCents("1,250.00")).toThrow();
    expect(costCenterName("  Fleet   Management ")).toBe("Fleet Management");
    expect(costCenterName("")).toBe("Cost center not recorded");
    expect(spendCategory("Non-Capital  Computer Equipment")).toBe("Non-Capital Computer Equipment");
    expect(spendCategory(undefined)).toBe("(none)");
    expect(lineKey({ payee: "A", date: "2025-05-08", cents: 100 })).toBe(
      lineKey({ payee: "A", date: "2025-05-08", cents: 100 }),
    );
    expect(lineKey({ payee: "A", date: "2025-05-08", cents: 100 })).not.toBe(
      lineKey({ payee: "A", date: "2025-05-08", cents: 101 }),
    );
    expect(dateInWords("2025-05-01")).toBe("May 1, 2025");
  });

  it("follows only a redirect to the same document on the same host", () => {
    const from = "https://www.charleston-sc.gov/DocumentCenter/View/40485";
    expect(
      sameDocumentRedirect(
        from,
        "/DocumentCenter/View/40485/Spending-Transparency-Report---May-2025?bidId=",
      ),
    ).toBe(
      "https://www.charleston-sc.gov/DocumentCenter/View/40485/Spending-Transparency-Report---May-2025?bidId=",
    );
    expect(sameDocumentRedirect(from, "/DocumentCenter/View/40486/Other")).toBeNull();
    expect(
      sameDocumentRedirect(from, "https://example.org/DocumentCenter/View/40485/x"),
    ).toBeNull();
    expect(sameDocumentRedirect(from, null)).toBeNull();
    expect(sameDocumentRedirect(`${from}/Named`, `${from}/Named/x`)).toBeNull();
    expect(CHS.pauseMs).toBe(10_000);
  });

  it("points at the City's page, its workbooks and its ACFR", () => {
    const sources = read(join(ROOT, "data", "sources", "checkbooks-charlestonsc.json")) as {
      id: string;
      url: string;
      name: string;
      coversYear: number;
    }[];
    const s = sources.find((x) => x.id === "charlestonsc-spending-transparency-2025")!;
    expect(s.url).toBe(CHS.pageUrl);
    expect(s.name).toBe("City of Charleston, Spending Transparency Reports");
    expect(s.coversYear).toBe(2025);
    expect(chs.years[0]!.receipts.total.query).toContain(xlsUrl("2025-01"));
    expect(sources.find((x) => x.id === CHS_ACFR.id)!.url).toBe(CHS_ACFR.url);
  });
});

describe("Charleston categories", () => {
  it("has unique rule ids", () => checkRules(CHS_CATEGORY_RULES));

  // Reviewed by hand against the categories' largest payees and cost centers in 2025.
  const CASES: [string, string, string][] = [
    ["Capital Construction Services", "organization", "construction"],
    ["Capital Automotive Equipment", "organization", "construction"],
    ["Capital Engineering Services", "organization", "construction"],
    ["Non Capital Construction Services", "organization", "construction"],
    ["Non Capital Professional & Contractual Services", "organization", "contractors_and_it"],
    ["Non Capital Professional & Contractual Services", "person", "contractors_and_it"],
    ["Studies", "government", "contractors_and_it"],
    ["Agency Temporaries", "unknown", "contractors_and_it"],
    ["Federal Taxes Payable", "organization", "agency_operations"],
    ["State Taxes Payable", "government", "agency_operations"],
    ["Other Retirement Benefits Payable", "organization", "agency_operations"],
    ["Employer State Retirement & Life Payable", "organization", "pensions"],
    ["PORS Retirement Payable", "organization", "pensions"],
    ["SCRS Retirement Payable", "organization", "pensions"],
    ["Principal Payment", "organization", "debt_payments"],
    ["Interest Expense", "organization", "debt_payments"],
    ["Donations to Non Profits", "organization", "grants_to_organizations"],
    ["Cooperative Agreements", "government", "aid_to_local_governments"],
    ["Cooperative Agreements", "organization", "grants_to_organizations"],
    ["James Island PSD Spend", "government", "aid_to_local_governments"],
    ["Healthcare", "organization", "insurance_and_claims"],
    ["OPEB Contributions", "organization", "insurance_and_claims"],
    ["Worker's Compensation", "organization", "insurance_and_claims"],
    ["General Maintenance", "organization", "agency_operations"],
    ["Vehicle Repairs", "organization", "agency_operations"],
    ["Rent Expense", "person", "agency_operations"],
    ["Street Lights(Electricity)", "organization", "agency_operations"],
    ["Uniforms & Protective Clothing", "organization", "agency_operations"],
    ["Small Hand Tools", "organization", "agency_operations"],
    ["State Treasurer Remittance Spend", "government", "other"],
    ["Refunds", "person", "other"],
    ["(none)", "government", "other"],
  ];
  it.each(CASES)("%s (%s) -> %s", (name, payeeType, category) => {
    expect(mapCategory(CHS_CATEGORY_RULES, { code: name, name, payeeType }).category).toBe(
      category,
    );
  });

  it("maps every spend category of the year, and keeps each beside its category", () => {
    const y = chs.years[0]!;
    if (!Array.isArray(y.byCategory)) throw new Error("no categories");
    const all = y.byCategory.flatMap((c) => c.stateCategories);
    expect(all.filter((s) => s.rule === "unmapped")).toEqual([]);
    expect(all.length).toBeGreaterThan(150);
    for (const s of all) expect(s.code).toBe(s.name);
  });
});

const RAW = join(ROOT, CHS.rawDir);
let hasUnzip = true;
try {
  execFileSync("unzip", ["-v"], { stdio: "ignore" });
} catch {
  hasUnzip = false;
}

/** The <row> elements of a worksheet, streamed out of `unzip -p`. */
async function* sheetRows(file: string, part: string): AsyncGenerator<string> {
  const child = spawn("unzip", ["-p", file, part]);
  child.stdout.setEncoding("utf8");
  let rest = "";
  for await (const chunk of child.stdout as AsyncIterable<string>) {
    rest += chunk;
    let end: number;
    while ((end = rest.indexOf("</row>")) >= 0) {
      yield rest.slice(rest.lastIndexOf("<row", end), end);
      rest = rest.slice(end + 6);
    }
  }
}

/** A month's lines with this test's own reader: [payee, ISO date, cents or null]. */
async function ownLines(
  month: string,
): Promise<{ range: string; lines: [string, string, number | null][] }> {
  const file = join(ROOT, xlsRelPath(month));
  const sharedXml = execFileSync("unzip", ["-p", file, "xl/sharedStrings.xml"], {
    encoding: "utf8",
    maxBuffer: 1 << 26,
  });
  const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1]!.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(""),
  );
  let header = false;
  let range = "";
  const lines: [string, string, number | null][] = [];
  for await (const row of sheetRows(file, "xl/worksheets/sheet1.xml")) {
    const cells = new Map<string, string>();
    for (const c of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([^<]*)<\/v>/.exec(c[3] ?? "")?.[1] ?? "";
      cells.set(c[1]!, c[2]!.includes('t="s"') ? (shared[Number(v)] ?? "") : v);
    }
    const a = cells.get("A") ?? "";
    if (!header) {
      if (a.startsWith("CHECK DATES")) range = a;
      header = a === "Payee" || a === "Supplier";
      continue;
    }
    if ([...cells.values()].every((v) => v.trim() === "")) continue;
    const day = Number(cells.get("B"));
    const date = new Date(Date.UTC(1899, 11, 30) + day * 86_400_000).toISOString().slice(0, 10);
    const amount = (cells.get("F") ?? "").trim();
    lines.push([a.trim(), date, amount === "" ? null : Math.round(Number(amount) * 100)]);
  }
  return { range, lines };
}

describe.skipIf(!existsSync(RAW))("Charleston raw files", () => {
  const manifest = read(join(ROOT, "data", "raw-manifests", "checkbooks-charlestonsc.json")) as {
    entries: { path: string; sha256: string }[];
  };

  it("match the manifest's sha256", async () => {
    for (const rel of [...MONTHS.map(xlsRelPath), acfrRelPath]) {
      const entry = manifest.entries.find((e) => e.path === rel)!;
      expect(entry, rel).toBeDefined();
      expect((await sha256OfFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);
    }
  }, 60_000);

  it.skipIf(!hasUnzip)(
    "recompute each month's lines and total, and find June's repeats in May",
    async () => {
      const may = new Map<string, number>();
      for (const month of MONTHS) {
        const { range, lines } = await ownLines(month);
        const m = /(\d{1,2})\/(\d{1,2})\/(\d{4}) - (\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(range)!;
        const from = `${m[3]}-${m[1]!.padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
        const through = `${m[6]}-${m[4]!.padStart(2, "0")}-${m[5]!.padStart(2, "0")}`;
        expect(from.slice(0, 7), month).toBe(month);
        const got = { lines: 0, cents: 0, outside: 0, outsideCents: 0, noAmount: 0 };
        for (const [payee, date, cents] of lines) {
          if (month === "2025-05") {
            const k = `${payee}|${date}|${cents}`;
            may.set(k, (may.get(k) ?? 0) + 1);
          }
          if (date < from || date > through) {
            got.outside += 1;
            got.outsideCents += cents ?? 0;
            // Every line outside June's range is one of May's, matched once.
            const k = `${payee}|${date}|${cents}`;
            expect(may.get(k) ?? 0, `${month} ${date}`).toBeGreaterThan(0);
            may.set(k, may.get(k)! - 1);
            continue;
          }
          if (cents === null) {
            got.noAmount += 1;
            expect(payee).toBe("Bank of America");
            continue;
          }
          got.lines += 1;
          got.cents += cents;
        }
        expect(got, month).toEqual(BY_HAND[month]);
      }
    },
    60_000,
  );

  it("hold the ACFR figure used", () => {
    let text: string;
    try {
      text = execFileSync("pdftotext", ["-layout", join(ROOT, acfrRelPath), "-"], {
        maxBuffer: 1 << 26,
      }).toString();
    } catch {
      return; // pdftotext is not installed: nothing to check against.
    }
    // The governmental funds' statement: the "Total expenditures" row whose last figure is the
    // Total Governmental Funds column; Table 4 prints the same year in thousands.
    const row = text
      .split("\n")
      .find((l) => /^\s*Total expenditures\s/.test(l) && l.trim().endsWith("545,824,275"));
    expect(row).toBeDefined();
    expect(text).toMatch(/Total expenditures\s+221,797[\s\S]*?431,456\s+545,824/);
  }, 60_000);
});
