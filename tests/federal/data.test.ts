import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FEDERAL_FUNCTIONS, type Amount, type PlaceFile } from "../../schema/types.ts";
import {
  validateFederalFunctions,
  validateFederalSummary,
  validateFederalYtd,
} from "../../schema/federal.ts";
import { validatePlaceFile } from "../../schema/validate.ts";
import { OUTLAY_LINES, RECEIPT_LINES } from "../../pipeline/federal/mapping.ts";
import type { FunctionsFile, SummaryFile, YtdFile } from "../../pipeline/federal/types.ts";

const FEDERAL = join(import.meta.dirname, "..", "..", "data", "federal");
const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

const placeFile = validatePlaceFile(
  read<unknown>(join(import.meta.dirname, "..", "..", "data", "places", "us.json")),
);
const functionFiles = readdirSync(FEDERAL)
  .filter((name) => /^functions-\d{4}\.json$/.test(name))
  .sort()
  .map((name) => read<FunctionsFile>(join(FEDERAL, name)));
const summary = read<SummaryFile>(join(FEDERAL, "summary.json"));
const ytd = read<YtdFile>(join(FEDERAL, "ytd.json"));

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
const dollars = (amounts: Amount[]): number[] =>
  amounts.flatMap((amount) => (amount.kind === "value" ? [amount.amount] : []));

describe("federal place file", () => {
  it("is the federal place with Treasury MTS records for every year", () => {
    expect(placeFile.place).toMatchObject({ id: "us", kind: "federal", slug: "federal" });
    expect(placeFile.records.map((record) => record.fiscalYear)).toEqual(
      functionFiles.map((file) => file.fiscalYear),
    );
    for (const record of placeFile.records) {
      expect(record.scope).toBe("federal");
      expect(record.basis).toBe("treasury_mts");
      expect(record.notes.join(" ")).toContain("net outlays");
    }
  });

  it("has revenue sources and spending functions that add up to the totals", () => {
    for (const record of placeFile.records as PlaceFile["records"]) {
      const revenueTotal = record.revenue.total;
      const spendingTotal = record.spending.total;
      expect(revenueTotal.kind).toBe("value");
      expect(spendingTotal.kind).toBe("value");
      expect(sum(dollars(Object.values(record.revenue.bySource)))).toBe(
        revenueTotal.kind === "value" ? revenueTotal.amount : NaN,
      );
      expect(sum(dollars(Object.values(record.spending.byFunction)))).toBe(
        spendingTotal.kind === "value" ? spendingTotal.amount : NaN,
      );
    }
  });

  it("never reports a function it cannot see as zero", () => {
    for (const record of placeFile.records) {
      expect(record.spending.byFunction.k12_education.kind).toBe("not_reported");
      expect(record.revenue.bySource.property_tax.kind).toBe("not_applicable");
    }
  });
});

describe("net outlays reconcile to Treasury's reported total", () => {
  it("uses the population series the states use, so 2015-2019 equal the sum of the states and DC (review M1)", () => {
    const states = readdirSync(join(FEDERAL, "..", "places"))
      .filter((name) => /^\d{2}\.json$/.test(name))
      .map((name) => validatePlaceFile(read<unknown>(join(FEDERAL, "..", "places", name))));
    expect(states).toHaveLength(51);
    for (const year of [2015, 2016, 2017, 2018, 2019]) {
      const total = sum(states.map((s) => s.place.population[String(year)] ?? NaN));
      expect(placeFile.place.population[String(year)], String(year)).toBe(total);
    }
    // sc-est2020int-alldata6.csv, 50 states and DC, July 1, 2019.
    expect(placeFile.place.population["2019"]).toBe(330_226_227);
  });

  it("covers fiscal years 2015 onward", () => {
    expect(functionFiles[0]?.fiscalYear).toBe(2015);
    expect(functionFiles.length).toBeGreaterThanOrEqual(11);
  });

  it.each(functionFiles.map((file) => [file.fiscalYear, file] as const))(
    "FY%i: the sum of functions equals total outlays",
    (_year, file) => {
      expect(file.outlaysBasis).toBe("net");
      expect(file.outlays).toHaveLength(OUTLAY_LINES.length);
      expect(sum(file.outlays.map((line) => line.cents))).toBe(file.totalOutlays.cents);
      expect(sum(file.outlays.map((line) => line.amount))).toBe(file.totalOutlays.amount);
    },
  );

  it.each(functionFiles.map((file) => [file.fiscalYear, file] as const))(
    "FY%i: the sum of receipt lines equals total receipts",
    (_year, file) => {
      expect(file.receipts).toHaveLength(RECEIPT_LINES.length);
      expect(sum(file.receipts.map((line) => line.cents))).toBe(file.totalReceipts.cents);
      expect(sum(file.receipts.map((line) => line.amount))).toBe(file.totalReceipts.amount);
    },
  );

  it("matches the place file totals and the summary balance", () => {
    for (const file of functionFiles) {
      const record = placeFile.records.find(
        (candidate) => candidate.fiscalYear === file.fiscalYear,
      );
      expect(record?.spending.total).toEqual({ kind: "value", amount: file.totalOutlays.amount });
      expect(record?.revenue.total).toEqual({ kind: "value", amount: file.totalReceipts.amount });
      const year = summary.years.find((candidate) => candidate.fiscalYear === file.fiscalYear);
      expect(year?.balance).toBe(file.totalReceipts.amount - file.totalOutlays.amount);
    }
  });

  it("uses the same mapping in the place file and the faithful file", () => {
    for (const file of functionFiles) {
      const record = placeFile.records.find(
        (candidate) => candidate.fiscalYear === file.fiscalYear,
      );
      const mappedTotal = (target: string): number =>
        sum(file.outlays.filter((line) => line.mappedTo === target).map((line) => line.amount));
      expect(record?.spending.byFunction.other).toEqual({
        kind: "value",
        amount: mappedTotal("other"),
      });
      expect(record?.spending.byFunction.interest_on_debt).toEqual({
        kind: "value",
        amount: mappedTotal("interest_on_debt"),
      });
    }
  });
});

