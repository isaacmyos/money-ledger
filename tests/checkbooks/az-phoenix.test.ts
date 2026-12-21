// Phoenix's checkbook (data/checkbooks/0455000.json): coverage, yearly totals summed by hand, the
// Census and ACFR bands, the file reader, category rules on reviewed cases, and totals recomputed
// from the cached CSVs with a reader of this test's own. The shared file checks (schema, sources,
// names, redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { execFileSync } from "node:child_process";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { PHX_CATEGORY_RULES } from "../../pipeline/checkbooks/az-phoenix/categories.ts";
import {
  PHX,
  PHX_ACFR,
  PHX_ITEM_NAMES_REVIEWED,
  PHX_RESOURCES,
  resourceUrl,
} from "../../pipeline/checkbooks/az-phoenix/config.ts";
import {
  amountCents,
  paymentDate,
  phxLines,
  type PhxFileRead,
} from "../../pipeline/checkbooks/az-phoenix/fetch.ts";
import { agencyName, fiscalYearOf } from "../../pipeline/checkbooks/az-phoenix/run.ts";
import { testDir } from "../support/temp.ts";
import { hasRaw } from "../support/raw.ts";
import { hasCommand } from "../support/commands.ts";
import { capture, entryOf, must, recordEntry } from "../../shared/must.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const phx = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "0455000.json")));
const YEARS = Array.from({ length: 12 }, (_, i) => 2015 + i);

/** Python Decimal sums of every line's amount, by fiscal year of the payment date, over all 117
 *  files (a separate script, 2026-12-12), rounded to the dollar, with the line counts. */
const BY_HAND: Record<number, { total: number; lines: number }> = {
  2015: { total: 1_893_918_478, lines: 288_749 },
  2016: { total: 2_124_238_486, lines: 480_008 },
  2017: { total: 2_077_878_857, lines: 494_903 },
  2018: { total: 2_469_366_571, lines: 551_532 },
  2019: { total: 3_085_989_717, lines: 642_440 },
  2020: { total: 3_127_593_180, lines: 543_910 },
  2021: { total: 3_249_559_637, lines: 506_116 },
  2022: { total: 3_436_640_606, lines: 470_059 },
  2023: { total: 3_278_550_736, lines: 509_582 },
  2024: { total: 3_377_532_173, lines: 530_179 },
  2025: { total: 3_763_480_108, lines: 533_055 },
  2026: { total: 4_149_537_958, lines: 535_028 },
};

