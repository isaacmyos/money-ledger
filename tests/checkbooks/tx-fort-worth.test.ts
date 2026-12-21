// Fort Worth's checkbook (data/checkbooks/4827000.json): coverage, the row counts and date ranges
// the workbooks print, yearly totals summed by hand, the Census and ACFR comparisons, name and
// amount reading, category rules on reviewed cases, and totals recomputed from the cached
// workbooks with a reader of this test's own. The shared file checks (schema, sources, names,
// redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { FTW_CATEGORY_RULES } from "../../pipeline/checkbooks/tx-fort-worth/categories.ts";
import {
  FTW,
  FTW_ACFR,
  FTW_PRIVACY,
  fileRelPath,
  fileUrl,
  ftwCleanName,
} from "../../pipeline/checkbooks/tx-fort-worth/config.ts";
import { acfrRelPath } from "../../pipeline/checkbooks/tx-fort-worth/fetch.ts";
import {
  ACFR_TOTALS_THOUSANDS,
  amountCents,
  fiscalYearOf,
  fundName,
  printedCheck,
  type FtwYearSums,
} from "../../pipeline/checkbooks/tx-fort-worth/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, firstOf, lastOf, must, recordEntry } from "../../shared/must.ts";
import { dateInWords } from "../../shared/months.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const ftw = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "4827000.json")));
const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];

/**
 * Summed by hand with Python's zipfile and ElementTree over the cached workbooks (December 14,
 * 2026): every row below the header, the "Paid" rows' Amount as Decimal rounded to the cent. The
 * dollars are the file's yearly totals.
 */
const BY_HAND: Record<
  number,
  { rows: number; paid: number; void: number; cents: number; dollars: number }
> = {
  2021: { rows: 163_544, paid: 162_934, void: 610, cents: 174_223_444_840, dollars: 1_742_234_448 },
  2022: {
    rows: 177_198,
    paid: 176_013,
    void: 1_185,
    cents: 174_983_157_823,
    dollars: 1_749_831_578,
  },
  2023: { rows: 187_195, paid: 186_379, void: 816, cents: 191_230_188_335, dollars: 1_912_301_883 },
  2024: { rows: 215_455, paid: 214_805, void: 650, cents: 222_797_806_521, dollars: 2_227_978_065 },
  2025: { rows: 231_800, paid: 230_807, void: 993, cents: 242_598_328_296, dollars: 2_425_983_283 },
  2026: { rows: 237_456, paid: 237_000, void: 456, cents: 267_253_803_119, dollars: 2_672_538_031 },
};

