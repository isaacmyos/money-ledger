// The fiscal-year rule (pipeline/cities/units.ts, fiscalYearEnding), checked against the cities'
// own audited statements (review finding I3). Each case is a Census item from the Individual Unit
// File and the same line in the city's single-audit report on the Federal Audit Clearinghouse
// (https://app.fac.gov/dissemination/report/pdf/<report>), for the fiscal year it matches and for
// the other candidate year. Evidence and method: docs/cities-method.md, "Fiscal year: verified".
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../../pipeline/lib/hash.ts";
import { readManifest } from "../../pipeline/lib/manifest.ts";
import { findEntry, readZip } from "../../pipeline/lib/zip.ts";
import { cityList } from "../../pipeline/cities/list.ts";
import { fiscalYearEnding } from "../../shared/census-years.ts";
import { hasRaw } from "../support/raw.ts";
import { entryOf } from "../../shared/must.ts";

interface Case {
  city: string;
  censusId: string;
  /** The month Census's directory gives for the end of the city's fiscal year. */
  endMonth: number;
  surveyYear: number;
  item: string;
  /** Census amount, $ thousands. */
  census: number;
  /** The audited figure Census matches ($ thousands), and the fiscal year (by its end) it is for. */
  matched: { fiscalYear: number; amount: number };
  /** The other candidate year's audited figure, where the report gives it. */
  other: { fiscalYear: number; amount: number } | null;
  /** FAC report ID, PDF page and line. */
  source: string;
}

