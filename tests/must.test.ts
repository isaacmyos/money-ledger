// The checked accessors in shared/must.ts that stand in for `x!` and casts: each returns the value
// typed as present, or fails with a message naming what was missing.
import { describe, expect, it } from "vitest";
import { errorMessage } from "../shared/errors.ts";
import { dateInWords } from "../shared/months.ts";
import {
  capture,
  firstItems,
  isOneOf,
  matchGroup,
  must,
  oneOf,
  recordEntry,
} from "../shared/must.ts";

describe("capture and matchGroup", () => {
  it("returns a group by number or name", () => {
    const m = must(/(?<year>\d{4})-(\d{2})/.exec("FY 2024-25"), "the match");
    expect(capture(m, 2)).toBe("25");
    expect(capture(m, "year")).toBe("2024");
    expect(matchGroup(/Page (\d+)/, "Budget Book Page 113", 1)).toBe("113");
  });

  it("fails on a group that took no part, or no match", () => {
    const m = must(/(a)|(b)/.exec("b"), "the match");
    expect(() => capture(m, 1)).toThrow('Group 1 is missing from the match "b"');
    expect(() => matchGroup(/Page (\d+)/, "no folio", 1)).toThrow("No match for /Page (\\d+)/");
  });
});

describe("firstItems", () => {
  it("returns the first n items as a tuple", () => {
    const [a, b] = firstItems(["x", "y", "z"], 2);
    expect([a, b]).toEqual(["x", "y"]);
  });

  it("fails on a list that is too short", () => {
    expect(() => firstItems([1, 2], 3)).toThrow();
  });
});

describe("recordEntry", () => {
  it("returns the value for a key", () => {
    expect(recordEntry<string, number>({ a: 1 }, "a")).toBe(1);
  });

  it("fails on a missing key", () => {
    expect(() => recordEntry<string, number>({ a: 1 }, "b")).toThrow("No entry for b");
  });
});

describe("oneOf and isOneOf", () => {
  const FUNDS = ["general", "special"] as const;

  it("narrows a value to the allowed ones", () => {
    expect(oneOf("general", FUNDS, "the fund")).toBe("general");
    expect(isOneOf(FUNDS, "special")).toBe(true);
    expect(isOneOf(FUNDS, "capital")).toBe(false);
    expect(isOneOf(FUNDS, 3)).toBe(false);
  });

  it("names the value and the allowed ones when it is not one of them", () => {
    expect(() => oneOf("capital", FUNDS, "the fund")).toThrow(
      'Expected the fund to be one of general, special, found "capital"',
    );
  });
});

describe("dateInWords", () => {
  it("writes a date, or a timestamp's date, in words", () => {
    expect(dateInWords("2024-10-01")).toBe("October 1, 2024");
    expect(dateInWords("2025-03-09T14:00:00Z")).toBe("March 9, 2025");
  });

  it("fails on anything else", () => {
    expect(() => dateInWords("10/01/2024")).toThrow("Not an ISO date");
    expect(() => dateInWords("2024-13-01")).toThrow("No month 13");
  });
});

describe("errorMessage", () => {
  it("returns an error's message, or the thrown value as text", () => {
    expect(errorMessage(new Error("no file"))).toBe("no file");
    expect(errorMessage("timeout")).toBe("timeout");
  });
});
