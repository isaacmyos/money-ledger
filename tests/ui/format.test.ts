import { describe, expect, it, vi } from "vitest";
import {
  MINUS,
  NBSP,
  change,
  compare,
  count,
  date,
  dateWords,
  fiscalYear,
  money,
  people,
  percent,
  perPerson,
  roundHalfUp,
  show,
  showPerPerson,
  surfaceText,
  wholeChange,
  yearRange,
} from "../../site/ui/format.ts";

describe("roundHalfUp", () => {
  it("rounds the decimal value people read, not the binary one", () => {
    expect(roundHalfUp(12.85, 1)).toBe(12.9);
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
    expect(roundHalfUp(2.5, 0)).toBe(3);
  });
  it("rounds half away from zero for negatives", () => {
    expect(roundHalfUp(-2.5, 0)).toBe(-3);
    expect(roundHalfUp(-12.85, 1)).toBe(-12.9);
  });
});

describe("money, short", () => {
  it("shows amounts under $1 million in full", () => {
    expect(money(0)).toBe("$0");
    expect(money(1234)).toBe("$1,234");
    expect(money(999_950)).toBe("$999,950");
  });
  it("uses one decimal under 100 of a unit and none above", () => {
    expect(money(12_800_000_000)).toBe("$12.8B");
    expect(money(1_234_567)).toBe("$1.2M");
    expect(money(128_400_000_000)).toBe("$128B");
    expect(money(6_750_000_000_000)).toBe("$6.8T");
  });
  it("drops a trailing .0", () => {
    expect(money(2_000_000_000)).toBe("$2B");
    expect(money(2_040_000_000)).toBe("$2B");
    expect(money(1_000_000)).toBe("$1M");
  });
  it("rounds half up at the unit's decimal", () => {
    expect(money(12_850_000_000)).toBe("$12.9B");
    expect(money(12_849_999_999)).toBe("$12.8B");
    expect(money(99_950_000)).toBe("$100M");
  });
  it("moves a figure that rounds up into the next unit", () => {
    expect(money(999_960_000)).toBe("$1B");
    expect(money(999_499_999)).toBe("$999M");
    expect(money(999_999.6)).toBe("$1M");
    expect(money(999_960_000_000)).toBe("$1T");
  });
  it("keeps trillions past 1,000", () => {
    expect(money(1_234_000_000_000_000)).toBe("$1,234T");
  });
  it("shows cents for small fractional amounts", () => {
    expect(money(4.2)).toBe("$4.20");
    expect(money(0.42)).toBe("$0.42");
    expect(money(9.999)).toBe("$10");
    expect(money(12.6)).toBe("$13");
  });
  it("never rounds a tiny positive amount to $0", () => {
    expect(money(0.004)).toBe("<$0.01");
    expect(money(0.005)).toBe("$0.01");
  });
  it("uses a true minus sign for negatives", () => {
    expect(money(-1_234)).toBe(`${MINUS}$1,234`);
    expect(money(-12_800_000_000)).toBe(`${MINUS}$12.8B`);
    expect(money(-0.004)).toBe(`${MINUS}<$0.01`);
  });
  it("never shows a negative zero", () => {
    expect(money(-0)).toBe("$0");
    expect(money(-0.0001, { style: "exact" })).toBe("$0");
  });
  it("can use words for sentences and screen readers", () => {
    expect(money(12_800_000_000, { words: true })).toBe(`$12.8${NBSP}billion`);
    expect(money(1_000_000, { words: true })).toBe(`$1${NBSP}million`);
    expect(money(4_512, { words: true })).toBe("$4,512");
  });
  it("can sign changes", () => {
    expect(money(1_200_000_000, { signed: true })).toBe("+$1.2B");
    expect(money(-1_200_000_000, { signed: true })).toBe(`${MINUS}$1.2B`);
    expect(money(0, { signed: true })).toBe("$0");
  });
  it("refuses numbers that aren't finite", () => {
    expect(() => money(Number.NaN)).toThrow(RangeError);
    expect(() => money(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("money, exact", () => {
  it("shows every dollar", () => {
    expect(money(12_834_221_004, { style: "exact" })).toBe("$12,834,221,004");
    expect(money(-12_834_221_004, { style: "exact" })).toBe(`${MINUS}$12,834,221,004`);
  });
  it("shows cents only when there are some", () => {
    expect(money(4512.3712, { style: "exact" })).toBe("$4,512.37");
    expect(money(4512, { style: "exact" })).toBe("$4,512");
    expect(money(4511.999, { style: "exact" })).toBe("$4,512");
  });
});

describe("per person", () => {
  it("divides by the same year's population", () => {
    expect(perPerson(25_000_000_000, 5_000_000)).toBe(5000);
  });
  it("refuses a missing or zero population", () => {
    expect(() => perPerson(100, 0)).toThrow(RangeError);
    expect(() => perPerson(100, -5)).toThrow(RangeError);
  });
  it("shows its formula in the exact text", () => {
    const d = showPerPerson({ kind: "value", amount: 25_123_456_789 }, 5_567_890);
    expect(d).toEqual({
      kind: "value",
      text: "$4,512",
      exact: "$4,512.20 per resident: $25,123,456,789 ÷ 5,567,890 residents",
      spoken: "$4,512 per resident",
    });
  });
  it("keeps missing data missing", () => {
    expect(showPerPerson({ kind: "not_reported" }, 100)).toEqual({ kind: "not_reported" });
    expect(showPerPerson({ kind: "not_applicable" }, 100)).toEqual({ kind: "not_applicable" });
    expect(showPerPerson({ kind: "value", amount: 100 }, null)).toEqual({ kind: "not_reported" });
  });
});

describe("percent", () => {
  it("uses one decimal under 10% and whole numbers above", () => {
    expect(percent(0.031)).toBe("3.1%");
    expect(percent(0.42)).toBe("42%");
    expect(percent(0.03)).toBe("3%");
    expect(percent(0.0996)).toBe("10%");
  });
  it("never shows a tiny share as 0%", () => {
    expect(percent(0)).toBe("0%");
    expect(percent(0.0004)).toBe("<0.1%");
    expect(percent(0.0005)).toBe("0.1%");
  });
  it("never shows a share that isn't everything as 100%", () => {
    expect(percent(0.996)).toBe(">99%");
    expect(percent(1)).toBe("100%");
  });
  it("handles negatives and values over 100%", () => {
    expect(percent(-0.031)).toBe(`${MINUS}3.1%`);
    expect(percent(12.5)).toBe("1,250%");
  });
});

describe("wholeChange", () => {
  it("is signed and whole, and never shows a minus zero", () => {
    expect(wholeChange(0.021)).toBe("+2%");
    expect(wholeChange(-0.116)).toBe(`${MINUS}12%`);
    expect(wholeChange(-0.004)).toBe("0%");
    expect(wholeChange(0.004)).toBe("0%");
    expect(wholeChange(1.5)).toBe("+150%");
  });
});

describe("change", () => {
  it("is always signed with one decimal", () => {
    expect(change(0.031)).toBe("+3.1%");
    expect(change(-0.024)).toBe(`${MINUS}2.4%`);
    expect(change(0.12)).toBe("+12.0%");
  });
  it("shows no sign when it rounds to nothing", () => {
    expect(change(0)).toBe("0.0%");
    expect(change(0.0004)).toBe("0.0%");
    expect(change(-0.0004)).toBe("0.0%");
  });
  it("drops decimals at 100% and above", () => {
    expect(change(12.4)).toBe("+1,240%");
    expect(change(-1)).toBe(`${MINUS}100%`);
    expect(change(0.9996)).toBe("+100%");
  });
});

describe("counts and people", () => {
  it("groups digits", () => {
    expect(count(5_717_184)).toBe("5,717,184");
    expect(count(-12)).toBe(`${MINUS}12`);
  });
  it("describes population in plain words", () => {
    expect(people(5_717_184)).toBe(`5.7${NBSP}million people`);
    expect(people(334_900_000)).toBe(`335${NBSP}million people`);
    expect(people(412_345)).toBe("412,000 people");
    expect(people(4_321)).toBe("4,321 people");
    expect(people(1)).toBe("1 person");
  });
});

describe("fiscal years", () => {
  const july = { startMonth: 7, endMonth: 6 };
  it("names a fiscal year for the year it ends in", () => {
    expect(fiscalYear(2024, july)).toBe(`fiscal${NBSP}2024`);
    expect(fiscalYear(2024, july, "long")).toBe(
      `fiscal${NBSP}2024, July${NBSP}2023 to June${NBSP}2024`,
    );
  });
  it("handles the federal October start and calendar years", () => {
    expect(fiscalYear(2024, { startMonth: 10, endMonth: 9 }, "long")).toBe(
      `fiscal${NBSP}2024, October${NBSP}2023 to September${NBSP}2024`,
    );
    expect(fiscalYear(2024, { startMonth: 1, endMonth: 12 }, "long")).toBe(
      `fiscal${NBSP}2024, January to December${NBSP}2024`,
    );
  });
  it("refuses impossible fiscal years", () => {
    expect(() => fiscalYear(2024, { startMonth: 7, endMonth: 7 })).toThrow(RangeError);
    expect(() => fiscalYear(2024, { startMonth: 13, endMonth: 12 })).toThrow(RangeError);
    expect(() => fiscalYear(2024.5, july)).toThrow(RangeError);
  });
  it("writes ranges in order", () => {
    expect(yearRange(2010, 2024)).toBe("2010 to 2024");
    expect(yearRange(2024, 2010)).toBe("2010 to 2024");
    expect(yearRange(2024, 2024)).toBe("2024");
  });
});

describe("line breaks", () => {
  it("never split a number from its unit or a month from its year", () => {
    expect(money(54_900_000_000, { words: true })).not.toContain(" ");
    expect(fiscalYear(2024, { startMonth: 7, endMonth: 6 })).not.toContain(" ");
    expect(date("2026-12-11")).toMatch(/^December\u00a011, 2026$/);
  });
});

describe("dates", () => {
  it("formats ISO dates without time zone drift", () => {
    expect(date("2026-12-11")).toBe(`December${NBSP}11, 2026`);
    expect(date("2026-01-01T00:00:00Z", "short")).toBe(`Jan${NBSP}1, 2026`);
  });
  it("refuses things that aren't dates", () => {
    expect(() => date("yesterday")).toThrow(RangeError);
    expect(() => date("2026-13-01")).toThrow(RangeError);
  });
  it("says a source's date only as precisely as the source gives it", () => {
    expect(dateWords("2026-12-10")).toBe("December 10, 2026");
    expect(dateWords("2026-11")).toBe("November 2026");
    expect(dateWords("2026")).toBe("2026");
    expect(dateWords("2026-13")).toBe("2026");
    expect(dateWords("Spring 2026")).toBe("Spring 2026");
  });
});

describe("compare", () => {
  it("says more or less, never better or worse", () => {
    expect(compare(103.1, 100, "fiscal 2023")).toEqual({
      text: "3.1% more than fiscal 2023",
      direction: "up",
    });
    expect(compare(97.6, 100, "the median state")).toEqual({
      text: "2.4% less than the median state",
      direction: "down",
    });
  });
  it("calls tiny differences about the same", () => {
    expect(compare(100.4, 100, "fiscal 2023")).toEqual({
      text: "About the same as fiscal 2023",
      direction: "same",
    });
  });
  it("gives no percentage against a zero baseline", () => {
    expect(compare(5, 0, "fiscal 2023")).toBeNull();
  });
});

describe("show", () => {
  it("handles every Amount kind", () => {
    expect(show({ kind: "value", amount: 12_834_221_004 })).toEqual({
      kind: "value",
      text: "$12.8B",
      exact: "$12,834,221,004",
      spoken: `$12.8${NBSP}billion`,
    });
    expect(show({ kind: "not_reported" })).toEqual({ kind: "not_reported" });
    expect(show({ kind: "not_applicable" })).toEqual({ kind: "not_applicable" });
    expect(show({ kind: "outside_basis" })).toEqual({ kind: "outside_basis" });
  });
  it("formats percent, change and count values", () => {
    expect(show({ kind: "value", amount: 0.0312 }, "percent")).toMatchObject({
      text: "3.1%",
      exact: "3.12%",
    });
    expect(show({ kind: "value", amount: -0.024 }, "change")).toMatchObject({
      text: `${MINUS}2.4%`,
    });
    expect(show({ kind: "value", amount: 5_717_184 }, "count")).toMatchObject({
      text: "5,717,184",
    });
  });
  it("gives missing data words, never a zero", () => {
    expect(surfaceText(show({ kind: "not_reported" }))).toBe("Not reported");
    expect(surfaceText(show({ kind: "not_applicable" }))).toBe("Doesn't apply");
    expect(surfaceText(show({ kind: "outside_basis" }))).toBe("Not counted in this measure");
    expect(showPerPerson({ kind: "outside_basis" }, 100)).toEqual({ kind: "outside_basis" });
  });
});

describe("number formatting cost", () => {
  it("builds one Intl.NumberFormat per decimal count, not one per number (review M23)", () => {
    const spy = vi.spyOn(Intl, "NumberFormat");
    for (let i = 0; i < 200; i += 1) {
      money(i * 1_234_567);
      money(i * 7.25);
      percent(i / 400);
      count(i * 1000);
    }
    expect(spy.mock.calls.length).toBeLessThanOrEqual(4);
    spy.mockRestore();
  });
});