const CASES: Case[] = [
  {
    city: "Kansas City",
    censusId: "292095186236",
    endMonth: 4,
    surveyYear: 2024,
    item: "T40",
    census: 329_835,
    matched: { fiscalYear: 2024, amount: 329_835 },
    other: { fiscalYear: 2023, amount: 316_438 },
    source: "2024-04-GSAFAC-0000344608 p.403, Table 2 (changes in net position), earnings taxes",
  },
  {
    city: "Kansas City",
    censusId: "292095186236",
    endMonth: 4,
    surveyYear: 2024,
    item: "T41",
    census: 94_344,
    matched: { fiscalYear: 2024, amount: 94_344 },
    other: { fiscalYear: 2023, amount: 72_809 },
    source: "2024-04-GSAFAC-0000344608 p.403, Table 2, profits taxes",
  },
  {
    city: "El Paso",
    censusId: "482141176118",
    endMonth: 8,
    surveyYear: 2024,
    item: "T01",
    census: 380_568,
    matched: { fiscalYear: 2023, amount: 381_907 },
    other: { fiscalYear: 2024, amount: 397_607 },
    source: "2024-08-GSAFAC-0000356237 p.199, changes in net position, ad valorem taxes",
  },
  {
    city: "El Paso",
    censusId: "482141176118",
    endMonth: 8,
    surveyYear: 2023,
    item: "T01",
    census: 356_196,
    matched: { fiscalYear: 2022, amount: 355_709 },
    other: { fiscalYear: 2023, amount: 381_907 },
    source: "2024-08-GSAFAC-0000356237 p.199, changes in net position, ad valorem taxes",
  },
  {
    city: "Dallas",
    censusId: "482113187649",
    endMonth: 9,
    surveyYear: 2024,
    item: "T09",
    census: 425_543,
    matched: { fiscalYear: 2023, amount: 425_543 },
    other: { fiscalYear: 2024, amount: 439_666 },
    source: "2024-09-GSAFAC-0000372938 p.54, MD&A changes in net position, sales tax",
  },
  {
    city: "Dallas",
    censusId: "482113187649",
    endMonth: 9,
    surveyYear: 2024,
    item: "64V",
    census: 56_600,
    matched: { fiscalYear: 2023, amount: 56_600 },
    other: { fiscalYear: 2024, amount: 210_900 },
    source:
      "2024-09-GSAFAC-0000372938 p.136, commercial paper notes, balance October 1, 2023 and September 30, 2024",
  },
  {
    city: "Fort Worth",
    censusId: "482439176375",
    endMonth: 9,
    surveyYear: 2024,
    item: "E50",
    census: 154_446,
    matched: { fiscalYear: 2023, amount: 154_446 },
    other: { fiscalYear: 2024, amount: 190_274 },
    source: "2024-09-GSAFAC-0000354054 p.36, MD&A changes in net position, housing",
  },
  {
    city: "Fort Worth",
    censusId: "482439176375",
    endMonth: 9,
    surveyYear: 2023,
    item: "T01",
    census: 622_071,
    matched: { fiscalYear: 2022, amount: 622_071 },
    other: { fiscalYear: 2023, amount: 691_775 },
    source: "2024-09-GSAFAC-0000354054 p.234, ten-year general property taxes",
  },
  {
    city: "San Antonio",
    censusId: "482029175988",
    endMonth: 9,
    surveyYear: 2024,
    item: "T09",
    census: 514_908,
    matched: { fiscalYear: 2023, amount: 514_843 },
    other: { fiscalYear: 2024, amount: 527_129 },
    source: "2024-09-GSAFAC-0000364966 p.446, changes in net position, general sales and use",
  },
  {
    city: "San Antonio",
    censusId: "482029175988",
    endMonth: 9,
    surveyYear: 2023,
    item: "T09",
    census: 501_320,
    matched: { fiscalYear: 2022, amount: 501_259 },
    other: { fiscalYear: 2023, amount: 514_843 },
    source: "2024-09-GSAFAC-0000364966 p.446, changes in net position, general sales and use",
  },
  {
    city: "Jacksonville",
    censusId: "122031101942",
    endMonth: 9,
    surveyYear: 2024,
    item: "T01",
    census: 950_745,
    matched: { fiscalYear: 2023, amount: 950_745 },
    other: { fiscalYear: 2024, amount: 1_067_703 },
    source: "2024-09-GSAFAC-0000371749 p.20, MD&A changes in net position, property taxes",
  },
  {
    city: "Jacksonville",
    censusId: "122031101942",
    endMonth: 9,
    surveyYear: 2024,
    item: "T09",
    census: 345_217,
    matched: { fiscalYear: 2023, amount: 345_217 },
    other: { fiscalYear: 2024, amount: 347_620 },
    source: "2024-09-GSAFAC-0000371749 p.20, sales and tourist taxes (total primary government)",
  },
  {
    city: "Jacksonville",
    censusId: "122031101942",
    endMonth: 9,
    surveyYear: 2024,
    item: "T15",
    census: 129_923,
    matched: { fiscalYear: 2023, amount: 129_923 },
    other: { fiscalYear: 2024, amount: 134_001 },
    source: "2024-09-GSAFAC-0000371749 p.20, utility and communications service taxes",
  },
  {
    city: "Boise",
    censusId: "162001162035",
    endMonth: 9,
    surveyYear: 2024,
    item: "E24",
    census: 58_839,
    matched: { fiscalYear: 2023, amount: 58_839 },
    other: { fiscalYear: 2024, amount: 69_000 },
    source: "2024-09-GSAFAC-0000359100 p.24, MD&A changes in net position, fire",
  },
  {
    city: "Boise",
    censusId: "162001162035",
    endMonth: 9,
    surveyYear: 2024,
    item: "E80",
    census: 78_197,
    matched: { fiscalYear: 2023, amount: 78_197 },
    other: { fiscalYear: 2024, amount: 85_658 },
    source: "2024-09-GSAFAC-0000359100 p.24, MD&A changes in net position, water renewal",
  },
  {
    city: "Huntsville",
    censusId: "012089207520",
    endMonth: 9,
    surveyYear: 2024,
    item: "A80",
    census: 48_254,
    matched: { fiscalYear: 2023, amount: 48_254 },
    other: { fiscalYear: 2024, amount: 48_837 },
    source:
      "2024-09-GSAFAC-0000373984 p.141, program revenues, water pollution control (48,254,242)",
  },
  {
    city: "Huntsville",
    censusId: "012089207520",
    endMonth: 9,
    surveyYear: 2023,
    item: "T09",
    census: 303_110,
    matched: { fiscalYear: 2022, amount: 303_110 },
    other: { fiscalYear: 2023, amount: 325_482 },
    source: "2024-09-GSAFAC-0000373984 p.142, changes in net position, sales & use taxes",
  },
  {
    city: "Jackson",
    censusId: "282049129295",
    endMonth: 9,
    surveyYear: 2023,
    item: "T01",
    census: 79_946,
    matched: { fiscalYear: 2022, amount: 79_946 },
    other: { fiscalYear: 2023, amount: 80_425 },
    source: "2023-09-GSAFAC-0000389969 p.202, ten-year property taxes",
  },
  {
    city: "Jackson",
    censusId: "282049129295",
    endMonth: 9,
    surveyYear: 2024,
    item: "A81",
    census: 12_507,
    matched: { fiscalYear: 2023, amount: 12_507 },
    // The FY2024 single audit was not on the FAC on 2026-12-12.
    other: null,
    source:
      "2023-09-GSAFAC-0000389969 p.38, statement of activities, sanitation charges (12,507,178)",
  },
  {
    // Census imputed Austin's 2024 items (flag I), so survey 2023 is the reported year to test.
    city: "Austin",
    censusId: "482453176394",
    endMonth: 9,
    surveyYear: 2023,
    item: "T01",
    census: 977_478,
    matched: { fiscalYear: 2022, amount: 978_108 },
    other: { fiscalYear: 2023, amount: 993_687 },
    source: "2023-09-GSAFAC-0000038344 p.14, MD&A changes in net position, property tax",
  },
  {
    // Census lists November 30; the City's year is the calendar year (FAC fy_end_date December
    // 31), which the pipeline uses (cities/governments.ts, QA cities-a I2). Same fiscal year.
    city: "New Orleans",
    censusId: "222071166094",
    endMonth: 12,
    surveyYear: 2022,
    item: "T09",
    census: 218_860,
    matched: { fiscalYear: 2021, amount: 218_860 },
    other: { fiscalYear: 2022, amount: 273_021 },
    source: "2024-12-GSAFAC-0000379262 p.193, ten-year changes in net position, sales taxes",
  },
  {
    city: "New Orleans",
    censusId: "222071166094",
    endMonth: 12,
    surveyYear: 2021,
    item: "T09",
    census: 194_329,
    matched: { fiscalYear: 2020, amount: 194_329 },
    other: { fiscalYear: 2021, amount: 218_860 },
    source: "2024-12-GSAFAC-0000379262 p.193, ten-year changes in net position, sales taxes",
  },
  {
    city: "Minneapolis",
    censusId: "272053193551",
    endMonth: 12,
    surveyYear: 2024,
    item: "T15",
    census: 40_478,
    matched: { fiscalYear: 2023, amount: 40_478 },
    other: null,
    source:
      "City ACFR 2023, franchise fees 40,122 governmental + 356 business-type (docs/cities-spotchecks.md)",
  },
  // Earlier survey years, and the 2012-2016 file layout (a 14-character ID).
  {
    city: "Minneapolis",
    censusId: "272053193551",
    endMonth: 12,
    surveyYear: 2020,
    item: "T15",
    census: 32_370,
    matched: { fiscalYear: 2019, amount: 32_370 },
    other: { fiscalYear: 2020, amount: 31_181 },
    source: "2020-12-CENSUS-0000186308 p.160 (ACFR 2020, Schedule 2), franchise taxes",
  },
  {
    city: "Minneapolis",
    censusId: "24202702000000",
    endMonth: 12,
    surveyYear: 2016,
    item: "T15",
    census: 30_118,
    matched: { fiscalYear: 2015, amount: 30_118 },
    other: { fiscalYear: 2016, amount: 29_515 },
    source: "2020-12-CENSUS-0000186308 p.160 (ACFR 2020, Schedule 2), franchise taxes",
  },
];

