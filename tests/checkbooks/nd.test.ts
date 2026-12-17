// North Dakota's checkbook: coverage, category rules on reviewed cases, published totals checked by
// hand, the ACFR figures re-read from the cached PDF, and totals recomputed from the cached Mass
// Download workbooks with this file's own small reader (unzip and regular expressions, not the
// pipeline's xlsx.ts).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateCheckbookFile } from "../../schema/checkbook.ts";
import { checkRules, mapCategory } from "../../pipeline/checkbooks/lib/category-map.ts";
import { ND_CATEGORY_RULES, ndPayeeType } from "../../pipeline/checkbooks/nd/categories.ts";
import {
  isBulkLabel,
  ND_ACFR,
  ND_ACFR_EXPENDITURES,
  ndAgencyName,
  ndDisplayName,
  peopleSoftPersonForm,
  splitCategory,
  workbookPath,
} from "../../pipeline/checkbooks/nd/config.ts";
import { amountCents } from "../../pipeline/checkbooks/nd/fetch.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const nd = validateCheckbookFile(
  JSON.parse(readFileSync(join(ROOT, "data", "checkbooks", "38.json"), "utf8")),
);
const YEARS = Array.from({ length: 13 }, (_, i) => 2014 + i);

describe("North Dakota", () => {
  it("covers FY2014 to FY2026 to the dollar, by month, without payment counts", () => {
    expect(nd.years.map((y) => y.fiscalYear)).toEqual(YEARS);
    expect(nd.coverage.missingYears.map((m) => m.fiscalYear)).toEqual([2010, 2011, 2012, 2013]);
    expect(nd.coverage.latestCompleteYear).toBe(2026);
    for (const y of nd.years) {
      expect(y.precision).toBe(1);
      expect(y.complete).toBe(true);
      expect(y.paymentCount).toBeNull();
      expect(Array.isArray(y.byCategory)).toBe(true);
      expect("rows" in y.payees && y.payees.rows.length).toBe(100);
      expect(y.monthly.kind === "value" && y.monthly.months.map((m) => m.month)).toEqual(
        [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map(
          (m) => `${m >= 7 ? y.fiscalYear - 1 : y.fiscalYear}-${String(m).padStart(2, "0")}`,
        ),
      );
      expect(y.byAgency.length).toBeGreaterThanOrEqual(75);
    }
  });

  it("has no independent total in the source, and matches totals summed by hand", () => {
    // OMB publishes no total beside the workbooks (its Cognos dashboard counts the whole ledger,
    // payroll included), so there is no source_total check. Totals below were summed on
    // 2026-12-12 from the workbooks with a separate script (every row with a Vendor other than
    // "N/A", Amount summed, rounded to the dollar).
    expect(nd.reconciliation.some((r) => r.check === "source_total")).toBe(false);
    const byYear = new Map(nd.years.map((y) => [y.fiscalYear, y.total]));
    expect(byYear.get(2014)).toBe(5_118_328_932);
    expect(byYear.get(2015)).toBe(5_634_164_641);
    expect(byYear.get(2020)).toBe(5_550_974_949);
    expect(byYear.get(2025)).toBe(6_802_575_999);
    expect(byYear.get(2026)).toBe(6_819_334_530);
  });

  it("compares FY2016-FY2025 with the ACFR and FY2014-FY2024 with Census, all explained", () => {
    const acfr = nd.reconciliation.filter((r) => r.check === "state_ledger_ratio");
    expect(acfr.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y >= 2016 && y <= 2025));
    expect(acfr.every((r) => r.status === "explained")).toBe(true);
    const census = nd.reconciliation.filter((r) => r.check === "census_ratio");
    expect(census.map((r) => r.fiscalYear)).toEqual(YEARS.filter((y) => y <= 2024));
    expect(census.every((r) => r.status === "explained")).toBe(true);
    for (const r of nd.reconciliation.filter((c) => c.ratio === null))
      expect(r.status, `${r.check} FY${r.fiscalYear}`).toBe("pass");
  });

  it("withholds OMB's labeled and 'Exempt' payees and shows refund labels as not itemized", () => {
    for (const y of nd.years) {
      if (!("rows" in y.payees)) throw new Error("payees missing");
      expect(y.payees.notItemized.labels).toContain("Corporation Tax Refund");
      expect(y.payees.notItemized.labels).not.toContain("Individual Tax Refund");
      expect(y.payees.individuals.amount).toBeGreaterThan(100_000_000);
      const names = y.payees.rows.flatMap((r) => r.originalNames);
      for (const label of ["Grants To Individuals", "Individual Tax Refund", "Scholarships"])
        expect(names).not.toContain(label);
      const log = nd.redactionLog.years.find((r) => r.fiscalYear === y.fiscalYear)!;
      const reasons = log.byReason.map((r) => r.reason);
      expect(reasons).toContain("state_redacted");
      expect(reasons).toContain("state_flag_individual");
      expect(reasons).toContain("person_like_name");
    }
  });

  it("names every agency once, with OMB's relabelings combined", () => {
    for (const y of nd.years) {
      const names = y.byAgency.map((a) => a.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toContain("State Treasurer");
      expect(names).toContain("Department of Transportation");
      expect(names).toContain("Public Instruction");
    }
    expect(ndAgencyName("Treasurer's Office")).toBe("State Treasurer");
    expect(ndAgencyName("Transportation, Department of")).toBe("Department of Transportation");
    expect(ndAgencyName("Dept. of Corrections & Rehab.")).toBe(
      "Department of Corrections and Rehabilitation",
    );
  });

  const pdf = join(ROOT, ND_ACFR.path);
  let hasPdftotext = true;
  try {
    execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
  } catch {
    hasPdftotext = false;
  }
  it.skipIf(!existsSync(pdf) || !hasPdftotext)(
    "reads the ACFR's ten years of governmental funds expenditures from the cached PDF",
    () => {
      const [first, last] = ND_ACFR.pdfPages.split("-");
      const text = execFileSync("pdftotext", ["-f", first!, "-l", last!, "-layout", pdf, "-"], {
        encoding: "utf8",
      });
      const numbers = (line: string) =>
        [...line.matchAll(/\d{1,3}(?:,\d{3})+/g)].map((m) => Number(m[0].replace(/,/g, "")));
      const [page1, page2] = text.split("\f");
      // FY2016-FY2019: the "Total Expenditures" line of the first page. FY2020-FY2025: the facing
      // page has no row labels, so the same row is the one at the same position among the rows
      // with a figure for every year.
      const rows1 = page1!.split("\n").filter((l) => numbers(l).length === 4);
      const at = rows1.findIndex((l) => l.includes("Total Expenditures"));
      const rows2 = page2!.split("\n").filter((l) => numbers(l).length === 6);
      expect([...numbers(rows1[at]!), ...numbers(rows2[at]!)]).toEqual(
        [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025].map(
          (fy) => ND_ACFR_EXPENDITURES[fy],
        ),
      );
    },
  );

  const raw = join(ROOT, "data", "raw", "checkbooks", "38");
  let hasUnzip = true;
  try {
    execFileSync("unzip", ["-v"], { stdio: "ignore" });
  } catch {
    hasUnzip = false;
  }
  const manifest = existsSync(join(ROOT, "data", "raw-manifests", "checkbooks", "38.json"))
    ? (JSON.parse(
        readFileSync(join(ROOT, "data", "raw-manifests", "checkbooks", "38.json"), "utf8"),
      ) as { entries: { path: string; sha256: string }[] })
    : { entries: [] };
  const hashes = new Map(manifest.entries.map((e) => [e.path, e.sha256]));

  it.skipIf(!existsSync(raw) || !hasUnzip).each(YEARS)(
    "FY%i: the cached workbook matches the manifest, and its rows add up to the year's total",
    async (fy) => {
      const rel = workbookPath(fy);
      const file = join(ROOT, rel);
      const hash = createHash("sha256");
      for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
      expect(hash.digest("hex"), rel).toBe(hashes.get(rel));

      const unzip = (part: string) =>
        execFileSync("unzip", ["-p", file, part], { encoding: "utf8", maxBuffer: 2 ** 30 });
      const listing = execFileSync("unzip", ["-Z1", file], { encoding: "utf8" });
      const sheets = listing.split("\n").filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(n));
      const shared = listing.includes("xl/sharedStrings.xml")
        ? [...unzip("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
            [...m[1]!.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(""),
          )
        : [];
      const cellText = (attrs: string, body: string) => {
        if (attrs.includes('t="inlineStr"'))
          return [...body.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("");
        const v = /<v>([^<]*)<\/v>/.exec(body)?.[1] ?? "";
        return attrs.includes('t="s"') ? (shared[Number(v)] ?? "") : v;
      };
      let cents = 0;
      for (const sheet of sheets) {
        const xml = unzip(sheet);
        let vendorCol = "";
        let amountCol = "";
        for (const row of xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
          const cells = new Map<string, string>();
          for (const c of row[1]!.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g))
            cells.set(c[1]!, cellText(c[2]!, c[3] ?? ""));
          if (cells.get("A")?.trim() === "Biennium") {
            for (const [col, text] of cells) {
              if (text.trim() === "Vendor") vendorCol = col;
              if (text.trim() === "Amount") amountCol = col;
            }
            continue;
          }
          const amount = cells.get(amountCol) ?? "";
          if (amount === "" || cells.get(vendorCol)?.trim() === "N/A") continue;
          cents += Math.round(Number(amount) * 100);
        }
      }
      const year = nd.years.find((y) => y.fiscalYear === fy)!;
      expect(Math.round(cents / 100), `FY${fy}`).toBe(year.total);
    },
    60_000,
  );
});

describe("North Dakota rules", () => {
  checkRules(ND_CATEGORY_RULES);
  const map = (category: string, detail: string, agency: string, vendor: string, city = "") => {
    const { code, name } = splitCategory(category);
    return mapCategory(ND_CATEGORY_RULES, {
      code,
      name: detail,
      agency,
      program: name,
      payeeType: ndPayeeType(vendor, city, vendor === detail),
    }).category;
  };
  const G = "712000 - Grants, Benefits & Claims";
  const T = "713000 - Tax Dist to Government Units";

  it.each([
    [
      G,
      "Grants To School District",
      "Public Instruction",
      "FARGO PUBLIC SCHOOLS",
      "aid_to_schools",
    ],
    [
      "Grants, Benefits & Claims",
      "Grants To Multi Sp Ed Brd",
      "Public Instruction",
      "SOUTH EAST EDUCATION COOPERATIVE",
      "aid_to_schools",
    ],
    [T, "City Sales Tax To Cities", "State Treasurer", "BANK OF ND", "aid_to_local_governments"],
    [T, "Oil & Gas Tax - Tribal", "State Treasurer", "BANK OF ND", "aid_to_local_governments"],
    [T, "Oil & Gas Tax to Schools", "Treasurer's Office", "BANK OF ND", "aid_to_schools"],
    [G, "Grants To Counties", "Human Services", "CASS COUNTY - ND", "aid_to_local_governments"],
    [G, "Grants To Individuals", "Human Services", "Grants To Individuals", "aid_to_individuals"],
    [
      G,
      "Grants To State Colleges",
      "Industrial Commission",
      "NORTH DAKOTA STATE UNIVERSITY",
      "higher_education",
    ],
    [
      G,
      "Grants To Associations",
      "Human Services",
      "CATHOLIC CHARITIES NORTH DAKOTA",
      "grants_to_organizations",
    ],
    [
      G,
      "Misc. Grants",
      "State Water Commission",
      "WESTERN AREA WATER SUPPLY AUTHORITY",
      "grants_to_organizations",
    ],
    [
      G,
      "Misc. Grants",
      "Department of Transportation",
      "CITY OF FARGO",
      "aid_to_local_governments",
    ],
    [G, "Misc. Grants", "Job Service ND", "Misc. Grants", "aid_to_individuals"],
    [
      G,
      "Primary Residence Credit",
      "State Tax Commissioner",
      "BANK OF NORTH DAKOTA",
      "aid_to_local_governments",
    ],
    [
      G,
      "Homestead Tax Credit",
      "State Tax Commissioner",
      "Homestead Tax Credit",
      "aid_to_individuals",
    ],
    [
      "683000 - Other Capital Payments",
      "Contractor Payments - Highways",
      "Department of Transportation",
      "CENTRAL SPECIALTIES INC",
      "construction",
    ],
    [
      "683000 - Other Capital Payments",
      "Bond Principal Pymts",
      "Department of Water Resources",
      "BANK OF NORTH DAKOTA",
      "debt_payments",
    ],
    [
      "682000 - Land and Buildings",
      "Building Construction - New",
      "Human Services",
      "KRAUS-ANDERSON CONSTRUCTION COMPANY",
      "construction",
    ],
    [
      "714000 - Refunds",
      "Individual Tax Refund",
      "State Tax Commissioner",
      "Individual Tax Refund",
      "other",
    ],
    [
      "722000 - Transfers Out",
      "Tsfr To Federal Fund",
      "Human Services",
      "TREASURERS OFFICE,ND",
      "transfers_within_government",
    ],
    [
      "623000 - Professional Fees and Services",
      "Engineering Consultants",
      "Department of Transportation",
      "KLJ ENGINEERING LLC",
      "contractors_and_it",
    ],
    [
      "603000 - IT Contractual Services and Re",
      "IT-Other Contracting",
      "Human Services",
      "DELOITTE CONSULTING LLP",
      "contractors_and_it",
    ],
    [
      "621000 - Operating Fees and Services",
      "Purch Of Serv & Coop Agreement",
      "Dept. of Corrections & Rehab.",
      "CENTRE INC",
      "contractors_and_it",
    ],
    [
      "621000 - Operating Fees and Services",
      "Unclaimed Property Refunds",
      "Department of Trust Lands",
      "Unclaimed Property Refunds",
      "other",
    ],
    [
      "621000 - Operating Fees and Services",
      "Worker's Comp Payment",
      "Workforce Safety & Insurance",
      "SANFORD HEALTH",
      "insurance_and_claims",
    ],
    [
      "625000 - Medical, Dental and Optical",
      "Medicare Part D Prem. Paid",
      "Human Services",
      "CENTERS FOR MEDICARE & MEDICAID SERVICES",
      "medical_care",
    ],
    [
      "625000 - Medical, Dental and Optical",
      "Lab Supplies",
      "North Dakota State University",
      "FISHER SCIENTIFIC CO LLC",
      "agency_operations",
    ],
    [
      "624000 - Subcontracts and Subrecipients",
      "Subrecipients > 25,000",
      "University of North Dakota",
      "NORTH DAKOTA STATE UNIVERSITY",
      "higher_education",
    ],
    [
      "661000 - Waivers/Scholarships/Fellowshi",
      "Scholarships",
      "North Dakota University System",
      "Scholarships",
      "aid_to_individuals",
    ],
    ["521000 - Travel", "In State - Meals", "Adjutant General", "SMITH,JANE", "agency_operations"],
    [
      "561000 - Utilities",
      "Electricity",
      "Department of Corrections and Rehabilitation",
      "XCEL ENERGY SERVICES INC",
      "agency_operations",
    ],
    [
      "571000 - Insurance",
      "Liability Insurance",
      "Office of Management & Budget",
      "INSURANCE RESERVE FUND,NORTH DAKOTA",
      "insurance_and_claims",
    ],
    [
      "701000 - Bond Payments",
      "Bond Interest",
      "Office of Management & Budget",
      "BANK OF NORTH DAKOTA",
      "debt_payments",
    ],
    [
      "430000 - Intergovernmental Grants/Contr",
      "Revenue From Fed Government",
      "Human Services",
      "Revenue From Fed Government",
      "other",
    ],
  ])("maps %s: %s (%s, %s) to %s", (category, detail, agency, vendor, expected) => {
    expect(map(category, detail, agency, vendor)).toBe(expected);
  });

  it.each([
    ["Grants To Individuals", "", true, "withheld"],
    ["SMITH,JANE MARIE", "BISMARCK", false, "person"],
    ["SOMEBODY", "Exempt", false, "person"],
    ["BANK OF ND", "BISMARCK", false, "government"],
    ["BISMARCK,CITY OF", "BISMARCK", false, "government"],
    ["UNIVERSITY OF NORTH DAKOTA", "GRAND FORKS", false, "college"],
    ["WEST FARGO SCHOOL DISTRICT", "WEST FARGO", false, "school"],
    ["CENTRAL SPECIALTIES INC", "ALEXANDRIA", false, "organization"],
  ])("reads %s (%s) as a %s payee", (vendor, city, withheld, kind) => {
    expect(ndPayeeType(vendor, city, withheld)).toBe(kind);
  });

  it("reads OMB's names, labels, categories and amounts", () => {
    expect(peopleSoftPersonForm("Andrade,Memorie")).toBe(true);
    expect(peopleSoftPersonForm("BISMARCK,CITY OF")).toBe(false);
    expect(peopleSoftPersonForm("TREASURERS OFFICE,ND")).toBe(false);
    expect(ndDisplayName("BISMARCK,CITY OF")).toBe("CITY OF BISMARCK");
    expect(ndDisplayName("TREASURERS OFFICE,ND")).toBe("ND TREASURERS OFFICE");
    expect(isBulkLabel("Corporation Tax Refund")).toBe(true);
    expect(isBulkLabel("Corn Assessment Refund")).toBe(true);
    expect(isBulkLabel("Individual Tax Refund")).toBe(false);
    expect(isBulkLabel("Grants To Individuals")).toBe(false);
    expect(isBulkLabel("Legal")).toBe(false);
    expect(splitCategory("712000 - Grants, Benefits & Claims")).toEqual({
      code: "712000",
      name: "Grants, Benefits & Claims",
    });
    expect(splitCategory("Transfers Out")).toEqual({ code: "722000", name: "Transfers Out" });
    expect(amountCents("322.70999999999998")).toBe(32271);
    expect(amountCents("7.0000000000000007E-2")).toBe(7);
    expect(amountCents("-1234.5")).toBe(-123450);
  });
});
