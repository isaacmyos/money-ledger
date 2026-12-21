// Manchester's checkbook (data/checkbooks/3345140.json): coverage and scope, yearly totals summed by
// hand, the FY2025 cross-check against the departments' own lists, the Census comparison, list
// reading, names and category rules on reviewed cases, and totals recomputed from the cached pages
// with a reader of this test's own. The shared file checks (schema, sources, names, redaction log,
// sums, Census band, unmapped share) are in data.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { MAN_CATEGORY_RULES } from "../../pipeline/checkbooks/nh-manchester/categories.ts";
import {
  CHECK_DIR,
  isCityUnit,
  MAN,
  MAN_CHECK_PAGES,
  MAN_PAGES,
  MAN_PRIVACY,
  manAgencyName,
  manCleanName,
  pageRelPath,
} from "../../pipeline/checkbooks/nh-manchester/config.ts";
import {
  amountCents,
  crossCheck,
  parseList,
  payeeKind,
  scopeSentence,
  type ManList,
} from "../../pipeline/checkbooks/nh-manchester/run.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { classifyPayee } from "../../pipeline/checkbooks/lib/privacy.ts";
import { hashFile } from "../../pipeline/lib/fetch/index.ts";
import { hasRaw } from "../support/raw.ts";
import { capture, firstOf, lastOf, must, recordEntry } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const man = validateCheckbookFile(read(join(ROOT, "data", "checkbooks", "3345140.json")));
const YEARS = Array.from({ length: 16 }, (_, i) => 2010 + i);

/**
 * Summed by hand with Python over the cached pages (December 14, 2026): every
 * `<td align="right">$…</td>` cell of the table, as whole cents, rounded half up to the dollar.
 * The dollars are the file's yearly totals.
 */
const BY_HAND: Record<number, { rows: number; cents: number; dollars: number }> = {
  2010: { rows: 772, cents: 10_895_759_564, dollars: 108_957_596 },
  2011: { rows: 700, cents: 11_857_208_640, dollars: 118_572_086 },
  2012: { rows: 656, cents: 13_431_446_643, dollars: 134_314_466 },
  2013: { rows: 613, cents: 11_448_216_044, dollars: 114_482_160 },
  2014: { rows: 617, cents: 11_545_361_145, dollars: 115_453_611 },
  2015: { rows: 623, cents: 11_455_410_873, dollars: 114_554_109 },
  2016: { rows: 684, cents: 13_265_469_258, dollars: 132_654_693 },
  2017: { rows: 723, cents: 11_013_574_333, dollars: 110_135_743 },
  2018: { rows: 730, cents: 11_451_681_453, dollars: 114_516_815 },
  2019: { rows: 753, cents: 11_522_350_166, dollars: 115_223_502 },
  2020: { rows: 816, cents: 13_549_873_352, dollars: 135_498_734 },
  2021: { rows: 787, cents: 12_456_504_599, dollars: 124_565_046 },
  2022: { rows: 879, cents: 15_438_152_205, dollars: 154_381_522 },
  2023: { rows: 940, cents: 17_869_895_653, dollars: 178_698_957 },
  2024: { rows: 931, cents: 16_844_916_294, dollars: 168_449_163 },
  2025: { rows: 880, cents: 18_959_400_181, dollars: 189_594_002 },
};