const REPO = join(import.meta.dirname, "../..");
const list = cityList.parse(JSON.parse(readFileSync(join(REPO, "data/cities.json"), "utf8")));

describe("the fiscal-year rule, against the cities' audited statements", () => {
  it("labels each case with the fiscal year whose audited figure Census matches", () => {
    for (const c of CASES) {
      const label = `${c.city} ${c.surveyYear} ${c.item}`;
      expect(fiscalYearEnding(c.surveyYear, c.endMonth), label).toBe(c.matched.fiscalYear);
      // Within 0.5% of the matched year, and nearer it than the other candidate year.
      expect(Math.abs(c.census - c.matched.amount) / c.matched.amount, label).toBeLessThan(0.005);
      if (c.other) {
        expect(c.other.fiscalYear, label).not.toBe(c.matched.fiscalYear);
        expect(Math.abs(c.census - c.matched.amount), label).toBeLessThan(
          Math.abs(c.census - c.other.amount),
        );
      }
    }
  });

  it("has a verified case for every fiscal-year-end month among the cities except June", () => {
    const months = new Set(
      list.cities.map((c) => Number(c.financeUnit.fiscalYearEnds.slice(5, 7))),
    );
    const verified = new Set(CASES.map((c) => c.endMonth));
    // June is Census's own reference month (fiscal years ending July 1 to June 30).
    for (const m of months) if (m !== 6) expect(verified.has(m), `month ${m}`).toBe(true);
    for (const c of CASES) {
      const city = list.cities.find((x) => x.name === c.city)!;
      // Cases from the newest year use the list's government ID; earlier ones are checked in
      // tests/cities/reconciliation.test.ts, which follows each city's ID through the years.
      if (c.surveyYear === city.financeUnit.surveyYear) {
        expect(city.financeUnit.censusId).toBe(c.censusId);
      }
      expect(Number(city.financeUnit.fiscalYearEnds.slice(5, 7))).toBe(c.endMonth);
      expect(city.financeUnit.fiscalYear).toBe(
        fiscalYearEnding(city.financeUnit.surveyYear, c.endMonth),
      );
    }
  });
});

