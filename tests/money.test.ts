// The one family of money readers (pipeline/lib/money.ts), with every input form the pipelines'
// sources send: ledger text, SoQL sums, API numbers, Census thousands.
import { describe, expect, it } from "vitest";
import {
  dollarsToCents,
  parseCents,
  parseThousands,
  thousandsToDollars,
  toCents,
} from "../pipeline/lib/money.ts";
import { soqlCents } from "../pipeline/lib/soda.ts";

describe("parseCents: decimal text to whole cents, exactly", () => {
  it.each([
    ["1234.5", 123450],
    ["1234.56", 123456],
    ["-12", -1200],
    ["$1,234.56", 123456],
    [" 1 234.56 ", 123456],
    [".5", 50],
    ["7.", 700],
    ["0.005", 1],
    ["0.004", 0],
    ["-0.005", -1],
    ["5397507982.01", 539750798201],
    ["23088512.289999999", 2308851229],
  ])("%s is %i cents", (text, cents) => expect(parseCents(text)).toBe(cents));

  it.each(["", "-", "$", "abc", "1.2.3", "1e5", "12-"])("refuses %j", (text) =>
    expect(() => parseCents(text)).toThrow(/Not an amount/),
  );

  it("refuses an amount past the safe integers", () =>
    expect(() => parseCents("900719925474099.99")).toThrow(/out of range/));
});

describe("dollarsToCents: an amount the source gives as a number", () => {
  it.each([
    [1.005, 100],
    [12.345, 1235],
    [-3.5, -350],
    [0, 0],
  ])("%d dollars are %i cents", (dollars, cents) => expect(dollarsToCents(dollars)).toBe(cents));
});

describe("toCents: whatever an API answers with", () => {
  it.each([
    [null, 0],
    [undefined, 0],
    ["", 0],
    [12.34, 1234],
    ["1,234.565", 123457],
    ["1.5E7", 1_500_000_000],
    ["-2.5e2", -25_000],
  ])("%j is %i cents", (value, cents) => expect(toCents(value)).toBe(cents));

  it("refuses text that isn't an amount", () => {
    expect(() => toCents("n/a")).toThrow(/Not an amount/);
    expect(() => toCents("1e5x")).toThrow(/Not an amount/);
  });
});

describe("soqlCents: a SoQL sum as the portal writes it", () => {
  it.each([
    ["5397507982.01", 539750798201],
    ["-12.5", -1250],
    ["7", 700],
    [undefined, 0],
  ])("%j is %i cents", (text, cents) => expect(soqlCents(text)).toBe(cents));
});

describe("Census thousands", () => {
  it("parses whole thousands and converts them to dollars", () => {
    expect(parseThousands(" 12,345 ")).toBe(12345);
    expect(parseThousands("12345.0")).toBe(12345);
    expect(parseThousands("12.5")).toBeNull();
    expect(parseThousands(undefined)).toBeNull();
    expect(thousandsToDollars(12345)).toBe(12_345_000);
    expect(() => thousandsToDollars(1.5)).toThrow(/whole thousands/);
  });
});