describe("Fort Worth", () => {
  it("covers FY2021 to FY2026, October-to-September years, exact to the cent", () => {
    expect(ftw.placeId).toBe("4827000");
    expect(ftw.state).toBe("TX");
    expect(ftw.fiscalYearStartMonth).toBe(10);
    expect(ftw.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(ftw.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([
      2015, 2016, 2017, 2018, 2019, 2020,
    ]);
    expect(ftw.coverage.latestCompleteYear).toBe(2026);
    for (const y of ftw.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (October ${y.fiscalYear - 1} to September ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const months = y.monthly.months.map((m) => m.month);
      expect(months[0]).toBe(`${y.fiscalYear - 1}-10`);
      expect(months.at(-1)).toBe(`${y.fiscalYear}-09`);
      expect(months).toHaveLength(12);
    }
  });

  it("has no dollar total in the source, and matches totals summed by hand", () => {
    expect(ftw.coverage.sourceTotal?.kind).toBe("none");
    expect(ftw.reconciliation.filter((r) => r.check === "source_total")).toHaveLength(0);
    for (const y of ftw.years) {
      const hand = recordEntry(BY_HAND, y.fiscalYear);
      expect(y.total, `FY${y.fiscalYear}`).toBe(hand.dollars);
      expect(Math.round(hand.cents / 100)).toBe(hand.dollars);
      expect(y.paymentCount).toBe(hand.paid);
      expect(hand.paid + hand.void).toBe(hand.rows);
    }
    for (const r of ftw.reconciliation.filter((c) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(c.check),
    ))
      expect(r.status, `${r.check} FY${r.fiscalYear}`).toBe("pass");
  });

  it("checks each workbook against the row count and dates it prints", () => {
    // FY2023 onward print "CHECKBOOK USED FOR WEBSITE", the row count and the date range.
    for (const fy of [2023, 2024, 2025, 2026]) {
      const note = must(
        ftw.years.find((y) => y.fiscalYear === fy),
        "ftw.years.find(…)",
      ).notes.join(" ");
      expect(note).toContain(
        `prints its row count (${recordEntry(BY_HAND, fy).rows.toLocaleString("en-US")})`,
      );
      expect(note).toContain(`October 1, ${fy - 1} to September 30, ${fy}`);
    }
    for (const fy of [2021, 2022])
      expect(
        must(
          ftw.years.find((y) => y.fiscalYear === fy),
          "ftw.years.find(…)",
        ).notes.join(" "),
      ).toContain("prints no row count");
    const sums = (printed: FtwYearSums["printed"], rows: number) =>
      ({ fiscalYear: 2024, printed, rows }) as FtwYearSums;
    expect(() =>
      printedCheck(sums({ rows: 215_454, from: "2023-10-01", through: "2024-09-30" }, 215_455)),
    ).toThrow(/prints 215454 rows/);
    expect(() =>
      printedCheck(sums({ rows: 215_455, from: "2023-10-02", through: "2024-09-30" }, 215_455)),
    ).toThrow(/prints 2023-10-02/);
  });

  it("sits in its documented bands against Census and the City's ACFR", () => {
    const census = ftw.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual([2021, 2022, 2023]);
    expect(census.map((r) => r.ratio)).toEqual([1.0058, 0.9531, 0.9682]);
    const acfr = ftw.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual([2021, 2022, 2023, 2024, 2025]);
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(ACFR_TOTALS_THOUSANDS, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(1.1);
      expect(r.ratio).toBeLessThan(1.25);
    }
    expect(ftw.coverage.censusRatioBand).toMatchObject({ min: 0.75, max: 1.2 });
  });

  it("says what the register leaves out", () => {
    const excludes = ftw.coverage.scope.excludes.join(" ");
    expect(excludes).toMatch(/Payroll/);
    expect(excludes).toMatch(/Void/);
    expect(excludes).toMatch(/FY2027/);
    for (const y of ftw.years) expect(y.notes.join(" ")).toMatch(/rows marked "Void"/);
    expect(ftw.notes.join(" ")).toMatch(/names no department/);
  });

  it("withholds people and the City's own withheld-name label", () => {
    expect(classifyPayee("SINGLE EFT", [], FTW_PRIVACY)).toMatchObject({
      bucket: "individual",
      reason: "state_redacted",
    });
    expect(classifyPayee("Doe, Jane", [], FTW_PRIVACY).bucket).toBe("individual");
    expect(classifyPayee("JOHN Q SMITH", [], FTW_PRIVACY).bucket).toBe("individual");
    const fy2026 = must(
      ftw.redactionLog.years.find((y) => y.fiscalYear === 2026),
      "ftw.redactionLog.years.find(…)",
    );
    expect(fy2026.byReason.find((r) => r.reason === "state_redacted")).toMatchObject({
      payees: 1,
      amount: 10_266_205,
    });
    for (const y of ftw.redactionLog.years)
      expect(
        must(
          y.byReason.find((r) => r.reason === "person_like_name"),
          "y.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(200);
    // Nonprofits named for the county are organizations, not public bodies.
    expect(classifyPayee("UNITED WAY OF TARRANT COUNTY", [], FTW_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "organization",
    });
    expect(classifyPayee("COUNTY OF TARRANT", [], FTW_PRIVACY)).toMatchObject({
      bucket: "candidate",
      kind: "government",
    });
  });

  it("reads names, funds, amounts and dates", () => {
    expect(ftwCleanName("DELL MARKETING L P")).toBe("DELL MARKETING LP");
    expect(ftwCleanName("ACME TOWERS, L L C")).toBe("ACME TOWERS, LLC");
    expect(ftwCleanName("JOHN SMITH L P")).toBe("JOHN SMITH LP");
    expect(ftwCleanName("SMITH JOHN L P")).toBe("SMITH JOHN L P");
    expect(ftwCleanName("SMITH J L P")).toBe("SMITH J L P");
    expect(ftwCleanName("  Webber  Waterworks, LLC ")).toBe("Webber Waterworks, LLC");
    expect(fundName("Fleet & Equipment  Serv")).toBe("Fleet & Equipment Serv");
    expect(amountCents("18468.189999999999")).toBe(1_846_819);
    expect(amountCents("7.0000000000000007E-2")).toBe(7);
    expect(amountCents("-1250.5")).toBe(-125_050);
    expect(() => amountCents("1,250")).toThrow();
    expect(fiscalYearOf("2025-10-01")).toBe(2026);
    expect(fiscalYearOf("2026-09-30")).toBe(2026);
    expect(dateInWords("2025-10-01")).toBe("October 1, 2025");
    const agencies = lastOf(ftw.years).byAgency;
    expect(Array.isArray(agencies) && firstOf(agencies).name).toBe("General Fund");
  });

  it("points at the City's workbooks and its ACFR", () => {
    const sources = read(join(ROOT, "data", "sources", "checkbooks", "4827000.json")) as {
      id: string;
      url: string;
      coversYear: number;
    }[];
    for (const fy of YEARS) {
      const s = must(
        sources.find((x) => x.id === `fortworth-payment-register-${fy}`),
        "sources.find(…)",
      );
      expect(s.url).toBe(fileUrl(fy));
      expect(s.url.startsWith(`${FTW.host}/files/assets/public/`)).toBe(true);
      expect(s.coversYear).toBe(fy);
      const y = must(
        ftw.years.find((x) => x.fiscalYear === fy),
        "ftw.years.find(…)",
      );
      expect(y.receipts.total.query).toContain(fileUrl(fy));
    }
    expect(
      must(
        sources.find((x) => x.id === FTW_ACFR.id),
        "sources.find(…)",
      ).url,
    ).toBe(FTW_ACFR.url);
  });
});

describe("Fort Worth categories", () => {
  it("has unique rule ids", () => checkRules(FTW_CATEGORY_RULES));

  // Checked by hand against the accounts' largest payees in the FY2021-FY2026 registers.
  const CASES: {
    code: string;
    name: string;
    fund: string;
    payee: string;
    type: string;
    category: string;
    rule: string;
  }[] = [
    {
      code: "5740010",
      name: "Cap Out - Imp Other Than Bldgs",
      fund: "W&S Capital Projects",
      payee: "Webber Waterworks, LLC",
      type: "organization",
      category: "construction",
      rule: "ftw-capital-outlay",
    },
    {
      code: "5710010",
      name: "Cap Out - Land",
      fund: "General Capital Projects",
      payee: "ALAMO TITLE COMPANY",
      type: "organization",
      category: "construction",
      rule: "ftw-capital-outlay",
    },
    {
      code: "2060000",
      name: "Retainage Payable",
      fund: "2018 Bond Program",
      payee: "Eagle Contracting, LLC",
      type: "organization",
      category: "construction",
      rule: "ftw-retainage",
    },
    {
      code: "5330201",
      name: "Other Contractual Services",
      fund: "Solid Waste",
      payee: "WASTE MANAGEMENT OF TEXAS INC",
      type: "organization",
      category: "contractors_and_it",
      rule: "ftw-contractual-services",
    },
    {
      code: "5330201",
      name: "Other Contractual Services",
      fund: "Water & Sewer",
      payee: "TRINITY RIVER AUTHORITY OF TEXAS",
      type: "government",
      category: "contractors_and_it",
      rule: "ftw-contractual-services",
    },
    {
      code: "5330500",
      name: "Consultant & Othr Prof Service",
      fund: "General Fund",
      payee: "KIMLEY HORN AND ASSOCIATES INC",
      type: "organization",
      category: "contractors_and_it",
      rule: "ftw-contractual-services",
    },
    {
      code: "5330201",
      name: "Other Contractual Services",
      fund: "General Fund",
      payee: "FORT WORTH ZOOLOGICAL ASSOCIATION",
      type: "organization",
      category: "grants_to_organizations",
      rule: "ftw-nonprofit-contracts",
    },
    {
      code: "5330201",
      name: "Other Contractual Services",
      fund: "Culture & Tourism",
      payee: "FORT WORTH CONVENTION & VISITORS BUREAU",
      type: "organization",
      category: "grants_to_organizations",
      rule: "ftw-nonprofit-contracts",
    },
    {
      code: "5810100",
      name: "Debt Principal Payment",
      fund: "General Debt Service",
      payee: "BOKF NA",
      type: "organization",
      category: "debt_payments",
      rule: "ftw-debt-service",
    },
    {
      code: "5810200",
      name: "Debt Interest Payment",
      fund: "Water Prior Lien Debt Service",
      payee: "BOKF NA",
      type: "organization",
      category: "debt_payments",
      rule: "ftw-debt-service",
    },
    {
      code: "1025000",
      name: "Cash Held By Others",
      fund: "General Debt Service",
      payee: "BOKF NA",
      type: "organization",
      category: "debt_payments",
      rule: "ftw-paying-agent",
    },
    {
      code: "1025000",
      name: "Cash Held By Others",
      fund: "Grants Operating Federal",
      payee: "UNITED WAY OF TARRANT COUNTY",
      type: "organization",
      category: "grants_to_organizations",
      rule: "ftw-grant-subrecipients",
    },
    {
      code: "1025000",
      name: "Cash Held By Others",
      fund: "Grants Operating Federal",
      payee: "HOUSING AUTHORITY OF THE CITY OF FORT W",
      type: "government",
      category: "aid_to_local_governments",
      rule: "ftw-grant-governments",
    },
    {
      code: "5330201",
      name: "Other Contractual Services",
      fund: "Grants Operating Federal",
      payee: "PRESBYTERIAN NIGHT SHELTER OF TARRANT C",
      type: "organization",
      category: "grants_to_organizations",
      rule: "ftw-grant-subrecipients",
    },
    {
      code: "5330201",
      name: "Other Contractual Services",
      fund: "Grants Operating Federal",
      payee: "(a person)",
      type: "person",
      category: "aid_to_individuals",
      rule: "ftw-grant-people",
    },
    {
      code: "1025000",
      name: "Cash Held By Others",
      fund: "FWPID #18 - Tourism",
      payee: "FORT WORTH TOURISM PUBLIC IMPROVEMENT D",
      type: "organization",
      category: "other",
      rule: "ftw-cash-held-by-others",
    },
    {
      code: "1010800",
      name: "Cash - Component Units",
      fund: "Lone Star Local Govt Corp",
      payee: "LONE STAR LOCAL GOVERNMENT CORP.",
      type: "organization",
      category: "transfers_within_government",
      rule: "ftw-component-units",
    },
    {
      code: "2090004",
      name: "PR Ded - Retirement",
      fund: "General Fund",
      payee: "EMPLOYEES RETIREMENT FUND",
      type: "organization",
      category: "pensions",
      rule: "ftw-retirement-contributions",
    },
    {
      code: "5520212",
      name: "Death Benefits",
      fund: "General Fund",
      payee: "(an insurer)",
      type: "unknown",
      category: "pensions",
      rule: "ftw-retirement-contributions",
    },
    {
      code: "2090002",
      name: "PR Ded - Withholding",
      fund: "General Fund",
      payee: "INTERNAL REVENUE SERVICE 12168",
      type: "government",
      category: "agency_operations",
      rule: "ftw-payroll-withholdings",
    },
    {
      code: "2090026",
      name: "PR Ded - TIAA CREFF 457 Plan",
      fund: "General Fund",
      payee: "TEACHERS INSURANCE AND ANNUITY ASSOCIAT",
      type: "organization",
      category: "agency_operations",
      rule: "ftw-payroll-withholdings",
    },
    {
      code: "2090062",
      name: "PR Ded - ER 440 Health",
      fund: "General Fund",
      payee: "Fort Worth Firefighters Healthcare Trust",
      type: "organization",
      category: "insurance_and_claims",
      rule: "ftw-benefit-withholdings",
    },
    {
      code: "5520103",
      name: "Claim Payments/Settlement",
      fund: "Group Health Insurance",
      payee: "OPTUMRX PBM OF ILLINOIS INC",
      type: "organization",
      category: "insurance_and_claims",
      rule: "ftw-insurance",
    },
    {
      code: "5520211",
      name: "Workers Compensation Exp",
      fund: "Risk Financing",
      payee: "CFW WC Claims-Sedgwick/York",
      type: "organization",
      category: "insurance_and_claims",
      rule: "ftw-insurance",
    },
    {
      code: "5520104",
      name: "Lawsuit Payments/Settlements",
      fund: "Risk Financing",
      payee: "(a claimant)",
      type: "person",
      category: "other",
      rule: "ftw-lawsuits",
    },
    {
      code: "5560101",
      name: "Raw Water Purchases",
      fund: "Water & Sewer",
      payee: "TARRANT REGIONAL WATER DISTRICT",
      type: "government",
      category: "agency_operations",
      rule: "ftw-operations",
    },
    {
      code: "5410101",
      name: "Electricity",
      fund: "General Fund",
      payee: "NRG ENERGY INC",
      type: "organization",
      category: "agency_operations",
      rule: "ftw-operations",
    },
    {
      code: "5610301",
      name: "Chemicals",
      fund: "Water & Sewer",
      payee: "BRENNTAG SOUTHWEST LLC",
      type: "organization",
      category: "agency_operations",
      rule: "ftw-operations",
    },
    {
      code: "1410014",
      name: "Water & Sewer Wh Inventory",
      fund: "Water & Sewer",
      payee: "GRA TEX UTILITIES INC",
      type: "organization",
      category: "agency_operations",
      rule: "ftw-inventory-payables",
    },
    {
      code: "2010006",
      name: "Auto Parts Payable",
      fund: "Fleet & Equipment Serv",
      payee: "GENUINE PARTS COMPANY",
      type: "organization",
      category: "agency_operations",
      rule: "ftw-inventory-payables",
    },
    {
      code: "5610603",
      name: "Software Licenses",
      fund: "IT SOLUTIONS",
      payee: "SHI GOVERNMENT SOLUTIONS INC",
      type: "organization",
      category: "contractors_and_it",
      rule: "ftw-it",
    },
    {
      code: "5330301",
      name: "Economic Incentive Agreements",
      fund: "General Fund",
      payee: "WINNER LLC",
      type: "organization",
      category: "grants_to_organizations",
      rule: "ftw-incentives",
    },
    {
      code: "5330301",
      name: "Economic Incentive Agreements",
      fund: "General Fund",
      payee: "Central City Local Government",
      type: "government",
      category: "aid_to_local_governments",
      rule: "ftw-incentives-governments",
    },
    {
      code: "2055012",
      name: "SB1523 Tax Incen Reimbs",
      fund: "Culture & Tourism",
      payee: "NATIONAL CUTTING HORSE ASSOCIATION",
      type: "organization",
      category: "grants_to_organizations",
      rule: "ftw-incentives",
    },
    {
      code: "2070031",
      name: "State - Court Costs",
      fund: "General Fund",
      payee: "TEXAS COMPTROLLER OF PUBLIC ACCOUNTS 71",
      type: "government",
      category: "other",
      rule: "ftw-collected-for-others",
    },
    {
      code: "2010010",
      name: "Sales Tax Payable",
      fund: "General Fund",
      payee: "TEXAS COMPTROLLER OF PUBLIC ACCOUNTS 71",
      type: "government",
      category: "other",
      rule: "ftw-collected-for-others",
    },
    {
      code: "2055016",
      name: "Police Unclaimed/Known",
      fund: "General Fund",
      payee: "SINGLE EFT",
      type: "person",
      category: "other",
      rule: "ftw-escrow-refunds",
    },
  ];

  it.each(CASES)("$code $name ($fund, $type) → $category", (c) => {
    expect(
      mapCategory(FTW_CATEGORY_RULES, {
        code: c.code,
        name: c.name,
        agency: c.fund,
        program: c.payee,
        payeeType: c.type,
      }),
    ).toEqual({ category: c.category, rule: c.rule });
  });

  it("maps every account of every year, and keeps each account beside its category", () => {
    for (const y of ftw.years) {
      if (!Array.isArray(y.byCategory)) throw new Error("categories");
      const codes = y.byCategory.flatMap((c) => c.stateCategories);
      expect(codes.filter((s) => s.rule === "unmapped")).toEqual([]);
      for (const s of codes) expect(s.code).toMatch(/^\d{7}$/);
    }
  });
});

const RAW = join(ROOT, FTW.rawDir);

/** Each <row> of a worksheet part, streamed from `unzip -p` (the sheet is over 100 MB). */
async function* sheetRows(file: string, part: string): AsyncGenerator<string> {
  const child = spawn("unzip", ["-p", file, part]);
  child.stdout.setEncoding("utf8");
  let rest = "";
  for await (const chunk of child.stdout) {
    rest += chunk as string;
    let end: number;
    while ((end = rest.indexOf("</row>")) >= 0) {
      yield rest.slice(rest.lastIndexOf("<row", end), end);
      rest = rest.slice(end + 6);
    }
  }
}

describe.runIf(hasRaw(RAW))("Fort Worth raw files", () => {
  const manifest = readJson(
    join(ROOT, "data", "raw-manifests", "checkbooks", "4827000.json"),
    manifestSchema,
  );

  it("match the manifest's sha256", async () => {
    for (const rel of [...YEARS.map(fileRelPath), acfrRelPath]) {
      const entry = must(
        manifest.entries.find((e) => e.path === rel),
        "manifest.entries.find(…)",
      );
      expect(entry, rel).toBeDefined();
      expect((await hashFile(join(ROOT, rel))).sha256, rel).toBe(entry.sha256);
    }
  }, 60_000);

  it.runIf(hasCommand("unzip")).each(YEARS)(
    "FY%i: recompute the rows and the paid total from the workbook",
    async (fy) => {
      const file = join(ROOT, fileRelPath(fy));
      const sharedXml = execFileSync("unzip", ["-p", file, "xl/sharedStrings.xml"], {
        encoding: "utf8",
        maxBuffer: 1 << 26,
      });
      const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        [...capture(m, 1).matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(""),
      );
      let header = false;
      const counts = { rows: 0, paid: 0, void: 0, cents: 0 };
      for await (const row of sheetRows(file, "xl/worksheets/sheet1.xml")) {
        const cells = new Map<string, string>();
        for (const c of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const v = /<v>([^<]*)<\/v>/.exec(c[3] ?? "")?.[1] ?? "";
          cells.set(capture(c, 1), capture(c, 2).includes('t="s"') ? (shared[Number(v)] ?? "") : v);
        }
        if (!header) {
          header = cells.get("A") === "Payment ID";
          continue;
        }
        counts.rows += 1;
        if (cells.get("C") === "Void") counts.void += 1;
        if (cells.get("C") !== "Paid") continue;
        counts.paid += 1;
        counts.cents += Math.round(Number(cells.get("D")) * 100);
      }
      const hand = recordEntry(BY_HAND, fy);
      expect(counts).toEqual({
        rows: hand.rows,
        paid: hand.paid,
        void: hand.void,
        cents: hand.cents,
      });
    },
    60_000,
  );

  it("hold the ACFR figures used", () => {
    let text: string;
    try {
      text = execFileSync("pdftotext", ["-layout", join(ROOT, acfrRelPath), "-"], {
        maxBuffer: 1 << 26,
      }).toString();
    } catch {
      return; // pdftotext is not installed: nothing to check against.
    }
    // Table 4 prints FY2016-FY2020 on one page and FY2021-FY2025 on the next; "Total
    // Expenditures" is the row whose five figures follow "Interest and Debt Issuance Costs".
    const start = text.indexOf("CHANGES IN FUND BALANCES OF GOVERNMENTAL FUNDS\nLAST TEN");
    expect(start).toBeGreaterThan(0);
    const table = text.slice(start, start + 12_000);
    const numbers = (l: string) =>
      [...l.matchAll(/\d{1,3}(?:,\d{3})+/g)].map((m) => Number(m[0].replace(/,/g, "")));
    const first = must(
      table.split("\n").find((l) => l.includes("Total Expenditures")),
      "table.split('\n').find(…)",
    );
    const lines = table.split("\n");
    const second = lines
      .slice(lines.findIndex((l) => l.includes("Total Expenditures")) + 1)
      .filter((l) => numbers(l).length === 5)
      .find((l) => numbers(l)[4] === ACFR_TOTALS_THOUSANDS[2025]);
    expect([...numbers(first), ...numbers(second ?? "")]).toEqual(
      Object.values(ACFR_TOTALS_THOUSANDS),
    );
  }, 60_000);
});
