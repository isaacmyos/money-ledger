import { describe, expect, it } from "vitest";
import { dollars, millions } from "../../pipeline/checkbooks/lib/format.ts";

describe("checkbook money in words", () => {
  it("rounds cents to whole dollars, sign first", () => {
    expect(dollars(123_456)).toBe("$1,235");
    expect(dollars(-123_456)).toBe("-$1,235");
    expect(dollars(0)).toBe("$0");
  });

  it("gives millions to one decimal, sign first", () => {
    expect(millions(123_456_789)).toBe("$1.2 million");
    expect(millions(-59_380_000_000)).toBe("-$593.8 million");
    expect(millions(0)).toBe("$0.0 million");
  });
});
