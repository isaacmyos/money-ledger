// Kansas City's checkbook (data/checkbooks/2938000.json): coverage, the check totals read by a
// separate query, the Census band, the swapped amount columns, how a payment's check total is
// spread over its rows, category rules on reviewed cases, and totals recomputed from the cached
// query results with a reader of this test's own. The shared file checks (schema, sources, names,
// redaction log, sums, Census band, unmapped share) are in data.test.ts.
import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { KC_CATEGORY_RULES } from "../../pipeline/checkbooks/mo-kansas-city/categories.ts";
import {
  KC,
  KC_DATASETS,
  datasetFor,
  kcCleanName,
} from "../../pipeline/checkbooks/mo-kansas-city/config.ts";
import { sliceQueries, slicesOf } from "../../pipeline/checkbooks/mo-kansas-city/fetch.ts";
import {
  NO_COST_CENTER,
  agencyName,
  allocate,
  checkTotal,
  payeeKind,
  spread,
} from "../../pipeline/checkbooks/mo-kansas-city/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { hasRaw } from "../support/raw.ts";
import { must } from "../../shared/must.ts";
import { dateInWords } from "../../shared/months.ts";
import { manifestSchema } from "../../pipeline/lib/manifest.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const kc = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "2938000.json")));
const YEARS = Array.from({ length: 10 }, (_, i) => 2017 + i);
const MAY_TO_APRIL = ["05", "06", "07", "08", "09", "10", "11", "12", "01", "02", "03", "04"];

