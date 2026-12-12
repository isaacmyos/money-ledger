import { describe, expect, it } from "vitest";
import {
  DEFAULT_USER_AGENT,
  facApiKey,
  requestHeaders,
  userAgent,
} from "../pipeline/lib/useragent.ts";

describe("useragent", () => {
  it("defaults to the honest bot name", () => {
    expect(userAgent({})).toBe(DEFAULT_USER_AGENT);
    expect(DEFAULT_USER_AGENT).toContain("EveryTaxDollarBot/1.0");
    expect(DEFAULT_USER_AGENT).toContain("https://github.com/isaacmyos/money-ledger");
  });
  it("reads the env override and ignores blanks", () => {
    expect(userAgent({ MONEY_LEDGER_USER_AGENT: "X/2" })).toBe("X/2");
    expect(userAgent({ MONEY_LEDGER_USER_AGENT: "  " })).toBe(DEFAULT_USER_AGENT);
  });
  it("keeps other headers and sets user-agent", () => {
    expect(requestHeaders({ "content-type": "application/json" }, {})).toEqual({
      "content-type": "application/json",
      "user-agent": DEFAULT_USER_AGENT,
    });
  });
  it("uses DEMO_KEY unless FAC_API_KEY is set", () => {
    expect(facApiKey({})).toBe("DEMO_KEY");
    expect(facApiKey({ FAC_API_KEY: "" })).toBe("DEMO_KEY");
    expect(facApiKey({ FAC_API_KEY: "abc" })).toBe("abc");
  });
});