describe("summary", () => {
  it("has debt held by the public and population for each year, and a missing estimate is null", () => {
    for (const year of summary.years) {
      expect(year.debtHeldByPublic.amount).toBeGreaterThan(1e12);
      expect(year.debtHeldByPublic.asOf).toBe(`${year.fiscalYear}-09-30`);
      const stored = placeFile.place.population[String(year.fiscalYear)];
      expect(stored ?? null).toBe(year.population);
    }
  });
});

describe("year to date", () => {
  it("has the current year and the same months of the two prior years", () => {
    expect(ytd.years.map((year) => year.fiscalYear)).toEqual([
      ytd.currentFiscalYear,
      ytd.currentFiscalYear - 1,
      ytd.currentFiscalYear - 2,
    ]);
    const monthLists = ytd.years.map((year) => year.months.map((month) => month.month));
    expect(monthLists[1]).toEqual(monthLists[0]);
    expect(monthLists[2]).toEqual(monthLists[0]);
    expect(ytd.monthsReported).toBe(monthLists[0]?.length);
    expect(ytd.dataThroughLabel).toMatch(/^[A-Z][a-z]+ \d{4}$/);
  });

  it("adds up: months to totals, and categories to totals", () => {
    for (const year of ytd.years) {
      expect(sum(year.months.map((month) => month.receipts))).toBe(year.total.receipts);
      expect(sum(year.months.map((month) => month.outlays))).toBe(year.total.outlays);
      expect(year.total.balance).toBe(year.total.receipts - year.total.outlays);
      expect(sum(year.receiptsBySource.map((line) => line.amount))).toBe(year.total.receipts);
      expect(sum(year.outlaysByFunction.map((line) => line.amount))).toBe(year.total.outlays);
    }
  });
});

describe("federal breakdown and file schemas", () => {
  it("marks every federal record as debt held by the public", () => {
    for (const record of placeFile.records) expect(record.debtKind).toBe("held_by_public");
  });

  it("has every Treasury function in byFederalFunction, summing exactly to spending.total", () => {
    for (const record of placeFile.records) {
      const byFederal = record.spending.byFederalFunction;
      expect(byFederal).toBeDefined();
      expect(Object.keys(byFederal ?? {}).sort()).toEqual([...FEDERAL_FUNCTIONS].sort());
      const total = record.spending.total;
      expect(total.kind).toBe("value");
      expect(sum(dollars(Object.values(byFederal ?? {})))).toBe(
        total.kind === "value" ? total.amount : NaN,
      );
      expect(dollars(Object.values(byFederal ?? {}))).toHaveLength(FEDERAL_FUNCTIONS.length);
    }
  });

  it("maps every Treasury outlay line to a distinct federal function", () => {
    expect(OUTLAY_LINES.map((line) => line.federalFunction).sort()).toEqual(
      [...FEDERAL_FUNCTIONS].sort(),
    );
  });

  it("passes the strict file validators", () => {
    expect(() => validateFederalSummary(summary)).not.toThrow();
    expect(() => validateFederalYtd(ytd)).not.toThrow();
    for (const file of functionFiles) expect(() => validateFederalFunctions(file)).not.toThrow();
    expect(() => validateFederalSummary({ ...summary, extra: 1 })).toThrow(/invalid/);
  });
});