// When the raw Census files are cached (and match their manifest), the Census side of each case
// is re-read from the Individual Unit File.
const unitFiles = new Map<number, Buffer>();
for (const worker of ["cities", "census"]) {
  const manifest = readManifest(join(REPO, `data/raw-manifests/${worker}.json`), worker);
  for (const e of manifest.entries) {
    const year = /^(\d{4}) Individual Unit File$/.exec(e.label)?.[1];
    if (!year || unitFiles.has(Number(year)) || !hasRaw(join(REPO, e.path))) continue;
    const bytes = readFileSync(join(REPO, e.path));
    if (sha256Hex(bytes) === e.sha256) unitFiles.set(Number(year), bytes);
  }
}
const surveyYears = [...new Set(CASES.map((c) => c.surveyYear))];

describe.runIf(surveyYears.every((y) => unitFiles.has(y)))("the cases' Census side", () => {
  it("equals the raw Individual Unit File", { timeout: 60_000 }, () => {
    for (const year of surveyYears) {
      const text = findEntry(
        readZip(entryOf(unitFiles, year)),
        new RegExp(`${year}FinEstDAT.*\\.txt$`),
      )
        .read()
        .toString("latin1");
      const amounts = new Map<string, number>();
      // The ID is 12 characters from 2017 and 14 before (pipeline/cities/units.ts).
      const w = year <= 2016 ? 14 : 12;
      for (const line of text.split(/\r?\n/)) {
        const key = line.slice(0, w + 3);
        if (CASES.some((c) => c.surveyYear === year && c.censusId + c.item === key)) {
          amounts.set(
            key,
            (amounts.get(key) ?? 0) + Number.parseInt(line.slice(w + 3, w + 15), 10),
          );
        }
      }
      for (const c of CASES.filter((x) => x.surveyYear === year)) {
        expect(amounts.get(c.censusId + c.item), `${c.city} ${year} ${c.item}`).toBe(c.census);
      }
    }
  });
});