describe("Kansas City", () => {
  it("covers FY2017 to FY2026, May to April, exact to the published cents", () => {
    expect(kc.placeId).toBe("2938000");
    expect(kc.state).toBe("MO");
    expect(kc.fiscalYearStartMonth).toBe(5);
    expect(kc.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(kc.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2016]);
    expect(kc.coverage.latestCompleteYear).toBe(2026);
    for (const y of kc.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (May ${y.fiscalYear - 1} to April ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      expect(y.monthly.kind).toBe("value");
      if (y.monthly.kind !== "value") continue;
      expect(y.monthly.months.map((m) => m.month)).toEqual(
        MAY_TO_APRIL.map((m, i) => `${i < 8 ? y.fiscalYear - 1 : y.fiscalYear}-${m}`),
      );
      for (const n of y.notes) expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    }
    for (const n of [...kc.notes, ...kc.coverage.missingYears.map((m) => m.reason)])
      expect(n).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("equals the check totals read by a separate query every year, and every sum adds up", () => {
    const totals = kc.reconciliation.filter((r) => r.check === "source_total");
    expect(totals.map((r) => r.fiscalYear)).toEqual(YEARS);
    expect(totals.every((r) => r.status === "pass" && r.ours === r.theirs)).toBe(true);
    const sums = kc.reconciliation.filter((r) =>
      ["category_sum", "agency_sum", "payee_sum", "monthly_sum"].includes(r.check),
    );
    expect(sums).toHaveLength(4 * YEARS.length);
    expect(sums.every((r) => r.status === "pass")).toBe(true);
    // Sums of the payments' check totals, December 14, 2026, to the dollar.
    const expected: Record<number, number> = {
      2017: 1_507_510_907,
      2018: 1_633_172_079,
      2019: 1_721_107_299,
      2020: 1_685_176_978,
      2021: 1_718_366_958,
      2022: 1_613_035_054,
      2023: 1_782_697_755,
      2024: 2_058_257_150,
      2025: 2_253_328_533,
      2026: 2_506_812_027,
    };
    for (const y of kc.years) expect(y.total, `FY${y.fiscalYear}`).toBe(expected[y.fiscalYear]);
    expect(
      must(
        kc.years.find((y) => y.fiscalYear === 2025),
        "kc.years.find(…)",
      ).paymentCount,
    ).toBe(30_243);
  });

  it("sits in its documented band against Census, and has no ACFR check (the reports are behind a bot block)", () => {
    const census = kc.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    expect([kc.coverage.censusRatioBand.min, kc.coverage.censusRatioBand.max]).toEqual([0.65, 1.1]);
    for (const r of census) {
      expect(r.status).toBe("explained");
      expect(r.ratio).toBeGreaterThan(0.7);
      expect(r.ratio).toBeLessThan(1.0);
    }
    expect(
      must(
        census.find((r) => r.fiscalYear === 2021),
        "census.find(…)",
      ).note,
    ).toMatch(/airport terminal/);
    expect(kc.reconciliation.some((r) => r.check === "state_ledger_ratio")).toBe(false);
    expect(kc.notes.some((n) => /Annual Comprehensive Financial Report.*Akamai/.test(n))).toBe(
      true,
    );
  });

  it("names cost centers and counts people only as payments to individuals", () => {
    expect(agencyName("")).toBe(NO_COST_CENTER);
    expect(agencyName(" Snow And  Ice Removal ")).toBe("Snow And Ice Removal");
    for (const y of kc.years) {
      expect(y.byAgency.length).toBeGreaterThan(500);
      const log = must(
        kc.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear),
        "kc.redactionLog.years.find(…)",
      );
      expect(
        must(
          log.byReason.find((r) => r.reason === "person_like_name"),
          "log.byReason.find(…)",
        ).payees,
      ).toBeGreaterThan(2_000);
      if (!("rows" in y.payees)) continue;
      expect(y.payees.individuals.amount).toBeGreaterThan(10_000_000);
      for (const r of y.payees.rows)
        for (const n of [r.name, ...r.originalNames])
          expect(classifyName(n).kind, n).not.toBe("person");
    }
    expect(payeeKind("TAX INCREMENT FINANCING COMISS")).toBe("government");
    expect(payeeKind("BURNS & MCDONNELL")).toBe("organization");
    expect(payeeKind("MO DOT")).toBe("government");
    expect(kcCleanName("AT & T  MOBILITY")).toBe("AT&T MOBILITY");
    expect(payeeKind("AT & T")).toBe("organization");
    expect(kcCleanName("PAT & TOM QUIMBY")).toBe("PAT & TOM QUIMBY");
    // invented names
    expect(payeeKind("JANE Q QUIMBY")).toBe("person");
    expect(payeeKind("QUIMBY LAWN CARE LLC")).toBe("organization");
  });
});

describe("Kansas City datasets and queries", () => {
  it("reads the check total from payment_amount to 2019 and from sum_amount from 2020", () => {
    expect(KC_DATASETS.map((d) => d.calendarYear)).toEqual(
      Array.from({ length: 11 }, (_, i) => 2016 + i),
    );
    for (const d of KC_DATASETS) {
      const old = d.calendarYear <= 2019;
      expect(d.checkColumn).toBe(old ? "payment_amount" : "sum_amount");
      expect(d.lineColumn).toBe(old ? "sum_amount" : "payment_amount");
    }
    expect(datasetFor(2025).id).toBe("u8bc-eqh2");
  });

  it("takes May-December from one dataset and January-April from the next", () => {
    const [early, late] = slicesOf(2020);
    expect(must(early, "early").dataset.id).toBe("iq96-2r3h");
    expect(must(late, "late").dataset.id).toBe("ump5-5ufb");
    const q = sliceQueries(must(early, "early"));
    expect(q.ledger.where).toBe(
      "payment_date >= '2019-05-01T00:00:00' AND payment_date < '2020-01-01T00:00:00'",
    );
    expect(q.ledger.select).toContain("payment_amount AS check_total");
    expect(q.ledger.select).toContain("sum(sum_amount) AS line_sum");
    expect(sliceQueries(must(late, "late")).checks.select).toContain("sum_amount AS check_total");
    expect(sliceQueries(must(late, "late")).ledger.where).toBe(
      "payment_date >= '2020-01-01T00:00:00' AND payment_date < '2020-05-01T00:00:00'",
    );
    expect(dateInWords("2025-05-01")).toBe("May 1, 2025");
  });
});

describe("Kansas City check totals", () => {
  it("takes the value smallest in size when a payment's rows carry several", () => {
    // Payment 0231790 (2025): 497 rows at $2,113,527.30, one at 3 times, one at 6 times.
    expect(checkTotal([211_352_730, 634_058_190, 1_268_116_380])).toBe(211_352_730);
    expect(checkTotal([500])).toBe(500);
    expect(checkTotal([-300, 300])).toBe(-300);
    expect(checkTotal([0, 0])).toBe(0);
  });

  it("spreads the difference from the check over the rows, in whole cents that add up", () => {
    expect(spread(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(spread(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(spread(10, [3, 1])).toEqual([8, 2]);
    // Rows that add up to the check are kept.
    expect(
      allocate(1_000, [
        { cents: 600, rows: 1 },
        { cents: 400, rows: 2 },
      ]),
    ).toEqual([600, 400]);
    // A check of $0 adds nothing, whatever its rows say (construction offset by a trustee's cash).
    expect(
      allocate(0, [
        { cents: 4_096_725_814, rows: 1 },
        { cents: -3_933_629_486, rows: 1 },
        { cents: -163_096_328, rows: 1 },
      ]),
    ).toEqual([0, 0, 0]);
    // Rows of $0 (the Tax Increment Financing Commission): spread by their number of rows.
    expect(
      allocate(2_258_631_002, [
        { cents: 0, rows: 3 },
        { cents: 0, rows: 1 },
      ]),
    ).toEqual([1_693_973_252, 564_657_750]);
    // Pension contributions whose rows are small adjustments: spread by the rows' sizes.
    const out = allocate(1_000_000, [
      { cents: -300, rows: 1 },
      { cents: -100, rows: 1 },
    ]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(1_000_000);
    expect(out).toEqual([-300 + 750_300, -100 + 250_100]);
  });
});

describe("Kansas City categories", () => {
  checkRules(KC_CATEGORY_RULES);
  // [account, account name, cost center, payee (pattern input only), payee type, expected]
  const cases: [string, string, string, string, string, string][] = [
    [
      "611060",
      "Construction By Contractor",
      "KCI-Capital Improvements",
      "MCCOWN GORDON CONSTRUCTION LLC",
      "organization",
      "construction",
    ],
    [
      "749970",
      "Principal Retirement (DS)",
      "Debt Service",
      "UMB BANK - TRUST",
      "organization",
      "debt_payments",
    ],
    [
      "741100",
      "Interest Expense On Bonds (DS)",
      "Debt Service",
      "BOKF, NA",
      "organization",
      "debt_payments",
    ],
    [
      "601100",
      "Wages-Reg Full Time Employees",
      "Development Finance",
      "TAX INCREMENT FINANCING COMISS",
      "government",
      "transfers_within_government",
    ],
    [
      "603050",
      "Employee Pension",
      "Snow And Ice Removal",
      "THE EMPLOYEES RETIREMENT SYSTEM OF",
      "organization",
      "pensions",
    ],
    [
      "210000",
      "Warrants Payable",
      "Accounts",
      "THE NORTHERN TRUST COMPANY",
      "organization",
      "pensions",
    ],
    [
      "210000",
      "Warrants Payable",
      "Accounts",
      "DEPARTMENT OF THE TREASURY",
      "government",
      "agency_operations",
    ],
    [
      "213250",
      "Federal Tax Deductions",
      "Accounts",
      "DEPARTMENT OF THE TREASURY",
      "government",
      "agency_operations",
    ],
    [
      "614980",
      "Insurance",
      "Health Care Trust-Claims",
      "BLUE CROSS/BLUE SHIELD OF KC",
      "organization",
      "insurance_and_claims",
    ],
    [
      "610400",
      "Workers Compensation-Medical",
      "Workers Compensation",
      "CORVEL ENTERPRISE COMP INC",
      "organization",
      "insurance_and_claims",
    ],
    [
      "645100",
      "Non-Profit Pass Thru",
      "KCATA -Operations",
      "KANSAS CITY AREA TRANSPORTATION",
      "unknown",
      "aid_to_local_governments",
    ],
    [
      "645100",
      "Non-Profit Pass Thru",
      "Health Levy",
      "TRUMAN MEDICAL CENTER INC",
      "organization",
      "medical_care",
    ],
    [
      "645100",
      "Non-Profit Pass Thru",
      "Convention and Visitors Bureau",
      "CONVENTION AND VISITORS BUREAU OF",
      "organization",
      "grants_to_organizations",
    ],
    [
      "619080",
      "Contracts W/Non-Municipal Agen",
      "Animal Health and Public Safety",
      "KANSAS CITY PET PROJECT",
      "government",
      "grants_to_organizations",
    ],
    [
      "619080",
      "Contracts W/Non-Municipal Agen",
      "Streetcar",
      "KANSAS CITY STREETCAR AUTHORITY",
      "government",
      "aid_to_local_governments",
    ],
    [
      "619080",
      "Contracts W/Non-Municipal Agen",
      "Detention",
      "VERNON COUNTY SHERIFF'S OFFICE",
      "government",
      "aid_to_local_governments",
    ],
    [
      "618050",
      "Contributions",
      "Development Finance",
      "NORTH KANSAS CITY SCHOOL DIST",
      "government",
      "aid_to_schools",
    ],
    [
      "619080",
      "Contracts W/Non-Municipal Agen",
      "Housing",
      "FAXON SCHOOL APARTMENTS LLC",
      "organization",
      "grants_to_organizations",
    ],
    [
      "618560",
      "Health Education & Prev Svcs",
      "Ryan White Title I",
      "SWOPE HEALTH SERVICES",
      "organization",
      "medical_care",
    ],
    [
      "618200",
      "Indemnities And Awards",
      "Risk Management",
      "REAVEY LAW LLC",
      "organization",
      "other",
    ],
    ["466010", "Water Refunds", "Water Billing", "QUIMBY HOMES LLC", "organization", "other"],
    [
      "235000",
      "Dep-Convention Center",
      "Convention Center",
      "LIVE NATION WORLDWIDE INC",
      "organization",
      "other",
    ],
    [
      "120300",
      "Cash With Trustee",
      "Finance Revenues",
      "UMB BANK - TRUST",
      "organization",
      "debt_payments",
    ],
    [
      "634200",
      "Motor Vehicles",
      "KCI - Bus Operations",
      "BYD COACH & BUS LLC",
      "organization",
      "construction",
    ],
    [
      "616200",
      "Computer Software Maintenance",
      "Information Technology",
      "TYLER TECHNOLOGIES INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "619350",
      "Recycling Coll.Contracts",
      "Solid Waste",
      "WASTE MANAGEMENT OF KANSAS INC",
      "organization",
      "contractors_and_it",
    ],
    [
      "615050",
      "Electricity - City",
      "Street Lighting",
      "EVERGY METRO INC",
      "organization",
      "agency_operations",
    ],
    ["625050", "Chemicals", "Water Treatment", "BRENNTAG", "organization", "agency_operations"],
    [
      "644050",
      "Lease Payment (DS)",
      "Debt Service",
      "PNC BANK NA",
      "organization",
      "debt_payments",
    ],
  ];
  it.each(cases)("%s %s (%s) → %s", (code, name, agency, program, payeeType, expected) => {
    expect(
      mapCategory(KC_CATEGORY_RULES, { code, name, agency, program, payeeType }).category,
    ).toBe(expected);
  });

  it("maps every account, and the largest categories are what the accounts say", () => {
    for (const y of kc.years) {
      const cats = y.byCategory;
      if (!Array.isArray(cats)) continue;
      const unmapped = cats
        .flatMap((c) => c.stateCategories)
        .filter((s) => s.rule === "unmapped")
        .reduce((s, c) => s + Math.abs(c.amount), 0);
      expect(unmapped, `FY${y.fiscalYear}`).toBe(0);
      const share = (c: string) =>
        must(
          cats.find((x) => x.category === c),
          "cats.find(…)",
        ).amount / y.total;
      expect(share("construction"), `FY${y.fiscalYear}`).toBeGreaterThan(0.18);
      expect(share("debt_payments"), `FY${y.fiscalYear}`).toBeGreaterThan(0.12);
      expect(share("pensions"), `FY${y.fiscalYear}`).toBeGreaterThan(0.05);
    }
  });
});

/** A Socrata CSV line: every field quoted, quotes doubled inside. */
function fields(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '"') {
      let value = "";
      i++;
      for (;;) {
        const q = line.indexOf('"', i);
        if (q < 0) throw new Error(`unterminated field: ${line}`);
        value += line.slice(i, q);
        if (line[q + 1] === '"') {
          value += '"';
          i = q + 2;
        } else {
          i = q + 1;
          break;
        }
      }
      out.push(value);
    } else {
      const c = line.indexOf(",", i);
      out.push(line.slice(i, c < 0 ? line.length : c));
      i = c < 0 ? line.length : c;
    }
    if (line[i] === ",") {
      i++;
      if (i === line.length) out.push("");
    }
  }
  return out;
}

/** Whole cents of a decimal string, by string arithmetic. */
function cents(text: string): bigint {
  if (text === "") return 0n;
  const negative = text.startsWith("-");
  const [whole, frac = ""] = (negative ? text.slice(1) : text).split(".");
  const value = BigInt(must(whole, "whole")) * 100n + BigInt((frac + "00").slice(0, 2));
  return negative ? -value : value;
}

async function* records(path: string): AsyncGenerator<Record<string, string>> {
  let header: string[] | null = null;
  for await (const line of createInterface({ input: createReadStream(path) })) {
    if (line === "") continue;
    const f = fields(line);
    if (!header) {
      header = f;
      continue;
    }
    yield Object.fromEntries(header.map((h, i) => [h, f[i] ?? ""]));
  }
}

const RAW = join(ROOT, KC.rawDir);

describe.runIf(hasRaw(RAW))("Kansas City raw files", () => {
  it("match the manifest's sha256", async () => {
    const manifest = readJson(
      join(ROOT, "data", "raw-manifests", "checkbooks", "2938000.json"),
      manifestSchema,
    );
    // Per year: ledger, checks and span for two slices, plus a second ledger page for May-December
    // of FY2017-FY2020 (over 50,000 groups); and the 11 dataset spans.
    expect(manifest.entries.length).toBe(6 * YEARS.length + 4 + KC_DATASETS.length);
    for (const e of manifest.entries)
      expect((await hashFile(join(ROOT, e.path))).sha256, e.path).toBe(e.sha256);
  }, 60_000);

  it("add up to each year's total and payment count, read with this test's own reader", async () => {
    for (const fy of YEARS) {
      const dir = join(RAW, `fy${fy}`);
      const files = readdirSync(dir).sort();
      const y = must(
        kc.years.find((x) => x.fiscalYear === fy),
        "kc.years.find(…)",
      );
      // Each payment once, at the smallest (in size) check total its rows carry.
      const smallest = new Map<string, bigint>();
      let checkRows = 0;
      for (const file of files.filter((f) => f.includes("-checks-p")))
        for await (const r of records(join(dir, file))) {
          const key = `${file.split("-checks-")[0]} ${r.payment_no}`;
          const v = cents(must(r.check_total, "r.check_total"));
          const prev = smallest.get(key);
          const abs = (x: bigint) => (x < 0n ? -x : x);
          if (prev === undefined || abs(v) < abs(prev) || (abs(v) === abs(prev) && v < prev))
            smallest.set(key, v);
          checkRows += Number(r.line_count);
        }
      let total = 0n;
      for (const v of smallest.values()) total += v;
      expect(Number((total + 50n) / 100n), `FY${fy} total`).toBe(y.total);
      expect(smallest.size, `FY${fy} payments`).toBe(y.paymentCount);
      // The row counts and row sums of the ledger agree with the one-row span queries.
      let spanRows = 0;
      let spanLines = 0n;
      for (const file of files.filter((f) => f.includes("-span-p")))
        for await (const r of records(join(dir, file))) {
          spanRows += Number(r.line_count);
          spanLines += cents(must(r.line_sum, "r.line_sum"));
        }
      let ledgerRows = 0;
      let ledgerLines = 0n;
      for (const file of files.filter((f) => f.includes("-ledger-p")))
        for await (const r of records(join(dir, file))) {
          ledgerRows += Number(r.line_count);
          ledgerLines += cents(must(r.line_sum, "r.line_sum"));
        }
      expect(checkRows, `FY${fy} check rows`).toBe(spanRows);
      expect(ledgerRows, `FY${fy} ledger rows`).toBe(spanRows);
      expect(ledgerLines, `FY${fy} ledger lines`).toBe(spanLines);
    }
  }, 60_000);
});