describe("Manchester", () => {
  it("covers FY2010 to FY2025, July-to-June years, exact to the cent, without months", () => {
    expect(man.placeId).toBe("3345140");
    expect(man.state).toBe("NH");
    expect(man.fiscalYearStartMonth).toBe(7);
    expect(man.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(man.coverage.missingYears).toEqual([]);
    expect(man.coverage.latestCompleteYear).toBe(2025);
    for (const y of man.years) {
      expect(y.complete).toBe(true);
      expect(y.precision).toBe(1);
      expect(y.label).toBe(
        `City fiscal year ${y.fiscalYear} (July ${y.fiscalYear - 1} to June ${y.fiscalYear})`,
      );
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees).toBe(true);
      // Payee-year totals: no dates, so no months and no payment counts.
      expect(y.monthly.kind).toBe("not_reported");
      expect(y.paymentCount).toBeNull();
      expect(y.byAgency.every((a) => a.paymentCount === null)).toBe(true);
    }
  });

  it("says plainly that it lists only $10,000-plus vendor totals, with no dates", () => {
    const { includes, excludes } = man.coverage.scope;
    expect(includes[0]).toMatch(/\$10,000 or more/);
    expect(includes[0]).toMatch(/yearly total/);
    expect(excludes.join(" ")).toMatch(/less than \$10,000/);
    expect(excludes.join(" ")).toMatch(/no months/);
    expect(excludes.join(" ")).toMatch(/School District/);
    expect(excludes.join(" ")).toMatch(/Water Works in FY2024 and FY2025/);
    expect(man.notes.join(" ")).toMatch(/payee-year totals, not a checkbook of payments/);
    for (const y of man.years) expect(y.notes[0]).toContain(scopeSentence(y.fiscalYear));
    // Water Works is in every list through FY2023 and in none after.
    for (const y of man.years) {
      const water = y.byAgency.some((a) => a.originalNames.includes("Waterworks"));
      expect(water, `FY${y.fiscalYear}`).toBe(y.fiscalYear <= 2023);
      expect(y.notes.some((n) => n.includes("no rows for Manchester Water Works"))).toBe(!water);
    }
  });

  it("has no dollar total in the source, and matches totals summed by hand", () => {
    expect(man.coverage.sourceTotal?.kind).toBe("none");
    expect(man.reconciliation.filter((r) => r.check === "source_total")).toHaveLength(0);
    for (const y of man.years) {
      const hand = recordEntry(BY_HAND, y.fiscalYear);
      expect(y.total, `FY${y.fiscalYear}`).toBe(hand.dollars);
      expect(Math.round(hand.cents / 100)).toBe(hand.dollars);
      expect(y.notes[0]).toContain(`holds ${hand.rows.toLocaleString("en-US")} rows`);
    }
    for (const r of man.reconciliation.filter((c) =>
      ["category_sum", "agency_sum", "payee_sum"].includes(c.check),
    ))
      expect(r.status, `${r.check} FY${r.fiscalYear}`).toBe("pass");
  });

  it("checks FY2025 against the departments' own lists, row by row", () => {
    const x = man.reconciliation.filter((r) => r.check === "published_crosscheck");
    expect(x).toHaveLength(1);
    const c = firstOf(x);
    expect(c.fiscalYear).toBe(2025);
    expect(c.status).toBe("pass");
    expect(c.ours).toBe(189_183_168);
    expect(c.theirs).toBe(189_183_168);
    expect(c.note).toContain("24 pages");
    expect(c.note).toContain("867 rows");
    expect(c.note).toContain("Library Department ($410,834)");
    // The pages leave out only the Library: the year's total less its rows.
    expect(lastOf(man.years).total - 410_834).toBe(c.ours);
  });

  it("sits in its documented band against Census city-government spending", () => {
    const census = man.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2012 && y <= 2024));
    expect(census.map((r) => r.ratio)).toEqual([
      0.3121, 0.2584, 0.2649, 0.2885, 0.3097, 0.2909, 0.2859, 0.2799, 0.3364, 0.2848, 0.3263,
      0.3261, 0.2972,
    ]);
    for (const r of census) expect(r.status).toBe("explained");
    expect(man.coverage.censusRatioBand).toMatchObject({ min: 0.15, max: 0.5 });
    expect(man.coverage.censusRatioBand.justification).toMatch(/School District/);
    // The City's ACFRs are under /Portals/, which robots.txt disallows: no ACFR comparison.
    expect(man.reconciliation.filter((r) => r.check === "state_ledger_ratio")).toHaveLength(0);
    expect(man.notes.join(" ")).toMatch(/robots\.txt disallows/);
  });

  it("reads the lists: header, shifted rows, short vendor numbers, amounts", () => {
    const page = (rows: string, extra = "") =>
      `<span class="Head">2099 Combined Departmental Expenditures</span><p>${scopeSentence(2099)}</p>${extra}` +
      `<table class="dnnGrid" id="dnn_ctr1_Default_List_grdData"><tr><th scope="col"><a>Department Name</a></th><th>Description</th><th>Vendor</th><th>Vendor Number</th><th align="right">Amount</th></tr>${rows}</table>`;
    const list = parseList(
      page(
        `<tr><td>Parks, Recreation & Cemeteries</td><td>Electricity</td><td>EVERSOURCE</td><td>000037786</td><td align="right">$1,234.56</td></tr>` +
          `<tr><td>Office of Youth Services</td><td>BANK OF AMERICA</td><td>000039427</td><td>&nbsp;</td><td align="right">$11,607.11</td></tr>` +
          `<tr><td>Aviation</td><td>Worker&#39;s Compensation</td><td>RISK MANAGEMENT</td><td>39427</td><td align="right">$10,000.00</td></tr>`,
      ),
      "test",
    );
    expect(list.title).toBe("2099 Combined Departmental Expenditures");
    expect(list.intro).toBe(scopeSentence(2099));
    expect(list.shifted).toBe(1);
    expect(list.rows).toEqual([
      {
        department: "Parks, Recreation & Cemeteries",
        description: "Electricity",
        vendor: "EVERSOURCE",
        vendorNumber: "000037786",
        cents: 123_456,
      },
      {
        department: "Office of Youth Services",
        description: "Not recorded",
        vendor: "BANK OF AMERICA",
        vendorNumber: "000039427",
        cents: 1_160_711,
      },
      {
        department: "Aviation",
        description: "Worker's Compensation",
        vendor: "RISK MANAGEMENT",
        vendorNumber: "000039427",
        cents: 1_000_000,
      },
    ]);
    expect(amountCents("$26,557,767.94")).toBe(2_655_776_794);
    expect(() => amountCents("($5.00)")).toThrow();
    expect(() => amountCents("10000")).toThrow();
    // A paged table would need a form postback to read: the run stops instead.
    expect(() => parseList(page("", "javascript:__doPostBack('x','Page$2')"), "paged")).toThrow(
      /paged/,
    );
    expect(() =>
      parseList(page("").replace("<th>Vendor</th>", "<th>Payee</th>"), "header"),
    ).toThrow(/header/);
  });

  it("names payees with the card prefix removed, and knows the City's own units", () => {
    expect(manCleanName("P-CARD WB MASON")).toBe("WB MASON");
    expect(manCleanName("BMO CALE AMERICA")).toBe("CALE AMERICA");
    expect(manCleanName("BANK OF AMERICA")).toBe("BANK OF AMERICA");
    expect(manCleanName("  P-CARD   DOUBLE TREE  MANCHESTER ")).toBe("DOUBLE TREE MANCHESTER");
    for (const n of [
      "HIGHWAY DEPARTMENT",
      "WATER WORKS",
      "MANCHESTER TRANSIT AUTHORITY",
      "MANCHESTER SCHOOL DISTRICT",
      "CITY OF MANCHESTER - TRAFFIC DEPT",
      "RISK MANAGEMENT",
    ])
      expect(isCityUnit(n), n).toBe(true);
    for (const n of [
      "TOWN OF LONDONDERRY",
      "MANCHESTER HOSPITALITY LLC",
      "WATER WORKS SUPPLY CORPORATION",
    ])
      expect(isCityUnit(n), n).toBe(false);
    expect(payeeKind("MANCHESTER TRANSIT AUTHORITY")).toBe("city");
    expect(payeeKind("SOUTHERN NH PLANNING COMM")).toBe("government");
    expect(payeeKind("TOWN OF LONDONDERRY")).toBe("government");
    expect(payeeKind("NEIGHBORWORKS GREATER MANCHESTER")).toBe("organization");
    expect(classifyPayee("EVERSOURCE", [], MAN_PRIVACY)).toMatchObject({
      bucket: "candidate",
      verified: true,
      rule: "reviewed_list",
    });
    expect(manAgencyName("Manchester Economic Develop Office")).toBe(
      "Manchester Economic Development Office",
    );
    for (const y of man.years)
      if ("rows" in y.payees)
        for (const r of y.payees.rows) {
          expect(r.name).not.toMatch(/^(P-CARD|BMO) /);
          for (const n of r.originalNames) expect(n).not.toMatch(/^(P-CARD|BMO) /);
        }
  });

  it("maps reviewed rows to the shared categories", () => {
    checkRules(MAN_CATEGORY_RULES);
    // [description, department, vendor, category], checked by hand.
    const cases: [string, string, string, string][] = [
      ["Debt Service", "Debt Service", "THE DEPOSITORY TRUST COMPANY", "debt_payments"],
      [
        "Maturing Debt",
        "Environmental Protection Division",
        "TREASURER STATE OF NH",
        "debt_payments",
      ],
      [
        "Debt Principle - Recreation Enterprise Fund",
        "Parks, Recreation & Cemeteries",
        "THE DEPOSITORY TRUST COMPANY",
        "debt_payments",
      ],
      ["Contract Manpower", "Facilities Division", "ARAMARK CORPORATION", "contractors_and_it"],
      ["Contracts", "Highway Department", "WASTE MANAGEMENT OF NH INC", "contractors_and_it"],
      [
        "Contract Law Enforcement",
        "Aviation",
        "TOWN OF LONDONDERRY - POLICE DEPT",
        "contractors_and_it",
      ],
      ["Electricity", "Aviation", "EVERSOURCE", "agency_operations"],
      ["Large Power Electricity", "Environmental Protection Division", "PSNH", "agency_operations"],
      ["Construction Contracts", "Aviation", "PIKE INDUSTRIES INC", "construction"],
      [
        "Cohas Brook Interceptor",
        "Environmental Protection Division",
        "PARK CONSTRUCTION CORP",
        "construction",
      ],
      [
        "Cemetery Brook Drain Tunnel",
        "Environmental Protection Division",
        "METHUEN CONSTRUCTION - OBAYASHI JV",
        "construction",
      ],
      ["Other Project Costs", "Aviation", "CONTINENTAL PAVING INC", "construction"],
      ["CIP - Equipment", "Highway Department", "HOWARD P. FAIRFIELD, INC.", "construction"],
      [
        "Other Project Costs",
        "Planning & Community Development",
        "NEIGHBORWORKS GREATER MANCHESTER",
        "grants_to_organizations",
      ],
      [
        "Other Project Costs",
        "Information Systems",
        "TYLER TECHNOLOGIES INC",
        "contractors_and_it",
      ],
      ["Homeless Health Care", "Health Department", "CATHOLIC MEDICAL CENTER", "medical_care"],
      [
        "Transit Subsidy",
        "Non-Departmental Expenses",
        "MANCHESTER TRANSIT AUTHORITY",
        "transfers_within_government",
      ],
      [
        "Manhole Repairs",
        "Environmental Protection Division",
        "HIGHWAY DEPARTMENT",
        "transfers_within_government",
      ],
      [
        "Worker's Compensation",
        "Non-Departmental Expenses",
        "CANNON COCHRAN MGMT SVCS INC",
        "insurance_and_claims",
      ],
      ["Rent - Welfare", "Welfare Department", "MANCHESTER HOSPITALITY LLC", "aid_to_individuals"],
      ["Taxes - Property", "Aviation", "TOWN OF LONDONDERRY", "other"],
      [
        "Civic Contributions",
        "Civic Contributions",
        "INTOWN MANCHESTER",
        "grants_to_organizations",
      ],
      [
        "So. NH Planning",
        "Non-City Programs",
        "SOUTHERN NH PLANNING COMM",
        "aid_to_local_governments",
      ],
      ["Special Projects", "Aviation", "SOUTHWEST AIRLINES", "agency_operations"],
      [
        "Design & Engineering",
        "Environmental Protection Division",
        "CAMP DRESSER & MCKEE, INC.",
        "contractors_and_it",
      ],
      ["P-Card Transactions", "Police Department", "P-CARD STAPLES DIRECT", "agency_operations"],
      ["Water Treatment Chemicals", "Waterworks", "HOLLAND CO INC", "agency_operations"],
      [
        "WWTP SSI Compliance",
        "Environmental Protection Division",
        "WOODARD & CURRAN INC",
        "construction",
      ],
    ];
    expect(cases.length).toBeGreaterThanOrEqual(15);
    for (const [description, department, vendor, category] of cases)
      expect(
        mapCategory(MAN_CATEGORY_RULES, {
          code: description,
          name: description,
          agency: department,
          program: vendor,
          payeeType: payeeKind(vendor),
        }).category,
        `${department} / ${description} / ${vendor}`,
      ).toBe(category);
  });

  const RAW = join(ROOT, MAN.rawDir);
  describe.runIf(hasRaw(RAW))("cached pages (data/raw/checkbooks/3345140/)", () => {
    // This test's own reader: the amount cells, nothing else.
    const amounts = (html: string) =>
      [...html.matchAll(/<td align="right">\$([\d,]+)\.(\d\d)<\/td>/g)].map(
        (m) => Number(capture(m, 1).replace(/,/g, "")) * 100 + Number(m[2]),
      );

    it(
      "sum to the totals summed by hand, and match the manifest",
      { timeout: 60_000 },
      async () => {
        const manifest = read(
          join(ROOT, "data", "raw-manifests", "checkbooks", "3345140.json"),
        ) as {
          entries: { path: string; sha256: string }[];
        };
        for (const page of [...MAN_PAGES, ...MAN_CHECK_PAGES]) {
          const path = pageRelPath(page);
          const entry = manifest.entries.find((e) => e.path === path);
          expect(entry, path).toBeDefined();
          expect((await hashFile(join(ROOT, path))).sha256, path).toBe(must(entry, "entry").sha256);
        }
        for (const page of MAN_PAGES) {
          const a = amounts(readFileSync(join(ROOT, pageRelPath(page)), "utf8"));
          const hand = recordEntry(BY_HAND, page.fiscalYear);
          expect(a.length, `FY${page.fiscalYear} rows`).toBe(hand.rows);
          expect(
            a.reduce((s, x) => s + x, 0),
            `FY${page.fiscalYear} cents`,
          ).toBe(hand.cents);
        }
      },
    );

    it("hold every FY2025 department-page row in the combined list", () => {
      const combined = readFileSync(join(ROOT, pageRelPath(lastOf(MAN_PAGES))), "utf8");
      const lists: ManList[] = MAN_CHECK_PAGES.map((p) =>
        parseList(readFileSync(join(ROOT, pageRelPath(p)), "utf8"), p.key),
      );
      const x = crossCheck(parseList(combined, "2025"), lists);
      expect(x.matchedRows).toBe(x.pageRows);
      expect(x.pageCents).toBe(x.combinedCents);
      // Own reader: the pages' amount cells add up to the combined list less the Library's rows.
      const pageCents = MAN_CHECK_PAGES.flatMap((p) =>
        amounts(readFileSync(join(ROOT, pageRelPath(p)), "utf8")),
      ).reduce((s, v) => s + v, 0);
      expect(pageCents).toBe(x.pageCents);
      expect(x.uncovered.map((u) => u.department)).toEqual(["Library Department"]);
      expect(recordEntry(BY_HAND, 2025).cents - pageCents).toBe(firstOf(x.uncovered).cents);
      expect(Math.round(firstOf(x.uncovered).cents / 100)).toBe(410_834);
      expect(CHECK_DIR.startsWith(MAN.rawDir)).toBe(true);
    });
  });
});
