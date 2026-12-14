// The number check: every number in an answer must be one the tools returned, allowing rounding
// and unit words, and links must go to pages the tools returned.
import { describe, expect, it } from "vitest";
import {
  allowedFrom,
  checkNumbers,
  extractNumbers,
  keepKnownLinks,
} from "../../site/ask/verify.ts";

const result = {
  place: "Minnesota",
  years: [
    {
      fiscal_year: 2023,
      spending: 52_864_312_000,
      spending_per_resident: 9189,
      population: 5_752_998,
    },
    { fiscal_year: 2024, spending: 60_741_234_000, spending_per_resident: 10_477 },
  ],
  changes: [{ measure: "spending", change_percent: 14.9, change_percent_after_inflation: 11.2 }],
  top_10_payees_share_percent: 31.4,
  ratio: 1.14,
  share: 0.043,
  checked: "December 12, 2026",
  summary: ["Federal awards were $24.8 billion in federal fiscal 2025."],
  sources: [{ label: "Minnesota: where it goes", href: "/mn/spending/" }],
};
const allowed = allowedFrom([result]);
const check = (text: string) => checkNumbers(text, allowed);

describe("extractNumbers", () => {
  it("reads dollars, unit words and letters, percents, years and ordinals", () => {
    const t = extractNumbers(
      "In fiscal 2024 it spent $60.7 billion ($10,477 per resident), up 14.9%; $1.2B; 3rd; 5 agencies.",
    );
    expect(t.map((x) => [x.raw, x.kind])).toEqual([
      ["2024", "year"],
      ["$60.7 billion", "amount"],
      ["$10,477", "amount"],
      ["14.9%", "percent"],
      ["$1.2B", "amount"],
      ["3rd", "ordinal"],
      ["5", "small"],
    ]);
    expect(t[1]?.value).toBeCloseTo(60.7e9);
    expect(t[1]?.tolerance).toBeCloseTo(0.05e9);
  });

  it("ignores link addresses, K-12 and site paths, and reads year spans as years", () => {
    const t = extractNumbers(
      "See [K–12 schools](/mn/spending/#k12-2024) and /ca/2024/ for 2023-24.",
    );
    expect(t.map((x) => x.raw)).toEqual(["2023", "2024"]);
    expect(t.every((x) => x.kind === "year")).toBe(true);
  });

  it("reads non-breaking spaces and number words with a unit", () => {
    const t = extractNumbers("$82.2\u00a0billion, about two billion");
    expect(t.map((x) => x.value)).toEqual([82.2e9, 2e9]);
  });
});

describe("checkNumbers", () => {
  it("passes rounded figures from the tool results", () => {
    expect(check("Minnesota's state government spent **$60.7 billion** in fiscal 2024.").ok).toBe(
      true,
    );
    expect(check("That is $61 billion, or $10,477 per resident.").ok).toBe(true);
    expect(check("About 10,000 dollars per resident in 2024.").ok).toBe(true);
    expect(check("Spending rose 14.9% (11.2% after inflation).").ok).toBe(true);
    expect(check("Spending rose 15%.").ok).toBe(true);
    expect(check("The 10 largest payees got 31.4% of payments.").ok).toBe(true);
    // A share given as a fraction may be written as a percent.
    expect(check("That is 4.3% of the total.").ok).toBe(true);
    expect(check("Minnesota spends 1.14 times as much.").ok).toBe(true);
    // Numbers inside the tools' own sentences count too.
    expect(check("Federal awards came to $24.8 billion.").ok).toBe(true);
    // A date in words: the day and year.
    expect(check("It was checked on December 12, 2026.").ok).toBe(true);
    // Five or fewer is a count anyone can make.
    expect(check("Here are 3 of the largest.").ok).toBe(true);
  });

  it("fails numbers the tools did not return", () => {
    const r = check("Minnesota spent $62.3 billion in fiscal 2024, up 18%.");
    expect(r.ok).toBe(false);
    expect(r.unsupported).toEqual(["$62.3 billion", "18%"]);
  });

  it("fails rounding the wrong way and over-precise figures", () => {
    // 60.74 billion rounds to 61, never to 60 or 62.
    expect(check("It spent $62 billion.").ok).toBe(false);
    expect(check("It spent $60.8 billion.").ok).toBe(false);
    // Rounded to tens, 10,477 is 10,480: 10,470 is wrong.
    expect(check("It spent $10,480 per resident.").ok).toBe(true);
    expect(check("It spent $10,470 per resident.").ok).toBe(false);
  });

  it("fails years the tools did not return, and computed figures", () => {
    expect(check("Since 2015 spending has grown.").ok).toBe(false);
    // The difference of two returned figures is a new number: tools compute those.
    expect(check("It spent $7.9 billion more in 2024 than in 2023.").ok).toBe(false);
    expect(check("That's about 12 million residents.").ok).toBe(false);
  });

  it("passes an answer with no numbers", () => {
    expect(check("I can only help with this site's figures.")).toEqual({
      ok: true,
      unsupported: [],
      checked: 0,
    });
  });
});

describe("keepKnownLinks", () => {
  it("keeps links the tools returned and site pages every answer may use, unlinks the rest", () => {
    const text =
      "See [spending](/mn/spending/), [methods](/methods/), [elsewhere](https://example.com/x) and [made up](/mn/fake/).";
    expect(keepKnownLinks(text, allowed, ["/methods/"])).toBe(
      "See [spending](/mn/spending/), [methods](/methods/), elsewhere and made up.",
    );
  });
});