describe("Phoenix", () => {
  it("covers FY2015 to FY2026, July to June, exact to the published cents", () => {
    expect(phx.placeId).toBe("0455000");
    expect(phx.state).toBe("AZ");
    expect(phx.fiscalYearStartMonth).toBe(7);
    expect(phx.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(phx.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2014]);
    expect(phx.coverage.latestCompleteYear).toBe(2026);
    for (const y of phx.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      const expected = Array.from({ length: 12 }, (_, i) => {
        const m = ((6 + i) % 12) + 1;
        return `${m >= 7 ? y.fiscalYear - 1 : y.fiscalYear}-${String(m).padStart(2, "0")}`;
      });
      expect(y.monthly.months.map((m) => m.month)).toEqual(expected);
    }
  });

  it("reports FY2015's categories as not mapped, and maps every later year", () => {
    for (const y of phx.years) {
      if (y.fiscalYear === 2015) {
        expect(Array.isArray(y.byCategory)).toBe(false);
        expect(JSON.stringify(y.byCategory)).toMatch(/2,540 distinct values/);
        expect(y.receipts.byCategory).toBeUndefined();
      } else expect(Array.isArray(y.byCategory), `${y.fiscalYear}`).toBe(true);
    }
  });

  it("documents that the portal publishes no yearly total, and adds up", () => {
    expect(phx.coverage.sourceTotal?.kind).toBe("none");
    expect(phx.coverage.sourceTotal?.reason).toMatch(/robots\.txt/);
    expect(phx.reconciliation.filter((r) => r.check === "source_total")).toHaveLength(0);
    const sums = phx.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    // FY2015 has no categories to sum.
    expect(sums).toHaveLength(4 * YEARS.length - 1);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
  });

  it("matches yearly totals and line counts summed by hand from the CSVs", () => {
    for (const y of phx.years) {
      expect(y.total, `${y.fiscalYear}`).toBe(recordEntry(BY_HAND, y.fiscalYear).total);
      expect(y.paymentCount, `${y.fiscalYear} lines`).toBe(
        recordEntry(BY_HAND, y.fiscalYear).lines,
      );
    }
  });

  it("sits in its documented bands against Census and the audited governmental funds", () => {
    const census = phx.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.8);
      expect(r.ratio).toBeLessThan(1.15);
      if (r.fiscalYear === 2022) expect(r.note).toMatch(/Water Services construction/);
    }
    expect([phx.coverage.censusRatioBand.min, phx.coverage.censusRatioBand.max]).toEqual([
      0.7, 1.2,
    ]);
    const acfr = phx.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2016 && y <= 2025));
    for (const r of acfr) {
      expect(r.status).toBe("explained");
      expect(r.theirs).toBe(recordEntry(PHX_ACFR.totalExpendituresThousands, r.fiscalYear) * 1000);
      expect(r.ratio).toBeGreaterThan(0.85);
      expect(r.ratio).toBeLessThan(1.25);
      if (r.fiscalYear === 2019) expect(r.note).toMatch(/flat/);
    }
  });

  it("counts withheld restitution payees and named people only as individuals", () => {
    const log = phx.redactionLog.years;
    const withheld = (fy: number) =>
      must(
        log.find((y) => y.fiscalYear === fy),
        "log.find(…)",
      ).byReason.find((r) => r.reason === "state_redacted")?.amount ?? 0;
    expect(withheld(2015)).toBeGreaterThan(400_000);
    expect(withheld(2016)).toBeGreaterThan(30_000);
    for (const y of log) {
      const people = y.byReason.find((r) => r.reason === "person_like_name");
      expect(people?.payees, `${y.fiscalYear}`).toBeGreaterThan(300);
    }
    // Organizations read as people (named in the notes) and people are never listed as payees.
    for (const y of phx.years) {
      if (!("rows" in y.payees)) continue;
      const names = y.payees.rows.flatMap((r) => [r.name, ...r.originalNames]);
      expect(names).not.toContain("BOOKER T WASHINGTON");
      for (const n of names) expect(classifyName(n).kind, n).not.toBe("person");
    }
  });

  it("names departments with one spelling each", () => {
    expect(agencyName("Planning & Development")).toBe("Planning and Development");
    expect(agencyName("Public Defenders Office")).toBe("Public Defender");
    expect(agencyName("")).toBe("Department not recorded");
    expect(agencyName("Water  Services")).toBe("Water Services");
    for (const y of phx.years) {
      const names = y.byAgency.map((a) => a.name);
      expect(names).not.toContain("Planning & Development");
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("never publishes a commitment item that reads as a person's name, except reviewed ones", () => {
    for (const y of phx.years) {
      if (!Array.isArray(y.byCategory)) continue;
      for (const c of y.byCategory)
        for (const s of c.stateCategories)
          if (classifyName(s.name).kind === "person")
            expect(PHX_ITEM_NAMES_REVIEWED.has(s.name), s.name).toBe(true);
    }
  });
});

describe("Phoenix file reader", () => {
  it("reads the dates and amounts the files use", () => {
    expect(paymentDate("2014-01-02T00:00:00")).toBe("2014-01-02");
    expect(paymentDate("1/9/2019")).toBe("2019-01-09");
    expect(paymentDate("12/31/2025")).toBe("2025-12-31");
    expect(() => paymentDate("")).toThrow();
    expect(amountCents("1,395.66")).toBe(139_566);
    expect(amountCents("$138.11")).toBe(13_811);
    expect(amountCents("-$7.17")).toBe(-717);
    expect(amountCents(" (1,040.26) ")).toBe(-104_026);
    expect(amountCents("26")).toBe(2_600);
    expect(() => amountCents("12.3.4")).toThrow();
    expect(fiscalYearOf("2024-06-30")).toBe(2024);
    expect(fiscalYearOf("2024-07-01")).toBe(2025);
  });

  it("skips blank rows, keeps a total row apart and reads the 8-column header", async () => {
    const dir = testDir("phoenix");
    const csv = join(dir, "a.csv");
    writeFileSync(
      csv,
      [
        "Check/Payment Date,Vendor ID Number,Document Nbr,Fund Center,Dept. Descrptn,Vendor Name,Commitmt Item Name,Invoice Net Amt",
        '2017-01-03T00:00:00,1001,2001,X,Water Services,"ACME, INC",Chemicals,"$1,000.50"',
        "2017-01-04T00:00:00,1002,2002,X,Fire,BETA CO,Inventories,-$0.50",
        ",,,,,,,",
        ',,,,,,,"1,000.00"',
      ].join("\r\n"),
    );
    const r: PhxFileRead = { lines: 0, cents: 0, totalRow: null, blankRows: 0 };
    const lines = [];
    for await (const l of phxLines(csv, r)) lines.push(l);
    expect(lines.map((l) => [l.date, l.dept, l.vendor, l.item, l.cents])).toEqual([
      ["2017-01-03", "Water Services", "ACME, INC", "Chemicals", 100_050],
      ["2017-01-04", "Fire", "BETA CO", "Inventories", -50],
    ]);
    expect(r).toEqual({ lines: 2, cents: 100_000, totalRow: 100_000, blankRows: 1 });
    const bad = join(dir, "b.csv");
    writeFileSync(bad, "When,Who,What\n1/1/2020,X,1\n");
    await expect(async () => {
      for await (const _line of phxLines(bad, r)) {
        // read to the header check
      }
    }).rejects.toThrow(/unexpected header/);
  });

  it("downloads from the portal's resource links", () => {
    expect(PHX_RESOURCES["city-checkbook"]).toHaveLength(107);
    expect(PHX_RESOURCES["city-checkbook26"]).toHaveLength(10);
    expect(resourceUrl("city-checkbook26", "41381a18-897b-4a9c-8161-3983bc45f8ba")).toBe(
      "https://www.phoenixopendata.com/dataset/city-checkbook26/resource/41381a18-897b-4a9c-8161-3983bc45f8ba/download",
    );
  });
});

describe("Phoenix categories", () => {
  checkRules(PHX_CATEGORY_RULES);
  const cases: [string, string, string, string, string][] = [
    // [commitment item, department, payee (pattern input only), payee type, expected category]
    [
      "Amt Prv-Lng-Trm Oblg",
      "Debt - CIC Lease Purchase",
      "US BANK TRUST NATIONAL ASSOCIATION",
      "organization",
      "debt_payments",
    ],
    [
      "GO Bond Principal",
      "Debt - General Obligation Bonds",
      "US BANK TRUST NATIONAL ASSOCIATION",
      "organization",
      "debt_payments",
    ],
    [
      "Cash-Fiscal Agents",
      "Housing",
      "ARIZONA QUADEL CONSULTING LLC",
      "organization",
      "aid_to_individuals",
    ],
    [
      "Cash-Fiscal Agents",
      "Debt - CIC Lease Purchase",
      "BANK OF NEW YORK MELLON TRUST COMPA",
      "organization",
      "debt_payments",
    ],
    [
      "Grants and Subsidies",
      "Public Transit",
      "VALLEY METRO RAIL INC",
      "organization",
      "aid_to_local_governments",
    ],
    [
      "Grants and Subsidies",
      "Public Transit",
      "REGIONAL PUBLIC TRANSPORTATION",
      "government",
      "aid_to_local_governments",
    ],
    [
      "Grants and Subsidies",
      "Phoenix Convention Center",
      "GREATER PHOENIX CONVENTION &",
      "organization",
      "grants_to_organizations",
    ],
    [
      "CDBG Agency Pmts",
      "Neighborhood Services",
      "DUET PARTNERS IN HEALTH & AGING INC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "Variable Oper Rev.",
      "Public Transit",
      "TEMPE CITY OF",
      "unknown",
      "aid_to_local_governments",
    ],
    [
      "Contract Trans Svcs",
      "Public Transit",
      "TRANSDEV SERVICE INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "Spec Contractual Svc",
      "Human Services",
      "WASHINGTON ELEMENTARY SCHOOL DIST.",
      "government",
      "aid_to_schools",
    ],
    [
      "Spec Contractual Svc",
      "Human Services",
      "COMMUNITY BRIDGES INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "Cons/Other Prof Svcs",
      "Public Transit",
      "ACME ENGINEERING INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "CM@R Construction",
      "Aviation",
      "HENSEL PHELPS CONSTRUCTION CO",
      "organization",
      "construction",
    ],
    [
      "JOC Construction",
      "Street Transportation",
      "ACHEN-GARDNER CONSTRUCTION LLC",
      "organization",
      "construction",
    ],
    ["Motor Vehicles", "Public Transit", "NEW FLYER OF AMERICA", "unknown", "construction"],
    ["Buildings", "Finance", "FIRST AMERICAN TITLE INSURANCE COMP", "organization", "construction"],
    [
      "Raw Water Purchases",
      "Water Services",
      "CENTRAL ARIZONA PROJECT",
      "government",
      "agency_operations",
    ],
    ["Electricity", "Aviation", "ARIZONA PUBLIC SERVICE CO", "organization", "agency_operations"],
    [
      "Inventories-Offline",
      "Public Works",
      "SOUTHERN COUNTIES OIL CO",
      "organization",
      "agency_operations",
    ],
    [
      "Com/Compnent<Cap Lmt",
      "Information Technology Services",
      "CDW GOVERNMENT INC",
      "organization",
      "agency_operations",
    ],
    ["Gen Liab Self Ins-BI", "Trust", "ACME LAW PLLC", "organization", "insurance_and_claims"],
    ["Liability Ins", "Trust", "MARSH USA INC", "organization", "insurance_and_claims"],
    [
      "Medical and Dental",
      "Finance",
      "HOME DEPOT CREDIT SERVICE",
      "organization",
      "insurance_and_claims",
    ],
    ["SCNP Payments", "Trust", "AHCCCS", "government", "medical_care"],
    [
      "Emerg Assist-Non1099",
      "Human Services",
      "ACME APARTMENTS LLC",
      "organization",
      "aid_to_individuals",
    ],
    ["Trust Liab and Dep", "Municipal Court", "ARIZONA STATE TREASURER", "government", "other"],
    ["Warrants Payable", "", "JP MORGAN CHASE BANK", "organization", "other"],
    ["Legal Settlmnts/Clms", "Public Transit", "ACME LAW PLLC", "organization", "other"],
    ["Train/Dev-Cons/Instr", "Human Services", "REID, JAMES", "person", "contractors_and_it"],
    ["Subscript/Membership", "Aviation", "ACME ASSOCIATION", "organization", "agency_operations"],
  ];
  it.each(cases)("%s (%s, %s, %s) → %s", (name, agency, payee, payeeType, expected) => {
    expect(
      mapCategory(PHX_CATEGORY_RULES, { code: name, name, agency, program: payee, payeeType })
        .category,
    ).toBe(expected);
  });
});

describe("Phoenix raw files", () => {
  const raw = join(ROOT, PHX.rawDir);
  const manifest = () =>
    readJson(join(ROOT, "data", "raw-manifests", "checkbooks", "0455000.json"), manifestSchema);

  /** This test's own reader: the first field (a date) and the last (the amount), by shape. */
  async function recount(path: string, byYear: Map<number, { lines: number; cents: bigint }>) {
    let header = true;
    const rl = createInterface({ input: createReadStream(path, { encoding: "utf8" }) });
    for await (const line of rl) {
      if (header) {
        header = false;
        continue;
      }
      const date = /^(\d{4})-(\d{2})-\d{2}|^(\d{1,2})\/\d{1,2}\/(\d{4}),/.exec(line);
      if (!date) {
        // Blank rows and total rows only (checked without expect, which is slow per line).
        if (!/^,+("? *[\d,.]+ *"?)?$/.test(line)) throw new Error(`${path}: ${line}`);
        continue;
      }
      const year = Number(date[1] ?? date[4]);
      const month = Number(date[2] ?? date[3]);
      const fy = year + (month >= 7 ? 1 : 0);
      // The last field: quoted when it holds a comma.
      const last = line.endsWith('"')
        ? line.slice(line.lastIndexOf('"', line.length - 2) + 1, -1)
        : line.slice(line.lastIndexOf(",") + 1);
      const amount = /^\s*(\(|-)?\$?([\d,]+)(?:\.(\d{1,2}))?\)?\s*$/.exec(last);
      if (!amount) throw new Error(`${path}: amount in ${line}`);
      const c =
        BigInt(capture(amount, 2).replace(/,/g, "")) * 100n +
        BigInt((amount[3] ?? "").padEnd(2, "0"));
      const y = byYear.get(fy) ?? { lines: 0, cents: 0n };
      y.lines += 1;
      y.cents += amount[1] ? -c : c;
      byYear.set(fy, y);
    }
  }

  it.runIf(hasRaw(raw))(
    "matches every year's total and line count recomputed from the cached CSVs",
    async () => {
      const byYear = new Map<number, { lines: number; cents: bigint }>();
      for (const e of manifest().entries.filter((e) => e.path.endsWith(".csv")))
        await recount(join(ROOT, e.path), byYear);
      for (const y of phx.years) {
        const r = entryOf(byYear, y.fiscalYear);
        expect(r.lines, `${y.fiscalYear} lines`).toBe(y.paymentCount);
        const cents = r.cents;
        expect(Number((cents + (cents < 0n ? -50n : 50n)) / 100n), `${y.fiscalYear}`).toBe(y.total);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw))(
    "has cached files that match the manifest",
    async () => {
      const entries = manifest().entries;
      expect(entries).toHaveLength(107 + 10 + 1);
      for (const e of entries) {
        expect(e.path.startsWith(`${PHX.rawDir}/`)).toBe(true);
        expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
      }
    },
    60_000,
  );

  it.runIf(hasRaw(raw) && hasCommand("pdftotext"))(
    "reads each audited total from the cached ACFR's ten-year table",
    () => {
      const pdf = join(raw, "acfr", PHX_ACFR.file);
      const page = (p: number) =>
        execFileSync("pdftotext", ["-layout", "-f", `${p}`, "-l", `${p}`, pdf, "-"], {
          encoding: "utf8",
        });
      const text = page(278) + page(279);
      expect(text).toContain("Changes in Fund Balances of Governmental Funds");
      for (const [fy, t] of Object.entries(PHX_ACFR.totalExpendituresThousands))
        expect(text, fy).toContain(t.toLocaleString("en-US"));
    },
  );
});
